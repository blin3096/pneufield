// Usage : node build.js chemin/vers/PneuField_PL_prestations_roues.html
// Produit dist/ : application installable (PWA) qui fonctionne hors-ligne.
const fs=require('fs'),path=require('path'),{execSync}=require('child_process');
const src=process.argv[2]; if(!src){console.error('Usage: node build.js fichier.html');process.exit(1);}
const D=path.join(__dirname,'dist'),V=path.join(D,'vendor'),NM=path.join(__dirname,'node_modules');
fs.rmSync(D,{recursive:true,force:true});fs.mkdirSync(V,{recursive:true});
let html=fs.readFileSync(src,'utf8');const log=[];
const cp=(f,to)=>fs.copyFileSync(path.join(NM,f),path.join(V,to));
cp('jspdf/dist/jspdf.umd.min.js','jspdf.umd.min.js');
cp('html2canvas/dist/html2canvas.min.js','html2canvas.min.js');
cp('pdfjs-dist/build/pdf.min.js','pdf.min.js');
cp('pdfjs-dist/build/pdf.worker.min.js','pdf.worker.min.js');
cp('xlsx/dist/xlsx.full.min.js','xlsx.full.min.js');
// 1) URLs CDN -> copies locales (balises <script> ET chargements dynamiques)
const map=[[/jspdf[^"'\s]*?\.min\.js/i,'jspdf.umd.min.js'],[/html2canvas[^"'\s]*?\.js/i,'html2canvas.min.js'],
 [/pdf\.worker(\.min)?\.m?js/i,'pdf.worker.min.js'],[/pdf(\.min)?\.m?js/i,'pdf.min.js'],[/xlsx[^"'\s]*?\.js/i,'xlsx.full.min.js']];
html=html.replace(/https?:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)[^"'`\s)]*/g,u=>{
  for(const [re,f] of map) if(re.test(u.split('/').pop())){log.push(`CDN → local : ${u} → vendor/${f}`);return 'vendor/'+f;}
  log.push('⚠ URL CDN non remplacée : '+u);return u;});
// 1b) Police Inter (Google Fonts) -> fichiers locaux
fs.mkdirSync(path.join(V,'fonts'));let fcss='';
for(const w of [400,500,600,700,800,900]){const f=`inter-latin-${w}-normal.woff2`;
 fs.copyFileSync(path.join(NM,'@fontsource/inter/files',f),path.join(V,'fonts',f));
 fcss+=`@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:${w};src:url(fonts/${f}) format('woff2')}\n`;}
fs.writeFileSync(path.join(V,'inter.css'),fcss);
html=html.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>/,()=>{log.push('Google Fonts → vendor/inter.css');return '<link rel="stylesheet" href="vendor/inter.css">';});
// 2) Tailwind CDN -> CSS compilée
let twConfig='{}';
html=html.replace(/<script>\s*tailwind\.config\s*=\s*([\s\S]*?)<\/script>/,(m,c)=>{twConfig=c.trim().replace(/;$/,'');log.push('tailwind.config repris');return '';});
html=html.replace(/<script[^>]*cdn\.tailwindcss\.com[^>]*><\/script>/,()=>{log.push('Tailwind CDN → vendor/tailwind.css');return '<link rel="stylesheet" href="vendor/tailwind.css">';});
fs.writeFileSync(path.join(__dirname,'tw.input.html'),fs.readFileSync(src,'utf8'));
fs.writeFileSync(path.join(__dirname,'tailwind.config.js'),`const c=${twConfig};module.exports={...c,content:['./tw.input.html']};`);
fs.writeFileSync(path.join(__dirname,'tw.css'),'@tailwind base;@tailwind components;@tailwind utilities;');
execSync(`npx tailwindcss -c tailwind.config.js -i tw.css -o ${path.join(V,'tailwind.css')} --minify`,{cwd:__dirname,stdio:'ignore'});
// 2b) Synchronisation d'équipe (Firebase) si firebase-config.json existe
let syncTag='';
const cfgPath=path.join(__dirname,'firebase-config.json');
if(fs.existsSync(cfgPath)){
  const cfg=JSON.parse(fs.readFileSync(cfgPath,'utf8'));
  execSync(`npx esbuild src/sync.js --bundle --minify --format=iife --target=es2019 --outfile=${path.join(V,'sync.js')}`,{cwd:__dirname,stdio:'inherit'});
  syncTag=`<script>window.PNEUFIELD_FIREBASE=${JSON.stringify(cfg)};</script><script src="vendor/sync.js"></script>`;
  log.push('Synchronisation Firebase incluse (projet '+cfg.projectId+')');
} else log.push('⚠ Pas de firebase-config.json : application sans synchronisation');
// 3) PWA : manifest, icônes, service worker
const head=`<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><link rel="icon" href="icons/icon-192.png">
<meta name="mobile-web-app-capable" content="yes">`;
html=html.replace(/<head[^>]*>/i,m=>m+'\n'+head);
if(!/name="viewport"/.test(html)) html=html.replace(/<head[^>]*>/i,m=>m+'<meta name="viewport" content="width=device-width,initial-scale=1">');
{const k=html.toLowerCase().lastIndexOf('</body>');const INJ=syncTag+`<script>if('serviceWorker' in navigator&&location.protocol!=='file:'){
 const hadCtl=!!navigator.serviceWorker.controller;let pendingReload=false;
 const safe=()=>{const wf=document.getElementById('workflow-footer');if(wf&&!wf.classList.contains('hidden'))return false;const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))return false;for(const e of document.querySelectorAll('.fixed.inset-0,[id$="-modal"]'))if(!e.classList.contains('hidden')&&e.offsetParent!==null)return false;return true;};
 const go=()=>{if(safe()||document.visibilityState==='hidden')location.reload();else pendingReload=true;};
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadCtl)go();});
 setInterval(()=>{if(pendingReload&&safe())location.reload();},5000);
 addEventListener('load',()=>navigator.serviceWorker.register('sw.js').then(reg=>{
  const check=()=>reg.update().catch(()=>{});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check();else if(pendingReload)location.reload();});
  setInterval(check,30*60*1000);
 }));
}
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
(function(){let dp;const b=document.createElement('button');b.textContent='⬇ Installer l\u2019application';
b.style.cssText='position:fixed;right:12px;bottom:12px;z-index:99999;display:none;padding:10px 14px;border-radius:12px;border:0;background:#f97316;color:#fff;font:700 14px Inter,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4)';
addEventListener('beforeinstallprompt',e=>{e.preventDefault();dp=e;b.style.display='block';});
addEventListener('appinstalled',()=>{b.style.display='none';});
b.onclick=async()=>{b.style.display='none';if(dp){dp.prompt();dp=null;}};
addEventListener('DOMContentLoaded',()=>document.body.appendChild(b));})();</script>`;
html=html.slice(0,k)+INJ+'\n'+html.slice(k);}
fs.writeFileSync(path.join(D,'index.html'),html);
fs.cpSync(path.join(__dirname,'src/icons'),path.join(D,'icons'),{recursive:true});
fs.writeFileSync(path.join(D,'manifest.webmanifest'),JSON.stringify({name:'PneuField PL',short_name:'PneuField',
 description:"Rapports d'intervention pneus poids lourds",lang:'fr',start_url:'./',scope:'./',display:'standalone',
 background_color:'#090d16',theme_color:'#090d16',icons:[{src:'icons/icon-192.png',sizes:'192x192',type:'image/png'},
 {src:'icons/icon-512.png',sizes:'512x512',type:'image/png'},{src:'icons/maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]},null,1));
const files=[];(function w(d,r){for(const f of fs.readdirSync(d)){const p=path.join(d,f),q=r?r+'/'+f:f;fs.statSync(p).isDirectory()?w(p,q):files.push(q);}})(D,'');
const ver=require('crypto').createHash('sha1').update(files.map(f=>fs.readFileSync(path.join(D,f))).join('')).digest('hex').slice(0,10);
fs.writeFileSync(path.join(D,'sw.js'),`const C='pneufield-${ver}',F=${JSON.stringify(['./',...files.filter(f=>f!=='sw.js')])};
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim();});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).catch(()=>caches.match('./'))));});`);
fs.writeFileSync(path.join(D,'.nojekyll'),'');
console.log(log.join('\n')+`\n✔ dist/ prêt (version ${ver}, ${files.length+1} fichiers)`);
const rest=html.match(/https?:\/\/[^"'`\s<>)]+/g)||[];const ext=[...new Set(rest)].filter(u=>!/w3\.org/.test(u));
if(ext.length) console.log('URLs externes restantes (à vérifier) :\n  '+ext.join('\n  '));
