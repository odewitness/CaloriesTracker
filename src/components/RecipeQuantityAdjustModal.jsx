import React, { useState, useEffect, useMemo, useRef } from 'react'
import { X, Check, ArrowLeftRight, Undo2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { useBackButton } from '../hooks/useBackButton'
import { sumIngredients, calcPer100g, recipeReferenceWeight, scaleRecipeIngredients } from '../lib/recipeNutrition'
import { scaleFood } from '../lib/nutrients'
import { toIngredientsDetail, readAdjustments } from '../lib/ingredientsDetail'
import FoodPicker from './FoodPicker'
import Loader from './Loader'

// ─────────────────────────────────────────────────────────────────────────────
// RecipeQuantityAdjustModal — corrige les ingrédients d'une recette pour CETTE
// fois, sans toucher à la recette enregistrée : changer un grammage (150g de riz
// au lieu de 200g) ou mettre un autre aliment à la place d'un ingrédient.
// Ouvert depuis FoodPicker avant l'ajout au journal, et depuis FoodDetailModal
// sur une recette déjà dans la journée. À la validation, recalcule le grammage
// total et le profil /100g de l'entrée.
//
// Props :
//   recetteId, recetteNom
//   recette     — porte poids_cuit_g / poids_cru_g : `currentQtyG` est en poids
//                 cuit quand la recette est pesée cuite. Relue en base si absente.
//   currentQtyG — grammage actuel de l'entrée, point de départ pour mettre les
//                 ingrédients à l'échelle
//   initialDetail — optionnel, corrections déjà faites (journal.ingredients_detail
//                 pour currentQtyG), reprises à l'ouverture
//   onApply(newQtyG, newPer100, ingredientsDetail)
//   onClose()
// ─────────────────────────────────────────────────────────────────────────────
export default function RecipeQuantityAdjustModal({ recetteId, recetteNom, recette: knownRecette = null, currentQtyG, initialDetail = null, onApply, onClose }) {
  const [replacingId, setReplacingId] = useState(null)
  // La recherche d'aliment, ouverte par-dessus, gère elle-même le retour.
  const replacingRef = useRef(null)
  replacingRef.current = replacingId
  useBackButton(() => { if (replacingRef.current === null) onClose() })
  const [recette, setRecette] = useState(knownRecette)
  const { user } = useAuth()
  const [ingredients, setIngredients] = useState(null) // null = chargement
  const [overrides, setOverrides] = useState({})
  const [replacements, setReplacements] = useState({}) // { [ingredientId]: aliment à sa place }
  // Poids cru de la portion avant les corrections reprises, null s'il n'y en a pas.
  const [startRawG, setStartRawG] = useState(null)
  const [editingId, setEditingId] = useState(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [{ data }, { data: fetched }] = await Promise.all([
        supabase
          .from('recette_ingredients')
          .select('*')
          .eq('recette_id', recetteId)
          .eq('user_id', user.id)
          .order('created_at', { ascending: true }),
        knownRecette
          ? { data: knownRecette }
          : supabase.from('recettes').select('id, poids_cuit_g, poids_cru_g').eq('id', recetteId).eq('user_id', user.id).maybeSingle(),
      ])
      if (cancelled) return
      const start = readAdjustments(data || [], initialDetail)
      setOverrides(start.overrides)
      setReplacements(start.replacements)
      setStartRawG(start.eatenRawG)
      setRecette(fetched || null)
      setIngredients(data || [])
    })()
    return () => { cancelled = true }
    // Les corrections de départ ne se lisent qu'à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recetteId, user.id])

  const { items: scaledIngredients, totalQtyG } = useMemo(() => {
    const list = ingredients || []
    const reference = recipeReferenceWeight(recette, list)
    const rawTotal = list.reduce((s, i) => s + (parseFloat(i.qty_g) || 0), 0)
    const eatenG = startRawG != null && rawTotal > 0 ? startRawG * (reference / rawTotal) : currentQtyG
    return scaleRecipeIngredients(list, reference, eatenG, overrides, replacements)
  }, [ingredients, recette, currentQtyG, startRawG, overrides, replacements])

  const commitOverride = (id, rawValue) => {
    setEditingId(null)
    const val = parseFloat(String(rawValue).replace(',', '.'))
    if (!isFinite(val) || val <= 0) return
    setOverrides(prev => ({ ...prev, [id]: val }))
  }

  const clearOverride = (id) => setOverrides(prev => {
    const { [id]: _old, ...rest } = prev
    return rest
  })

  const replaceIngredient = (id, food, qty) => {
    clearOverride(id)
    setReplacements(prev => ({ ...prev, [id]: scaleFood(food, qty) }))
  }

  const restoreIngredient = (id) => {
    clearOverride(id)
    setReplacements(prev => {
      const { [id]: _old, ...rest } = prev
      return rest
    })
  }

  const replacing = replacingId !== null ? scaledIngredients.find(i => i.id === replacingId) : null

  const totalKcal = scaledIngredients.reduce((s, i) => s + (i.energie_kcal || 0), 0)

  const confirm = () => {
    if (!ingredients || totalQtyG <= 0) return
    const totaux = sumIngredients(scaledIngredients)
    const per100 = calcPer100g(totaux, totalQtyG)
    onApply(Math.round(totalQtyG * 10) / 10, per100, toIngredientsDetail(scaledIngredients))
    onClose()
  }

  return (
    <div className="page-modal">
      <div className="page-modal-header">
        <div style={{ width: 32, flexShrink: 0 }} />
        <h2 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{recetteNom}</h2>
        <button className="btn-icon" onClick={onClose}><X size={20} color="var(--text-muted)" /></button>
      </div>
      <div className="page-modal-body">
        {ingredients === null ? (
          <Loader />
        ) : ingredients.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Cette recette n'est plus dans tes recettes, ou n'a aucun ingrédient : rien à modifier ici.
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              Appuie sur un grammage pour le corriger, ou sur les flèches pour mettre un autre aliment à la place. Ça n'ajuste que cette entrée, la recette elle-même ne change pas.
            </div>

            {scaledIngredients.map(ing => {
              const isEditing = editingId === ing.id
              return (
                <div
                  key={ing.id}
                  className="card"
                  style={{ width: '100%', marginBottom: 8, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ing.food_name}
                    </div>
                    {ing.remplace && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        à la place de {ing.remplace}
                      </div>
                    )}
                  </div>
                  {isEditing ? (
                    <input
                      type="number"
                      inputMode="decimal"
                      autoFocus
                      defaultValue={Math.round(ing.qty_g)}
                      onFocus={e => e.target.select()}
                      onBlur={e => commitOverride(ing.id, e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') e.target.blur()
                        if (e.key === 'Escape') { e.target.value = Math.round(ing.qty_g); e.target.blur() }
                      }}
                      style={{ width: 56, fontSize: 13, textAlign: 'right', border: '1px solid var(--border-md)', borderRadius: 6, padding: '3px 6px', flexShrink: 0 }}
                    />
                  ) : (
                    <span
                      onClick={() => setEditingId(ing.id)}
                      style={{
                        fontSize: 13, fontWeight: 600, flexShrink: 0, cursor: 'pointer',
                        textDecoration: 'underline', textDecorationStyle: 'dotted', textUnderlineOffset: 2,
                      }}
                    >
                      {Math.round(ing.qty_g)} g
                    </span>
                  )}
                  {ing.remplace && (
                    <button
                      className="btn-icon"
                      onClick={() => restoreIngredient(ing.id)}
                      style={{ color: 'var(--text-hint)' }}
                      aria-label={`Remettre ${ing.remplace}`}
                      title={`Remettre ${ing.remplace}`}
                    >
                      <Undo2 size={16} />
                    </button>
                  )}
                  <button
                    className="btn-icon"
                    onClick={() => setReplacingId(ing.id)}
                    style={{ color: 'var(--green-dark)' }}
                    aria-label={`Remplacer ${ing.food_name}`}
                    title={`Remplacer ${ing.food_name}`}
                  >
                    <ArrowLeftRight size={16} />
                  </button>
                </div>
              )
            })}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 3px 16px' }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total</span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{Math.round(totalQtyG)} g · {Math.round(totalKcal)} kcal</span>
            </div>

            <button
              className="btn-primary"
              onClick={confirm}
              disabled={totalQtyG <= 0}
              style={{ opacity: totalQtyG <= 0 ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Check size={16} /> Valider
            </button>
          </>
        )}
      </div>

      {replacing && (
        <FoodPicker
          title="Remplacer un ingrédient"
          confirmLabel="Mettre à la place"
          contextLabel={<>À la place de : <strong style={{ color: 'var(--text)' }}>{replacing.remplace || replacing.food_name}</strong></>}
          includeRecipes={false}
          defaultQty={Math.round(replacing.qty_g * 10) / 10 || undefined}
          onConfirm={(food, qty) => replaceIngredient(replacing.id, food, qty)}
          onClose={() => setReplacingId(null)}
        />
      )}
    </div>
  )
}
