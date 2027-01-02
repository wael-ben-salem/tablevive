# TableVive

Application de salle pour restaurant : plus personne n'est oublié à table.

- **Salle** : vue 3D animée, vue de la caméra, plan vu de dessus. Vert : libre. Rouge : occupée. Orange : à débarrasser.
- **Mon restaurant** : éditeur 3D. On place tables, murs, bar, plantes, entrée et caméra, puis on ouvre le service. L'éditeur signale les tables inaccessibles, trop serrées ou hors du champ de la caméra.
- **Serveur** : ce qui est urgent d'abord, « Je m'en occupe », « C'est fait ». Annonces vocales au choix, appareil par appareil.
- **Client** : un QR code par table pour appeler, demander l'eau, le pain ou l'addition (carte ou espèces, partagée ou non). Il donne son avis avant de partir : s'il est déçu, l'équipe est prévenue tout de suite.
- **Accueil** : file d'attente, temps estimé, table gardée 10 minutes. Le client s'inscrit seul par QR code et suit sa place en direct, ou reçoit un SMS. Les réservations passent en tête de file 20 minutes avant l'heure.
- **Patron** : ventes comparées aux heures travaillées, attente moyenne, retards, avis, tables les plus oubliées, film du service.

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
  phone.ts       numéros de mobile et alphabet des SMS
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

## Envoyer de vrais SMS

1. Créez un compte sur [Brevo](https://www.brevo.com), achetez des crédits SMS et créez une clé API.
2. Dans `.env`, remplissez `BREVO_API_KEY` et `SMS_SENDER`, puis relancez `npm start`.
3. À l'accueil, un champ « Mobile » apparaît. Le client reçoit un seul SMS, quand sa table est prête.

`SMS_TEST=1` écrit les SMS dans la console sans rien envoyer. `SMS_MAX_PER_DAY` limite la dépense. La clé ne doit jamais être mise sur GitHub : `.env` est ignoré par git.

Le numéro reste dans la mémoire du serveur et il est effacé après l'envoi. Il n'est ni enregistré ni affiché. Si l'envoi échoue, l'équipe est prévenue pour appeler le groupe de vive voix.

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

- Les SMS ont été essayés avec un faux service, pas encore avec un vrai compte Brevo.
- L'application pour montre : c'est un aperçu.
- La lecture d'une vraie caméra : l'entrée est prête, le programme de détection est à brancher.
- Des comptes par serveur : toute l'équipe partage un code.
- Un accès depuis Internet : il faudra un hébergement avec HTTPS.
