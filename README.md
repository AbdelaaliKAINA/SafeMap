# SafeMap — Carte collaborative de signalements

SafeMap est un site Web qui permet de signaler sur une carte les problèmes de son quartier : un trottoir glacé, un lampadaire éteint, un nid-de-poule… Chaque signalement apparaît sous la forme d'une épingle colorée selon sa catégorie, il est enregistré dans une base de données partagée et il s'affiche en direct chez toutes les personnes qui consultent la carte.

Projet libre du cours **8WEB101 — Conception et programmation de sites Web** (UQAC, automne 2026).
Équipe : Abdelaali Kaina, Gilbrin Matheis, Gibert Kilyan.

Technologie explorée : **[Leaflet.js](https://leafletjs.com)**, avec les tuiles **[OpenStreetMap](https://www.openstreetmap.org)**. Base de données : **[Supabase](https://supabase.com)**.

## Fonctionnalités

| Fonction | Détails | Notions Leaflet / Web |
|---|---|---|
| Carte | Centrée sur l'UQAC, déplacement et zoom | `L.map`, `L.tileLayer` |
| Choix de l'emplacement | Clic sur la carte, épingle verte « + » déplaçable, bulle d'aide ; possible seulement une fois la position activée, et à 20 km au maximum de celle-ci | `carte.on("click")`, `L.divIcon`, `draggable`, `dragend`, `zIndexOffset`, `carte.distance()` |
| « Ma position » | Géolocalisation, cercle de précision, gestion du refus et du retrait de l'autorisation | `carte.locate()`, `locationfound`, `locationerror`, `L.circle`, `navigator.permissions` |
| Formulaire de signalement | Le bouton « Faire un signalement » de la bulle du point ouvre une fenêtre : catégorie, description (5 à 500 caractères), validation, erreurs affichées dans la fenêtre | `<dialog>`, `showModal()`, `<form>`, `preventDefault()`, `bindPopup`, `textContent` |
| Marqueurs colorés | Une épingle de couleur et un symbole par catégorie | `L.divIcon`, `iconAnchor`, `popupAnchor` |
| Filtres et compteurs | Afficher ou masquer une catégorie, « Tout afficher », compteur à côté du titre de la liste (« 3 signalements », ou « 2 sur 3 signalements » quand des catégories sont masquées) | un `L.layerGroup` par catégorie, `addTo` / `removeLayer` |
| Sauvegarde partagée | Signalements enregistrés dans Supabase et rechargés à l'ouverture du site | `supabase-js` : `insert`, `select`, `order` |
| Temps réel | Un signalement publié par une autre personne apparaît sans recharger la page | Supabase Realtime : `channel`, `postgres_changes` |
| Temps écoulé | Chaque fenêtre de signalement indique depuis combien de temps il a été publié, en 2D et en 3D ; l'affichage se rafraîchit chaque minute | `formaterTempsPublication`, `Intl.RelativeTimeFormat` |
| Regroupement des marqueurs | Les signalements proches forment une bulle de la couleur de leur catégorie, avec leur nombre ; un clic sur la bulle zoome dessus | Plugin [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) : `L.markerClusterGroup`, `iconCreateFunction`, `zoomToShowLayer` |
| Liste des signalements | Colonne « Signalements récents » : les signalements affichés, du plus récent au plus ancien, avec leur temps relatif ; un clic centre la carte et ouvre la fenêtre | DOM (`createElement`, `replaceChildren`), `<button>` accessible au clavier, `setView`, `zoomToShowLayer` |
| Interface « tableau de bord » | Barre du haut et menu de gauche, qu'on peut replier à ses seules icônes pour agrandir la carte (choix gardé après un rechargement) et dont l'entrée en vert suit le clic ; bouton « Faire un signalement » qui guide pas à pas ; recherche (loupe) qui filtre la liste et la carte, sans tenir compte des accents ; menu rond (administration et code source) ; fenêtre « À propos du projet » | `<nav>`, `<dialog>` et `showModal()`, CSS `:has()` pour la barre « Plan \| Satellite \| 3D », `L.DomEvent.disableClickPropagation`, `transition`, `localStorage`, `ResizeObserver` + `invalidateSize()`, `aria-current`, évènement `close` des `<dialog>` |
| Carte de chaleur | Case « Carte de chaleur » dans la boîte du fond de carte : là où les signalements se concentrent, la carte passe du jaune au rouge foncé ; elle suit les filtres, et sa légende s'affiche sous les boutons de zoom | Plugin [Leaflet.heat](https://github.com/Leaflet/Leaflet.heat) : `L.heatLayer`, `setLatLngs` ; couche superposée de `L.control.layers`, `overlayadd` / `overlayremove`, contrôle fait maison `L.control` + `onAdd` |
| Statistiques | Entrée « Statistiques » du menu de gauche : fenêtre avec le total, les 7 et 30 derniers jours, la répartition par catégorie et un graphique des 8 dernières semaines ; les chiffres suivent le temps réel | `<dialog>`, `<dl>`, `filter`, `Intl.DateTimeFormat`, barres et colonnes en HTML/CSS (`style.width`, `style.height`) |
| Panel admin | Entrée « Administration » du menu rond (en haut à droite) : connexion par un mot de passe vérifié par Supabase, puis liste de tous les signalements avec un bouton « Supprimer » ; un signalement supprimé disparaît en direct chez tout le monde, en 2D et en 3D | `<dialog>`, `type="password"`, fonctions SQL `security definer` appelées avec `supabase.rpc()`, `window.confirm`, Realtime `DELETE` |
| Échelle de distance | Barre en bas à gauche qui indique la distance réelle (« 200 m », « 1 km ») et s'ajuste au zoom | `L.control.scale` (`metric`, `imperial`, `maxWidth`) |
| Choix du fond de carte | Boîte en haut à droite pour passer du plan à la vue satellite, avec le lien vers la vue 3D | `L.control.layers`, couches de base `L.tileLayer` (OpenStreetMap, Esri World Imagery), `maxNativeZoom`, `getContainer()` |
| Vue 3D | Lien « Vue 3D » sous le choix du fond de carte : les signalements sur une carte inclinée, avec les bâtiments en volume, le choix plan ou satellite et le temps réel | [MapLibre GL JS](https://maplibre.org) (WebGL), tuiles vectorielles [OpenFreeMap](https://openfreemap.org), `fill-extrusion`, `pitch` / `bearing` |
| Validation et erreurs | Données invalides ignorées, mode local de secours, formulaire conservé si l'envoi échoue | `try` / `catch` / `finally`, `async` / `await` |
| Adaptation et accessibilité | Ordinateur et téléphone, navigation au clavier, messages lus par les lecteurs d'écran ; sur écran tactile, cibles de 44 px, champs en 16 px (pas de zoom iOS) et consignes de la vue 3D adaptées au doigt | `@media`, `@media (pointer: coarse)`, lien d'évitement, `aria-live` |

## Lancer le site

1. Ouvrir le dossier dans VS Code (ou VSCodium).
2. Avec l'extension **Live Preview** (Microsoft), ouvrir `index.html` puis cliquer sur l'icône d'aperçu.
3. Une connexion Internet est nécessaire (Leaflet, Supabase et les tuiles sont chargés en ligne).

> Ne pas ouvrir `index.html` directement (`file://`) : les tuiles OpenStreetMap peuvent être refusées, et la géolocalisation exige HTTPS ou `localhost`.

L'indicateur en haut à droite montre l'état de la connexion, avec un point de couleur (fonction `afficherMode()`) :

| Indicateur | Point | Signification |
|---|---|---|
| Synchronisé | vert | Les signalements sont chargés, enregistrés et reçus en temps réel |
| Mode local (secours) | orange | Supabase ne répond pas : la carte fonctionne, mais les signalements ne sont pas enregistrés |
| Mode local | gris | La bibliothèque Supabase n'a pas pu être chargée (pas d'Internet, bloqueur…) |

## Base de données (Supabase)

La base est déjà créée et le site y est connecté (`js/spclient.js`). Pour recréer la base dans un autre projet Supabase :

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Ouvrir **SQL Editor**, coller le contenu de `supabase.sql`, puis cliquer sur **Run**. Le script crée la table `signalements`, ses règles de sécurité, active le temps réel et ajoute les fonctions du panel admin (section 5).
   **Avant de cliquer sur Run**, remplacer `CHANGEZ-MOI` par le mot de passe admin dans la seule ligne `select 'CHANGEZ-MOI'::text;` de la fonction `prive.mot_de_passe_admin()`. Faire ce remplacement dans l'éditeur de Supabase uniquement, jamais dans le fichier du dépôt (voir [le panel admin](#comment-fonctionne-le-panel-admin)).
3. Dans **Project Settings > API**, copier la **Project URL** et la clé publique (**publishable** / **anon**).
4. Les coller dans `js/spclient.js`.

### Sécurité

- **RLS reste activée.** Avec la clé publique, il est seulement possible de *lire* et d'*ajouter* des signalements, jamais de modifier ou supprimer ceux des autres. La table n'a aucune politique `DELETE` : la seule façon de supprimer est la fonction `supprimer_signalement`, qui exige le mot de passe admin. La modération se fait depuis le panel admin du site ou le tableau de bord Supabase.
- **Le mot de passe admin n'est jamais dans le code du site.** Le dépôt est public : un mot de passe écrit dans le JavaScript serait lisible par tout le monde. Il est donc vérifié par Supabase, et le fichier `supabase.sql` ne contient que `CHANGEZ-MOI` (tant que cette valeur n'est pas remplacée, toute connexion est refusée).
- La clé présente dans `js/spclient.js` est la clé **publique** prévue pour le navigateur. Ne **jamais** y placer la clé secrète (`service_role`).
- Les contraintes `CHECK` de la table valident les données côté serveur, même si quelqu'un contourne le formulaire.
- Les données reçues de Supabase sont revérifiées par `estSignalementValide()` avant d'être affichées.
- Les textes saisis sont insérés avec `textContent` (jamais `innerHTML`) : impossible d'injecter du code dans la page.

## Comment fonctionne la limite de 20 km

Pour qu'un signalement vienne de quelqu'un qui se trouve réellement dans le quartier, on ne peut poser un point qu'**autour de sa propre position** :

- Tant que « Ma position » n'a pas été activée (ou si l'accès à la position est refusé), un clic sur la carte ne pose aucun marqueur : un message demande d'activer la position.
- Une fois la position trouvée, on peut poser un point à **20 km** au maximum (`DISTANCE_MAX` dans `app.js`). Cette limite n'est pas dessinée sur la carte, pour la garder dégagée : un clic plus loin est refusé avec un message qui donne la distance, et un marqueur déposé trop loin revient à son dernier emplacement valide.
- La distance est calculée par `carte.distance()` (en mètres, sur la sphère terrestre) dans la fonction `verifierEmplacement()`, appelée au clic, au déplacement du marqueur et une dernière fois à l'envoi du formulaire.
- Si la personne retire l'autorisation de localisation pendant la visite, l'API `navigator.permissions` le détecte : la position, son cercle de précision et l'emplacement choisi sont effacés.

## Comment fonctionne la fenêtre de signalement

Le formulaire n'est pas affiché en permanence dans la colonne : il apparaît seulement une fois le point posé.

1. Après « Ma position », un clic sur la carte pose le point. Sa bulle propose le bouton **Faire un signalement** (fonction `creerContenuEmplacement()`).
2. Ce bouton ouvre une fenêtre `<dialog>` avec `showModal()` : elle passe au premier plan, le reste de la page devient inactif, et Échap ou la croix la ferment. Le texte déjà saisi est conservé.
3. Les erreurs (catégorie manquante, description trop courte, envoi impossible) s'affichent dans la fenêtre elle-même : la notification habituelle serait cachée derrière.
4. Une fois le signalement publié, la fenêtre se ferme et la carte ouvre la bulle du nouveau signalement.

## Comment fonctionnent les filtres

Chaque catégorie a son propre groupe de couches Leaflet (`L.layerGroup`). Chaque signalement, ancien ou nouveau, est ajouté au groupe de sa catégorie. Décocher une catégorie retire tout son groupe de la carte avec `carte.removeLayer(groupe)` ; la recocher le remet avec `groupe.addTo(carte)`. Les marqueurs ne sont jamais supprimés ni recréés.

Le compteur à côté de « Signalements récents » donne toujours le nombre total de signalements (« 3 signalements »). Quand des catégories sont décochées, il indique aussi combien sont affichés (« 2 sur 3 signalements ») : on voit ainsi que des signalements sont masqués.

## Comment fonctionne le regroupement des marqueurs

Quand beaucoup de signalements sont proches, la carte devient illisible. Le plugin **Leaflet.markercluster** remplace alors les marqueurs proches par une bulle qui indique leur nombre. En zoomant, ou en cliquant sur la bulle, les marqueurs se séparent.

Chaque catégorie a son propre groupe `L.markerClusterGroup` (au lieu d'un simple `L.layerGroup`). Ce groupe s'utilise exactement comme un groupe de couches : les filtres l'ajoutent ou le retirent de la carte de la même façon, et les bulles gardent la couleur de leur catégorie. Si le plugin ne se charge pas, le site revient automatiquement à un `L.layerGroup` sans regroupement.

## Comment fonctionne le choix du fond de carte

Le site propose deux fonds de carte, chacun étant une couche de tuiles `L.tileLayer` : **Plan** (OpenStreetMap) et **Satellite** (images aériennes Esri World Imagery). Le contrôle `L.control.layers` les présente comme des *couches de base* : un seul est affiché à la fois, au moyen de boutons radio. Les épingles, les bulles et les filtres restent au-dessus, quel que soit le fond choisi.

Les images satellite n'existent que jusqu'au zoom 18 : l'option `maxNativeZoom: 18` indique à Leaflet d'agrandir ces images au zoom 19 au lieu d'afficher des cases vides. Sur téléphone, le contrôle reste replié en icône pour ne pas cacher la carte.

Le lien **Vue 3D** est placé dans cette même boîte, sous Plan et Satellite : tous les réglages d'affichage de la carte sont réunis au même endroit. Il est ajouté à la liste du contrôle, récupérée avec `getContainer()`. Leaflet ne vide que les sous-listes des fonds quand il les met à jour : le lien n'est donc jamais effacé.

## Comment fonctionne la carte de chaleur

Les épingles montrent chaque signalement, mais pas les endroits où les problèmes **s'accumulent**. La carte de chaleur répond à cette question : chaque signalement ajoute de la « chaleur » autour de son emplacement, et là où plusieurs signalements sont proches, cette chaleur s'additionne. La couleur passe alors du jaune (un signalement isolé) au rouge foncé (une zone qui en cumule).

- Elle est dessinée par le plugin **Leaflet.heat** (`L.heatLayer`) sur un `<canvas>`, sous les épingles. Les couleurs viennent de la constante `DEGRADE_CHALEUR` de `app.js`, qui sert aussi à dessiner la légende.
- C'est une *couche superposée* du contrôle `L.control.layers` : une case à cocher sous Plan et Satellite, que l'on peut combiner avec n'importe quel fond.
- Elle suit les filtres : `mettreAJourChaleur()` lui donne les emplacements des signalements visibles avec `setLatLngs()`, chaque fois que la liste et les compteurs sont mis à jour (chargement, filtre, nouveau signalement, temps réel).
- Sa légende (« Faible » → « Forte ») est un contrôle Leaflet fait maison (`L.control` et sa méthode `onAdd`). Elle apparaît et disparaît avec la case, grâce aux événements `overlayadd` et `overlayremove` de la carte.
- Réglages : `radius` et `blur` donnent la taille de la tache autour d'un signalement ; avec `max: 2`, deux signalements au même endroit suffisent pour le rouge foncé ; `maxZoom: 12` fait compter chaque signalement en entier dès que la ville entière est visible.
- **Piège rencontré :** le contrôle de couches grise la case d'une couche dès que le zoom dépasse son option `maxZoom`. Pour Leaflet.heat, cette option a un autre sens : la case aurait été grisée au zoom de départ. La carte de chaleur est donc placée dans un groupe `L.layerGroup`, sans `maxZoom`, et c'est ce groupe que la case affiche ou masque.

## Comment fonctionnent les statistiques

L'entrée **Statistiques** du menu de gauche ouvre une fenêtre `<dialog>`, comme le formulaire. Son contenu est recalculé par `afficherStatistiques()` à chaque ouverture, puis à chaque nouveau signalement tant qu'elle reste ouverte : un signalement reçu en temps réel la met donc à jour aussitôt.

- Les statistiques portent sur **tous** les signalements, même ceux des catégories décochées : elles décrivent le quartier, pas ce qui est affiché sur la carte.
- **Chiffres clés** : le total, puis les signalements des 7 et des 30 derniers jours (comptés par `compterEntre()` à partir de `created_at`).
- **Par catégorie** : une barre par catégorie, dans l'ordre des filtres et avec le même badge. Sa longueur est la part de la catégorie dans le total (`style.width` en pourcentage) ; le nombre est écrit à droite.
- **Par semaine** : un graphique en colonnes des 8 dernières semaines (du lundi au dimanche, la semaine en cours à droite, sa date en gras). La semaine la plus chargée prend toute la hauteur, les autres sont proportionnelles (`style.height`). Le lundi de chaque semaine est calculé par `debutSemaine()`, et les semaines sont reculées avec `setDate()` plutôt qu'en millisecondes, pour rester justes lors des changements d'heure.
- Les graphiques sont faits en HTML et CSS, sans bibliothèque. Chaque barre et chaque colonne a une infobulle au survol (`title`) et un texte caché pour les lecteurs d'écran (« Semaine du 16 novembre : 3 signalements »).
- Sur petit téléphone, le bouton ne garde que son icône, et son nom reste lu par les lecteurs d'écran.

## Comment fonctionne la vue 3D

Leaflet assemble des images plates (tuiles *raster*) : il ne fait que de la 2D. Pour montrer le quartier en 3D, la page `vue3d.html` utilise une deuxième bibliothèque, **MapLibre GL JS**, qui dessine la carte avec WebGL (la carte graphique) à partir de données *vectorielles*. Les tuiles viennent d'**OpenFreeMap** (style *Liberty*), gratuites et sans clé.

- La caméra est inclinée (`pitch: 60`) et tournée (`bearing: -20`) ; on peut l'incliner et la faire pivoter avec un clic droit, Ctrl + glisser, ou deux doigts sur téléphone.
- Les bâtiments deviennent des volumes grâce à une couche `fill-extrusion` : chaque polygone de bâtiment est « extrudé » à sa hauteur (`render_height`).
- Un choix **Plan / Satellite** permet d'afficher les images satellite d'Esri (les mêmes que sur la carte 2D). Elles sont ajoutées comme une couche `raster` insérée *sous* les bâtiments et les noms de rues, qui restent visibles par-dessus ; `setLayoutProperty(…, "visibility", …)` les affiche ou les cache.
- Les signalements sont chargés depuis la même table Supabase, avec les mêmes épingles colorées et le temps réel. La vue 3D est en lecture seule : on ajoute un signalement depuis la carte 2D.
- Attention à l'ordre des coordonnées : MapLibre utilise `[longitude, latitude]`, Leaflet `[latitude, longitude]`.
- Si le navigateur ne gère pas WebGL, un message invite à utiliser la carte 2D.

**Limites :** à Chicoutimi, les bâtiments sont des blocs simples (les modèles détaillés n'existent que pour quelques monuments célèbres), et leur hauteur dépend des données OpenStreetMap disponibles.

### Leaflet ou MapLibre ?

| Critère | Leaflet (carte principale) | MapLibre GL JS (vue 3D) |
|---|---|---|
| Rendu | Images (tuiles raster), 2D | WebGL, données vectorielles, 3D |
| Inclinaison, rotation, bâtiments en volume | Non | Oui |
| Poids et simplicité | Très léger, API simple | Plus lourd, plus complexe |
| Compatibilité | Tous les navigateurs | Nécessite WebGL |
| Plugins utilisés dans SafeMap | markercluster, contrôle de couches | — |

Pour signaler des problèmes de quartier, la 2D suffit et reste plus légère : Leaflet reste donc la carte principale, et la 3D est une vue complémentaire.

## Comment fonctionne le panel admin

Le panel admin permet à l'équipe de supprimer un signalement (doublon, test, contenu inapproprié) sans passer par le tableau de bord Supabase. Il n'y a pas de compte : un seul mot de passe, partagé par l'équipe.

1. **Connexion.** L'entrée « Administration » du menu rond ouvre une fenêtre (`<dialog>`) avec un champ mot de passe. Le site l'envoie à la fonction SQL `verifier_admin` avec `supabaseClient.rpc()`, qui répond `true` ou `false`. Un mauvais mot de passe fait attendre 1 seconde, pour ralentir les essais au hasard.
2. **Où est le mot de passe ?** Il est écrit en dur dans la fonction `prive.mot_de_passe_admin()`, rangée dans un schéma `prive` que l'API de Supabase n'expose pas : personne ne peut la lire depuis le navigateur. Les fonctions `verifier_admin` et `supprimer_signalement` sont en `security definer` : elles s'exécutent avec les droits de leur créateur, et peuvent donc lire ce mot de passe et effacer une ligne malgré la RLS.
3. **Après la connexion**, le mot de passe est gardé dans une variable JavaScript (en mémoire seulement, jamais dans le navigateur ni dans un cookie) : recharger la page ou cliquer sur « Se déconnecter » l'oublie.
4. **Suppression.** La fenêtre liste tous les signalements, du plus récent au plus ancien (sans tenir compte des filtres ni de la recherche). « Supprimer » demande une confirmation, puis appelle `supprimer_signalement(id, mot_de_passe)`. La fonction revérifie le mot de passe à chaque fois : connaître l'`id` d'un signalement ne suffit pas pour l'effacer.
5. **Mise à jour de la page.** `retirerSignalement()` enlève l'épingle, la ligne de la liste, et met à jour les compteurs, la carte de chaleur et les statistiques. Les autres visiteurs reçoivent la suppression en temps réel (voir ci-dessous).

**Changer le mot de passe :** dans Supabase, SQL Editor, relancer seulement la fonction `prive.mot_de_passe_admin()` avec le nouveau mot de passe. Les admins connectés devront se reconnecter.

## Comment fonctionne le temps réel

Après le chargement des signalements, le site ouvre un canal Supabase qui écoute les ajouts (`INSERT`) et les suppressions (`DELETE`) dans la table `signalements`. Quand quelqu'un publie un signalement, Supabase l'envoie immédiatement à tous les navigateurs ouverts, qui l'ajoutent à la carte. Quand un admin en supprime un, Supabase envoie son `id`, et il disparaît de toutes les cartes ouvertes, en 2D comme en 3D.

Notre propre signalement nous revient aussi par ce canal. Pour ne pas l'afficher deux fois, chaque signalement est reconnu par l'identifiant (`id`) que la base lui donne, et un signalement déjà affiché est ignoré.

## Organisation du code

```
SafeMap/
├── index.html             Carte principale 2D (Leaflet) et formulaire
├── vue3d.html             Vue 3D des signalements (MapLibre GL JS)
├── css/style.css          Apparence, couleurs des catégories et adaptation mobile
├── js/
│   ├── spclient.js        Connexion à Supabase (URL et clé publique)
│   ├── signalement.js     Enregistrement d'un signalement, appels du panel admin (rpc)
│   ├── icones.js          Icônes SVG (Lucide) des catégories et de l'interface
│   ├── temps-publication.js  Temps relatif (« il y a 5 minutes »), partagé par la 2D et la 3D
│   ├── app.js             Logique de la carte 2D, en sections commentées
│   └── vue3d.js           Logique de la vue 3D
└── supabase.sql           Table, politiques de sécurité (RLS), temps réel et fonctions du panel admin
```

## Contributions

| Membre | Contributions principales |
|---|---|
| Abdelaali Kaina | Mise en place du dépôt et de la structure HTML/CSS ; carte Leaflet et choix de l'emplacement ; géolocalisation « Ma position » ; formulaire de signalement ; temps réel Supabase ; regroupement des marqueurs (Leaflet.markercluster) ; choix du fond de carte (plan ou satellite) ; limites de la carte ; échelle de distance ; liste des signalements ; vue 3D (MapLibre GL JS) ; mise en ligne sur GitHub Pages ; documentation |
| Gilbrin Matheis | Ajustements mobile et accessibilité ; premiers filtres par catégorie ; connexion à Supabase (`spclient.js`) ; enregistrement des signalements (`signalement.js`) ; icônes SVG à la place des emojis ; panel admin (suppression des signalements protégée par mot de passe) |
| Gibert Kilyan | Marqueurs personnalisés par catégorie (`L.divIcon`) ; correction des filtres et des compteurs ; chargement et affichage des signalements enregistrés ; fiabilisation de l'enregistrement ; carte de chaleur (Leaflet.heat) ; fenêtre des statistiques |

L'historique complet est visible dans les commits et les *pull requests* du dépôt.

## Limites connues

- Pas de comptes utilisateurs : un signalement ne peut pas être modifié, et seule l'équipe peut en supprimer un (panel admin ou tableau de bord Supabase).
- Le panel admin repose sur un seul mot de passe partagé, sans compte ni historique de qui a supprimé quoi. Pour une vraie mise en production, il faudrait Supabase Auth avec un rôle « administrateur ».
- Supabase renvoie au plus 1000 signalements par requête.
- La limite de 20 km est vérifiée dans le navigateur seulement : la base ne connaît pas la position de la personne. Sa fiabilité dépend aussi de la précision de la géolocalisation (souvent moins bonne sur ordinateur que sur téléphone).
- Pas encore de recherche d'adresse (amélioration possible : plugin Leaflet *Control.Geocoder*).

## Crédits

- [Leaflet](https://leafletjs.com) — bibliothèque de cartographie (licence BSD-2).
- [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) — regroupement des marqueurs (licence MIT).
- [Leaflet.heat](https://github.com/Leaflet/Leaflet.heat) — carte de chaleur (licence BSD-2).
- Images satellite © [Esri](https://www.esri.com/) World Imagery (Maxar, Earthstar Geographics).
- [MapLibre GL JS](https://maplibre.org) — carte 3D (licence BSD-3).
- [OpenFreeMap](https://openfreemap.org) — tuiles vectorielles et bâtiments 3D (données © OpenStreetMap).
- © [Contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright) — fond de carte.
- [Supabase](https://supabase.com) — base de données et temps réel.
- [Inter](https://rsms.me/inter/) — police du site (licence OFL), chargée depuis Google Fonts.

## Utilisation de l'IA

Avec l'autorisation du professeur, un assistant d'IA (Claude) a été utilisé pour relire le code, le restructurer en sections commentées, aider à l'ajout du temps réel, de la carte de chaleur, des statistiques et du panel admin, et rédiger cette documentation.
