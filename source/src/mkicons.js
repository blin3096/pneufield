const sharp=require('sharp');const svg=require('fs').readFileSync(__dirname+'/icon.svg');
(async()=>{for(const s of [192,512]){await sharp(svg).resize(s,s).png().toFile(`${__dirname}/icons/icon-${s}.png`);}
// maskable: marge de sécurité
const pad=await sharp(svg).resize(400,400).png().toBuffer();
await sharp({create:{width:512,height:512,channels:4,background:'#090d16'}}).composite([{input:pad,gravity:'center'}]).png().toFile(`${__dirname}/icons/maskable-512.png`);
await sharp(svg).resize(180,180).png().toFile(`${__dirname}/icons/apple-touch-icon.png`);})();
