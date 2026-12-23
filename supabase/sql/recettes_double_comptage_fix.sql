-- =============================================
-- RÉPARATION — sucres, sel et AG saturés des recettes comptés deux fois
-- Écrit le 2026-12-23. À exécuter UNE SEULE FOIS, APRÈS la mise en ligne de la
-- correction de sumIngredients (src/hooks/useRecipes.js) : exécuté avant, les
-- nouvelles saisies resteraient doublées.
--
-- Le bug existe depuis la création des recettes (2026-06-28) : toute ligne dont
-- food_source = 'recette' est donc concernée. La création du schéma de
-- sauvegarde fait échouer un second passage (pas de double division).
-- =============================================
begin;

-- Hors du schéma public : non exposé par l'API.
create schema sauvegarde_recettes_20261223;
create table sauvegarde_recettes_20261223.recettes as
  select id, sucres, sel, acides_gras_satures from public.recettes;
create table sauvegarde_recettes_20261223.journal as
  select id, sucres, sel, acides_gras_satures from public.journal where food_source = 'recette';
create table sauvegarde_recettes_20261223.partages_recettes as
  select id, sucres, sel, acides_gras_satures from public.partages_recettes;
create table sauvegarde_recettes_20261223.repas_planifies as
  select id, items from public.repas_planifies
  where items @> '[{"food_source":"recette"}]';
create table sauvegarde_recettes_20261223.favoris as
  select id, food_data from public.favoris where food_source = 'recette';

update public.recettes set sucres = round(sucres / 2, 2), sel = round(sel / 2, 2),
  acides_gras_satures = round(acides_gras_satures / 2, 2);
update public.journal set sucres = round(sucres / 2, 4), sel = round(sel / 2, 4),
  acides_gras_satures = round(acides_gras_satures / 2, 4) where food_source = 'recette';
update public.partages_recettes set sucres = round(sucres / 2, 2), sel = round(sel / 2, 2),
  acides_gras_satures = round(acides_gras_satures / 2, 2);

create function pg_temp.moitie(o jsonb) returns jsonb language sql immutable as $$
  select o || coalesce((
    select jsonb_object_agg(k, round((o ->> k)::numeric / 2, 4))
    from unnest(array['sucres', 'sel', 'acides_gras_satures']) k
    where jsonb_typeof(o -> k) = 'number'), '{}'::jsonb)
$$;

update public.repas_planifies p set items = (
  select jsonb_agg(case when i ->> 'food_source' = 'recette' then pg_temp.moitie(i) else i end order by n)
  from jsonb_array_elements(p.items) with ordinality as t(i, n))
where p.items @> '[{"food_source":"recette"}]';
update public.favoris set food_data = pg_temp.moitie(food_data) where food_source = 'recette';

commit;
