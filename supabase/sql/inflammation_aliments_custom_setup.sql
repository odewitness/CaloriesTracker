-- =============================================
-- ALIMENTS_CUSTOM.GROUPE_INFLAMMATION — groupe d'aliments choisi pour un aliment
-- perso (score anti-inflammatoire, voir docs/score-anti-inflammatoire.md).
--
-- EXÉCUTÉ en production le 2026-12-26 — ne pas relancer (sans danger : if not exists).
-- Écrit le 2026-12-26. À exécuter une fois AVANT le merge sur main de la branche
-- score-anti-inflammatoire : le formulaire d'aliment perso écrit cette clé quand
-- le score est activé.
--
-- null = groupe deviné d'après le nom. Sinon une clé d'INFLAMMATION_GROUPS
-- (src/lib/inflammationData.js), avec variante éventuelle
-- (« cereales_completes:pain »). Pas de contrainte : une clé inconnue est
-- ignorée par l'app, qui revient au nom.
-- =============================================

alter table aliments_custom
  add column if not exists groupe_inflammation text;

-- Vérification : la colonne existe et vaut null partout.
select count(*) as total, count(groupe_inflammation) as avec_groupe from aliments_custom;
