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
  logo: TRACE_EPINGLE,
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
    '<path d="M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3"/>'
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
