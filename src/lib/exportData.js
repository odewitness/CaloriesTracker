import {
  ALL_NUTRIENT_KEYS, DETAIL_ONLY_FIELDS, FAT_FIELDS, MINERAL_FIELDS, SUGAR_FIELDS, VITAMIN_FIELDS,
} from './nutrients'
import { fetchAllRows } from './fetchAllRows'

// ─────────────────────────────────────────────────────────────────────────────
// Export des données d'un compte (Profil › Mes données) :
//   buildJournalCsv(rows)       — journal alimentaire, pour un tableur
//   fetchFullExport(db, userId) — toutes les données, pour une sauvegarde JSON
// ─────────────────────────────────────────────────────────────────────────────

// Toute nouvelle table contenant des données personnelles doit être ajoutée ici.
// `owner` = colonne qui porte l'id du compte : on filtre toujours dessus, car la
// RLS laisse aussi lire les partages des amies. `order` = clé unique, nécessaire
// à une pagination sans trou.
// Laissées de côté : push_subscriptions (clés techniques de l'appareil) et
// suggestions_manques (historique interne des suggestions).
export const EXPORT_TABLES = [
  { table: 'profiles', owner: 'id' },
  { table: 'settings' },
  { table: 'journal' },
  { table: 'aliments_custom' },
  { table: 'marques' },
  { table: 'favoris' },
  { table: 'recettes' },
  { table: 'recette_ingredients' },
  { table: 'repas_types' },
  { table: 'repas_planifies' },
  { table: 'plans_repas' },
  { table: 'batch_cooking_items' },
  { table: 'batch_cooking_steps' },
  { table: 'listes_courses' },
  { table: 'liste_courses_items' },
  { table: 'mensurations' },
  { table: 'activites_sport' },
  { table: 'pas_jour', order: 'date' },
  { table: 'sommeil' },
  { table: 'regles' },
  { table: 'selles' },
  { table: 'lieux_selles' },
  { table: 'symptomes_digestifs' },
  { table: 'jours_exclus' },
  { table: 'collation_jours', order: 'date' },
  { table: 'partages_recettes', owner: 'auteur_id', select: '*, partage_recette_ingredients(*)' },
  { table: 'partages_journal', owner: 'auteur_id', select: '*, partage_journal_aliments(*)' },
  { table: 'partages_sport', owner: 'auteur_id' },
  { table: 'commentaires_partages', owner: 'auteur_id' },
  { table: 'commentaires_journal', owner: 'auteur_id' },
  { table: 'commentaires_sport', owner: 'auteur_id' },
  { table: 'reactions_partages' },
  { table: 'reactions_journal' },
  { table: 'reactions_sport' },
]

const ownRows = (db, userId, { table, owner = 'user_id', order = 'id', select = '*' }) =>
  fetchAllRows(() => db.from(table).select(select).eq(owner, userId).order(order, { ascending: true }))

export const fetchJournal = (db, userId) => ownRows(db, userId, { table: 'journal' })

// Rejette si une seule table échoue : mieux vaut pas de fichier qu'une
// sauvegarde incomplète qui a l'air entière.
export async function fetchFullExport(db, userId) {
  const [tables, friendships] = await Promise.all([
    Promise.all(EXPORT_TABLES.map(t => ownRows(db, userId, t))),
    fetchAllRows(() => db.from('amities').select('*')
      .or(`demandeur_id.eq.${userId},destinataire_id.eq.${userId}`)
      .order('id', { ascending: true })),
  ])
  const donnees = Object.fromEntries(EXPORT_TABLES.map((t, i) => [t.table, tables[i]]))
  return {
    application: 'NutriTrack',
    version_format: 1,
    exporte_le: new Date().toISOString(),
    donnees: { ...donnees, amities: friendships },
  }
}

// ── CSV ──────────────────────────────────────────────────────────────────────
const FIELD_LABELS = new Map([
  ['sucres', 'Sucres (g)'], ['sel', 'Sel (g)'], ['acides_gras_satures', 'Acides gras saturés (g)'],
  ...[...SUGAR_FIELDS, ...FAT_FIELDS, ...VITAMIN_FIELDS, ...MINERAL_FIELDS, ...DETAIL_ONLY_FIELDS]
    .map(f => [f.key, `${f.label} (${f.unit})`]),
])

const JOURNAL_COLUMNS = [
  ['date', 'Date'], ['meal', 'Repas'], ['food_name', 'Aliment'], ['qty_g', 'Quantité (g)'],
  ['energie_kcal', 'Calories (kcal)'], ['proteines', 'Protéines (g)'], ['glucides', 'Glucides (g)'],
  ['lipides', 'Lipides (g)'], ['fibres', 'Fibres (g)'],
  ...ALL_NUTRIENT_KEYS.map(key => [key, FIELD_LABELS.get(key) || key]),
]

const NUMBER_FORMAT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3, useGrouping: false })

function csvCell(value) {
  if (value == null) return '' // non renseigné, à distinguer de 0
  if (typeof value === 'number') return NUMBER_FORMAT.format(value)
  // Un texte qui commence par = + - @ serait exécuté comme une formule.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value)
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// Format attendu par Excel en français : point-virgule, virgule décimale, et
// BOM pour que les accents s'affichent.
export function buildJournalCsv(rows) {
  const sorted = [...rows].sort((a, b) =>
    a.date.localeCompare(b.date) || String(a.created_at).localeCompare(String(b.created_at)))
  const lines = [
    JOURNAL_COLUMNS.map(([, label]) => csvCell(label)),
    ...sorted.map(row => JOURNAL_COLUMNS.map(([key]) => csvCell(row[key]))),
  ]
  return '\uFEFF' + lines.map(cells => cells.join(';')).join('\r\n')
}
