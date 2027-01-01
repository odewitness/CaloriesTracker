-- =============================================
-- ÉTIQUETTES « sans gluten, sans lactose, sans sucre raffiné, sans sucre
-- ajouté » — voir docs/regimes.md et src/lib/regimes.js.
--
-- EXÉCUTÉ en production le 2027-01-01, remplissage compris.
-- À exécuter une fois, AVANT la mise en ligne du code : l'explorateur lit
-- ciqual.regimes et ne se charge plus si la colonne manque. Le remplissage de la
-- colonne est dans regimes_remplissage.sql, à exécuter juste après.
-- =============================================

alter table ciqual add column if not exists regimes jsonb;

-- Corrections faites à la main, par compte. Une ligne par aliment ; `regimes` ne
-- contient que les étiquettes corrigées : { "gluten": "sans" }.
-- food_source / food_ref_id : mêmes valeurs que dans recette_ingredients
-- ('ciqual' + alim_code, 'custom' + id de l'aliment perso…).
create table if not exists regimes_corrections (
  user_id uuid not null references auth.users(id) on delete cascade,
  food_source text not null,
  food_ref_id text not null,
  regimes jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, food_source, food_ref_id)
);

alter table regimes_corrections enable row level security;

drop policy if exists "regimes_corrections_own" on regimes_corrections;
create policy "regimes_corrections_own" on regimes_corrections for all
  to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
