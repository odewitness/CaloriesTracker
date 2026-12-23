-- =============================================
-- INDEX DE LECTURE — chaque table était relue en entier (ou presque) pour
-- retrouver les lignes d'une personne, d'une recette ou d'un partage.
--
-- Ajoute seulement des index : aucune donnée n'est modifiée, et le script peut
-- être relancé sans risque. Pour revenir en arrière : drop index <nom>.
-- =============================================

create index if not exists idx_journal_user_date on journal(user_id, date);
create index if not exists idx_recettes_user on recettes(user_id);
create index if not exists idx_recette_ingredients_recette on recette_ingredients(recette_id);
create index if not exists idx_recette_ingredients_user on recette_ingredients(user_id);
create index if not exists idx_partage_recette_ingredients_partage on partage_recette_ingredients(partage_id);
create index if not exists idx_partage_journal_aliments_partage on partage_journal_aliments(partage_id);
