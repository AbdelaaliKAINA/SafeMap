"use strict";

const formateurTempsPublication = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });

// Convertit created_at en durée relative française, des secondes aux années.
// Retourne « Date inconnue » si l'horodatage est absent ou invalide.
function formaterTempsPublication(createdAt) {
  if (createdAt === null || createdAt === undefined || createdAt === "") {
    return "Date inconnue";
  }
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) {
    return "Date inconnue";
  }

  const secondes = (date.getTime() - Date.now()) / 1000;
  const valeurAbsolue = Math.abs(secondes);
  if (valeurAbsolue < 60) {
    return formateurTempsPublication.format(Math.round(secondes), "second");
  }
  if (valeurAbsolue < 3600) {
    return formateurTempsPublication.format(Math.round(secondes / 60), "minute");
  }
  if (valeurAbsolue < 86400) {
    return formateurTempsPublication.format(Math.round(secondes / 3600), "hour");
  }
  if (valeurAbsolue < 2592000) {
    return formateurTempsPublication.format(Math.round(secondes / 86400), "day");
  }
  if (valeurAbsolue < 31536000) {
    return formateurTempsPublication.format(Math.round(secondes / 2592000), "month");
  }
  return formateurTempsPublication.format(Math.round(secondes / 31536000), "year");
}

function creerTempsPublication(createdAt) {
  const temps = document.createElement("time");
  temps.className = "temps-publication";
  const date = new Date(createdAt);

  if (createdAt !== null && createdAt !== undefined && createdAt !== "" &&
      Number.isFinite(date.getTime())) {
    temps.dateTime = date.toISOString();
    temps.textContent = formaterTempsPublication(date);
  } else {
    temps.textContent = "Date inconnue";
  }

  return temps;
}

function actualiserTempsPublications() {
  document.querySelectorAll(".temps-publication[datetime]").forEach(function (temps) {
    temps.textContent = formaterTempsPublication(temps.dateTime);
  });
}

setInterval(actualiserTempsPublications, 60000);
document.addEventListener("visibilitychange", function () {
  if (!document.hidden) {
    actualiserTempsPublications();
  }
});
