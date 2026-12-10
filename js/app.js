/*
 * SafeMap — carte collaborative de signalements
 * ---------------------------------------------
 * Fonctionnalités de cette version :
 *   1. Carte Leaflet avec les tuiles OpenStreetMap
 *   2. Choix d'un emplacement par clic sur la carte (marqueur déplaçable),
 *      seulement si la position est activée et à 20 km au maximum de celle-ci
 *   3. « Ma position » : géolocalisation avec carte.locate() et gestion du refus
 *   4. Formulaire de signalement dans une fenêtre (<dialog>), ouverte par le bouton
 *      « Faire un signalement » de la bulle du point choisi
 *   5. Marqueurs colorés : une épingle et un symbole par catégorie (L.divIcon)
 *   6. Chargement des signalements déjà enregistrés dans Supabase
 *   7. Temps réel : les signalements des autres apparaissent sans recharger la page
 *   8. Regroupement des signalements proches en bulles (plugin Leaflet.markercluster)
 *   9. Choix du fond de carte : plan ou satellite (L.control.layers), et lien vers la vue 3D
 *  10. Échelle de distance en bas de la carte (L.control.scale)
 *  11. Liste des signalements : un clic centre la carte sur le signalement
 *  12. Carte de chaleur des signalements (plugin Leaflet.heat), qui suit les filtres
 *  13. Statistiques : chiffres clés, répartition par catégorie et par semaine
 *  14. Interface : bouton « Faire un signalement », recherche (loupe), menu rond,
 *      menu de gauche repliable et fenêtre « À propos du projet »
 *  15. Panel admin : connexion par mot de passe (vérifié par Supabase)
 *      et suppression des signalements
 *
 * Les nouveaux signalements sont enregistrés dans Supabase (voir signalement.js).
 * Si Supabase n'est pas disponible, ils sont gardés pendant la visite seulement.
 */

"use strict";


/* =========================================================================
 * 1. CONSTANTES
 * ========================================================================= */

// Centre de départ de la carte : campus de l'UQAC, Chicoutimi [latitude, longitude]
const POSITION_DEPART = [48.4204, -71.0527];
const ZOOM_DEPART = 14;
const ZOOM_DETAIL = 16;

// Catégories : la clé correspond à la valeur du <select>
// et au nom de l'icône SVG (voir js/icones.js)
const CATEGORIES = {
  voirie:    { nom: "Voirie" },
  eclairage: { nom: "Éclairage" },
  securite:  { nom: "Sécurité" },
  autre:     { nom: "Autre" }
};

const DESCRIPTION_MIN = 5;
const DESCRIPTION_MAX = 500;

// Durée d'affichage des notifications (millisecondes)
const DUREE_NOTIFICATION = 5000;

// Distance maximale (en mètres) entre la position détectée et l'emplacement d'un signalement
const DISTANCE_MAX = 20000;

// Couleurs de la carte de chaleur, de la plus faible concentration (0) à la plus forte (1) :
// du jaune au rouge foncé. Servent aussi à dessiner sa légende (voir section 4).
const DEGRADE_CHALEUR = { 0.3: "#fde047", 0.6: "#f97316", 0.85: "#dc2626", 1: "#7f1d1d" };

// Nombre de semaines du graphique « Par semaine » des statistiques
const NB_SEMAINES = 8;
const UN_JOUR = 86400000; // en millisecondes


/* =========================================================================
 * 2. ÉTAT DE L'APPLICATION
 * ========================================================================= */

const signalements = [];        // Signalements publiés pendant la visite { id, categorie, description, lat, lng, created_at }
let endroitChoisi = null;       // Emplacement sélectionné pour le prochain signalement (L.LatLng)
let marqueurChoisi = null;      // Marqueur temporaire (déplaçable) de l'emplacement sélectionné
let cerclePosition = null;      // Cercle de précision de la géolocalisation
let positionUtilisateur = null; // Position détectée par « Ma position » (L.LatLng), null tant qu'elle n'est pas activée
let minuterieNotification = null;
const marqueursParId = new Map(); // id d'un signalement → son marqueur (sert à la liste)
let texteRecherche = "";          // texte de la loupe (sans accents, en minuscules) ; "" = pas de recherche


/* =========================================================================
 * 3. RÉFÉRENCES VERS LES ÉLÉMENTS DU DOM
 * ========================================================================= */

const elements = {
  btnPosition:   document.querySelector("#btn-position"),
  compteurTotal: document.querySelector("#compteur-total"),
  compteurVisibles: document.querySelector("#compteur-visibles"),
  compteurFiltre: document.querySelector("#compteur-filtre"),
  mode:          document.querySelector("#mode"),
  formulaire:    document.querySelector("#formulaire"),
  categorie:     document.querySelector("#categorie"),
  description:   document.querySelector("#description"),
  nbCaracteres:  document.querySelector("#nb-caracteres"),
  infoEndroit:   document.querySelector("#info-endroit"),
  aideCarte:     document.querySelector("#aide-carte"),
  btnEnvoyer:    document.querySelector("#btn-envoyer"),
  fenetre:       document.querySelector("#fenetre-signalement"),
  btnFermer:     document.querySelector("#btn-fermer"),
  erreurFormulaire: document.querySelector("#erreur-formulaire"),
  notification:  document.querySelector("#notification"),
  listeSignalements: document.querySelector("#liste-signalements"),
  listeVide:     document.querySelector("#liste-vide"),
  btnStatistiques: document.querySelector("#btn-statistiques"),
  fenetreStatistiques: document.querySelector("#fenetre-statistiques"),
  btnFermerStatistiques: document.querySelector("#btn-fermer-statistiques"),
  statTotal:     document.querySelector("#stat-total"),
  statSemaine:   document.querySelector("#stat-semaine"),
  statMois:      document.querySelector("#stat-mois"),
  statCategories: document.querySelector("#stat-categories"),
  statSemaines:  document.querySelector("#stat-semaines"),
  fenetreAdmin:  document.querySelector("#fenetre-admin")
};

const casesFiltres = Array.from(document.querySelectorAll(".filtres input[type='checkbox']"));


/* =========================================================================
 * 4. CARTE LEAFLET
 * ========================================================================= */

// Limites du monde (latitude, longitude) : la carte ne peut pas être glissée au-delà
const LIMITES_MONDE = L.latLngBounds([-85, -180], [85, 180]);

const carte = L.map("carte", {
  // maxZoom est donné à la carte dès sa création : le plugin Leaflet.markercluster
  // en a besoin, et les groupes de regroupement sont créés avant les fonds de carte
  // (qui fixeraient sinon ce zoom maximum). Sans lui : « Map has no maxZoom specified ».
  maxZoom: 19,
  minZoom: 3,                  // on ne peut plus dézoomer au point de voir le monde se répéter
  maxBounds: LIMITES_MONDE,    // empêche de glisser la carte dans les zones grises
  maxBoundsViscosity: 1.0      // 1.0 = bord « dur » : la carte s'arrête net à la limite
}).setView(POSITION_DEPART, ZOOM_DEPART);
const groupesCategories = {};   // Un groupe de marqueurs par catégorie (sert aux filtres et au regroupement)
const iconesCategories = {};    // Une icône par catégorie, partagée par tous ses marqueurs

// Crée l'icône d'une catégorie : une épingle de couleur avec le symbole de la catégorie.
// L.divIcon dessine le marqueur en HTML/CSS au lieu d'une image.
function creerIcone(categorie) {
  const infos = CATEGORIES[categorie];
  return L.divIcon({
    // Remplace la classe par défaut de Leaflet, la classe de catégorie donne la couleur
    className: "marqueur " + categorie,
    html:
      '<span class="marqueur-epingle" aria-hidden="true">' +
        '<span class="marqueur-symbole">' + iconeSvg(categorie) + "</span>" +
      "</span>" +
      '<span class="visuellement-cache">Signalement ' + infos.nom + "</span>",
    iconSize: [34, 34],    // taille de la tête de l'épingle, en pixels
    iconAnchor: [17, 41],  // point posé sur la coordonnée : la pointe (centre + 34 × √2 / 2 ≈ 24 px)
    popupAnchor: [0, -38]  // la fenêtre d'information s'ouvre au-dessus de l'épingle
  });
}

// Crée le groupe de marqueurs d'une catégorie.
// Avec le plugin Leaflet.markercluster, les signalements proches sont réunis
// dans une bulle qui affiche leur nombre ; un clic sur la bulle zoome dessus.
// Chaque catégorie a son propre groupe : les bulles gardent la couleur de leur
// catégorie, et les filtres continuent d'afficher ou de masquer un groupe entier.
// Si le plugin n'a pas pu être chargé, on garde un simple L.layerGroup.
function creerGroupe(categorie) {
  if (typeof L.markerClusterGroup !== "function") {
    return L.layerGroup();
  }
  return L.markerClusterGroup({
    maxClusterRadius: 45,         // distance (en pixels) sous laquelle les marqueurs sont regroupés
    showCoverageOnHover: false,   // pas de polygone de zone au survol
    iconCreateFunction: function (grappe) {
      const nombre = grappe.getChildCount(); // nombre de signalements dans la bulle
      return L.divIcon({
        className: "grappe " + categorie,  // la classe de catégorie donne la couleur (voir style.css)
        html: '<span aria-hidden="true">' + nombre + "</span>" +
              '<span class="visuellement-cache">' + nombre + " signalements " + CATEGORIES[categorie].nom + "</span>",
        iconSize: [38, 38]
      });
    }
  });
}

Object.keys(CATEGORIES).forEach(function (categorie) {
  groupesCategories[categorie] = creerGroupe(categorie).addTo(carte);
  iconesCategories[categorie] = creerIcone(categorie);
});

// Icône du point choisi pour un nouveau signalement : même épingle que les
// signalements, mais à la couleur du site et avec un « + » (classe .choisi dans style.css).
// Elle remplace l'épingle bleue par défaut de Leaflet.
const iconeEmplacement = L.divIcon({
  className: "marqueur choisi",
  html:
    '<span class="marqueur-epingle" aria-hidden="true">' +
      '<span class="marqueur-symbole">' + iconeSvg("nouveau") + "</span>" +
    "</span>" +
    '<span class="visuellement-cache">Emplacement choisi</span>',
  iconSize: [34, 34],    // mêmes mesures que les épingles des signalements (voir creerIcone)
  iconAnchor: [17, 41],
  popupAnchor: [0, -38]
});

// Fonds de carte. Une couche de tuiles ({z} = zoom, {x} et {y} = position de la tuile)
// est une série d'images assemblées par Leaflet. Chaque fournisseur exige son attribution.

// Plan : tuiles OpenStreetMap (fond par défaut)
const fondPlan = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  noWrap: true,   // les tuiles ne sont pas répétées à gauche et à droite du monde
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
});

// Satellite : images aériennes Esri World Imagery (gratuites, attribution obligatoire).
// Attention : ce service place {y} AVANT {x} dans l'adresse des tuiles.
const fondSatellite = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    maxNativeZoom: 18, // au-delà, Leaflet agrandit les images du niveau 18 au lieu d'afficher du vide
    noWrap: true,
    attribution: 'Images &copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics'
  }
);

fondPlan.addTo(carte);

// Carte de chaleur (plugin Leaflet.heat) : chaque signalement ajoute de la « chaleur »
// autour de son emplacement. Là où les signalements se concentrent, la chaleur s'additionne
// et la couleur passe du jaune au rouge foncé. Elle est dessinée sur un <canvas>, sous les épingles.
// Elle commence vide : ses points sont donnés par mettreAJourChaleur (section 9), qui suit les filtres.
// Si le plugin n'a pas pu être chargé, la carte de chaleur n'est simplement pas proposée.
const coucheChaleur = typeof L.heatLayer === "function"
  ? L.heatLayer([], {
    radius: 25,                 // rayon de la chaleur autour d'un signalement, en pixels
    blur: 20,                   // flou du bord : les zones voisines se fondent l'une dans l'autre
    max: 2,                     // 2 signalements au même endroit suffisent pour le rouge foncé
    maxZoom: 12,                // dès le zoom 12 (la ville entière), chaque signalement compte en entier ;
                                // en dézoomant plus, sa chaleur est divisée par 2 à chaque niveau
    gradient: DEGRADE_CHALEUR
  })
  : null;

// Attention : le contrôle de couches (ci-dessous) grise la case d'une couche dès que le zoom
// dépasse son option maxZoom. Pour Leaflet.heat, maxZoom a un autre sens (voir plus haut) :
// la case serait grisée au zoom de départ. La carte de chaleur est donc placée dans un
// groupe (L.layerGroup), qui n'a pas de maxZoom : c'est ce groupe que la case affiche ou masque.
const groupeChaleur = coucheChaleur === null ? null : L.layerGroup([coucheChaleur]);

// Contrôle de couches : une petite boîte en haut à droite pour choisir le fond de carte.
// Les fonds sont des « couches de base » : un seul est affiché à la fois (boutons radio).
// La carte de chaleur est une « couche superposée » : une case à cocher, sous les fonds.
// Sur petit écran, la boîte reste repliée en icône pour ne pas cacher la carte.
const petitEcran = typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 850px)").matches;

const controleFonds = L.control.layers(
  { "Plan": fondPlan, "Satellite": fondSatellite },
  groupeChaleur === null ? null : { "Carte de chaleur": groupeChaleur },
  { position: "topright", collapsed: petitEcran }
).addTo(carte);

// Légende de la carte de chaleur : un contrôle Leaflet fait maison (L.control + onAdd),
// placé en haut à gauche sous les boutons de zoom. Elle n'apparaît que lorsque la case
// « Carte de chaleur » est cochée (événements overlayadd et overlayremove de la carte).
const legendeChaleur = L.control({ position: "topleft" });

legendeChaleur.onAdd = function () {
  const conteneur = L.DomUtil.create("div", "legende-chaleur");
  // Sans cela, un clic sur la légende serait aussi un clic sur la carte (et poserait un point)
  L.DomEvent.disableClickPropagation(conteneur);

  const titre = document.createElement("strong");
  titre.textContent = "Densité des signalements";

  // Barre aux couleurs de DEGRADE_CHALEUR. Les positions sont triées : Object.keys place
  // la clé « 1 » (un nombre entier) avant « 0.3 », « 0.6 »…
  const arrets = Object.keys(DEGRADE_CHALEUR).sort(function (a, b) {
    return a - b;
  }).map(function (position) {
    return DEGRADE_CHALEUR[position] + " " + Math.round(position * 100) + "%";
  });
  const barre = document.createElement("span");
  barre.className = "barre-chaleur";
  barre.style.background = "linear-gradient(to right, transparent, " + arrets.join(", ") + ")";

  const bornes = document.createElement("span");
  bornes.className = "bornes-chaleur";
  const faible = document.createElement("span");
  faible.textContent = "Faible";
  const forte = document.createElement("span");
  forte.textContent = "Forte";
  bornes.append(faible, forte);

  conteneur.append(titre, barre, bornes);
  return conteneur;
};

carte.on("overlayadd", function (evenement) {
  if (evenement.layer === groupeChaleur) {
    legendeChaleur.addTo(carte);
  }
});

carte.on("overlayremove", function (evenement) {
  if (evenement.layer === groupeChaleur) {
    legendeChaleur.remove();
  }
});

// Lien « Vue 3D » placé dans la même boîte, sous Plan et Satellite : tous les
// réglages d'affichage de la carte sont ainsi réunis au même endroit.
// Leaflet ne vide que les sous-listes des fonds quand il les met à jour :
// le lien, ajouté à la fin de la liste, n'est donc jamais effacé.
const lienVue3D = document.createElement("a");
lienVue3D.className = "lien-vue-3d";
lienVue3D.href = "vue3d.html";   // page de la vue 3D, faite avec MapLibre GL JS
lienVue3D.textContent = "3D";   // libellé court : la boîte est une barre « Plan | Satellite | 3D »
lienVue3D.title = "Vue 3D";
controleFonds.getContainer().querySelector(".leaflet-control-layers-list").append(lienVue3D);

// Échelle de distance en bas à gauche (« 200 m », « 1 km »…).
// Leaflet recalcule sa longueur à chaque zoom ou déplacement, car la distance
// représentée par un pixel change selon le zoom et la latitude.
L.control.scale({
  position: "bottomleft",
  metric: true,      // mètres et kilomètres
  imperial: false,   // pas de pieds ni de milles
  maxWidth: 150      // largeur maximale de la barre, en pixels
}).addTo(carte);


/* =========================================================================
 * 5. OUTILS
 * ========================================================================= */

// Affiche un message temporaire en bas de l'écran (annoncé aussi aux lecteurs d'écran)
function notifier(message) {
  elements.notification.textContent = message;
  elements.notification.hidden = false;
  clearTimeout(minuterieNotification);
  minuterieNotification = setTimeout(function () {
    elements.notification.hidden = true;
  }, DUREE_NOTIFICATION);
}

// Affiche l'état de la connexion dans la barre du haut.
// etat (local, chargement, partage ou secours) donne la couleur du point (voir .mode dans style.css)
function afficherMode(texte, etat) {
  elements.mode.textContent = texte;
  elements.mode.dataset.etat = etat;
}

// Formate des coordonnées avec 5 décimales (environ 1 mètre de précision)
function formaterCoordonnees(lat, lng) {
  return lat.toFixed(5) + ", " + lng.toFixed(5);
}

// Formate une distance en mètres : « 850 m », « 2 km », « 3,4 km »
const formateurKilometres = new Intl.NumberFormat("fr", { maximumFractionDigits: 1 });
function formaterDistance(metres) {
  if (metres < 1000) {
    return Math.round(metres) + " m";
  }
  return formateurKilometres.format(metres / 1000) + " km";
}

// Génère un identifiant unique (crypto.randomUUID n'existe qu'en HTTPS ou localhost)
function genererId() {
  if (window.crypto && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Solution de repli : date actuelle + nombre aléatoire, en base 36
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// Indique si le client Supabase (créé dans js/spclient.js) est utilisable
function supabaseDisponible() {
  return typeof supabaseClient !== "undefined" && supabaseClient !== null;
}


/* =========================================================================
 * 6. CHOIX DE L'EMPLACEMENT (clic sur la carte)
 * ========================================================================= */

// Vérifie qu'un emplacement peut recevoir un signalement : la position de la
// personne doit être activée (« Ma position »), et l'emplacement doit se trouver
// à DISTANCE_MAX mètres au plus de cette position.
// Retourne un message d'erreur, ou null si l'emplacement est accepté.
function verifierEmplacement(latlng) {
  if (positionUtilisateur === null) {
    return "Activez d'abord votre position avec le bouton « Ma position ».";
  }
  // Distance réelle en mètres, calculée par Leaflet sur la sphère terrestre
  const distance = carte.distance(positionUtilisateur, latlng);
  if (distance > DISTANCE_MAX) {
    return "Trop loin : cet emplacement est à " + formaterDistance(distance) +
      " de votre position (" + formaterDistance(DISTANCE_MAX) + " au maximum).";
  }
  return null;
}

// Texte de la bulle d'aide quand aucun emplacement n'est choisi : il dépend de la position
function afficherAideEmplacement() {
  if (positionUtilisateur === null) {
    elements.aideCarte.textContent = "Activez « Ma position » pour pouvoir signaler un problème";
  } else {
    elements.aideCarte.textContent =
      "Cliquez sur la carte, à " + formaterDistance(DISTANCE_MAX) + " au maximum de votre position";
  }
}

// Crée le contenu de la bulle du point choisi : son bouton « Faire un signalement »
// ouvre la fenêtre du formulaire (voir ouvrirFormulaire, section 8).
// Créé une seule fois avec le marqueur, puis réutilisé à chaque déplacement.
function creerContenuEmplacement() {
  const contenu = document.createElement("div");
  contenu.className = "bulle-emplacement";
  const titre = document.createElement("strong");
  titre.textContent = "Emplacement choisi";
  const texte = document.createElement("p");
  texte.textContent = "Faites glisser le point pour l'ajuster.";
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "bouton principal";
  bouton.textContent = "Faire un signalement";
  bouton.addEventListener("click", ouvrirFormulaire);
  contenu.append(titre, texte, bouton);
  return contenu;
}

// Sélectionne un emplacement pour le signalement (déjà vérifié par verifierEmplacement).
// Appelée par le clic sur la carte, par « Ma position » et par le déplacement du marqueur.
function choisirEndroit(latlng) {
  endroitChoisi = latlng;

  if (marqueurChoisi === null) {
    // Marqueur déplaçable : on peut ajuster l'emplacement en le faisant glisser.
    // zIndexOffset le garde au-dessus des épingles des signalements.
    marqueurChoisi = L.marker(latlng, { draggable: true, icon: iconeEmplacement, zIndexOffset: 1000 })
      .addTo(carte);
    // Sa bulle contient le bouton qui ouvre la fenêtre du formulaire
    marqueurChoisi.bindPopup(creerContenuEmplacement());
    marqueurChoisi.on("dragend", function () {
      const nouvelEndroit = marqueurChoisi.getLatLng();
      const erreur = verifierEmplacement(nouvelEndroit);
      if (erreur !== null) {
        // Déposé trop loin : le marqueur revient au dernier emplacement accepté
        marqueurChoisi.setLatLng(endroitChoisi);
        notifier(erreur);
        return;
      }
      choisirEndroit(nouvelEndroit);
    });
  } else {
    marqueurChoisi.setLatLng(latlng);
  }

  // Rappel de l'emplacement, affiché dans la fenêtre du formulaire
  elements.infoEndroit.textContent =
    "Emplacement : " + formaterCoordonnees(latlng.lat, latlng.lng) +
    ", à " + formaterDistance(carte.distance(positionUtilisateur, latlng)) +
    " de votre position";

  // L'emplacement est choisi : la bulle d'aide laisse la place à celle du point
  elements.aideCarte.hidden = true;
  marqueurChoisi.openPopup();
}

// Retire l'emplacement choisi et réaffiche les textes d'aide
function annulerEndroit() {
  endroitChoisi = null;
  if (marqueurChoisi !== null) {
    carte.removeLayer(marqueurChoisi);
    marqueurChoisi = null;
  }
  afficherAideEmplacement();
  elements.aideCarte.hidden = false; // on réaffiche la bulle d'aide pour le prochain signalement
}

carte.on("click", function (evenement) {
  const erreur = verifierEmplacement(evenement.latlng);
  if (erreur !== null) {
    notifier(erreur);
    return;
  }
  choisirEndroit(evenement.latlng);
});


/* =========================================================================
 * 7. GÉOLOCALISATION (« Ma position ») avec carte.locate()
 * ========================================================================= */

elements.btnPosition.addEventListener("click", function () {
  elements.btnPosition.disabled = true;
  notifier("Recherche de votre position…");
  // Nécessite un contexte sécurisé (HTTPS ou localhost) et l'autorisation de la personne.
  carte.locate({ setView: false, enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
});

carte.on("locationfound", function (evenement) {
  elements.btnPosition.disabled = false;
  carte.setView(evenement.latlng, ZOOM_DETAIL);

  // La position est activée : la distance de chaque emplacement est mesurée à partir d'elle
  positionUtilisateur = evenement.latlng;

  // Cercle dont le rayon correspond à la précision annoncée (en mètres)
  if (cerclePosition !== null) {
    carte.removeLayer(cerclePosition);
  }
  cerclePosition = L.circle(evenement.latlng, {
    radius: Math.max(evenement.accuracy, 10),
    color: "#087b73",
    fillOpacity: 0.08
  }).addTo(carte);

  // La limite de 20 km n'est pas dessinée, pour garder la carte dégagée :
  // un clic plus loin est simplement refusé avec un message (voir verifierEmplacement).

  // La position trouvée devient l'emplacement du signalement
  choisirEndroit(evenement.latlng);
  notifier("Position trouvée. Vous pouvez signaler un problème à " +
    formaterDistance(DISTANCE_MAX) + " au maximum autour de vous.");
});

// Oublie la position détectée (refus, erreur ou autorisation retirée) :
// sans position, plus aucun emplacement ne peut être choisi.
function oublierPosition() {
  positionUtilisateur = null;
  if (cerclePosition !== null) {
    carte.removeLayer(cerclePosition);
    cerclePosition = null;
  }
  // Sans position, la fenêtre du formulaire n'a plus de sens : on la ferme
  // (close() ne fait rien si elle n'était pas ouverte)
  elements.fenetre.close();
  annulerEndroit();
}

// Les codes d'erreur viennent de l'API GeolocationPositionError du navigateur
carte.on("locationerror", function (evenement) {
  elements.btnPosition.disabled = false;
  oublierPosition();
  let message;
  if (evenement.code === 1) {
    message = "Accès à la position refusé.";
  } else if (evenement.code === 3) {
    message = "La recherche a pris trop de temps.";
  } else {
    message = "Position indisponible.";
  }
  notifier(message + " Votre position doit être activée pour signaler un problème.");
  console.warn("Géolocalisation :", evenement.message);
});

// Si la personne retire l'autorisation de localisation pendant la visite
// (réglages du navigateur), la position détectée n'est plus valable.
// L'API Permissions n'existe pas dans tous les navigateurs : sans elle, on s'en passe.
if (navigator.permissions && typeof navigator.permissions.query === "function") {
  navigator.permissions.query({ name: "geolocation" }).then(function (autorisation) {
    autorisation.addEventListener("change", function () {
      if (autorisation.state !== "granted" && positionUtilisateur !== null) {
        oublierPosition();
        notifier("Localisation désactivée : réactivez « Ma position » pour signaler un problème.");
      }
    });
  }).catch(function (erreur) {
    console.warn("API Permissions :", erreur);
  });
}


/* =========================================================================
 * 8. FORMULAIRE DE SIGNALEMENT
 * ========================================================================= */

// Compteur de caractères de la description
elements.description.addEventListener("input", function () {
  elements.nbCaracteres.textContent = elements.description.value.length;
});

// Ouvre la fenêtre du formulaire (bouton « Faire un signalement » de la bulle du point).
// showModal() la place au premier plan : le reste de la page devient inactif,
// Échap la ferme, et le focus revient ensuite sur le bouton qui l'a ouverte.
function ouvrirFormulaire() {
  elements.erreurFormulaire.hidden = true;
  elements.fenetre.showModal();
  elements.categorie.focus();
}

// La croix ferme la fenêtre ; le texte déjà saisi est gardé pour la prochaine ouverture
elements.btnFermer.addEventListener("click", function () {
  elements.fenetre.close();
});

// Affiche un message d'erreur dans la fenêtre du formulaire.
// La notification habituelle serait cachée derrière la fenêtre, qui passe au premier plan.
function afficherErreurFormulaire(message) {
  elements.erreurFormulaire.textContent = message;
  elements.erreurFormulaire.hidden = false;
}

// Remet le formulaire et la sélection dans leur état initial
function reinitialiserFormulaire() {
  elements.formulaire.reset();
  elements.nbCaracteres.textContent = "0";
  elements.erreurFormulaire.hidden = true;
  annulerEndroit();
}

// Vérifie les champs et retourne un message d'erreur (ou null si tout est correct)
function validerFormulaire(categorie, description) {
  if (positionUtilisateur === null) {
    return "Activez d'abord votre position avec le bouton « Ma position ».";
  }
  if (endroitChoisi === null) {
    return "Choisissez d'abord un emplacement sur la carte.";
  }
  // Dernière vérification avant l'envoi : l'emplacement doit rester dans la zone de 20 km
  const erreurEmplacement = verifierEmplacement(endroitChoisi);
  if (erreurEmplacement !== null) {
    return erreurEmplacement;
  }
  if (!Object.hasOwn(CATEGORIES, categorie)) {
    elements.categorie.focus();
    return "Choisissez une catégorie.";
  }
  if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) {
    elements.description.focus();
    return "La description doit contenir de " + DESCRIPTION_MIN + " à " + DESCRIPTION_MAX + " caractères.";
  }
  return null;
}

// Crée le contenu de la fenêtre d'information d'un marqueur.
// On utilise textContent (et non innerHTML) : un texte saisi ne peut pas injecter de code.
function creerContenuPopup(signalement) {
  const categorie = CATEGORIES[signalement.categorie];
  const contenu = document.createElement("div");
  const titre = document.createElement("strong");
  titre.textContent = categorie.nom;
  const texte = document.createElement("p");
  texte.textContent = signalement.description;
  // Le temps relatif est actualisé par le script partagé temps-publication.js.
  contenu.append(titre, texte, creerTempsPublication(signalement.created_at));
  return contenu;
}

elements.formulaire.addEventListener("submit", async function (evenement) {
  evenement.preventDefault(); // Empêche le rechargement de la page

  const categorie = elements.categorie.value;
  const description = elements.description.value.trim();

  const erreur = validerFormulaire(categorie, description);
  if (erreur !== null) {
    afficherErreurFormulaire(erreur);
    return;
  }

  const signalement = {
    id: genererId(),
    categorie: categorie,
    description: description,
    lat: endroitChoisi.lat,
    lng: endroitChoisi.lng,
    created_at: new Date().toISOString()
  };

  // Enregistrement dans Supabase. Le bouton est désactivé pendant l'envoi
  // pour éviter qu'un double clic crée deux fois le même signalement.
  let aAfficher = signalement;
  if (supabaseDisponible()) {
    elements.btnEnvoyer.disabled = true;
    try {
      // On garde la ligne renvoyée par la base : elle porte le vrai id
      aAfficher = await enregistrerSignalement(signalement);
    } catch (erreurEnvoi) {
      console.error("Enregistrement Supabase impossible :", erreurEnvoi);
      afficherErreurFormulaire("Le signalement n'a pas pu être enregistré. Vérifiez votre connexion et réessayez.");
      return; // La fenêtre reste ouverte avec le formulaire, pour pouvoir réessayer
    } finally {
      elements.btnEnvoyer.disabled = false;
    }
  }

  // Signalement accepté : on ferme la fenêtre pour montrer la carte
  elements.fenetre.close();

  // Le temps réel a peut-être déjà affiché ce signalement (s'il est arrivé
  // avant la réponse de la base) : on ne l'ajoute que s'il n'est pas déjà là.
  const marqueur = afficherSignalementEnregistre(aAfficher);
  if (marqueur !== null) {
    ouvrirFenetre(marqueur, aAfficher.categorie);
  }

  mettreAJourCompteurs();
  reinitialiserFormulaire();
  notifier(supabaseDisponible()
    ? "Signalement publié."
    : "Signalement ajouté pour cette visite seulement (mode local).");
});


/* =========================================================================
 * 9. FILTRES PAR CATÉGORIE ET COMPTEURS
 * ========================================================================= */

// Met à jour le compteur de la liste : le total des signalements, toujours visible
// (« 3 signalements »), précédé du nombre affiché quand des catégories sont décochées
// (« 2 sur 3 signalements »)
function mettreAJourCompteurs() {
  // Le nombre seul s'affiche dans la pastille ronde ; le mot « signalements »
  // est lu par les lecteurs d'écran (texte caché dans index.html)
  elements.compteurTotal.textContent = signalements.length;
  const categoriesVisibles = new Set(
    casesFiltres.filter(function (caseFiltre) {
      return caseFiltre.checked;
    }).map(function (caseFiltre) {
      return caseFiltre.value;
    })
  );
  const visibles = signalements.filter(function (signalement) {
    return categoriesVisibles.has(signalement.categorie) && correspondRecherche(signalement);
  });
  elements.compteurVisibles.textContent = visibles.length;

  // La recherche masque aussi, sur la carte, les épingles qui ne correspondent pas
  synchroniserMarqueursRecherche();
  elements.compteurFiltre.hidden = visibles.length === signalements.length;

  // La liste et la carte de chaleur suivent les mêmes filtres que la carte et les compteurs
  afficherListe(visibles);
  mettreAJourChaleur(visibles);

  // Fenêtre des statistiques ouverte : ses chiffres suivent les signalements reçus en temps réel
  if (elements.fenetreStatistiques.open) {
    afficherStatistiques();
  }

  // Panel admin ouvert : sa liste suit aussi les ajouts et les suppressions (section 15)
  if (elements.fenetreAdmin.open) {
    afficherListeAdmin();
  }
}

// Donne à la carte de chaleur les emplacements des signalements visibles.
// setLatLngs remplace tous ses points ; si la couche n'est pas affichée,
// elle sera simplement dessinée avec ces points quand on cochera la case.
function mettreAJourChaleur(visibles) {
  if (coucheChaleur === null) {
    return;
  }
  coucheChaleur.setLatLngs(visibles.map(function (signalement) {
    return [signalement.lat, signalement.lng];
  }));
}

// Affiche ou masque tout le groupe de couches d'une catégorie.
// Les marqueurs restent dans leur groupe : on ne les supprime ni ne les recrée.
function appliquerFiltre(caseFiltre) {
  const groupe = groupesCategories[caseFiltre.value];
  if (caseFiltre.checked) {
    groupe.addTo(carte);
  } else {
    carte.removeLayer(groupe);
  }
  mettreAJourCompteurs();
}

casesFiltres.forEach(function (caseFiltre) {
  caseFiltre.addEventListener("change", function () {
    appliquerFiltre(caseFiltre);
  });
});

document.querySelector("#btn-tout-afficher").addEventListener("click", function () {
  casesFiltres.forEach(function (caseFiltre) {
    caseFiltre.checked = true;
    appliquerFiltre(caseFiltre);
  });
});

// Valeurs de départ des compteurs (0 au chargement)
mettreAJourCompteurs();


/* =========================================================================
 * 10. CHARGEMENT DES SIGNALEMENTS ENREGISTRÉS (Supabase)
 * ========================================================================= */

// Vérifie qu'une ligne reçue de Supabase est utilisable avant de l'afficher.
// La base a déjà ses contraintes CHECK, mais on ne fait jamais confiance
// aveuglément à des données venues de l'extérieur.
function estSignalementValide(signalement) {
  if (signalement === null || typeof signalement !== "object") {
    return false;
  }
  if (!Object.hasOwn(CATEGORIES, signalement.categorie)) {
    return false;
  }
  if (typeof signalement.description !== "string") {
    return false;
  }
  const longueur = signalement.description.trim().length;
  if (longueur < DESCRIPTION_MIN || longueur > DESCRIPTION_MAX) {
    return false;
  }
  return Number.isFinite(signalement.lat) && Math.abs(signalement.lat) <= 90 &&
         Number.isFinite(signalement.lng) && Math.abs(signalement.lng) <= 180;
}

// Ouvre la fenêtre d'information d'un marqueur.
// S'il est caché dans une bulle de regroupement, zoomToShowLayer zoome d'abord
// jusqu'à ce que le marqueur soit visible, puis ouvre sa fenêtre.
function ouvrirFenetre(marqueur, categorie) {
  const groupe = groupesCategories[categorie];
  if (typeof groupe.zoomToShowLayer === "function" && carte.hasLayer(groupe)) {
    groupe.zoomToShowLayer(marqueur, function () {
      marqueur.openPopup();
    });
  } else {
    marqueur.openPopup();
  }
}

// Indique si un signalement (reconnu par son id) est déjà sur la carte
function estDejaAffiche(id) {
  return signalements.some(function (signalement) {
    return signalement.id === id;
  });
}

// Place un signalement sur la carte, dans le groupe de sa catégorie
// (les filtres et les compteurs s'appliquent donc à tous les signalements).
// Retourne le marqueur créé, ou null si le signalement était déjà affiché.
function afficherSignalementEnregistre(signalement) {
  if (estDejaAffiche(signalement.id)) {
    return null;
  }
  signalements.push(signalement);
  const marqueur = L.marker([signalement.lat, signalement.lng], { icon: iconesCategories[signalement.categorie] })
    .addTo(groupesCategories[signalement.categorie])
    .bindPopup(creerContenuPopup(signalement));
  marqueursParId.set(signalement.id, marqueur); // retrouvé par la liste au clic
  return marqueur;
}

// Retire un signalement supprimé de la page : son épingle, sa ligne dans la liste,
// et il ne compte plus dans les compteurs, la carte de chaleur et les statistiques.
// Sert au panel admin et aux suppressions reçues en temps réel (section 11).
// Retourne true si le signalement était affiché, false sinon.
function retirerSignalement(id) {
  const position = signalements.findIndex(function (signalement) {
    return signalement.id === id;
  });
  if (position === -1) {
    return false;
  }
  const signalement = signalements[position];
  signalements.splice(position, 1);   // retire 1 élément du tableau à cette position

  const marqueur = marqueursParId.get(id);
  if (marqueur) {
    marqueur.closePopup();
    // removeLayer ne fait rien si l'épingle était déjà retirée (par la recherche, par exemple)
    groupesCategories[signalement.categorie].removeLayer(marqueur);
    marqueursParId.delete(id);
  }

  // Redessine la liste, les compteurs, la carte de chaleur et les statistiques
  mettreAJourCompteurs();
  return true;
}

// Récupère tous les signalements de la table « signalements » et les affiche sur la carte.
async function chargerSignalements() {
  if (!supabaseDisponible()) {
    afficherMode("Mode local", "local");
    return;
  }

  afficherMode("Chargement…", "chargement");
  try {
    // Équivaut à : SELECT … FROM signalements ORDER BY created_at
    // (Supabase renvoie au plus 1000 lignes par défaut.)
    const { data, error } = await supabaseClient
      .from("signalements")
      .select("id, categorie, description, lat, lng, created_at")
      .order("created_at", { ascending: true });

    if (error) {
      throw error;
    }

    let ignores = 0;
    data.forEach(function (signalement) {
      if (estSignalementValide(signalement)) {
        afficherSignalementEnregistre(signalement);
      } else {
        ignores++;
      }
    });
    mettreAJourCompteurs();

    afficherMode("Synchronisé", "partage");
    ecouterNouveauxSignalements(); // à partir de maintenant, on reçoit les ajouts en direct
    const nbCharges = data.length - ignores;
    // Accord au pluriel à partir de 2 (« 1 signalement chargé », « 3 signalements chargés »)
    let message = nbCharges === 0
      ? "Aucun signalement enregistré pour l'instant."
      : nbCharges + (nbCharges > 1 ? " signalements chargés." : " signalement chargé.");
    if (ignores > 0) {
      message += " " + ignores + (ignores > 1 ? " ignorés car invalides." : " ignoré car invalide.");
      console.warn("Signalements ignorés (données invalides) :", ignores);
    }
    notifier(message);
  } catch (erreur) {
    // Réseau coupé, clé refusée, table absente… : le reste du site continue de fonctionner
    console.error("Chargement Supabase impossible :", erreur);
    afficherMode("Mode local (secours)", "secours");
    notifier("Impossible de charger les signalements enregistrés.");
  }
}



/* =========================================================================
 * 11. TEMPS RÉEL (Supabase Realtime)
 * ========================================================================= */

// Ouvre un canal qui écoute les ajouts (INSERT) et les suppressions (DELETE)
// dans la table « signalements ». Quand une autre personne publie un signalement,
// Supabase nous l'envoie immédiatement et on l'ajoute à la carte, sans recharger
// la page ; quand un admin en supprime un, il disparaît aussi chez tout le monde.
// (Nécessite la ligne « alter publication supabase_realtime … » de supabase.sql.)
function ecouterNouveauxSignalements() {
  supabaseClient
    .channel("signalements-temps-reel")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "signalements" },
      function (changement) {
        const nouveau = changement.new; // la ligne qui vient d'être ajoutée
        if (!estSignalementValide(nouveau)) {
          return;
        }
        // null = déjà affiché (par exemple notre propre signalement) : on ne fait rien
        if (afficherSignalementEnregistre(nouveau) !== null) {
          mettreAJourCompteurs();
          notifier("Nouveau signalement : " + CATEGORIES[nouveau.categorie].nom);
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "signalements" },
      function (changement) {
        // Pour une suppression, Supabase n'envoie que l'ancienne ligne (old),
        // réduite à sa clé : l'id suffit pour retrouver le signalement.
        // S'il n'est pas (ou plus) affiché, retirerSignalement ne fait rien.
        if (changement.old && changement.old.id) {
          retirerSignalement(changement.old.id);
        }
      }
    )
    .subscribe(function (etat) {
      // SUBSCRIBED = connecté ; les autres états signalent un problème de connexion
      if (etat !== "SUBSCRIBED") {
        console.warn("Temps réel :", etat);
      }
    });
}


/* =========================================================================
 * 12. LISTE DES SIGNALEMENTS
 * ========================================================================= */

// Redessine la liste de la colonne avec les signalements visibles (catégories
// cochées), du plus récent au plus ancien. Appelée par mettreAJourCompteurs(),
// donc après chaque ajout, chargement, filtre ou signalement reçu en temps réel.
function afficherListe(visibles) {
  const plusRecentsDabord = visibles.slice().sort(function (a, b) {
    return new Date(b.created_at) - new Date(a.created_at);
  });

  elements.listeSignalements.replaceChildren(...plusRecentsDabord.map(creerFicheListe));
  elements.listeVide.hidden = plusRecentsDabord.length > 0;
  if (signalements.length === 0) {
    elements.listeVide.textContent = "Aucun signalement à afficher.";
  } else if (texteRecherche !== "") {
    elements.listeVide.textContent = "Aucun signalement ne correspond à la recherche.";
  } else {
    elements.listeVide.textContent = "Aucun signalement dans les catégories cochées.";
  }
}

// Crée une ligne de la liste. C'est un vrai <button> : il fonctionne à la souris,
// au doigt et au clavier (Tab puis Entrée). Textes ajoutés avec textContent.
function creerFicheListe(signalement) {
  const infos = CATEGORIES[signalement.categorie];
  const element = document.createElement("li");
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "fiche-signalement";

  const pastille = document.createElement("span");
  pastille.className = "pastille " + signalement.categorie;   // même couleur que l'épingle
  pastille.setAttribute("aria-hidden", "true");

  // Catégorie et description sur la même ligne : « Sécurité – Problème au niveau… »
  const texteFiche = document.createElement("span");
  texteFiche.className = "fiche-texte";
  const titre = document.createElement("strong");
  titre.textContent = infos.nom;
  const texte = document.createElement("span");
  texte.className = "fiche-description";
  texte.textContent = " – " + signalement.description;
  texteFiche.append(titre, texte);

  // Petit calendrier, puis le temps relatif (« il y a 5 minutes »),
  // actualisé chaque minute par temps-publication.js
  const blocTemps = document.createElement("span");
  blocTemps.className = "fiche-temps";
  blocTemps.innerHTML = iconeSvg("calendrier");   // texte constant (voir icones.js)
  blocTemps.append(creerTempsPublication(signalement.created_at));

  bouton.append(pastille, texteFiche, blocTemps);
  bouton.addEventListener("click", function () {
    voirSurLaCarte(signalement);
  });

  element.append(bouton);
  return element;
}

// Centre la carte sur un signalement et ouvre sa fenêtre d'information
function voirSurLaCarte(signalement) {
  const marqueur = marqueursParId.get(signalement.id);
  if (!marqueur) {
    return;
  }

  // Sur téléphone, la carte est au-dessus de la colonne : on remonte jusqu'à elle
  if (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 850px)").matches) {
    document.querySelector("#carte").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  carte.setView([signalement.lat, signalement.lng], Math.max(carte.getZoom(), ZOOM_DETAIL));
  ouvrirFenetre(marqueur, signalement.categorie); // zoome dans la bulle si besoin
}


/* =========================================================================
 * 13. STATISTIQUES
 * ========================================================================= */

// Les statistiques portent sur TOUS les signalements, même ceux des catégories
// décochées : elles décrivent le quartier, pas ce qui est affiché sur la carte.

// Dates du graphique : courtes sous les colonnes (« 16/11 »), longues dans l'infobulle (« 16 novembre »)
const formateurDateCourte = new Intl.DateTimeFormat("fr", { day: "2-digit", month: "2-digit" });
const formateurDateLongue = new Intl.DateTimeFormat("fr", { day: "numeric", month: "long" });

// « 0 signalement », « 1 signalement », « 3 signalements » (pluriel à partir de 2)
function formaterNombreSignalements(nombre) {
  return nombre + (nombre > 1 ? " signalements" : " signalement");
}

// Compte les signalements publiés à partir d'une date (incluse) et avant une autre (exclue).
// Une date invalide donne NaN, et toute comparaison avec NaN est fausse : le signalement n'est pas compté.
function compterEntre(debut, fin) {
  return signalements.filter(function (signalement) {
    const date = new Date(signalement.created_at);
    return date >= debut && date < fin;
  }).length;
}

// Lundi à 0 h de la semaine d'une date (heure locale).
// getDay() donne 0 pour dimanche, 1 pour lundi… : (jour + 6) % 7 = nombre de jours depuis lundi.
function debutSemaine(date) {
  const debut = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  debut.setDate(debut.getDate() - (debut.getDay() + 6) % 7);
  return debut;
}

// Recalcule tout le contenu de la fenêtre des statistiques.
// Appelée à l'ouverture, puis par mettreAJourCompteurs() tant qu'elle est ouverte.
function afficherStatistiques() {
  const maintenant = new Date();
  elements.statTotal.textContent = signalements.length;
  // Pas de date de fin (Infinity) : l'horloge de la base peut avoir quelques secondes
  // d'avance sur celle de l'appareil, et un signalement tout juste publié doit compter
  elements.statSemaine.textContent = compterEntre(new Date(maintenant - 7 * UN_JOUR), Infinity);
  elements.statMois.textContent = compterEntre(new Date(maintenant - 30 * UN_JOUR), Infinity);
  afficherStatCategories();
  afficherStatSemaines(maintenant);
}

// Une ligne par catégorie, dans l'ordre des filtres : badge, nom, nombre, puis une barre
// dont la longueur est la part de la catégorie dans le total (barre pleine = 100 %).
function afficherStatCategories() {
  const total = signalements.length;
  const lignes = Object.keys(CATEGORIES).map(function (categorie) {
    const nombre = signalements.filter(function (signalement) {
      return signalement.categorie === categorie;
    }).length;
    const part = total === 0 ? 0 : nombre / total * 100;

    const ligne = document.createElement("li");
    ligne.className = "ligne-categorie";
    ligne.title = nombre + " sur " + total + " (" + Math.round(part) + " %)"; // infobulle au survol

    const badge = document.createElement("span");
    badge.className = "badge-categorie " + categorie;   // même badge que dans les filtres
    badge.setAttribute("aria-hidden", "true");
    badge.innerHTML = iconeSvg(categorie);   // code SVG constant de icones.js, aucun texte saisi

    const nom = document.createElement("span");
    nom.textContent = CATEGORIES[categorie].nom;

    const valeur = document.createElement("span");
    valeur.className = "valeur-categorie";
    valeur.textContent = nombre;
    // La part est lue par les lecteurs d'écran ; à l'écran, c'est la barre qui la montre
    const partCachee = document.createElement("span");
    partCachee.className = "visuellement-cache";
    partCachee.textContent = " (" + Math.round(part) + " %)";
    valeur.append(partCachee);

    const piste = document.createElement("span");
    piste.className = "piste-barre";
    piste.setAttribute("aria-hidden", "true");
    const barre = document.createElement("span");
    barre.className = "barre-categorie " + categorie;   // la classe de catégorie donne la couleur
    barre.style.width = part + "%";
    piste.append(barre);

    ligne.append(badge, nom, valeur, piste);
    return ligne;
  });
  elements.statCategories.replaceChildren(...lignes);
}

// Graphique en colonnes : une colonne par semaine (du lundi au dimanche), les NB_SEMAINES
// dernières, la semaine en cours à droite. La semaine la plus chargée prend toute la
// hauteur, les autres sont proportionnelles. Le graphique est fait en HTML et CSS :
// la hauteur de chaque colonne est donnée par style.height, en pourcentage.
function afficherStatSemaines(maintenant) {
  const debutCetteSemaine = debutSemaine(maintenant);
  const semaines = [];
  for (let i = NB_SEMAINES - 1; i >= 0; i--) {
    // setDate (et non 7 × UN_JOUR) : reste juste lors des changements d'heure
    const debut = new Date(debutCetteSemaine);
    debut.setDate(debut.getDate() - 7 * i);
    const fin = new Date(debut);
    fin.setDate(fin.getDate() + 7);
    semaines.push({ debut: debut, nombre: compterEntre(debut, fin), enCours: i === 0 });
  }

  // Au moins 1, pour ne pas diviser par 0 quand toutes les semaines sont vides
  const maximum = Math.max(1, ...semaines.map(function (semaine) {
    return semaine.nombre;
  }));

  const colonnes = semaines.map(function (semaine) {
    const description = "Semaine du " + formateurDateLongue.format(semaine.debut) +
      (semaine.enCours ? " (en cours)" : "") + " : " + formaterNombreSignalements(semaine.nombre);

    const element = document.createElement("li");
    element.title = description;   // infobulle au survol
    if (semaine.enCours) {
      element.className = "semaine-en-cours";
    }

    // Zone de hauteur fixe : la colonne y pousse depuis le bas, son nombre posé dessus
    const zone = document.createElement("span");
    zone.className = "zone-colonne";
    zone.setAttribute("aria-hidden", "true");
    const colonne = document.createElement("span");
    colonne.className = "colonne-semaine";
    colonne.style.height = (semaine.nombre / maximum * 100) + "%";
    const valeur = document.createElement("span");
    valeur.className = "valeur-colonne";
    valeur.textContent = semaine.nombre > 0 ? semaine.nombre : "";   // pas de « 0 » sur une semaine vide
    colonne.append(valeur);
    zone.append(colonne);

    const etiquette = document.createElement("span");
    etiquette.className = "etiquette-colonne";
    etiquette.setAttribute("aria-hidden", "true");
    etiquette.textContent = formateurDateCourte.format(semaine.debut);

    // Phrase complète pour les lecteurs d'écran (les éléments visibles sont masqués pour eux)
    const texteCache = document.createElement("span");
    texteCache.className = "visuellement-cache";
    texteCache.textContent = description;

    element.append(zone, etiquette, texteCache);
    return element;
  });
  elements.statSemaines.replaceChildren(...colonnes);
}

// Le bouton « Statistiques » du menu de gauche calcule les chiffres puis ouvre la fenêtre.
// Comme pour le formulaire, showModal() la place au premier plan et Échap la ferme.
elements.btnStatistiques.addEventListener("click", function () {
  afficherStatistiques();
  elements.fenetreStatistiques.showModal();
});

elements.btnFermerStatistiques.addEventListener("click", function () {
  elements.fenetreStatistiques.close();
});


/* =========================================================================
 * 14. INTERFACE : FAIRE UN SIGNALEMENT, RECHERCHE, MENUS, À PROPOS
 * ========================================================================= */

// « Ma position » est placé dans le coin haut-gauche de la carte, sous les boutons de
// zoom, comme un contrôle Leaflet (la légende de la carte de chaleur viendra dessous).
// disableClickPropagation empêche son clic de choisir un emplacement sur la carte.
elements.btnPosition.classList.add("leaflet-control");
carte.getContainer().querySelector(".leaflet-top.leaflet-left").append(elements.btnPosition);
L.DomEvent.disableClickPropagation(elements.btnPosition);

// Bouton « Faire un signalement » de la colonne : il guide la personne étape par étape.
// 1. Sans position, il la demande (comme « Ma position ») ; la bulle du point choisi
//    s'ouvre ensuite toute seule, avec son propre bouton « Faire un signalement ».
// 2. Avec la position, il ouvre le formulaire pour le point choisi (ou, s'il n'y en a
//    pas, pour la position de la personne).
document.querySelector("#btn-signaler").addEventListener("click", function () {
  if (positionUtilisateur === null) {
    elements.btnPosition.click();
    return;
  }
  if (endroitChoisi === null) {
    choisirEndroit(positionUtilisateur);
  }
  ouvrirFormulaire();
});

// Recherche (loupe) : compare le texte saisi à la catégorie et à la description.
// Les accents et les majuscules sont ignorés (« eclairage » trouve « Éclairage »).
function normaliserTexte(texte) {
  return texte.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function correspondRecherche(signalement) {
  if (texteRecherche === "") {
    return true;
  }
  return normaliserTexte(CATEGORIES[signalement.categorie].nom + " " + signalement.description)
    .includes(texteRecherche);
}

// Ajoute ou retire chaque épingle de son groupe selon la recherche.
// Le groupe de la catégorie, lui, reste géré par les filtres (section 9).
function synchroniserMarqueursRecherche() {
  signalements.forEach(function (signalement) {
    const marqueur = marqueursParId.get(signalement.id);
    const groupe = groupesCategories[signalement.categorie];
    if (!marqueur) {
      return;
    }
    const doitEtreVisible = correspondRecherche(signalement);
    if (doitEtreVisible && !groupe.hasLayer(marqueur)) {
      groupe.addLayer(marqueur);
    } else if (!doitEtreVisible && groupe.hasLayer(marqueur)) {
      groupe.removeLayer(marqueur);
    }
  });
}

const champRecherche = document.querySelector("#champ-recherche");
const btnRecherche = document.querySelector("#btn-recherche");
const barreHaut = document.querySelector(".barre-haut");

// L'ouverture passe par la classe « recherche-ouverte » de la barre du haut, et non par
// l'attribut hidden : le CSS peut ainsi animer le champ (il se déroule depuis la loupe)
// et effacer en même temps le dessin de la ville derrière lui (voir style.css, section 14).
function rechercheEstOuverte() {
  return barreHaut.classList.contains("recherche-ouverte");
}

function fermerRecherche() {
  champRecherche.value = "";
  texteRecherche = "";
  barreHaut.classList.remove("recherche-ouverte");
  btnRecherche.setAttribute("aria-expanded", "false");
  mettreAJourCompteurs();
}

// La loupe ouvre le champ ; un second clic le referme et efface la recherche
btnRecherche.addEventListener("click", function () {
  if (!rechercheEstOuverte()) {
    barreHaut.classList.add("recherche-ouverte");
    btnRecherche.setAttribute("aria-expanded", "true");
    champRecherche.focus();
  } else {
    fermerRecherche();
  }
});

champRecherche.addEventListener("input", function () {
  texteRecherche = normaliserTexte(champRecherche.value.trim());
  mettreAJourCompteurs();
});

champRecherche.addEventListener("keydown", function (evenement) {
  if (evenement.key === "Escape") {
    fermerRecherche();
    btnRecherche.focus();
  }
});

// Fenêtre « À propos du projet »
const fenetreAPropos = document.querySelector("#fenetre-a-propos");

function ouvrirAPropos() {
  fenetreAPropos.showModal();
}

document.querySelector("#btn-a-propos").addEventListener("click", ouvrirAPropos);
document.querySelector("#btn-fermer-a-propos").addEventListener("click", function () {
  fenetreAPropos.close();
});

// Menu rond de la barre du haut : il s'ouvre et se ferme au clic, se ferme avec
// Échap ou un clic ailleurs. Il ne garde que l'administration (seul accès au panel
// admin) et le code source : les autres pages sont dans le menu de gauche.
const btnProfil = document.querySelector("#btn-profil");
const listeProfil = document.querySelector("#liste-profil");

function basculerMenuProfil(ouvrir) {
  listeProfil.hidden = !ouvrir;
  btnProfil.setAttribute("aria-expanded", String(ouvrir));
}

btnProfil.addEventListener("click", function (evenement) {
  evenement.stopPropagation();   // sinon le clic sur la page refermerait le menu aussitôt
  basculerMenuProfil(listeProfil.hidden);
});

document.addEventListener("click", function (evenement) {
  if (!listeProfil.hidden && !listeProfil.contains(evenement.target)) {
    basculerMenuProfil(false);
  }
});

document.addEventListener("keydown", function (evenement) {
  if (evenement.key === "Escape" && !listeProfil.hidden) {
    basculerMenuProfil(false);
    btnProfil.focus();
  }
});

listeProfil.querySelector("button[data-action='admin']").addEventListener("click", function () {
  basculerMenuProfil(false);
  ouvrirAdmin();   // fenêtre du panel admin (section 15)
});

// Menu de gauche : le bouton « Replier le menu » le réduit à ses icônes, pour laisser
// plus de place à la carte. Le choix est gardé dans le navigateur (localStorage) :
// le menu reste replié après un rechargement de la page.
const menuLateral = document.querySelector("#menu-lateral");
const btnReplierMenu = document.querySelector("#btn-replier-menu");
const CLE_MENU_REPLIE = "safemap-menu-replie";

function replierMenu(replie) {
  menuLateral.classList.toggle("replie", replie);
  btnReplierMenu.querySelector("use").setAttribute("href", replie ? "#ic-deplier-menu" : "#ic-replier-menu");
  btnReplierMenu.querySelector(".texte-menu").textContent = replie ? "Déplier le menu" : "Replier le menu";

  // Menu replié : on ne voit plus que les icônes, leur nom s'affiche donc au survol
  // (infobulle title). Les lecteurs d'écran, eux, lisent toujours le texte caché.
  menuLateral.querySelectorAll(".lien-menu").forEach(function (lien) {
    if (replie) {
      lien.title = lien.textContent;
    } else {
      lien.removeAttribute("title");
    }
  });
}

btnReplierMenu.addEventListener("click", function () {
  const replie = !menuLateral.classList.contains("replie");
  replierMenu(replie);
  // localStorage peut être bloqué (cookies refusés) : le menu marche alors sans mémoire
  try {
    localStorage.setItem(CLE_MENU_REPLIE, replie ? "oui" : "non");
  } catch (erreur) {
    console.warn("Choix du menu non mémorisé :", erreur);
  }
});

// Au chargement : on remet le menu comme la personne l'a laissé
let menuDejaReplie = false;
try {
  menuDejaReplie = localStorage.getItem(CLE_MENU_REPLIE) === "oui";
} catch (erreur) {
  console.warn("Choix du menu non lu :", erreur);
}
replierMenu(menuDejaReplie);

// Quand le menu se replie ou se déplie, la zone de la carte change de largeur sans que la
// fenêtre change de taille : Leaflet ne le voit pas et laisserait une bande grise.
// ResizeObserver nous prévient à chaque changement de taille de la carte, et
// invalidateSize() demande à Leaflet de remplir la nouvelle surface.
new ResizeObserver(function () {
  carte.invalidateSize();
}).observe(carte.getContainer());

// Entrée active du menu de gauche (fond vert) : elle suit l'entrée cliquée.
// « Carte interactive » et « Signalements » mènent à une partie de la page : elles restent
// actives jusqu'au prochain choix. « Statistiques » et « À propos du projet » ouvrent une
// fenêtre : elles ne sont actives que tant que la fenêtre est ouverte, puis l'entrée
// d'avant le redevient. « Analyse territoriale » ouvre une autre page (vue3d.html).
let sectionActive = menuLateral.querySelector(".lien-menu.actif");

function activerEntreeMenu(entree) {
  menuLateral.querySelectorAll(".lien-menu").forEach(function (lien) {
    const estActive = lien === entree;
    lien.classList.toggle("actif", estActive);
    // aria-current annonce l'entrée active aux lecteurs d'écran (le vert ne se voit pas)
    if (estActive) {
      lien.setAttribute("aria-current", "true");
    } else {
      lien.removeAttribute("aria-current");
    }
  });
}

// Liens vers une partie de la page (href qui commence par « # »)
menuLateral.querySelectorAll("a.lien-menu[href^='#']").forEach(function (lien) {
  lien.addEventListener("click", function () {
    sectionActive = lien;
    activerEntreeMenu(lien);
  });
});

// Entrées qui ouvrent une fenêtre : l'évènement « close » arrive quelle que soit la
// façon de la fermer (bouton ×, touche Échap), on rend alors la main à la section d'avant.
function relierFenetreAuMenu(bouton, fenetre) {
  bouton.addEventListener("click", function () {
    activerEntreeMenu(bouton);
  });
  fenetre.addEventListener("close", function () {
    activerEntreeMenu(sectionActive);
  });
}

relierFenetreAuMenu(elements.btnStatistiques, elements.fenetreStatistiques);
relierFenetreAuMenu(document.querySelector("#btn-a-propos"), fenetreAPropos);


/* =========================================================================
 * 15. PANEL ADMIN (connexion par mot de passe)
 * ========================================================================= */

// Le mot de passe n'est PAS écrit dans le code : il est vérifié par Supabase
// (fonction verifier_admin de supabase.sql, appelée par signalement.js).
// Une fois accepté, il est gardé dans cette variable, en mémoire seulement,
// pour être renvoyé à chaque suppression. Recharger la page ou cliquer sur
// « Se déconnecter » l'efface : il faut alors le retaper.
let motDePasseAdmin = null;   // null = pas connecté

const fenetreAdmin = elements.fenetreAdmin;
const formulaireAdmin = document.querySelector("#formulaire-admin");
const champMotDePasse = document.querySelector("#mot-de-passe-admin");
const erreurAdmin = document.querySelector("#erreur-admin");
const btnConnexionAdmin = document.querySelector("#btn-connexion-admin");
const gestionAdmin = document.querySelector("#gestion-admin");
const btnDeconnexionAdmin = document.querySelector("#btn-deconnexion-admin");
const messageAdmin = document.querySelector("#message-admin");
const listeAdmin = document.querySelector("#liste-admin");
const listeAdminVide = document.querySelector("#liste-admin-vide");

// Affiche un message d'erreur dans la fenêtre ("" = le cacher)
function afficherErreurAdmin(message) {
  erreurAdmin.textContent = message;
  erreurAdmin.hidden = message === "";
}

// Affiche un message dans la partie gestion ("" = le cacher) :
// en rouge si c'est une erreur, en gris sinon (« Signalement supprimé. »)
function afficherMessageAdmin(message, estErreur) {
  messageAdmin.textContent = message;
  messageAdmin.className = estErreur ? "erreur-formulaire" : "aide";
  messageAdmin.hidden = message === "";
}

// Montre la partie de la fenêtre qui correspond à l'état :
// le formulaire du mot de passe, ou la gestion des signalements une fois connecté
function afficherEtatAdmin() {
  const connecte = motDePasseAdmin !== null;
  formulaireAdmin.hidden = connecte;
  gestionAdmin.hidden = !connecte;
  if (connecte) {
    afficherListeAdmin();
  }
}

function ouvrirAdmin() {
  afficherErreurAdmin("");
  afficherMessageAdmin("", false);
  afficherEtatAdmin();
  fenetreAdmin.showModal();
  if (motDePasseAdmin === null) {
    champMotDePasse.focus();   // on peut taper le mot de passe tout de suite
  }
}

// Connexion : Supabase dit si le mot de passe est le bon
formulaireAdmin.addEventListener("submit", async function (evenement) {
  evenement.preventDefault();   // Empêche le rechargement de la page

  const motDePasse = champMotDePasse.value;
  if (motDePasse === "") {
    afficherErreurAdmin("Entrez le mot de passe.");
    champMotDePasse.focus();
    return;
  }
  if (!supabaseDisponible()) {
    afficherErreurAdmin("Connexion impossible : Supabase n'est pas disponible (mode local).");
    return;
  }

  // Bouton désactivé pendant la vérification (un mauvais mot de passe prend 1 seconde)
  btnConnexionAdmin.disabled = true;
  afficherErreurAdmin("");
  try {
    const accepte = await verifierMotDePasseAdmin(motDePasse);
    if (!accepte) {
      afficherErreurAdmin("Mot de passe incorrect.");
      champMotDePasse.select();   // sélectionné : il suffit de retaper par-dessus
      return;
    }
    motDePasseAdmin = motDePasse;
    champMotDePasse.value = "";
    afficherEtatAdmin();
    btnDeconnexionAdmin.focus();   // le formulaire a disparu : on place le focus dans la gestion
  } catch (erreur) {
    console.error("Vérification du mot de passe impossible :", erreur);
    afficherErreurAdmin("Impossible de vérifier le mot de passe. Vérifiez votre connexion et réessayez.");
  } finally {
    btnConnexionAdmin.disabled = false;
  }
});

// Déconnexion : on oublie le mot de passe et on revient au formulaire
btnDeconnexionAdmin.addEventListener("click", function () {
  motDePasseAdmin = null;
  afficherEtatAdmin();
  champMotDePasse.focus();
});

// Redessine la liste du panel : TOUS les signalements (les filtres et la recherche
// de la page ne s'appliquent pas ici), du plus récent au plus ancien.
// Appelée à la connexion, puis par mettreAJourCompteurs (section 9) à chaque
// ajout ou suppression tant que la fenêtre est ouverte.
function afficherListeAdmin() {
  const plusRecentsDabord = signalements.slice().sort(function (a, b) {
    return new Date(b.created_at) - new Date(a.created_at);
  });
  listeAdmin.replaceChildren(...plusRecentsDabord.map(creerLigneAdmin));
  listeAdminVide.hidden = plusRecentsDabord.length > 0;
}

// Crée une ligne : pastille de couleur, catégorie, description, date, bouton « Supprimer ».
// Textes ajoutés avec textContent : une description ne peut pas injecter de code.
function creerLigneAdmin(signalement) {
  const nom = CATEGORIES[signalement.categorie].nom;
  const ligne = document.createElement("li");
  ligne.className = "ligne-admin";

  const pastille = document.createElement("span");
  pastille.className = "pastille " + signalement.categorie;   // même couleur que l'épingle
  pastille.setAttribute("aria-hidden", "true");

  const texte = document.createElement("div");
  texte.className = "ligne-admin-texte";
  const titre = document.createElement("strong");
  titre.textContent = nom;
  const description = document.createElement("span");
  description.className = "ligne-admin-description";
  description.textContent = " – " + signalement.description;
  texte.append(titre, description, creerTempsPublication(signalement.created_at));

  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "bouton-supprimer";
  bouton.innerHTML = iconeSvg("poubelle");   // texte constant (voir icones.js)
  const texteBouton = document.createElement("span");
  texteBouton.className = "texte-bouton";
  texteBouton.textContent = "Supprimer";
  bouton.append(texteBouton);
  // Nom complet pour les lecteurs d'écran : on sait quel signalement on supprime
  bouton.setAttribute("aria-label", "Supprimer le signalement " + nom + " : " + signalement.description);
  bouton.addEventListener("click", function () {
    supprimerDepuisAdmin(signalement, bouton, texteBouton);
  });

  ligne.append(pastille, texte, bouton);
  return ligne;
}

// Supprime un signalement après confirmation, puis le retire de la page
async function supprimerDepuisAdmin(signalement, bouton, texteBouton) {
  const nom = CATEGORIES[signalement.categorie].nom;
  const confirme = window.confirm(
    "Supprimer définitivement ce signalement ?\n\n" + nom + " – " + signalement.description
  );
  if (!confirme) {
    return;
  }

  // Bouton désactivé pendant l'envoi, pour éviter un double clic
  bouton.disabled = true;
  texteBouton.textContent = "Suppression…";
  afficherMessageAdmin("", false);
  try {
    const efface = await supprimerSignalementAdmin(signalement.id, motDePasseAdmin);
    // Effacé maintenant, ou déjà effacé par un autre admin : dans les deux cas,
    // il n'existe plus dans la base, on le retire donc de la page (et de cette liste)
    retirerSignalement(signalement.id);
    afficherMessageAdmin(efface ? "Signalement supprimé." : "Ce signalement avait déjà été supprimé.", false);
  } catch (erreur) {
    if (erreur.code === ERREUR_MOT_DE_PASSE) {
      // Le mot de passe a été changé dans Supabase depuis la connexion : on se reconnecte
      motDePasseAdmin = null;
      afficherEtatAdmin();
      afficherErreurAdmin("Le mot de passe a changé. Reconnectez-vous.");
      champMotDePasse.focus();
      return;
    }
    console.error("Suppression impossible :", erreur);
    afficherMessageAdmin("Le signalement n'a pas pu être supprimé. Vérifiez votre connexion et réessayez.", true);
    bouton.disabled = false;
    texteBouton.textContent = "Supprimer";
  }
}

// La fenêtre s'ouvre par l'entrée « Administration » du menu rond (section 14)
document.querySelector("#btn-fermer-admin").addEventListener("click", function () {
  fenetreAdmin.close();
});

// À chaque fermeture (bouton ×, touche Échap), on efface ce qui a été tapé
fenetreAdmin.addEventListener("close", function () {
  champMotDePasse.value = "";
  afficherErreurAdmin("");
  afficherMessageAdmin("", false);
});


/* =========================================================================
 * 16. DÉMARRAGE
 * ========================================================================= */

chargerSignalements();
