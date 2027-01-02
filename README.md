# TableVive

Application de salle pour restaurant : plus personne n'est oublié à table.

- **Salle** : vue 3D animée, vue de la caméra, plan vu de dessus. Vert : libre. Rouge : occupée. Orange : à débarrasser.
- **Mon restaurant** : éditeur 3D. On place tables, murs, bar, plantes, entrée et caméra, puis on ouvre le service. L'éditeur signale les tables inaccessibles, trop serrées ou hors du champ de la caméra.
- **Serveur** : ce qui est urgent d'abord, « Je m'en occupe », « C'est fait ». Annonces vocales au choix, appareil par appareil.
- **Cuisine** : les commandes arrivent à l'écran, de la plus ancienne à la plus récente, pour la cuisine, le bar ou les deux. « Prêt » prévient les serveurs.
- **Carte** : plats, prix, allergènes, plats épuisés. Les téléphones des clients suivent aussitôt.
- **Client** : un QR code par table pour voir la carte, commander, appeler, demander l'eau, le pain ou l'addition (carte ou espèces, partagée ou non). Il donne son avis avant de partir : s'il est déçu, l'équipe est prévenue tout de suite.
- **Accueil** : file d'attente, temps estimé, table gardée 10 minutes. Le client s'inscrit seul par QR code et suit sa place en direct, ou reçoit un SMS. Les réservations passent en tête de file 20 minutes avant l'heure.
- **Patron** : ventes comparées aux heures travaillées, attente moyenne, retards, avis, tables les plus oubliées, film du service. Un assistant répond aux questions à partir des chiffres, et une prévision conseille le nombre de serveurs.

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
| `npm run camera:model` | télécharge les modèles et la vidéo d'exemple |
| `npm run build:page` | démonstration en un seul fichier HTML, sans serveur |

## Organisation

```
src/domain/    règles du service, sans React ni réseau
  engine.ts      tables, alertes, file, lectures de la caméra, simulation
  estimate.ts    table qui se libère en premier, attente, tâches
  layout.ts      plan du restaurant et modèles
  paths.ts       circulation entre les tables
  fusion.ts      plusieurs caméras réunies sur un seul plan
  checks.ts      vérifications du plan et champ de la caméra
  journal.ts     historique du service, jour par jour
  forecast.ts    prévision d'affluence et serveurs à prévoir
  assistant.ts   questions du patron et réponses tirées de l'historique
  phone.ts       numéros de mobile et alphabet des SMS
  menu.ts        carte, prix et allergènes
  orders.ts      commandes : table, cuisine, service
  access.ts      ce qu'un client a le droit de voir et de faire
src/store/     état partagé de l'application et de l'éditeur
src/services/  sauvegarde, son, base de claude.ai
src/scene/     3D : meubles, personnages, service animé, éditeur
src/pages/     un fichier par écran
src/camera/    caméra et vidéo : détection, suivi des personnes, service d'essai
src/ui/        éléments communs
server/        serveur Node : fait foi pour tous les appareils
tests/         tests
```

Le navigateur et le serveur utilisent le même moteur (`src/domain/engine.ts`). Sans serveur, l'application tourne seule dans le navigateur.

## Commander par QR code

1. Dans « Carte », ajoutez vos plats, puis cochez « Prendre les commandes par QR code ». La carte d'un vrai service est vide au départ ; celle de la démonstration est un exemple.
2. Ouvrez « Cuisine » sur un écran ou une tablette, et touchez-le une fois pour autoriser le son.
3. Installez les clients sur leur table dans « Salle ». Ils scannent, choisissent et envoient. Une table libre voit la carte mais ne peut pas commander.
4. La cuisine touche « Prêt », le serveur voit « À servir », puis touche « Servi ». Le client suit tout sur son téléphone.

- Le client peut annuler tant que la préparation n'a pas commencé. Après une coupure du réseau, renvoyer la commande ne la compte pas deux fois.
- Si un plat est épuisé ou change de prix pendant le choix, la commande ne part pas sans nouvelle vérification.
- Les commandes terminées et leurs précisions sont effacées 10 minutes après le départ du groupe.
- Il n'y a ni paiement ni caisse : le total affiché ne remplace pas l'addition.

En France, [les restaurants](https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/restaurants-droits-et-obligations-des-professionnels) doivent afficher des prix service compris et l'origine des viandes, et un QR code seul ne suffit pas : gardez une carte papier. Les [14 allergènes](https://www.ghr.fr/reglementation-fiscalite/les-obligations-dans-les-restaurants/les-allergenes-l-information-obligatoire) doivent être indiqués par écrit pour chaque plat : TableVive cache aux clients tout plat dont les allergènes ne sont pas renseignés. L'exactitude de la carte reste de la responsabilité du restaurant.

## Envoyer de vrais SMS

### Gratuit : avec un téléphone Android

L'application libre [SMS Gateway for Android](https://github.com/capcom6/android-sms-gateway) (licence Apache 2.0) envoie les SMS avec la carte SIM du téléphone. TableVive ne paie rien : c'est votre forfait mobile qui compte les SMS. Il faut Android 6 ou plus récent ; cela ne marche pas avec un iPhone.

1. Sur le téléphone, téléchargez le fichier `.apk` de la [dernière version](https://github.com/capcom6/android-sms-gateway/releases/latest) et installez-le. Autorisez l'envoi de SMS. Si l'autorisation est grisée (Android 15), ouvrez la fiche de l'application dans les réglages, touchez « Plus », puis « Autoriser les paramètres restreints ».
2. Connectez le téléphone au même Wi-Fi que l'ordinateur. Dans l'application, activez « Local Server », pas « Cloud Server », puis touchez « Start Service ».
3. Copiez `.env.example` en `.env` si ce n'est pas déjà fait, et recopiez ce que l'application affiche :

```
SMS_PHONE_URL=http://192.168.1.20:8080
SMS_PHONE_USER=sms
SMS_PHONE_PASSWORD=le-mot-de-passe-affiche
```

4. Vérifiez avec votre propre numéro : `npm run sms:test -- 0612345678`. Un numéro étranger s'écrit avec l'indicatif, comme `+216…`.
5. Relancez `npm start` ou `npm run dev`. À l'accueil, un champ « Mobile » apparaît.

Limites à connaître :

- « Illimité » ne l'est pas toujours. Par exemple, [les tarifs SFR d'octobre 2024](https://static.s-sfr.fr/media/tarifs/TF_221024/bt_mobile_221024_2.pdf) indiquent 200 destinataires différents par mois sur plusieurs forfaits. Lisez les conditions du vôtre, aussi pour l'usage professionnel : au-delà, l'opérateur peut facturer ou bloquer. C'est parfait pour tester ; pour un restaurant très fréquenté, préférez Brevo ou la file par QR code, gratuite et sans SMS.
- Le client voit le numéro du téléphone et peut y répondre. Évitez votre numéro personnel.
- Le téléphone doit rester allumé, chargé et sur le même Wi-Fi. Si son adresse change, corrigez `SMS_PHONE_URL`.
- L'application garde l'historique des messages, avec les numéros, sur le téléphone. Videz-le régulièrement.
- Le Wi-Fi des clients doit être séparé : le mot de passe circule sans chiffrement entre l'ordinateur et le téléphone.

### Payant : avec Brevo

Créez un compte sur [Brevo](https://www.brevo.com), achetez des crédits SMS, créez une clé API, puis remplissez `BREVO_API_KEY` et `SMS_SENDER` dans `.env`. Si les deux solutions sont remplies, le téléphone est utilisé.

### Dans les deux cas

Le client reçoit un seul SMS, quand sa table est prête. Si l'envoi échoue, l'équipe est prévenue pour appeler le groupe de vive voix. `SMS_TEST=1` écrit les SMS dans la console sans rien envoyer, et `SMS_MAX_PER_DAY` limite le nombre d'envois.

Dans TableVive, le numéro reste en mémoire et il est effacé après l'envoi. Il n'est ni enregistré ni affiché. Ne mettez jamais le mot de passe ou la clé sur GitHub : `.env` est ignoré par git.

## Assistant du patron et prévision

L'onglet « Patron » répond à des questions comme « Pourquoi samedi était lent ? », « Combien de serveurs samedi prochain ? » ou « Quelles tables attendent le plus ? ». C'est gratuit : les calculs se font dans l'application et rien n'est envoyé.

- **Historique** : chaque journée est résumée en totaux, par heure et par table, et gardée 120 jours dans `data/`. Un service qui finit après minuit compte pour la veille, jusqu'à 5 h. Aucun nom n'y figure. La démonstration montre six semaines simulées, toujours signalées comme telles.
- **Réponses** : une journée est comparée aux mêmes jours de la semaine. L'assistant cite les écarts, pas des preuves, et dit ce qui lui manque. Il ne comprend que les questions sur le restaurant, par mots-clés.
- **Prévision** : moyenne des mêmes jours sur 8 semaines, avec une marge, à partir de 3 journées mesurées. Les réservations comptent comme un minimum. Ni la météo ni les événements ne sont pris en compte ; les jours fériés sont signalés.
- **Serveurs à prévoir** : clients présents en même temps, divisés par votre repère (20 au départ, à régler).
- **À compléter** : dans « Compléter mes journées », notez le nombre de serveurs en salle et écartez les jours inhabituels.
- **Pas de classement des serveurs** : rien n'est mesuré par personne.

### En option : une IA externe, payante

Pour des questions plus libres, mettez une clé créée sur [platform.claude.com](https://platform.claude.com) dans `ANTHROPIC_API_KEY`. Un bouton « Demander aussi à l'IA externe » apparaît alors. Rien ne part sans ce bouton. Chaque question envoie à Anthropic, hors de France, les totaux des 28 derniers jours, sans nom ni numéro.

| `AI_MODEL` | Coût estimé par question | 10 questions par jour pendant un mois |
| --- | --- | --- |
| `claude-opus-5-6` | environ 0,05 $ | environ 15 $ |
| `claude-haiku-5-5` | environ 0,001 $ | moins de 1 $ |

Estimation aux tarifs de décembre 2026, pour environ 9 000 jetons lus et 600 écrits. Le serveur affiche les jetons réels après chaque question. `AI_MAX_PER_DAY` limite le nombre de questions.

## Essayer avec une vraie vidéo

L'onglet « Vidéo réelle » analyse une vidéo de restaurant et dessine par-dessus les tables, les chaises, les clients, les serveurs et l'état de chaque table.

```bash
npm run camera:model   # une seule fois : modèles (146 Mo) et vidéo d'exemple
npm run dev
```

Ouvrez « Vidéo réelle », puis « Vidéo d'exemple », ou déposez la vôtre (MP4 de préférence). Les tables sont numérotées toutes seules. Ajoutez celles qui manquent, retirez les erreurs.

La vidéo mène un service d'essai avec les vraies règles de TableVive : chrono, alertes, file d'attente et SMS. Cet essai ne change rien à votre service.

- **Serveurs** : « serveur ? » est une estimation (debout près de clients assis). Touchez un serveur et confirmez : la couleur de sa tenue sert à reconnaître ses collègues, et leur passage arrête l'alerte. Aucun visage n'est reconnu.
- **SMS** : si les SMS sont activés sur le serveur, entrez votre propre numéro dans la file de l'essai. Un vrai SMS part quand une table se libère. Il compte dans la limite par jour.
- **Plan de la salle** : chaque table est colorée selon sa vraie forme, et le plan vu de dessus se dessine à côté avec les chiffres en direct. Les distances sont approximatives, et la forme ou les places se corrigent en touchant une table. « Garder comme plan du restaurant » ouvre ce plan dans l'éditeur : il ne remplace le vôtre que si vous l'appliquez.
- **Objet oublié** : un sac, un parapluie, un ordinateur ou un téléphone resté près d'une table que ses clients viennent de quitter déclenche une alerte, et la table n'est pas proposée au groupe suivant. « Mis de côté » arrête l'alerte. Un objet contre un client voisin, ou déjà là avant le service, ne compte pas.
- **Bilan** : arrivée, durée à table, attente avant le premier passage et nombre de passages, table par table, avec un fichier pour Excel. Une correction (serveur, zone) refait le bilan depuis le début. Les mesures sont par table, jamais par serveur : la CNIL rappelle que des salariés ne doivent pas être [sous surveillance permanente](https://www.cnil.fr/fr/la-videosurveillance-au-travail).
- **Zones** : choisissez une table, puis « Tracer sa zone » pour entourer la table et ses chaises point par point. Vos corrections sont retrouvées quand vous rouvrez la même vidéo.
- **Jumeau 3D** : une salle 3D construite à partir de la vidéo, qui suit son service. Les distances sont approximatives.
- **Enregistrer un extrait** : un fichier vidéo avec les cadres et les visages floutés.
- **Vitesse** : l'analyse utilise la carte graphique si elle donne le même résultat que le processeur, plus vite. Sinon, la première lecture est ralentie, puis la vidéo repasse à sa vitesse.
- **Vidéo en accéléré (time-lapse)** : choisissez « Ralenti 6 fois ».

La vidéo d'exemple vient de [Mixkit](https://mixkit.co/free-stock-video/customers-in-a-minimalist-style-restaurant-4385/) (licence gratuite Mixkit). Elle n'est pas dans le dépôt.

## Brancher la caméra

La page « Caméra de salle » trouve les tables, compte les clients et envoie le résultat à TableVive. Une table libérée puis nettoyée est alors proposée au premier groupe de la file qui y tient.

```bash
npm run camera:model   # une seule fois : télécharge les modèles (146 Mo)
npm run build
npm start
```

1. Sur l'ordinateur du serveur, ouvrez `http://localhost:8787/camera.html` et entrez le jeton affiché au démarrage.
2. Ouvrez la caméra, fixée en hauteur face aux tables. Les tables trouvées apparaissent en « Zone 1 », « Zone 2 »…
3. Indiquez le numéro de chaque table, comparez les places avec votre plan, puis confirmez. Laissez une table voisine sur « Ne pas suivre » plutôt que de la retirer, sinon ses clients peuvent être comptés à côté. C'est à refaire seulement si la caméra ou les tables bougent.

Une vidéo peut servir d'essai : rien n'est envoyé tant que « Envoyer à TableVive » n'est pas coché.

**Plusieurs caméras.** « Ajouter une caméra » ouvre une nouvelle fenêtre : choisissez-y l'autre caméra, donnez-lui un nom et indiquez ses tables. Toutes alimentent le même plan. Une table vue par deux caméras n'est comptée qu'une fois, avec celle qui voit le plus de clients. Si une caméra se tait pendant 45 secondes, l'équipe est prévenue avec la liste de ses tables. Gardez les fenêtres visibles côte à côte, et prévoyez un ordinateur solide : chaque caméra lance sa propre analyse.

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

`camera` est facultatif : `{"id":"bar","name":"Bar"}` distingue plusieurs caméras.

`left` est facultatif : la liste des objets vus près de la table, parmi « sac », « parapluie », « ordinateur » et « téléphone ».

Le modèle est [YOLOX-m](https://github.com/Megvii-BaseDetection/YOLOX) (Megvii, licence Apache 2.0). Le contour des tables vient de [MobileSAM](https://github.com/ChaoningZhang/MobileSAM) (licence Apache 2.0), converti par [X-AnyLabeling](https://github.com/CVHub520/X-AnyLabeling). Ces modèles ne sont pas dans le dépôt.

## Ce qui n'existe pas encore

- L'assistant et la prévision ont été essayés avec des journées simulées, pas encore avec un vrai restaurant. L'IA externe a été essayée avec un faux serveur, sans vraie clé.
- Les SMS ont été essayés avec un faux téléphone et un faux Brevo, pas encore en vrai.
- L'application pour montre : c'est un aperçu.
- La caméra a été essayée avec des vidéos, pas encore dans un vrai restaurant. Les caméras réseau (RTSP) ne sont pas lues : il faut une caméra branchée à l'ordinateur.
- Des comptes par serveur : toute l'équipe partage un code.
- Un accès depuis Internet : il faudra un hébergement avec HTTPS.
