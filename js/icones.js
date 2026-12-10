/* =========================================================================
 * SafeMap — icônes SVG
 * Remplacent les emojis : même rendu sur tous les appareils, et elles
 * prennent la couleur du texte (currentColor).
 * Tracés tirés de Lucide (https://lucide.dev, licence ISC).
 *
 * Ce script ajoute au début de la page une « planche » de symboles SVG
 * invisibles. Une icône s'affiche ensuite avec :
 *   <svg class="icone"><use href="#ic-voirie"></use></svg>
 * Il doit être chargé AVANT app.js et vue3d.js.
 * ========================================================================= */

// Épingle de carte : sert à la catégorie « Autre » et au logo
const TRACE_EPINGLE =
  '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/>' +
  '<circle cx="12" cy="10" r="3"/>';

const ICONES = {
  // Lucide « construction » : barrière de chantier
  voirie:
    '<rect x="2" y="6" width="20" height="8" rx="1"/>' +
    '<path d="M17 14v7M7 14v7M17 3v3M7 3v3M10 14 2.3 6.3M14 6l7.7 7.7M8 6l8 8"/>',
  // Lucide « lightbulb » : ampoule
  eclairage:
    '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/>' +
    '<path d="M9 18h6M10 22h4"/>',
  // Lucide « shield-alert » : bouclier avec point d'exclamation
  securite:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>' +
    '<path d="M12 8v4M12 16h.01"/>',
  // Lucide « map-pin »
  autre: TRACE_EPINGLE,
  // Logo : une épingle posée sur deux couches de carte
  logo:
    '<path d="M17.5 7.5c0 3.6-4 7.2-5.1 8.1a.7.7 0 0 1-.8 0C10.5 14.7 6.5 11.1 6.5 7.5a5.5 5.5 0 0 1 11 0"/>' +
    '<circle cx="12" cy="7.5" r="2"/>' +
    '<path d="M6.5 13.4 3.5 15 12 19.2l8.5-4.2-3-1.6"/>' +
    '<path d="m3.5 18.3 8.5 4.2 8.5-4.2"/>',
  // Lucide « locate » : viseur, pour le bouton « Ma position »
  position:
    '<path d="M2 12h3M19 12h3M12 2v3M12 19v3"/>' +
    '<circle cx="12" cy="12" r="7"/>',
  // Lucide « x » : croix, pour fermer la fenêtre du formulaire
  fermer:
    '<path d="M18 6 6 18M6 6l12 12"/>',
  // Lucide « arrow-left » : flèche, pour le lien « Carte 2D » de la vue 3D
  retour:
    '<path d="m12 19-7-7 7-7M19 12H5"/>',
  // Lucide « plus » : point choisi pour un nouveau signalement
  nouveau:
    '<path d="M5 12h14M12 5v14"/>',
  // Lucide « chart-column » : graphique en colonnes, pour le bouton « Statistiques »
  statistiques:
    '<path d="M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3"/>',

  // --- Icônes de l'interface (barre du haut, menu de gauche, titres des panneaux) ---
  // Lucide « house » : entrée « Carte interactive » du menu
  accueil:
    '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/>' +
    '<path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  // Lucide « chart-no-axes-column » : trois barres, entrée « Statistiques » du menu
  barres:
    '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  // Lucide « layers » : entrée « Analyse territoriale » (vue 3D)
  couches:
    '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/>' +
    '<path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/>' +
    '<path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
  // Lucide « info » : entrée « À propos du projet »
  info:
    '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  // Lucide « users » : titre « Signalements citoyens »
  citoyens:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>' +
    '<path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  // Lucide « circle-plus » : bouton « Faire un signalement »
  ajouter:
    '<circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/>',
  // Lucide « funnel » : titre « Filtres »
  filtre:
    '<path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/>',
  // Lucide « clock » : titre « Signalements récents »
  horloge:
    '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  // Lucide « calendar » : devant le temps de chaque signalement de la liste
  calendrier:
    '<path d="M8 2v4M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  // Lucide « building-2 » : devant « Projet de recherche » dans la barre du haut
  immeuble:
    '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/>' +
    '<path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2M10 6h4M10 10h4M10 14h4M10 18h4"/>',
  // Lucide « search » : loupe de la recherche
  loupe:
    '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  // Lucide « chevron-down » : flèche du menu rond
  chevron:
    '<path d="m6 9 6 6 6-6"/>',
  // Lucide « panel-left-close » et « panel-left-open » : replier et déplier le menu de gauche
  "replier-menu":
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18M16 15l-3-3 3-3"/>',
  "deplier-menu":
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18M14 9l3 3-3 3"/>',

  // --- Icônes du panel admin ---
  // Lucide « lock » : cadenas, titre de la fenêtre « Administration »
  cadenas:
    '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  // Lucide « trash-2 » : poubelle, bouton « Supprimer » d'un signalement
  poubelle:
    '<path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6"/>',
  // Lucide « log-out » : porte et flèche, bouton « Se déconnecter »
  deconnexion:
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'
};

// Ajoute la planche de symboles au tout début du <body>
(function ajouterPlancheIcones() {
  let symboles = "";
  Object.keys(ICONES).forEach(function (nom) {
    symboles += '<symbol id="ic-' + nom + '" viewBox="0 0 24 24">' + ICONES[nom] + "</symbol>";
  });
  document.body.insertAdjacentHTML(
    "afterbegin",
    '<svg class="planche-icones" aria-hidden="true">' + symboles + "</svg>"
  );
})();

// Renvoie le code HTML d'une icône (texte constant, sans donnée saisie par l'utilisateur)
function iconeSvg(nom) {
  return '<svg class="icone" aria-hidden="true" focusable="false"><use href="#ic-' + nom + '"></use></svg>';
}
