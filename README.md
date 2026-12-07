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
2. Ouvrir **SQL Editor**, coller le contenu de `supabase.sql`, puis cliquer sur **Run**. Le script crée la table `signalements`, ses règles de sécurité et active le temps réel.
3. Dans **Project Settings > API**, copier la **Project URL** et la clé publique (**publishable** / **anon**).
4. Les coller dans `js/spclient.js`.

### Sécurité

- **RLS reste activée.** Avec la clé publique, il est seulement possible de *lire* et d'*ajouter* des signalements, jamais de modifier ou supprimer ceux des autres. La modération se fait depuis le tableau de bord Supabase.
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

## Comment fonctionne le temps réel

Après le chargement des signalements, le site ouvre un canal Supabase qui écoute les ajouts (`INSERT`) dans la table `signalements`. Quand quelqu'un publie un signalement, Supabase l'envoie immédiatement à tous les navigateurs ouverts, qui l'ajoutent à la carte.

Notre propre signalement nous revient aussi par ce canal. Pour ne pas l'afficher deux fois, chaque signalement est reconnu par l'identifiant (`id`) que la base lui donne, et un signalement déjà affiché est ignoré.

## Organisation du code

```
SafeMap/
├── index.html             Carte principale 2D (Leaflet) et formulaire
├── vue3d.html             Vue 3D des signalements (MapLibre GL JS)
├── css/style.css          Apparence, couleurs des catégories et adaptation mobile
├── js/
│   ├── spclient.js        Connexion à Supabase (URL et clé publique)
│   ├── signalement.js     Enregistrement d'un signalement dans la table
│   ├── app.js             Logique de la carte 2D, en sections commentées
│   └── vue3d.js           Logique de la vue 3D
└── supabase.sql           Table, politiques de sécurité (RLS) et temps réel
```

## Contributions

| Membre | Contributions principales |
|---|---|
| Abdelaali Kaina | Mise en place du dépôt et de la structure HTML/CSS ; carte Leaflet et choix de l'emplacement ; géolocalisation « Ma position » ; formulaire de signalement ; temps réel Supabase ; regroupement des marqueurs (Leaflet.markercluster) ; choix du fond de carte (plan ou satellite) ; limites de la carte ; échelle de distance ; liste des signalements ; vue 3D (MapLibre GL JS) ; mise en ligne sur GitHub Pages ; documentation |
| Gilbrin Matheis | Ajustements mobile et accessibilité ; premiers filtres par catégorie ; connexion à Supabase (`spclient.js`) ; enregistrement des signalements (`signalement.js`) |
| Gibert Kilyan | Marqueurs personnalisés par catégorie (`L.divIcon`) ; correction des filtres et des compteurs ; chargement et affichage des signalements enregistrés ; fiabilisation de l'enregistrement |

L'historique complet est visible dans les commits et les *pull requests* du dépôt.

## Limites connues

- Pas de comptes utilisateurs : la modification et la suppression d'un signalement se font par l'équipe dans le tableau de bord Supabase.
- Supabase renvoie au plus 1000 signalements par requête.
- La limite de 20 km est vérifiée dans le navigateur seulement : la base ne connaît pas la position de la personne. Sa fiabilité dépend aussi de la précision de la géolocalisation (souvent moins bonne sur ordinateur que sur téléphone).
- Pas encore de recherche d'adresse (amélioration possible : plugin Leaflet *Control.Geocoder*).

## Crédits

- [Leaflet](https://leafletjs.com) — bibliothèque de cartographie (licence BSD-2).
- [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) — regroupement des marqueurs (licence MIT).
- Images satellite © [Esri](https://www.esri.com/) World Imagery (Maxar, Earthstar Geographics).
- [MapLibre GL JS](https://maplibre.org) — carte 3D (licence BSD-3).
- [OpenFreeMap](https://openfreemap.org) — tuiles vectorielles et bâtiments 3D (données © OpenStreetMap).
- © [Contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright) — fond de carte.
- [Supabase](https://supabase.com) — base de données et temps réel.
- [Inter](https://rsms.me/inter/) — police du site (licence OFL), chargée depuis Google Fonts.

## Utilisation de l'IA

Avec l'autorisation du professeur, un assistant d'IA (Claude) a été utilisé pour relire le code, le restructurer en sections commentées, aider à l'ajout du temps réel et rédiger cette documentation.
