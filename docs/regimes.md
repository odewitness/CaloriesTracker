# Étiquettes « sans gluten, sans lactose, sans sucre »

Écrit le 2027-01-01. Pour le confort de l'utilisatrice, pas pour une allergie :
les traces et les contaminations ne sont pas prises en compte.

## Règles

Quatre étiquettes : sans gluten, sans lactose, sans sucre raffiné, sans sucre
ajouté. Pour chacune, un aliment est `sans`, `contient` ou `verifier` (ça dépend
de la marque). Une recette ou un repas type n'a l'étiquette que si **tous** ses
ingrédients sont `sans` ; un seul « à vérifier » suffit à la retirer.

- **Gluten** : blé, épeautre, petit épeautre, seigle, orge. Avoine, sauce soja,
  miso, bouillons en poudre, levure chimique et charcuterie : à vérifier.
- **Lactose** : les fromages affinés comptent comme « sans » (0,5 g/100 g ou
  moins). Laits, crèmes, yaourts, fromages frais et beurre en contiennent.
- **Sucre raffiné** : miel, sirop d'érable, sirop d'agave et sucre de coco sont
  acceptés. Ils comptent en revanche comme **sucre ajouté**.
- Le sucre naturel des fruits et du lait ne compte pas. La pincée de sucre d'un
  jambon, d'un bouillon ou d'une moutarde est négligée.

## D'où vient le verdict

1. la correction faite à la main (`regimes_corrections`, par compte) ;
2. la colonne `ciqual.regimes`, remplie d'après `classifyFood` ;
3. `classifyFood` (`src/lib/regimes.js`) d'après le nom : aliments perso,
   produits scannés, lignes Ciqual sans valeur.

Si `classifyFood` change, régénérer `supabase/sql/regimes_remplissage.sql` et le
relancer : les corrections à la main sont dans une autre table.

## Où ça s'affiche

Cartes des recettes et repas types (réglages dans « Affichage des recettes »),
fiche recette (onglet Nutriments : ingrédients qui bloquent, corrigeables sur
place), fiches aliment, filtres (recettes, repas types, explorateur) et critères
« Sans… » du planificateur.
