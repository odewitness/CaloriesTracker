-- =============================================
-- ALIMENTS_CUSTOM.IG — index glycémique saisi pour un aliment perso
-- (chantier « Index et charge glycémiques », Palier 3 — voir
-- docs/index-glycemique.md).
--
-- EXÉCUTÉ en production le 2026-12-21 — ne pas relancer (sans danger : if not exists).
-- Écrit le 2026-12-21. À exécuter une fois AVANT de tester la branche
-- feature/glycemie-recettes-explorateur : le formulaire d'aliment perso écrit
-- la clé `ig` quand l'affichage de la charge glycémique est activé ; tant que
-- la colonne n'existe pas, ces sauvegardes échoueraient.
--
-- null = IG non saisi (l'app l'estime alors d'après le nom, si possible).
-- Sinon entier de 1 à 110 (le glucose vaut 100).
-- =============================================

alter table aliments_custom
  add column if not exists ig smallint check (ig is null or (ig between 1 and 110));

-- Vérification : la colonne existe et vaut null partout.
select count(*) as total, count(ig) as avec_ig from aliments_custom;
