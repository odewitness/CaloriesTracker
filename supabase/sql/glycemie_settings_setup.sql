-- =============================================
-- SETTINGS.GLYCEMIE — réglages de l'affichage de l'index et de la charge
-- glycémiques (chantier « Index et charge glycémiques », Palier 1 — voir
-- docs/index-glycemique.md).
--
-- Écrit le 2026-12-21. À exécuter une fois en production AVANT le merge sur
-- main de la branche feature/index-glycemique : useSettings réécrit toute la
-- ligne `settings` à chaque réglage modifié, avec la clé `glycemie` ; tant
-- que la colonne n'existe pas, ces sauvegardes échoueraient (colonne
-- inconnue).
--
-- { "enabled": bool, "objectif_cg": number | null }
--   enabled     : affiche la charge glycémique dans les fiches aliments ;
--   objectif_cg : objectif de CG journalière facultatif (Palier 2), null = aucun.
-- Fusionné côté client avec GLYCEMIC_DEFAULTS (src/lib/glycemic.js). Défaut =
-- désactivé (opt-in, pour chaque compte).
-- =============================================

alter table settings
  add column if not exists glycemie jsonb not null default '{"enabled":false,"objectif_cg":null}'::jsonb;

-- Vérification : doit renvoyer une ligne par compte avec {"enabled": false, "objectif_cg": null}.
select user_id, glycemie from settings;
