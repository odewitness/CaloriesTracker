-- =============================================
-- ENREGISTRER_RECETTE — crée ou met à jour une recette ET remplace ses
-- ingrédients dans UNE transaction (saveRecette, src/hooks/useRecipes.js).
--
-- Problème corrigé : saveRecette supprimait les ingrédients puis les
-- réinsérait en deux requêtes. Une coupure réseau entre les deux laissait la
-- recette sans ingrédients.
--
-- security invoker (défaut) : les policies RLS « own » de `recettes` et
-- `recette_ingredients` s'appliquent. Même principe que
-- mark_planned_meal_eaten : jsonb_populate_record évite d'énumérer les
-- colonnes de nutriments, l'identité (id, user_id, recette_id, created_at) est
-- toujours forcée côté base.
--
-- p_recette_id null = création. Renvoie l'id de la recette.
-- À appliquer AVANT de mettre en ligne le code qui l'appelle.
-- =============================================

create or replace function enregistrer_recette(p_recette_id uuid, p_recette jsonb, p_ingredients jsonb)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  r recettes;
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  if jsonb_typeof(p_ingredients) is distinct from 'array' then
    raise exception 'ingrédients invalides';
  end if;

  r := jsonb_populate_record(null::recettes, p_recette);

  if p_recette_id is null then
    insert into recettes (
      user_id, nom, portions, poids_cru_g, poids_cuit_g, tare_g, categories, saisons,
      instructions, temps_preparation_min, temps_cuisson_min, temps_repos_min,
      source_type, source_valeur, source_page,
      energie_kcal, proteines, glucides, lipides, fibres, sel, sucres, acides_gras_satures
    ) values (
      auth.uid(), r.nom, r.portions, r.poids_cru_g, r.poids_cuit_g, r.tare_g, r.categories, r.saisons,
      r.instructions, r.temps_preparation_min, r.temps_cuisson_min, r.temps_repos_min,
      r.source_type, r.source_valeur, r.source_page,
      r.energie_kcal, r.proteines, r.glucides, r.lipides, r.fibres, r.sel, r.sucres, r.acides_gras_satures
    )
    returning id into v_id;
  else
    update recettes set
      nom = r.nom, portions = r.portions, poids_cru_g = r.poids_cru_g,
      poids_cuit_g = r.poids_cuit_g, tare_g = r.tare_g,
      categories = r.categories, saisons = r.saisons, instructions = r.instructions,
      temps_preparation_min = r.temps_preparation_min,
      temps_cuisson_min = r.temps_cuisson_min, temps_repos_min = r.temps_repos_min,
      source_type = r.source_type, source_valeur = r.source_valeur, source_page = r.source_page,
      energie_kcal = r.energie_kcal, proteines = r.proteines, glucides = r.glucides,
      lipides = r.lipides, fibres = r.fibres, sel = r.sel, sucres = r.sucres,
      acides_gras_satures = r.acides_gras_satures
    where id = p_recette_id and user_id = auth.uid()
    returning id into v_id;
    if v_id is null then
      raise exception 'recette introuvable ou non autorisée (id=%)', p_recette_id;
    end if;
    delete from recette_ingredients where recette_id = v_id and user_id = auth.uid();
  end if;

  -- created_at décalé d'une microseconde par ligne : la lecture trie dessus,
  -- l'ordre choisi dans le formulaire est donc conservé.
  insert into recette_ingredients
  select (jsonb_populate_record(
            null::recette_ingredients,
            item || jsonb_build_object(
              'id',         gen_random_uuid(),
              'recette_id', v_id,
              'user_id',    auth.uid(),
              'created_at', now() + ord * interval '1 microsecond'
            )
          )).*
  from jsonb_array_elements(p_ingredients) with ordinality as t(item, ord);

  return v_id;
end;
$$;

revoke execute on function enregistrer_recette(uuid, jsonb, jsonb) from public, anon;
grant execute on function enregistrer_recette(uuid, jsonb, jsonb) to authenticated;
