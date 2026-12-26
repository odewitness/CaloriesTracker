-- =============================================
-- SETTINGS.INFLAMMATION — réglage de l'affichage du score anti-inflammatoire
-- (voir docs/score-anti-inflammatoire.md).
--
-- EXÉCUTÉ en production le 2026-12-26 — ne pas relancer (sans danger : if not exists).
-- Écrit le 2026-12-26. À exécuter une fois en production AVANT le merge sur
-- main de la branche score-anti-inflammatoire : useSettings réécrit toute la
-- ligne `settings` à chaque réglage modifié, avec la clé `inflammation` ; tant
-- que la colonne n'existe pas, ces sauvegardes échoueraient (colonne inconnue).
--
-- { "enabled": bool } : affiche étiquettes, notes et score. Fusionné côté client
-- avec INFLAMMATION_DEFAULTS (src/lib/inflammation.js). Défaut = désactivé
-- (opt-in, pour chaque compte).
-- =============================================

alter table settings
  add column if not exists inflammation jsonb not null default '{"enabled":false}'::jsonb;

-- Vérification : toutes les lignes doivent être désactivées.
select count(*) as total, count(*) filter (where (inflammation->>'enabled')::boolean) as actives from settings;
