/*
 * Enregistrement des signalements dans Supabase
 * ---------------------------------------------
 * Ce fichier reçoit un signalement déjà vérifié par le formulaire (voir app.js)
 * et l'enregistre dans la table signalements.
 * Il contient aussi les appels du panel admin (section 2) : vérifier le mot de
 * passe et supprimer un signalement.
 */

/* =========================================================================
 * 1. ENREGISTREMENT D'UN SIGNALEMENT
 * ========================================================================= */

// Envoie le signalement { categorie, description, lat, lng } dans la table Supabase.
// La date (created_at) et l'identifiant (id) sont ajoutés par la base elle-même.
// Retourne la ligne créée (avec son vrai id) : app.js s'en sert pour ne pas
// afficher deux fois le même signalement quand le temps réel le renvoie aussi.
// En cas d'échec, l'erreur est relancée : app.js l'attrape pour prévenir la personne.
async function enregistrerSignalement(signalement) {
    const { data, error } = await supabaseClient
    .from('signalements')
    .insert([{
        categorie : signalement.categorie,
        description : signalement.description,
        lat : signalement.lat,
        lng : signalement.lng
    }])
    .select()   // demande à Supabase de renvoyer la ligne créée
    .single();  // une seule ligne : on reçoit un objet plutôt qu'un tableau

    if (error) {
        throw error;
    }
    return data;
}


/* =========================================================================
 * 2. ADMINISTRATION (panel admin)
 * ========================================================================= */

// Le mot de passe n'est jamais écrit dans ce fichier : il est vérifié par
// Supabase, dans les fonctions SQL de la section 5 de supabase.sql.
// .rpc() appelle une fonction SQL, comme .from() interroge une table.

// Code d'erreur renvoyé par supprimer_signalement quand le mot de passe est faux
const ERREUR_MOT_DE_PASSE = '28P01';

// Demande à Supabase si le mot de passe admin est le bon.
// Retourne true ou false. En cas de problème réseau, l'erreur est relancée.
async function verifierMotDePasseAdmin(motDePasse) {
    const { data, error } = await supabaseClient
    .rpc('verifier_admin', { mot_de_passe: motDePasse });

    if (error) {
        throw error;
    }
    return data === true;
}

// Supprime un signalement de la base, si le mot de passe admin est le bon.
// Retourne true si le signalement a été effacé, false s'il n'existait déjà plus.
// En cas d'échec, l'erreur est relancée ; error.code vaut ERREUR_MOT_DE_PASSE
// si le mot de passe a été refusé.
async function supprimerSignalementAdmin(id, motDePasse) {
    const { data, error } = await supabaseClient
    .rpc('supprimer_signalement', { id_signalement: id, mot_de_passe: motDePasse });

    if (error) {
        throw error;
    }
    return data === true;
}

