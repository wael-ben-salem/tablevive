/* Télécharge les modèles dans public/models : YOLOX-m (Megvii) trouve les objets, MobileSAM suit le contour des tables. Tous deux sous licence Apache 2.0. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
const SAM = 'https://github.com/CVHub520/X-AnyLabeling/releases/download/v0.2.0/';
const MODELS = [
  ['yolox_m.onnx', 101, 'https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_m.onnx', '21ff6cfdeb53b013bac2249599e55f00bff3cfdfdab37ed7a4620818c1d15b3f'],
  ['sam_image.onnx', 28, SAM + 'mobile_sam.encoder.onnx', '2961df55d9092ef6a804796b02a744923797772893fa3de2ad5d9fa26685fd21'],
  ['sam_contour.onnx', 17, SAM + 'sam_vit_h_4b8939.decoder.onnx', '22cf85e35d14182f4b4712364264c06b22edbef63f065189586f080ef4e2f325'],
];
const sum = (b) => createHash('sha256').update(b).digest('hex');
mkdirSync('public/models', { recursive: true });
for (const [name, size, url, sha] of MODELS) {
  const file = 'public/models/' + name; if (existsSync(file) && sum(readFileSync(file)) === sha) { console.log(`${name} : déjà présent.`); continue; }
  console.log(`${name} : téléchargement (${size} Mo)…`);
  const r = await fetch(url); if (!r.ok) throw new Error(`Téléchargement refusé (${r.status})`);
  const b = Buffer.from(await r.arrayBuffer()); if (sum(b) !== sha) throw new Error("Le fichier reçu n'est pas celui attendu : rien n'a été enregistré.");
  writeFileSync(file + '.tmp', b); renameSync(file + '.tmp', file);
}
/* Vidéo d'exemple : Mixkit 4385, licence gratuite Mixkit, https://mixkit.co/free-stock-video/customers-in-a-minimalist-style-restaurant-4385/ */
const DEMO = 'public/models/exemple.mp4';
if (!existsSync(DEMO)) try {
  const r = await fetch('https://assets.mixkit.co/videos/4385/4385-720.mp4'); if (!r.ok) throw new Error(String(r.status));
  writeFileSync(DEMO + '.tmp', Buffer.from(await r.arrayBuffer())); renameSync(DEMO + '.tmp', DEMO); console.log("Vidéo d'exemple prête.");
} catch (e) { console.log(`Vidéo d'exemple non téléchargée (${e.message}). Vous pourrez choisir une des vôtres.`); }
