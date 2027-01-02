# TableVive

Application de salle pour restaurant : plus personne n'est oublié à table.

- **Salle** : vue 3D animée, vue de la caméra, plan vu de dessus. Vert : libre. Rouge : occupée. Orange : à débarrasser.
- **Mon restaurant** : éditeur 3D. On place tables, murs, bar, plantes, entrée et caméra, puis on ouvre le service. L'éditeur signale les tables inaccessibles, trop serrées ou hors du champ de la caméra.
- **Serveur** : ce qui est urgent d'abord, « Je m'en occupe », « C'est fait ». Annonces vocales au choix, appareil par appareil.
- **Client** : un QR code par table pour appeler, demander l'eau, le pain ou l'addition (carte ou espèces, partagée ou non). Il donne son avis avant de partir : s'il est déçu, l'équipe est prévenue tout de suite.
- **Accueil** : file d'attente, temps estimé, table gardée 10 minutes. Le client s'inscrit seul par QR code et suit sa place en direct, ou reçoit un SMS. Les réservations passent en tête de file 20 minutes avant l'heure.
- **Patron** : ventes comparées aux heures travaillées, attente moyenne, retards, avis, tables les plus oubliées, film du service.

## Démarrer

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent (version LTS conseillée) et [Git](https://git-scm.com).

```bash
git clone https://github.com/wael-ben-salem/tablevive.git
cd tablevive
npm install
npm run dev
```

Sous Windows, tapez ces commandes dans PowerShell. Si PowerShell refuse de lancer `npm`, utilisez `npm.cmd` à la place.

Ouvrez l'adresse affichée, puis entrez le code de l'équipe affiché au même endroit. `npm run dev` lance une démonstration avec des clients simulés.

Pour un vrai service, sans simulation :

```bash
cp .env.example .env   # choisissez STAFF_PIN et CAMERA_TOKEN
npm run build
npm start
```

Les téléphones du même Wi-Fi ouvrent l'adresse réseau affichée. Si rien ne s'ouvre, autorisez Node.js sur les réseaux privés dans le pare-feu de l'ordinateur. Le service est enregistré dans `data/`.

| Commande | Rôle |
| --- | --- |
| `npm test` | tests des règles du service |
| `npm run typecheck` | vérification TypeScript |
| `npm run camera:model` | télécharge le modèle de détection |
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
src/camera/    page de la caméra : détection, installation, lectures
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

La page « Caméra de salle » trouve les tables, compte les clients et envoie le résultat à TableVive. Une table libérée puis nettoyée est alors proposée au premier groupe de la file qui y tient.

```bash
npm run camera:model   # une seule fois : télécharge le modèle de détection (101 Mo)
npm run build
npm start
```

1. Sur l'ordinateur du serveur, ouvrez `http://localhost:8787/camera.html` et entrez le jeton affiché au démarrage.
2. Ouvrez la caméra, fixée en hauteur face aux tables. Les tables trouvées apparaissent en « Zone 1 », « Zone 2 »…
3. Indiquez le numéro de chaque table, comparez les places avec votre plan, puis confirmez. Laissez une table voisine sur « Ne pas suivre » plutôt que de la retirer, sinon ses clients peuvent être comptés à côté. C'est à refaire seulement si la caméra ou les tables bougent.

Une vidéo peut servir d'essai : rien n'est envoyé tant que « Envoyer à TableVive » n'est pas coché.

- Une lecture part toutes les 5 secondes. Il en faut 3 identiques de suite pour installer des clients, 6 pour constater un départ ou une table propre.
- Sous 0,6 de confiance, la table passe « à vérifier ». Une table cachée par un passant n'est pas envoyée.
- La caméra ne valide jamais le passage d'un serveur : elle peut le confondre avec un client. Seul le bouton « C'est fait » arrête l'alerte.
- Les places viennent toujours du plan. L'estimation de la caméra sert seulement à repérer une erreur.
- Les images restent dans l'onglet et les têtes détectées y sont floutées. TableVive ne reçoit que des nombres.

Limites constatées : les petites tables au fond de la salle sont souvent manquées, un serveur qui reste plus de 15 secondes près d'une table libre peut être pris pour un client, et une table redressée avec des verres reste « à débarrasser » jusqu'au bouton.

Un autre programme de détection peut envoyer ses propres lectures :

```bash
curl -X POST http://localhost:8787/api/detections \
  -H "Authorization: Bearer $CAMERA_TOKEN" \
  -d '{"tables":[{"id":4,"guests":2,"plates":0,"confidence":0.9}]}'
```

Le modèle est [YOLOX-m](https://github.com/Megvii-BaseDetection/YOLOX) (Megvii, licence Apache 2.0). Il n'est pas dans le dépôt.

## Ce qui n'existe pas encore

- Les SMS ont été essayés avec un faux service, pas encore avec un vrai compte Brevo.
- L'application pour montre : c'est un aperçu.
- La caméra a été essayée avec des vidéos, pas encore dans un vrai restaurant. Les caméras réseau (RTSP) ne sont pas lues : il faut une caméra branchée à l'ordinateur.
- Des comptes par serveur : toute l'équipe partage un code.
- Un accès depuis Internet : il faudra un hébergement avec HTTPS.
