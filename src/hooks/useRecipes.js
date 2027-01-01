import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { fetchAllRows } from '../lib/fetchAllRows'
import { sumIngredients, calcPer100g } from '../lib/recipeNutrition'

export { sumIngredients, calcPer100g }

// ─────────────────────────────────────────────────────────────────────────────
// useRecipes — charge la liste des recettes de l'utilisateur, ainsi que les
// noms d'ingrédients de chaque recette (pour permettre la recherche par
// ingrédient dans ManualPage sans recharger le détail de chaque recette).
// ─────────────────────────────────────────────────────────────────────────────
export function useRecipes() {
  const { user } = useAuth()
  const [recettes, setRecettes]                         = useState([])
  const [ingredientsByRecette, setIngredientsByRecette]  = useState({})
  const [loading, setLoading]                            = useState(true)

  const load = useCallback(async () => {
    if (!user) { setRecettes([]); setIngredientsByRecette({}); setLoading(false); return }
    setLoading(true)
    const [recettesData, ingredientsData] = await Promise.all([
      // fetchAllRows ici aussi : au-delà de 1000 recettes, les plus anciennes
      // disparaissaient de la liste.
      fetchAllRows(() => supabase
        .from('recettes')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
      ).catch(e => { console.error('useRecipes recettes :', e); return [] }),
      // food_name + qty_g : utile pour la recherche ET pour l'affichage inline ;
      // source, référence, glucides et sucres : charge glycémique et FODMAP
      // d'une portion.
      // (fetchAllRows : au-delà de 1000 ingrédients, une requête simple en perd).
      fetchAllRows(() => supabase
        .from('recette_ingredients')
        .select('recette_id, food_name, qty_g, food_source, food_ref_id, glucides, fructose, glucose, lactose, polyols')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
      ).catch(e => { console.error('useRecipes ingrédients :', e); return [] }),
    ])
    setRecettes(recettesData || [])

    const grouped = {}
    for (const ing of ingredientsData || []) {
      if (!grouped[ing.recette_id]) grouped[ing.recette_id] = []
      const { recette_id, ...fields } = ing
      grouped[recette_id].push(fields)
    }
    setIngredientsByRecette(grouped)
    setLoading(false)
  }, [user])

  // ... reste inchangé (useEffect, deleteRecette, return)

  useEffect(() => { load() }, [load])

  // ── Supprimer une recette (cascade sur les ingrédients via FK) ────────────
  const deleteRecette = async (id) => {
    const { error } = await supabase
      .from('recettes')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id)
    if (!error) setRecettes(r => r.filter(x => x.id !== id))
    return { error }
  }

  return { recettes, ingredientsByRecette, loading, deleteRecette, refetch: load }
}

// ─────────────────────────────────────────────────────────────────────────────
// useRecetteDetail — charge une recette + ses ingrédients
// ─────────────────────────────────────────────────────────────────────────────
export function useRecetteDetail(recetteId) {
  const { user } = useAuth()
  const [recette,      setRecette]      = useState(null)
  const [ingredients,  setIngredients]  = useState([])
  const [loading,      setLoading]      = useState(true)

  const load = useCallback(async () => {
    if (!recetteId || !user) return
    setLoading(true)
    const [{ data: r }, { data: ing }] = await Promise.all([
      supabase.from('recettes').select('*').eq('id', recetteId).eq('user_id', user.id).single(),
      supabase.from('recette_ingredients').select('*').eq('recette_id', recetteId).eq('user_id', user.id).order('created_at', { ascending: true }),
    ])
    setRecette(r || null)
    setIngredients(ing || [])
    setLoading(false)
  }, [recetteId, user])

  useEffect(() => { load() }, [load])

  // ── Met à jour un seul ingrédient (ex: ajustement du grammage depuis le
  // détail de l'ingrédient, comme FoodDetailModal le fait pour le journal) ──
  const updateIngredient = async (ingredientId, patch) => {
    if (!user) return { error: 'Non connecté' }
    const { data, error } = await supabase
      .from('recette_ingredients')
      .update(patch)
      .eq('id', ingredientId)
      .eq('user_id', user.id)
      .select()
      .single()
    if (error || !data) return { data, error }
    const next = ingredients.map(i => i.id === ingredientId ? data : i)
    setIngredients(next)

    // Les valeurs /100 g stockées sur la recette (liste, recherche, planificateur)
    // dépendent de ses ingrédients : on les recalcule dans la foulée.
    const poidsCru = next.reduce((s, i) => s + (parseFloat(i.qty_g) || 0), 0)
    const totals = recetteTotals(next, Number(recette?.poids_cuit_g) || poidsCru)
    const { data: updated, error: recetteError } = await supabase
      .from('recettes')
      .update({ ...totals, poids_cru_g: poidsCru || null })
      .eq('id', recetteId)
      .eq('user_id', user.id)
      .select()
      .single()
    if (updated) setRecette(updated)
    return { data, error: recetteError || null }
  }

  return { recette, ingredients, loading, refetch: load, setRecette, setIngredients, updateIngredient }
}

// Colonnes nutritionnelles de `recettes` (/100 g) recalculées depuis les ingrédients.
function recetteTotals(ingredients, poidsReferenceG) {
  const per100 = calcPer100g(sumIngredients(ingredients), poidsReferenceG)
  const out = {}
  for (const key of ['energie_kcal', 'proteines', 'glucides', 'lipides', 'fibres', 'sel', 'sucres', 'acides_gras_satures']) {
    out[key] = per100?.[key] ?? null
  }
  return out
}

// ─────────────────────────────────────────────────────────────────────────────
// saveRecette — crée ou met à jour une recette + remplace ses ingrédients
// ─────────────────────────────────────────────────────────────────────────────
export async function saveRecette({ recetteId, nom, portions, poidsReferenceG, poidsCuitG, poidsCruG, tareG, categories, saisons, instructions, tempsPreparationMin, tempsCuissonMin, tempsReposMin, sourceType, sourceValeur, sourcePage, ingredients }) {
  const payload = {
    nom:          nom.trim(),
    portions:     portions || 1,
    poids_cru_g:  poidsCruG  || null,
    poids_cuit_g: poidsCuitG || null,
    tare_g:       tareG      || null,
    categories:   categories || [],
    saisons:      saisons || [],
    instructions:            instructions?.trim() || null,
    temps_preparation_min:   tempsPreparationMin  || null,
    temps_cuisson_min:       tempsCuissonMin      || null,
    temps_repos_min:         tempsReposMin        || null,
    source_type:             sourceValeur?.trim() ? sourceType : null,
    source_valeur:           sourceValeur?.trim() || null,
    source_page:             sourceType === 'livre' ? (sourcePage || null) : null,
    ...recetteTotals(ingredients, poidsReferenceG),
  }
  // Note : on n'écrit PAS les clés détaillées de ALL_NUTRIENT_KEYS (vitamines,
  // minéraux, sucres/AG détaillés) sur la table `recettes` — elle n'a pas ces
  // colonnes en base (contrairement à `aliments_custom` et
  // `recette_ingredients`), et elles ne sont de toute façon jamais relues :
  // RecipeDetailModal recalcule systématiquement per100 à la volée à partir
  // des ingrédients (calcPer100g(sumIngredients(ingredients), poidsRef)).

  // Recette + ingrédients dans UNE transaction côté base (voir
  // supabase/sql/enregistrer_recette_setup.sql) : une coupure réseau ne peut
  // plus laisser une recette sans ingrédients.
  const rows = ingredients.map(({
    _tmpId, id: _ingId, recette_id: _rid, user_id: _uid, created_at,
    ...ingData
  }) => ingData)
  const { data: id, error } = await supabase.rpc('enregistrer_recette', {
    p_recette_id: recetteId || null,
    p_recette: payload,
    p_ingredients: rows,
  })
  if (error) return { error }
  return { id, error: null }
}
