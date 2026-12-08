/*
 * SafeMap — vue 3D des signalements
 * ---------------------------------
 * Cette page affiche les mêmes signalements que la carte 2D (Leaflet), mais sur
 * une carte 3D faite avec MapLibre GL JS : la carte est inclinée et les
 * bâtiments sont dessinés en volume grâce aux tuiles vectorielles d'OpenFreeMap
 * (gratuites, sans clé ni inscription).
 *
 * Pourquoi une deuxième bibliothèque ? Leaflet assemble des images plates
 * (tuiles « raster ») : il ne sait faire que de la 2D. MapLibre dessine la carte
 * avec WebGL à partir de données vectorielles, ce qui permet l'inclinaison, la
 * rotation et les bâtiments en 3D. La carte principale reste en Leaflet ;
 * cette page sert de vue complémentaire, en lecture seule.
 *
 * Sections :
 *   1. Constantes
 *   2. Références DOM et outils
 *   3. Création de la carte 3D
 *   4. Bâtiments en 3D
 *   5. Marqueurs des signalements
 *   6. Chargement depuis Supabase et temps réel
 *   7. Fond satellite
 *   8. Démarrage
 */

"use strict";

/* =========================================================================
 * 1. CONSTANTES
 * ========================================================================= */

// Attention : MapLibre utilise l'ordre [longitude, latitude],
// alors que Leaflet utilise [latitude, longitude].
const CENTRE_3D = [-71.0527, 48.4204]; // campus de l'UQAC, Chicoutimi

// Style de carte OpenFreeMap « Liberty » : il contient les bâtiments avec leur hauteur
const STYLE_3D = "https://tiles.openfreemap.org/styles/liberty";

// Mêmes catégories que la carte 2D (js/app.js)
// (la clé est aussi le nom de l'icône SVG, voir js/icones.js)
const CATEGORIES = {
  voirie:    { nom: "Voirie" },
  eclairage: { nom: "Éclairage" },
  securite:  { nom: "Sécurité" },
  autre:     { nom: "Autre" }
};

const DESCRIPTION_MIN = 5;
const DESCRIPTION_MAX = 500;
const DUREE_NOTIFICATION = 5000;

// Images satellite Esri World Imagery (les mêmes que sur la carte 2D).
// Attention : ce service place {y} AVANT {x} dans l'adresse des tuiles.
const TUILES_SATELLITE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";


/* =========================================================================
 * 2. RÉFÉRENCES DOM ET OUTILS
 * ========================================================================= */

const elements = {
  mode:         document.querySelector("#mode"),
  conteneur:    document.querySelector("#carte-3d"),
  choixFond:    document.querySelectorAll("input[name='fond-3d']"),
  notification: document.querySelector("#notification")
};

let minuterieNotification = null;
let carte3d = null;
// id d'un signalement → son marqueur MapLibre : évite les doublons,
// et permet de retirer le marqueur quand un admin supprime le signalement
const marqueursParId = new Map();

// Affiche un message temporaire en bas de l'écran (annoncé aussi aux lecteurs d'écran)
function notifier(message) {
  elements.notification.textContent = message;
  elements.notification.hidden = false;
  clearTimeout(minuterieNotification);
  minuterieNotification = setTimeout(function () {
    elements.notification.hidden = true;
  }, DUREE_NOTIFICATION);
}

// Affiche l'état de la connexion dans la barre du haut, comme sur la carte 2D.
// etat (local, chargement, partage ou secours) donne la couleur du point (voir .mode dans style.css)
function afficherMode(texte, etat) {
  elements.mode.textContent = texte;
  elements.mode.dataset.etat = etat;
}

// Même vérification que la carte 2D : on n'affiche que des signalements valides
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

// La 3D a besoin de WebGL (la carte graphique du navigateur). Certains vieux
// appareils ou navigateurs ne l'ont pas : on le vérifie avant de créer la carte.
function webglDisponible() {
  try {
    const canevas = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext &&
      (canevas.getContext("webgl") || canevas.getContext("experimental-webgl")));
  } catch (erreur) {
    return false;
  }
}

// Remplace la carte par un message quand la 3D est impossible
function afficherErreur3D(message) {
  const texte = document.createElement("p");
  texte.className = "erreur-3d";
  texte.textContent = message;
  elements.conteneur.replaceChildren(texte);
  afficherMode("3D indisponible", "secours");
}


/* =========================================================================
 * 3. CRÉATION DE LA CARTE 3D
 * ========================================================================= */

function creerCarte3D() {
  carte3d = new maplibregl.Map({
    container: "carte-3d",
    style: STYLE_3D,
    center: CENTRE_3D,
    zoom: 15.5,
    pitch: 60,      // inclinaison de la caméra en degrés (0 = vue de dessus)
    bearing: -20,   // rotation de la carte en degrés (0 = nord en haut)
    maxPitch: 70
  });

  // Boutons zoom + boussole ; visualizePitch fait pencher la boussole avec la carte
  carte3d.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  carte3d.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

  carte3d.on("load", function () {
    ajouterBatiments3D();
    ajouterFondSatellite();
    chargerSignalements();
  });

  // Erreur de chargement (tuiles, style…) : on prévient sans bloquer la page
  carte3d.on("error", function (evenement) {
    console.warn("Carte 3D :", evenement.error);
  });
}


/* =========================================================================
 * 4. BÂTIMENTS EN 3D
 * ========================================================================= */

// Le style Liberty contient déjà une couche de bâtiments en volume (type
// « fill-extrusion »). Par sécurité, si elle n'existe pas, on l'ajoute nous-mêmes
// à partir des données « building » des tuiles OpenFreeMap (source « openmaptiles »).
function ajouterBatiments3D() {
  const dejaEn3D = carte3d.getStyle().layers.some(function (couche) {
    return couche.type === "fill-extrusion";
  });
  if (dejaEn3D || !carte3d.getSource("openmaptiles")) {
    return;
  }
  carte3d.addLayer({
    id: "batiments-3d",
    type: "fill-extrusion",          // extrusion : un polygone devient un volume
    source: "openmaptiles",
    "source-layer": "building",
    minzoom: 14,
    paint: {
      "fill-extrusion-color": "#dfe5e5",
      // hauteur du bâtiment en mètres (10 m si elle n'est pas connue)
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 10],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": 0.85
    }
  });
}


/* =========================================================================
 * 5. MARQUEURS DES SIGNALEMENTS
 * ========================================================================= */

// Contenu de la fenêtre d'information, créé avec textContent (jamais innerHTML)
function creerContenuPopup(signalement) {
  const infos = CATEGORIES[signalement.categorie];
  const contenu = document.createElement("div");
  const titre = document.createElement("strong");
  titre.textContent = infos.nom;
  const texte = document.createElement("p");
  texte.textContent = signalement.description;
  // Le temps relatif est actualisé par le script partagé temps-publication.js.
  contenu.append(titre, texte, creerTempsPublication(signalement.created_at));
  return contenu;
}

// Crée l'épingle HTML d'un signalement : même apparence que sur la carte 2D
// (classes .marqueur et .marqueur-epingle de style.css).
function creerElementMarqueur(signalement) {
  const infos = CATEGORIES[signalement.categorie];
  const element = document.createElement("div");
  element.className = "marqueur " + signalement.categorie;
  element.tabIndex = 0;                       // atteignable au clavier
  element.setAttribute("role", "button");
  element.setAttribute("aria-label", "Signalement " + infos.nom + " : " + signalement.description);

  const epingle = document.createElement("span");
  epingle.className = "marqueur-epingle";
  epingle.setAttribute("aria-hidden", "true");
  const symbole = document.createElement("span");
  symbole.className = "marqueur-symbole";
  // innerHTML sans risque ici : iconeSvg() renvoie un texte constant, jamais une saisie
  symbole.innerHTML = iconeSvg(signalement.categorie);
  epingle.append(symbole);
  element.append(epingle);
  return element;
}

// Place un signalement sur la carte 3D (une seule fois par id)
function ajouterMarqueur(signalement) {
  if (marqueursParId.has(signalement.id)) {
    return false;
  }

  const element = creerElementMarqueur(signalement);
  const fenetre = new maplibregl.Popup({ offset: 38 }).setDOMContent(creerContenuPopup(signalement));
  const marqueur = new maplibregl.Marker({
    element: element,
    anchor: "center",
    offset: [0, -24]   // remonte l'épingle pour que sa pointe soit sur le lieu exact
  })
    .setLngLat([signalement.lng, signalement.lat])   // ordre [longitude, latitude]
    .setPopup(fenetre)
    .addTo(carte3d);
  marqueursParId.set(signalement.id, marqueur);

  // Au clavier : Entrée ou Espace ouvre la fenêtre d'information
  element.addEventListener("keydown", function (evenement) {
    if (evenement.key === "Enter" || evenement.key === " ") {
      evenement.preventDefault();
      marqueur.togglePopup();
    }
  });
  return true;
}

// Retire le marqueur d'un signalement supprimé par un admin.
// remove() enlève aussi sa fenêtre d'information si elle était ouverte.
function retirerMarqueur(id) {
  const marqueur = marqueursParId.get(id);
  if (!marqueur) {
    return;
  }
  marqueur.remove();
  marqueursParId.delete(id);
}


/* =========================================================================
 * 6. CHARGEMENT DEPUIS SUPABASE ET TEMPS RÉEL
 * ========================================================================= */

async function chargerSignalements() {
  if (!window.supabaseClient) {
    afficherMode("Mode local", "local");
    notifier("Supabase indisponible : aucun signalement à afficher.");
    return;
  }

  try {
    const { data, error } = await supabaseClient
      .from("signalements")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      throw error;
    }

    const valides = data.filter(estSignalementValide);
    valides.forEach(ajouterMarqueur);
    afficherMode("Synchronisé", "partage");
    // Accord au pluriel à partir de 2 (« 0 signalement affiché », « 3 signalements affichés »)
    notifier(valides.length + (valides.length > 1 ? " signalements affichés" : " signalement affiché") + " en 3D.");
    ecouterNouveauxSignalements();
  } catch (erreur) {
    afficherMode("Mode local (secours)", "secours");
    notifier("Impossible de charger les signalements.");
    console.error("Supabase :", erreur);
  }
}

// Comme sur la carte 2D : un signalement publié ailleurs apparaît sans recharger
function ecouterNouveauxSignalements() {
  supabaseClient
    .channel("signalements-vue-3d")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "signalements" },
      function (changement) {
        const nouveau = changement.new;
        if (estSignalementValide(nouveau) && ajouterMarqueur(nouveau)) {
          notifier("Nouveau signalement : " + CATEGORIES[nouveau.categorie].nom);
        }
      }
    )
    // Un signalement supprimé depuis le panel admin disparaît aussi de la 3D.
    // Pour une suppression, Supabase n'envoie que l'id de l'ancienne ligne (old).
    .on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "signalements" },
      function (changement) {
        if (changement.old && changement.old.id) {
          retirerMarqueur(changement.old.id);
        }
      }
    )
    .subscribe(function (etat) {
      if (etat !== "SUBSCRIBED") {
        console.warn("Temps réel :", etat);
      }
    });
}


/* =========================================================================
 * 7. FOND SATELLITE
 * ========================================================================= */

// Ajoute les images satellite comme une couche « raster » (des images, pas des
// données vectorielles), cachée au départ. Elle est insérée SOUS les bâtiments 3D
// et les noms de rues : on garde ainsi les volumes et les étiquettes par-dessus.
function ajouterFondSatellite() {
  carte3d.addSource("satellite", {
    type: "raster",
    tiles: [TUILES_SATELLITE],
    tileSize: 256,
    maxzoom: 18,   // au-delà, MapLibre agrandit les images du niveau 18
    attribution: 'Images &copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics'
  });

  // Première couche de bâtiments 3D ou de texte : le satellite se place juste avant
  const premiereCoucheDessus = carte3d.getStyle().layers.find(function (couche) {
    return couche.type === "fill-extrusion" || couche.type === "symbol";
  });

  carte3d.addLayer({
    id: "fond-satellite",
    type: "raster",
    source: "satellite",
    layout: { visibility: "none" }   // caché tant qu'on n'a pas choisi « Satellite »
  }, premiereCoucheDessus ? premiereCoucheDessus.id : undefined);

  // Les boutons radio « Plan » / « Satellite » affichent ou cachent cette couche
  elements.choixFond.forEach(function (bouton) {
    bouton.addEventListener("change", function () {
      const satellite = bouton.value === "satellite" && bouton.checked;
      carte3d.setLayoutProperty("fond-satellite", "visibility", satellite ? "visible" : "none");
    });
  });
}


/* =========================================================================
 * 8. DÉMARRAGE
 * ========================================================================= */

if (typeof window.maplibregl === "undefined") {
  afficherErreur3D("La bibliothèque 3D n'a pas pu être chargée. Vérifiez votre connexion Internet.");
} else if (!webglDisponible()) {
  afficherErreur3D("Votre navigateur ne permet pas l'affichage en 3D (WebGL indisponible). Utilisez la carte 2D.");
} else {
  creerCarte3D();
}
