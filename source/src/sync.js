// PneuField PL — synchronisation d'équipe via Firebase (Firestore + connexion Google).
// Principe : chaque fiche (véhicule, ordre, rapport, contact…) est un document Firestore.
// Les écritures de l'application dans localStorage sont interceptées et comparées à la
// dernière version synchronisée (empreintes) : seules les fiches modifiées partent.
// Les modifications venant des autres appareils sont réécrites dans localStorage puis
// rechargées avec les fonctions de l'application elle-même (loadFleet, loadSchedule…).
import { initializeApp } from 'firebase/app';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut, connectAuthEmulator, signInWithCredential
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc,
  onSnapshot, getDoc, setDoc, writeBatch, serverTimestamp, connectFirestoreEmulator
} from 'firebase/firestore';

const CFG = window.PNEUFIELD_FIREBASE;
const LS = window.localStorage;
const SP = Storage.prototype, protoSet = SP.setItem;
const origSet = (k, v) => protoSet.call(LS, k, v), origGet = k => SP.getItem.call(LS, k);
const BASE_KEY = 'pneufield_sync_base_v1', MODE_KEY = 'pneufield_sync_mode', MEMBER_KEY = 'pneufield_sync_member';
const EMU = origGet('pf_emulator'); // tests uniquement

// ---------- Collections synchronisées ----------
const np = v => (typeof normPlate === 'function' ? normPlate(v) : String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
const call = fn => { try { fn(); } catch (e) { console.warn('[sync] reload', e); } };
const COLS = [
  { k: 'fleet', ls: 'pneufield_fleet_rouxel_v1', arr: true, id: v => v && v.plate ? np(v.plate) : null,
    reload: () => { call(() => loadFleet()); call(() => loadSchedule()); } },
  { k: 'schedule', ls: 'pneufield_schedule_v1', arr: true, id: e => e && e.id, reload: () => call(() => loadSchedule()) },
  { k: 'techs', ls: 'pneufield_techs_v1', arr: true, id: t => t && t.key, reload: () => call(() => loadTechs()) },
  { k: 'clients', ls: 'pneufield_clients_v1', arr: true, id: c => c ? String(c).trim().toUpperCase() : null, reload: () => call(() => loadClients()) },
  { k: 'reports', ls: 'pneufield_reports_v1', arr: true, id: r => r && r.id, reload: () => call(() => loadReports()) },
  { k: 'contacts', ls: 'pneufield_contacts_v1', arr: true, id: c => c && c.id, reload: () => call(() => loadContacts()) },
  { k: 'extra', ls: 'pneufield_extra_v1', obj: true, reload: () => call(() => loadExtra()) },
  { k: 'tires', ls: 'pneufield_tires_v1', single: true, reload: () => call(() => loadTireCatalog()) },
];
const BY_LS = Object.fromEntries(COLS.map(c => [c.ls, c]));
const BY_K = Object.fromEntries(COLS.map(c => [c.k, c]));

function hash(str) { // cyrb53
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
function parse(s, fb) { try { const v = JSON.parse(s); return v == null ? fb : v; } catch (e) { return fb; } }
function toMap(c, val) {
  const m = new Map();
  if (c.single) { if (val != null) m.set('all', val); }
  else if (c.arr) (Array.isArray(val) ? val : []).forEach(x => { const i = c.id(x); if (i != null && i !== '') m.set(String(i), x); });
  else Object.entries(val && typeof val === 'object' ? val : {}).forEach(([k, v]) => { if (v !== undefined) m.set(k, v); });
  return m;
}
const docId = (k, id) => k + '~' + encodeURIComponent(id).replace(/\./g, '%2E');

// ---------- État ----------
let app, auth, db, user = null, unsub = null, ready = false, reconciled = false;
let base = { uid: null, cols: {} };
let st = { online: navigator.onLine, pending: false, error: '' };
let refreshPending = false, warnedBig = false;
function loadBase(uid) { const b = parse(origGet(BASE_KEY), null); base = b && b.uid === uid ? b : { uid, cols: {} }; }
let baseTimer = null;
function saveBase() { clearTimeout(baseTimer); baseTimer = setTimeout(() => { try { origSet(BASE_KEY, JSON.stringify(base)); } catch (e) {} }, 300); }
const B = k => base.cols[k] || (base.cols[k] = {});

// ---------- Envoi des modifications locales ----------
SP.setItem = function (key, value) {
  protoSet.call(this, key, value);
  if (this !== LS) return;
  const c = BY_LS[key];
  if (c && ready) { try { diffAndPush(c, String(value)); } catch (e) { console.warn('[sync] diff', e); } }
};
function diffAndPush(c, str) {
  const m = toMap(c, parse(str, c.arr ? [] : null)), b = B(c.k), writes = [];
  m.forEach((v, id) => { const s = JSON.stringify(v), h = hash(s); if (b[id] !== h) { b[id] = h; writes.push({ id, data: s }); } });
  Object.keys(b).forEach(id => { if (!m.has(id)) { delete b[id]; writes.push({ id, deleted: true }); } });
  if (writes.length) { saveBase(); push(c, writes); }
}
async function push(c, writes) {
  const email = user && user.email || '';
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(db);
    writes.slice(i, i + 400).forEach(w => {
      if (w.data && w.data.length > 900000) {
        if (!warnedBig) { warnedBig = true; toast('Une fiche est trop volumineuse pour la synchro (photos ?) : elle reste sur cet appareil.', 'error'); }
        return;
      }
      batch.set(doc(db, 'items', docId(c.k, w.id)), { kind: c.k, key: w.id, deleted: !!w.deleted, data: w.deleted ? null : w.data, at: serverTimestamp(), by: email });
    });
    batch.commit().catch(e => { st.error = e.code || e.message; render(); console.warn('[sync] envoi', e); });
  }
}

// ---------- Réception des modifications distantes ----------
function applyRemote(docs) {
  const touched = new Set();
  const cur = {};
  const get = c => cur[c.k] !== undefined ? cur[c.k] : (cur[c.k] = parse(origGet(c.ls), c.arr ? [] : (c.single ? null : {})));
  docs.forEach(d => {
    const c = BY_K[d.kind]; if (!c || d.key == null) return;
    const id = String(d.key), b = B(c.k);
    if (d.deleted) {
      let v = get(c), had = b[id] !== undefined;
      if (c.single) { if (v != null) { cur[c.k] = null; had = true; } }
      else if (c.arr) { const n = v.filter(x => String(c.id(x)) !== id); if (n.length !== v.length) { cur[c.k] = n; had = true; } }
      else if (v && id in v) { delete v[id]; had = true; }
      if (had) { delete b[id]; touched.add(c); }
      return;
    }
    const h = hash(d.data); if (b[id] === h) return;
    const val = parse(d.data, undefined); if (val === undefined) return;
    b[id] = h; touched.add(c);
    if (c.single) cur[c.k] = val;
    else if (c.arr) {
      const arr = get(c); let done = false; const out = [];
      arr.forEach(x => { if (String(c.id(x)) === id) { if (!done) { out.push(val); done = true; } } else out.push(x); });
      if (!done) out.push(val);
      cur[c.k] = out;
    } else { const o = get(c) || {}; o[id] = val; cur[c.k] = o; }
  });
  if (!touched.size) return 0;
  saveBase();
  touched.forEach(c => { try { if (cur[c.k] === null) LS.removeItem(c.ls); else origSet(c.ls, JSON.stringify(cur[c.k])); } catch (e) { console.warn('[sync] stockage', e); } });
  touched.forEach(c => c.reload());
  refreshPending = true; tryRefresh();
  return touched.size;
}
function reconcile(allDocs) {
  // 1) les fiches modifiées à distance gagnent ; 2) ce qui n'existe qu'ici part vers le serveur.
  applyRemote(allDocs);
  ready = true; reconciled = true;
  COLS.forEach(c => { const s = origGet(c.ls); if (s != null) diffAndPush(c, s); });
}

// ---------- Rafraîchissement de l'écran (sans déranger une saisie en cours) ----------
function canRefresh() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'file') return false;
  const wf = document.getElementById('workflow-footer');
  if (wf && !wf.classList.contains('hidden')) return false; // rapport technicien en cours
  for (const e of document.querySelectorAll('.fixed.inset-0, [id$="-modal"]')) if (!e.classList.contains('hidden') && e.offsetParent !== null && !e.id.startsWith('pfs-')) return false;
  return true;
}
function tryRefresh() {
  if (!refreshPending || !canRefresh()) return;
  refreshPending = false;
  try {
    if (!(accountData && accountData.firstName)) return;
    const role = currentRole();
    call(() => updateFleetCounters());
    call(() => renderDashboard());
    call(() => renderBackupBanner());
    if (role === 'atc') call(() => renderAtc());
    if (role === 'agency') call(() => renderAgency());
  } catch (e) { console.warn('[sync] refresh', e); }
}
setInterval(tryRefresh, 1500);

// ---------- Démarrage de la synchro ----------
function startSync() {
  if (unsub) unsub();
  loadBase(user.uid);
  const hasBase = Object.keys(base.cols).length > 0;
  ready = false; reconciled = false;
  unsub = onSnapshot(collection(db, 'items'), { includeMetadataChanges: true }, snap => {
    st.pending = snap.metadata.hasPendingWrites; st.error = '';
    st.online = navigator.onLine && !snap.metadata.fromCache;
    if (!reconciled) {
      if (snap.metadata.fromCache && !hasBase) { render(); return; } // 1re synchro : attendre le serveur
      reconcile(snap.docs.map(d => d.data()));
      if (!hasBase) toast('Synchronisation de l’équipe activée.', 'success');
      call(() => renderBackupBanner());
    } else {
      const ch = snap.docChanges().filter(x => x.type !== 'removed' && !x.doc.metadata.hasPendingWrites).map(x => x.doc.data());
      if (ch.length) applyRemote(ch);
    }
    render();
  }, err => { st.error = err.code || err.message; render(); console.warn('[sync] écoute', err); });
}

async function checkMember() {
  try {
    const s = await getDoc(doc(db, 'members', user.uid));
    if (s.exists()) { origSet(MEMBER_KEY, user.uid); return true; }
    return false;
  } catch (e) {
    return origGet(MEMBER_KEY) === user.uid; // hors-ligne : on se fie au dernier contrôle
  }
}
async function joinTeam(code) {
  await setDoc(doc(db, 'members', user.uid), { code: String(code).trim(), email: user.email || '', name: user.displayName || '', at: serverTimestamp() });
  origSet(MEMBER_KEY, user.uid);
}

// ---------- Interface ----------
const css = `
#pfs-pill{position:fixed;left:10px;bottom:10px;z-index:9998;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid #334155;background:rgba(15,23,42,.92);color:#cbd5e1;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.35)}
#pfs-pill i{width:8px;height:8px;border-radius:50%;display:inline-block}
html[data-theme=light] #pfs-pill{background:rgba(255,255,255,.95);color:#334155;border-color:#cbd5e1}
#pfs-ov{position:fixed;inset:0;z-index:99990;background:rgba(9,13,22,.88);display:flex;align-items:center;justify-content:center;padding:16px}
#pfs-card{width:100%;max-width:400px;background:#0f172a;border:1px solid #334155;border-radius:20px;padding:22px;color:#f8fafc;font:14px/1.45 Inter,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.5)}
#pfs-card h2{margin:0 0 6px;font-size:19px;font-weight:900}
#pfs-card p{margin:0 0 14px;color:#94a3b8}
#pfs-card button{width:100%;padding:12px;border-radius:12px;border:0;font:800 15px Inter,system-ui,sans-serif;cursor:pointer;margin-top:8px}
#pfs-card .p{background:#f97316;color:#fff}#pfs-card .s{background:#1e293b;color:#cbd5e1;border:1px solid #334155}
#pfs-card input{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #334155;background:#020617;color:#fff;font:700 16px Inter,system-ui,sans-serif;letter-spacing:1px}
#pfs-card .e{color:#f87171;font-weight:700;margin-top:8px;min-height:1em}
#pfs-card small{display:block;color:#64748b;margin-top:12px}`;
function el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
function toast(msg, type) { if (typeof showToast === 'function') showToast(msg, type || 'success'); }
function render() {
  let p = document.getElementById('pfs-pill');
  if (!p) { p = el('<div id="pfs-pill" title="Synchronisation"><i></i><span></span></div>'); p.onclick = openPanel; document.body.appendChild(p); }
  const off = origGet(MODE_KEY) === 'off';
  let color = '#22c55e', txt = 'Synchronisé';
  if (off) { color = '#64748b'; txt = 'Synchro désactivée'; }
  else if (!user) { color = '#f59e0b'; txt = 'Connexion requise'; }
  else if (!ready) { color = '#f59e0b'; txt = st.online || navigator.onLine ? 'Synchronisation…' : 'Hors-ligne'; }
  else if (st.error) { color = '#ef4444'; txt = 'Erreur de synchro'; }
  else if (!navigator.onLine || !st.online) { color = '#94a3b8'; txt = st.pending ? 'Hors-ligne · en attente' : 'Hors-ligne'; }
  else if (st.pending) { color = '#38bdf8'; txt = 'Envoi…'; }
  p.querySelector('i').style.background = color; p.querySelector('span').textContent = '☁ ' + txt;
  const wf = document.getElementById('workflow-footer');
  p.style.bottom = wf && !wf.classList.contains('hidden') ? (wf.offsetHeight + 10) + 'px' : '10px';
}
function overlay(inner) {
  closeOverlay();
  const o = el(`<div id="pfs-ov"><div id="pfs-card">${inner}</div></div>`);
  document.body.appendChild(o); return o;
}
function closeOverlay() { const o = document.getElementById('pfs-ov'); if (o) o.remove(); }
function showLogin(msg) {
  const o = overlay(`<h2>☁ Synchronisation de l'équipe</h2>
    <p>Connecte-toi avec ton compte Google : véhicules, ordres, rapports et annuaire seront partagés automatiquement entre tous les appareils de l'équipe.</p>
    <button class="p" id="pfs-g">Se connecter avec Google</button>
    <button class="s" id="pfs-skip">Continuer sans synchro (cet appareil seulement)</button>
    <div class="e" id="pfs-e">${msg || ''}</div>`);
  o.querySelector('#pfs-g').onclick = login;
  o.querySelector('#pfs-skip').onclick = () => { origSet(MODE_KEY, 'off'); closeOverlay(); render(); };
}
function showCode(msg) {
  const o = overlay(`<h2>🔑 Code d'équipe</h2>
    <p>Connecté en tant que <b>${(user.email || '').replace(/</g, '&lt;')}</b>. Saisis le code d'équipe donné par ton responsable (à faire une seule fois).</p>
    <input id="pfs-c" autocomplete="off" autocapitalize="characters" placeholder="Code d'équipe">
    <button class="p" id="pfs-ok">Rejoindre l'équipe</button>
    <button class="s" id="pfs-out">Changer de compte</button>
    <div class="e" id="pfs-e">${msg || ''}</div>`);
  const inp = o.querySelector('#pfs-c'); inp.focus();
  const go = async () => {
    const v = inp.value.trim(); if (!v) return;
    o.querySelector('#pfs-e').textContent = 'Vérification…';
    try { await joinTeam(v); closeOverlay(); startSync(); render(); }
    catch (e) { o.querySelector('#pfs-e').textContent = /permission/i.test(e.code || e.message) ? 'Code incorrect.' : 'Impossible de vérifier (connexion internet ?).'; }
  };
  o.querySelector('#pfs-ok').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  o.querySelector('#pfs-out').onclick = () => signOut(auth);
}
function openPanel() {
  const off = origGet(MODE_KEY) === 'off';
  if (off || !user) { origSet(MODE_KEY, 'on'); if (!user) showLogin(); render(); return; }
  const o = overlay(`<h2>☁ Synchronisation</h2>
    <p>Compte : <b>${(user.email || '').replace(/</g, '&lt;')}</b><br>État : ${document.querySelector('#pfs-pill span').textContent.replace('☁ ', '')}</p>
    <p style="font-size:12px">Les modifications partent automatiquement. Hors-ligne, elles attendent et partent au retour du réseau.</p>
    <button class="s" id="pfs-close">Fermer</button>
    <button class="s" id="pfs-out">Se déconnecter</button>`);
  o.querySelector('#pfs-close').onclick = closeOverlay;
  o.querySelector('#pfs-out').onclick = () => { if (confirm('Se déconnecter ? Les données restent sur cet appareil, la synchro s’arrête.')) { origSet(MODE_KEY, 'off'); signOut(auth); closeOverlay(); } };
  o.onclick = e => { if (e.target === o) closeOverlay(); };
}
async function login() {
  const prov = new GoogleAuthProvider(); prov.setCustomParameters({ prompt: 'select_account' });
  const e = document.getElementById('pfs-e'); if (e) e.textContent = '';
  try { await signInWithPopup(auth, prov); }
  catch (err) {
    if (/popup-blocked|operation-not-supported|web-storage/.test(err.code || '')) { try { await signInWithRedirect(auth, prov); return; } catch (e2) { err = e2; } }
    if (/popup-closed|cancelled/.test(err.code || '')) return;
    const m = !navigator.onLine ? 'Pas de connexion internet.' : /unauthorized-domain/.test(err.code || '') ? 'Domaine non autorisé dans Firebase (voir le guide).' : 'Connexion impossible : ' + (err.code || err.message);
    if (e) e.textContent = m;
  }
}

// ---------- Initialisation ----------
function init() {
  if (!CFG || !CFG.apiKey) return; // pas de configuration : application 100 % locale comme avant
  const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
  app = initializeApp(CFG);
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), ...(EMU ? { experimentalForceLongPolling: true } : {}) });
  if (EMU) { connectAuthEmulator(auth, 'http://' + EMU + ':9099', { disableWarnings: true }); connectFirestoreEmulator(db, EMU, 8080); }
  getRedirectResult(auth).catch(() => {});
  render();
  addEventListener('online', render); addEventListener('offline', render);
  onAuthStateChanged(auth, async u => {
    user = u; ready = false; if (unsub) { unsub(); unsub = null; }
    if (!u) { if (origGet(MODE_KEY) !== 'off') showLogin(); render(); return; }
    closeOverlay(); render();
    if (await checkMember()) startSync(); else showCode();
  });
  const origBanner = window.renderBackupBanner;
  if (typeof origBanner === 'function') window.renderBackupBanner = function () {
    if (ready && user) { document.querySelectorAll('.backup-banner').forEach(e => e.classList.add('hidden')); return; }
    return origBanner.apply(this, arguments);
  };
  window.PFSync = { status: () => ({ user: user && user.email, ready, ...st }), login, logout: () => signOut(auth) };
  if (EMU) window.PFSync.testLogin = email => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'u-' + email, email, email_verified: true })));
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => setTimeout(init, 0)); else setTimeout(init, 0);
