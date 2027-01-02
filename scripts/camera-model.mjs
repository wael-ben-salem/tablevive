/* Télécharge le modèle de détection YOLOX-m (Megvii, licence Apache 2.0, 101 Mo) dans public/models. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
const URL_ = 'https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_m.onnx', SHA = '21ff6cfdeb53b013bac2249599e55f00bff3cfdfdab37ed7a4620818c1d15b3f', FILE = 'public/models/yolox_m.onnx';
const sum = (b) => createHash('sha256').update(b).digest('hex');
if (existsSync(FILE) && sum(readFileSync(FILE)) === SHA) console.log('Modèle déjà présent.');
else {
  console.log('Téléchargement du modèle (101 Mo)…');
  const r = await fetch(URL_); if (!r.ok) throw new Error(`Téléchargement refusé (${r.status})`);
  const b = Buffer.from(await r.arrayBuffer()); if (sum(b) !== SHA) throw new Error("Le fichier reçu n'est pas celui attendu : rien n'a été enregistré.");
  mkdirSync('public/models', { recursive: true }); writeFileSync(FILE + '.tmp', b); renameSync(FILE + '.tmp', FILE); console.log('Modèle prêt : ' + FILE);
}
/* Vidéo d'exemple : Mixkit 4385, licence gratuite Mixkit, https://mixkit.co/free-stock-video/customers-in-a-minimalist-style-restaurant-4385/ */
const DEMO = 'public/models/exemple.mp4';
if (!existsSync(DEMO)) try {
  const r = await fetch('https://assets.mixkit.co/videos/4385/4385-720.mp4'); if (!r.ok) throw new Error(String(r.status));
  writeFileSync(DEMO + '.tmp', Buffer.from(await r.arrayBuffer())); renameSync(DEMO + '.tmp', DEMO); console.log("Vidéo d'exemple prête.");
} catch (e) { console.log(`Vidéo d'exemple non téléchargée (${e.message}). Vous pourrez choisir une des vôtres.`); }
