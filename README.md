# TableVive

Application de salle pour restaurant : plus personne n'est oublié à table.

- **Salle** : vue 3D animée, vue de la caméra, plan vu de dessus. Vert : libre. Rouge : occupée. Orange : à débarrasser.
- **Mon restaurant** : éditeur 3D. On place tables, murs, bar, plantes, entrée et caméra, puis on ouvre le service. L'éditeur signale les tables inaccessibles, trop serrées ou hors du champ de la caméra.
- **Serveur** : ce qui est urgent d'abord, « Je m'en occupe », « C'est fait ».
- **Client** : un QR code par table pour appeler, demander l'eau, le pain ou l'addition (carte ou espèces, partagée ou non).
- **Accueil** : file d'attente, temps estimé, table gardée 10 minutes.
- **Patron** : ventes comparées aux heures travaillées, attente moyenne, retards.

## Démarrer

Il faut Node.js 20 ou plus récent.

```bash
npm install
npm run dev
```

Ouvrez l'adresse affichée, puis entrez le code de l'équipe affiché au même endroit. `npm run dev` lance une démonstration avec des clients simulés.

Pour un vrai service, sans simulation :

```bash
cp .env.example .env   # choisissez STAFF_PIN et CAMERA_TOKEN
npm run build
npm start
```

Les téléphones du même Wi-Fi ouvrent l'adresse réseau affichée. Le service est enregistré dans `data/`.

| Commande | Rôle |
| --- | --- |
| `npm test` | tests des règles du service |
| `npm run typecheck` | vérification TypeScript |
| `npm run build:page` | démonstration en un seul fichier HTML, sans serveur |

## Organisation

```
src/domain/    règles du service, sans React ni réseau
  engine.ts      tables, alertes, file, lectures de la caméra, simulation
  estimate.ts    table qui se libère en premier, attente, tâches
  layout.ts      plan du restaurant et modèles
  paths.ts       circulation entre les tables
  checks.ts      vérifications du plan et champ de la caméra
  access.ts      ce qu'un client a le droit de voir et de faire
src/store/     état partagé de l'application et de l'éditeur
src/services/  sauvegarde, son, base de claude.ai
src/scene/     3D : meubles, personnages, service animé, éditeur
src/pages/     un fichier par écran
src/ui/        éléments communs
server/        serveur Node : fait foi pour tous les appareils
tests/         tests
```

Le navigateur et le serveur utilisent le même moteur (`src/domain/engine.ts`). Sans serveur, l'application tourne seule dans le navigateur.

## Brancher la caméra

Le programme de détection envoie une lecture à intervalles réguliers :

```bash
curl -X POST http://localhost:8787/api/detections \
  -H "Authorization: Bearer $CAMERA_TOKEN" \
  -d '{"tables":[{"id":4,"guests":2,"plates":0,"confidence":0.9}]}'
```

- Il faut 3 lectures identiques de suite pour installer des clients, 6 pour constater un départ ou une table propre.
- Sous 0,6 de confiance, la table passe « à vérifier ».
- La caméra ne valide jamais le passage d'un serveur : elle peut le confondre avec un client. Seul le bouton « C'est fait » arrête l'alerte.
- Aucune image n'est reçue ni enregistrée par l'application.

## Ce qui n'existe pas encore

- L'envoi de vrais SMS : le message est seulement affiché.
- L'application pour montre : c'est un aperçu.
- La lecture d'une vraie caméra : l'entrée est prête, le programme de détection est à brancher.
- Des comptes par serveur : toute l'équipe partage un code.
- Un accès depuis Internet : il faudra un hébergement avec HTTPS.
