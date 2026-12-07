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
  listeVide:     document.querySelector("#liste-vide")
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

// Contrôle de couches : une petite boîte en haut à droite pour choisir le fond de carte.
// Les fonds sont des « couches de base » : un seul est affiché à la fois (boutons radio).
// Sur petit écran, la boîte reste repliée en icône pour ne pas cacher la carte.
const petitEcran = typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 850px)").matches;

const controleFonds = L.control.layers(
  { "Plan": fondPlan, "Satellite": fondSatellite },
  null,                                   // pas de couches superposées : les filtres s'en chargent
  { position: "topright", collapsed: petitEcran }
).addTo(carte);

// Lien « Vue 3D » placé dans la même boîte, sous Plan et Satellite : tous les
// réglages d'affichage de la carte sont ainsi réunis au même endroit.
// Leaflet ne vide que les sous-listes des fonds quand il les met à jour :
// le lien, ajouté à la fin de la liste, n'est donc jamais effacé.
const lienVue3D = document.createElement("a");
lienVue3D.className = "lien-vue-3d";
lienVue3D.href = "vue3d.html";   // page de la vue 3D, faite avec MapLibre GL JS
lienVue3D.textContent = "Vue 3D";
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
  // Accord au pluriel à partir de 2 (« 1 signalement », « 3 signalements »)
  elements.compteurTotal.textContent = signalements.length +
    (signalements.length > 1 ? " signalements" : " signalement");
  const categoriesVisibles = new Set(
    casesFiltres.filter(function (caseFiltre) {
      return caseFiltre.checked;
    }).map(function (caseFiltre) {
      return caseFiltre.value;
    })
  );
  const visibles = signalements.filter(function (signalement) {
    return categoriesVisibles.has(signalement.categorie);
  });
  elements.compteurVisibles.textContent = visibles.length;
  elements.compteurFiltre.hidden = visibles.length === signalements.length;

  // La liste suit les mêmes filtres que la carte et les compteurs
  afficherListe(visibles);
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

// Ouvre un canal qui écoute les ajouts (INSERT) dans la table « signalements ».
// Quand une autre personne publie un signalement, Supabase nous l'envoie
// immédiatement et on l'ajoute à la carte, sans recharger la page.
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
  elements.listeVide.textContent = signalements.length === 0
    ? "Aucun signalement à afficher."
    : "Aucun signalement dans les catégories cochées.";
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

  const titre = document.createElement("strong");
  titre.textContent = infos.nom;

  const texte = document.createElement("span");
  texte.className = "fiche-description";
  texte.textContent = signalement.description;

  // Temps relatif (« il y a 5 minutes »), actualisé chaque minute par temps-publication.js
  bouton.append(pastille, titre, texte, creerTempsPublication(signalement.created_at));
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
 * 13. DÉMARRAGE
 * ========================================================================= */

chargerSignalements();
