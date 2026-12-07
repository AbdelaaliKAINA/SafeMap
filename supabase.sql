-- =========================================================================
-- SafeMap — schéma Supabase
-- À exécuter une fois dans Supabase : SQL Editor > New query > Run
-- =========================================================================

-- 1. Table des signalements
--    Les contraintes CHECK protègent la base même si quelqu'un contourne le formulaire.
create table if not exists public.signalements (
  id          uuid primary key default gen_random_uuid(),
  categorie   text not null check (categorie in ('voirie', 'eclairage', 'securite', 'autre')),
  description text not null check (char_length(trim(description)) between 5 and 500),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  created_at  timestamptz not null default now()
);

-- 2. Sécurité au niveau des lignes (RLS) : activée, jamais désactivée
alter table public.signalements enable row level security;

-- 3. Politiques : tout le monde peut LIRE et AJOUTER un signalement.
--    Aucune politique UPDATE ni DELETE : avec la clé publique, personne ne peut
--    modifier ou effacer les signalements des autres. La modération se fait
--    depuis le tableau de bord Supabase (Table Editor) ou depuis le panel admin
--    du site, qui passe par la fonction protégée de la section 5.
drop policy if exists "lecture_publique" on public.signalements;
create policy "lecture_publique"
  on public.signalements
  for select
  to anon
  using (true);

drop policy if exists "ajout_public" on public.signalements;
create policy "ajout_public"
  on public.signalements
  for insert
  to anon
  with check (true);

-- 4. Temps réel : les nouveaux signalements apparaissent chez tout le monde sans recharger.
--    (Si une erreur indique que la table est déjà dans la publication, l'ignorer.)
alter publication supabase_realtime add table public.signalements;

-- 5. Administration : supprimer un signalement avec le mot de passe admin
--    Le mot de passe est vérifié ICI, par Supabase, et jamais dans le JavaScript :
--    le code du site est public (GitHub), un mot de passe écrit dedans serait lisible
--    par tout le monde. La table garde sa protection : toujours aucune politique DELETE.

-- 5a. Le mot de passe, écrit en dur dans une fonction.
--     Elle est rangée dans le schéma « prive », que l'API de Supabase n'expose pas :
--     personne ne peut l'appeler depuis le site pour lire le mot de passe.
--     ⚠ Remplacez CHANGEZ-MOI par votre mot de passe UNIQUEMENT dans le SQL Editor
--     de Supabase, jamais dans ce fichier : il est publié sur GitHub.
--     Tant que la valeur reste CHANGEZ-MOI, la connexion admin est refusée.
create schema if not exists prive;
revoke all on schema prive from public, anon, authenticated;

create or replace function prive.mot_de_passe_admin()
returns text
language sql
immutable
as $$
  select 'CHANGEZ-MOI'::text;
$$;
revoke all on function prive.mot_de_passe_admin() from public, anon, authenticated;

-- 5b. Vérifie un mot de passe : sert à la connexion au panel admin.
--     « security definer » : la fonction s'exécute avec les droits de son créateur,
--     elle peut donc lire prive.mot_de_passe_admin() à la place du visiteur.
--     Un mauvais mot de passe attend 1 seconde : cela ralentit les essais au hasard.
create or replace function public.verifier_admin(mot_de_passe text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if prive.mot_de_passe_admin() <> 'CHANGEZ-MOI'
     and mot_de_passe = prive.mot_de_passe_admin() then
    return true;
  end if;
  perform pg_sleep(1);
  return false;
end;
$$;

-- 5c. Supprime un signalement si le mot de passe est bon.
--     Mauvais mot de passe : erreur 28P01 (« invalid_password »), que le site reconnaît.
--     Retourne true si un signalement a bien été effacé, false s'il n'existait plus.
create or replace function public.supprimer_signalement(id_signalement uuid, mot_de_passe text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.verifier_admin(mot_de_passe) then
    raise exception 'Mot de passe administrateur incorrect' using errcode = '28P01';
  end if;
  delete from public.signalements where id = id_signalement;
  return found;
end;
$$;

-- Seules ces deux fonctions sont appelables avec la clé publique du site
revoke all on function public.verifier_admin(text) from public;
revoke all on function public.supprimer_signalement(uuid, text) from public;
grant execute on function public.verifier_admin(text) to anon, authenticated;
grant execute on function public.supprimer_signalement(uuid, text) to anon, authenticated;

-- Pour une vraie mise en production : ajouter Supabase Auth, une colonne user_id
-- et des politiques UPDATE/DELETE limitées au propriétaire (auth.uid() = user_id).
