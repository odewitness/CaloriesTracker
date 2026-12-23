-- =============================================
-- RÉPARATION — fibres restées sur l'ancien grammage
-- Écrit le 2026-12-23. À exécuter UNE SEULE FOIS, APRÈS la mise en ligne de la
-- correction de EditableFoodRow.jsx.
--
-- Changer un grammage dans une liste recalculait tout sauf les fibres. On ne
-- touche qu'aux lignes Ciqual dont les kcal correspondent au grammage mais pas
-- les fibres, puis aux recettes qui contiennent ces ingrédients, puis aux
-- lignes de journal qui portaient l'ancienne valeur de ces recettes.
-- La création du schéma de sauvegarde fait échouer un second passage.
-- =============================================
begin;

create schema sauvegarde_fibres_20261223;

create function pg_temp.fibres_fausses(f numeric, kcal numeric, q numeric, cf numeric, ck numeric)
returns boolean language sql immutable as $$
  select q > 0 and cf is not null
    and abs(coalesce(f, 0) - cf * q / 100) > greatest(0.06, 0.02 * cf * q / 100)
    and abs(kcal - ck * q / 100) <= greatest(1, 0.02 * kcal)
$$;

create table sauvegarde_fibres_20261223.journal as
  select j.id, j.fibres, round(c.fibres * j.qty_g / 100, 2) as nouveau
  from public.journal j join public.ciqual c on c.alim_code::text = j.food_ref_id
  where j.food_source = 'ciqual' and pg_temp.fibres_fausses(j.fibres, j.energie_kcal, j.qty_g, c.fibres, c.energie_kcal);

create table sauvegarde_fibres_20261223.recette_ingredients as
  select i.id, i.recette_id, i.fibres, round(c.fibres * i.qty_g / 100, 2) as nouveau
  from public.recette_ingredients i join public.ciqual c on c.alim_code::text = i.food_ref_id
  where i.food_source = 'ciqual' and pg_temp.fibres_fausses(i.fibres, i.energie_kcal, i.qty_g, c.fibres, c.energie_kcal);

update public.recette_ingredients i set fibres = s.nouveau
  from sauvegarde_fibres_20261223.recette_ingredients s where s.id = i.id;

create table sauvegarde_fibres_20261223.recettes as
  select r.id, r.fibres, round(sum(coalesce(i.fibres, 0))
    / coalesce(nullif(r.poids_cuit_g, 0), nullif(r.poids_cru_g, 0), sum(i.qty_g)) * 100, 2) as nouveau
  from public.recettes r join public.recette_ingredients i on i.recette_id = r.id
  where r.id in (select recette_id from sauvegarde_fibres_20261223.recette_ingredients)
  group by r.id;

insert into sauvegarde_fibres_20261223.journal
  select j.id, j.fibres, round(r.nouveau * j.qty_g / 100, 2)
  from public.journal j join sauvegarde_fibres_20261223.recettes r on r.id::text = j.food_ref_id
  where j.food_source = 'recette'
    and abs(j.fibres - r.fibres * j.qty_g / 100) <= 0.06 + 0.01 * j.fibres;

update public.recettes r set fibres = s.nouveau
  from sauvegarde_fibres_20261223.recettes s where s.id = r.id;
update public.journal j set fibres = s.nouveau
  from sauvegarde_fibres_20261223.journal s where s.id = j.id;

-- Repas types : mêmes fibres, et l'aliment dont toutes les valeurs ont été
-- effacées avec son grammage est recalculé depuis Ciqual.
create function pg_temp.reparer_item(o jsonb) returns jsonb language sql stable as $$
  select case
    when o ->> 'food_source' is distinct from 'ciqual' or c.alim_code is null
      or coalesce((o ->> 'qty_g')::numeric, 0) <= 0 then o
    when o ->> 'energie_kcal' is null then o || coalesce((
      select jsonb_object_agg(k.key, round(k.value::text::numeric * (o ->> 'qty_g')::numeric / 100, 4))
      from jsonb_each(to_jsonb(c)) k
      where o ? k.key and jsonb_typeof(o -> k.key) = 'null' and jsonb_typeof(k.value) = 'number'), '{}'::jsonb)
    when pg_temp.fibres_fausses((o ->> 'fibres')::numeric, (o ->> 'energie_kcal')::numeric,
      (o ->> 'qty_g')::numeric, c.fibres, c.energie_kcal)
      then o || jsonb_build_object('fibres', round(c.fibres * (o ->> 'qty_g')::numeric / 100, 2))
    else o end
  from (select 1) x left join public.ciqual c on c.alim_code::text = o ->> 'food_ref_id'
$$;

create table sauvegarde_fibres_20261223.repas_types as
  select t.id, t.items, n.items as nouveau
  from public.repas_types t
  cross join lateral (
    select jsonb_agg(pg_temp.reparer_item(i) order by ord) as items
    from jsonb_array_elements(t.items) with ordinality as e(i, ord)) n
  where jsonb_typeof(t.items) = 'array' and jsonb_array_length(t.items) > 0
    and n.items is distinct from t.items;
update public.repas_types t set items = s.nouveau
  from sauvegarde_fibres_20261223.repas_types s where s.id = t.id;

commit;
