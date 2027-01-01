// ─────────────────────────────────────────────────────────────────────────────
// regimes — étiquettes « sans gluten », « sans lactose », « sans sucre raffiné »
// et « sans sucre ajouté » (fonctions pures). Voir docs/regimes.md.
//
// Chaque aliment reçoit, pour chaque étiquette, un verdict : 'sans', 'contient'
// ou 'verifier' (ça dépend de la marque ou de la recette). Une recette ne porte
// l'étiquette que si TOUS ses ingrédients sont 'sans'.
//
// D'où vient le verdict, par priorité :
//   1. la correction faite à la main (table regimes_corrections) ;
//   2. la colonne ciqual.regimes, remplie une fois avec classifyFood ;
//   3. classifyFood, d'après le nom (aliments perso, scannés…).
// Pour le confort, pas pour une allergie ou une maladie cœliaque : les traces et
// les contaminations ne sont pas prises en compte.
// ─────────────────────────────────────────────────────────────────────────────

export const REGIMES = [
  { key: 'gluten', label: 'Sans gluten', icon: '🌾', pref: 'showGluten', what: 'du gluten' },
  { key: 'lactose', label: 'Sans lactose', icon: '🥛', pref: 'showLactose', what: 'du lactose' },
  { key: 'sucre_raffine', label: 'Sans sucre raffiné', icon: '🍬', pref: 'showRefinedSugar', what: 'du sucre raffiné' },
  { key: 'sucre_ajoute', label: 'Sans sucre ajouté', icon: '🍯', pref: 'showAddedSugar', what: 'du sucre ajouté' },
]
export const REGIME_KEYS = REGIMES.map(r => r.key)
export const VERDICTS = ['sans', 'contient', 'verifier']
export const regimeOf = (key) => REGIMES.find(r => r.key === key)

// En dessous (g pour 100 g), le lactose mesuré compte comme absent : c'est le cas
// des fromages affinés.
export const LACTOSE_FREE_MAX = 0.5
// En dessous (g pour 100 g de sucres), un produit salé n'a pas de sucre ajouté.
const SUGAR_FREE_MAX = 0.5

const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[’]/g, "'")

// ── Familles ────────────────────────────────────────────────────────────────
// 'brut' : aliment simple, rien d'ajouté ; 'compose' : la recette varie.
const CATEGORY_FAMILY = [
  [/^(entrees et plats|aliments infantiles|divers|complements)/, 'compose'],
  [/^(produits sucres|glaces|sucres et confiseries)/, 'sucre'],
  [/^(produits cerealiers|cereales)/, 'cereale'],
  [/^(produits laitiers|lait et|fromages)/, 'laitier'],
  [/^aides culinaires/, 'aide'],
  [/^(eaux|boissons)/, 'boisson'],
  [/^(fruits|legum|viandes|poissons|matieres grasses)/, 'brut'],
]
// Aliments simples reconnus par leur nom, quand la catégorie ne dit rien
// (aliments perso sans catégorie, produits scannés).
const PLAIN_FOOD = /\b(abricot|calmars?|calamars?|ble noir|dattes?|laitue|lait de coco|grenade|melon|pasteque|peche|prune|pruneau|poulpe|cassis|groseille|panais|navet|roquette|mache|potiron|potimarron|topinambour|ciboulette|aneth|thym|romarin|citronnelle|acai|agneau|ail|amandes?|ananas|anchois|asperge|aubergine|avocat|banane|basilic|betterave|boeuf|brocoli|cabillaud|cacao|cafe|cajou|canard|cannelle|caroube|carotte|celeri|cerise|champignons?|chataigne|chia|chou|choucroute|citron|coco|colza|concombre|coriandre|courge|courgette|crevettes?|cumin|curcuma|dinde|edamame|endive|epinards?|fenouil|feves?|figue|fraises?|framboises?|fruits rouges|garam masala|gingembre|gochugaru|gomme de guar|graines?|haricots?|huile|jicama|kiwi|konjac|lentilles?|lupin|maca|mangue|maquereau|matcha|menthe|millet|moules?|myrtilles?|navet|nigelle|noisettes?|noix|oeufs?|oignon|olives?|orange|patate|persil|piment|pistache|poireau|pois|poire|poivron|pomme|porc|poulet|psyllium|quinoa|radis|raisin|ras el hanout|riz|salade|sardines?|sarrasin|saumon|sesame|shiratakis?|soja|spiruline|tamari|tempeh|the|thon|tofu|tomates?|tournesol|truite|veau|vinaigre|xylitol|zaatar|epeautre|engrain|freekeh|farine|flocons|nouilles|feuilles de riz|levure)\b/
// Noms où un mot trompeur cache un aliment simple.
const MISLEADING = /(courges? spaghetti|buche de chevre|chevre buche|levure de biere|(vin|alcool fort[^,]*),? cuisine|sucre de bouleau)/g
const PLAIN_NAME = { 'courge': 'courge', 'buche': 'fromage de chevre', 'chevre': 'fromage de chevre', 'levure': 'levure', 'vin': 'vin', 'alcool': 'vin', 'sucre': 'xylitol' }
const PLANT_CREAM = /\b(cremes? (de|d') ?(coco|riz|amandes?|cajou|soja|noisettes?) ?\(?cuisine\)?|(soja|riz|amande|coco) cuisine)\b/

function familyOf(name, categorie) {
  const cat = normalize(categorie)
  const hit = CATEGORY_FAMILY.find(([re]) => re.test(cat))
  if (hit) return hit[1]
  if (/^(fromage|halloumi|scamorza|taleggio|cottage|labne|ricotta|yaourt|skyr|lait|petit-lait|creme (fraiche|liquide|epaisse)|mozzarella|feta|comte|parmesan|kefir de|burrata|mascarpone)\b/.test(name)) return 'laitier'
  if (/^(curry|poivre|sel|miel)\b/.test(name)) return 'brut'
  return PLAIN_FOOD.test(name) ? 'brut' : 'compose'
}

// Plats et préparations dont la composition varie, quelle que soit la catégorie.
const PREPARED = /\b(soupe|veloute|potage|gratin|puree (de pommes? de terre|instantanee)|farcie?s?|cuisinee?s?|a la creme|en sauce|parmentier|risotto|paella|cassoulet|couscous garni|nems?|samoussas?|accras?|tajine|moussaka|hachis|quenelles?|boulettes?|galettes? vegetales?|substitut|batonnets?|chips|frites|jambon vegetal|preparation|restaurant|produit inconnu)\b/
const CURED = /\b(saucisses?|saucissons?|boudins?|andouill\w*|merguez|chipolatas?|chorizo|soubressade|cervelas|mortadelle|salami|rillettes|terrine|pate de (campagne|foie|lapin|canard|porc|volaille)|pate (en croute|a base)|mousse de (foie|canard|volaille)|chair a saucisse|farce|rosette|surimi|rostlinna|charcuterie|galantine|ballottine|fromage de tete|knacks?|francfort|strasbourg)\b/
const HAM = /\b(jambon|lardons?|bacon|blanc de (poulet|dinde)|bresaola|viande des grisons|coppa|pancetta|poitrine fumee|roti de (porc|dinde|poulet) cuit)\b/
const STOCK = /\b(bouillon|court-bouillon|fonds? de (veau|volaille)|fumet|gelee au madere)\b/
// Épices, herbes et condiments simples : « pâte de curry », elle, varie.
const SAUCE = /\b(sauce|pate de curry|pesto|mayonnaise|vinaigrette|moulinade|tapenade|caviar d|houmous|tarama|guacamole|provencale|harissa|ketchup|ktipiti|tzatziki|miso)\b/

// ── Gluten ──────────────────────────────────────────────────────────────────
const GLUTEN_CEREAL = /\b(ble|froment|epeautre|engrain|seigle|orge|kamut|triticale|boulgour|freekeh|seitan|malte?s?|ebly|gluten)\b/
const GLUTEN_DOUGH = /(\bpains?\b(?! d'agar)|\bbaguettes?\b|briochee?s?\b|croissants?\b|biscottes?|biscuit|gateau|\bcakes?\b|madeleine|muffin|cookie|\bcrepes?\b|gaufre|beignet|churros|\btart(e|es|elette|elettes|ine craquante)\b|quiche|pizza|pate (brisee|feuilletee|sablee|a (pizza|crepe|choux|pain|tarte|filo|brick))|feuilles? de brick|filo\b|chapelure|\bpanee?s?\b|nuggets|cordon bleu|\bpates\b|\bnouilles?|\budon|ramen|spaghetti|tagliatelle|lasagne|raviol|cannelloni|macaroni|coquillettes|tortellini|gnocchi|vermicelle|tortilla|\bwraps?\b|\bpita\b|\bnaan|(?<!saucisse de )\bbieres?\b|panache|muesli|sandwich|burger|hot[- ]dog|croque|panini|kebab|feuillete|friand|vol-au-vent|bouchee a la reine|eclair\b|chou a la creme|profiterole|sables?\b|speculoos|bechamel|crumble|clafoutis|far breton|chausson|crouton|tiramisu|quatre-quarts|millefeuille|paris-brest|cracker|blini|taboule|bretzel|gressin|pretzel|semoule|couscous|fajitas|burrito|tacos?\b|pudding|\bopera\b|financier|galette des rois|cannele|kouign|baklava|babas?\b|foret noire|\bbuches?\b|pastilla|fricasse|toast|cheesecake|reglisse|pain perdu|flammekueche|pissaladiere|bruschetta|cereales\b)/
// Ce qui ressemble à du gluten et n'en est pas.
const GLUTEN_FREE_BASE = /(ble noir|fruit a pain|arbre a pain|ble de turquie|orgeat|(legumes|pois chiches?) pour couscous|huile de germe de ble|tortilla espagnole|gateau de riz|fromages? rapes?.*|fromage de chevre.*)/g
const GLUTEN_FREE_GRAIN = /\b(riz|mais|sarrasin|soja|konjac|lentilles?|pois chiches?|pois casses|millet|quinoa|amarante|sorgho|teff|manioc|tapioca|chataigne|coco|polenta|mil|fecule|maizena|popcorn|fonio)\b/

function glutenVerdict(raw, family) {
  const n = raw.replace(GLUTEN_FREE_BASE, ' ')
  if (/sans gluten/.test(n)) return 'sans'
  if (PLANT_CREAM.test(n)) return 'sans'
  // L'avoine n'a pas de gluten, mais elle est presque toujours mélangée à du blé.
  if (/\bavoine\b/.test(n)) return GLUTEN_CEREAL.test(n) || /biscuit|cookie|pain|muesli/.test(n) ? 'contient' : 'verifier'
  if (/\btamari\b/.test(n)) return 'sans'
  if (/granola/.test(n) && !GLUTEN_CEREAL.test(n)) return 'verifier'
  if (GLUTEN_CEREAL.test(n)) return 'contient'
  // Cornets, et préparations où le riz ou le soja n'est qu'un ingrédient parmi d'autres.
  if (/sorbet, cone|glace.*cone|\bcornets?\b|escalope viennoise/.test(n)) return 'contient'
  if (/(dessert infantile|galettes? de cereales|provencale|boules? de mais)/.test(n)) return 'verifier'
  const plainGrain = GLUTEN_FREE_GRAIN.test(n)
  if (plainGrain && /(nouille|vermicelle|farine|semoule|flocon|galettes? (de|soufflee)|feuilles? de|\bpates\b|tortilla|creme de|cracker|petales|son de|crepe|100 ?%)/.test(n) && !/(biscuit|gateau|sauce|garnie|farci)/.test(n)) {
    // Galettes et tortillas du commerce : souvent un peu de blé.
    return /(galettes? de (sarrasin|ble)|crepe|petales|tortilla)/.test(n) ? 'verifier' : 'sans'
  }
  if (/(sauce|preparation) .*pour pates|type pates|pates? de fruits?/.test(n)) return 'verifier'
  if (GLUTEN_DOUGH.test(n)) return 'contient'
  if (/(levure chimique|poudre a lever)/.test(n)) return 'verifier'
  if (STOCK.test(n)) return /maison/.test(n) ? 'sans' : 'verifier'
  if (CURED.test(n) || PREPARED.test(n)) return 'verifier'
  if (/(nuoc|mayonnaise|vinaigrette|guacamole|houmous|tapenade|caviar d|harissa|ketchup|tzatziki|pesto|ktipiti|sauce tomate)/.test(n)) return 'sans'
  if (SAUCE.test(n)) return 'verifier'
  if (family === 'cereale') return plainGrain ? 'sans' : 'verifier'
  if (family === 'sucre') {
    return /(\bsucres?\b|miel|sirop|confiture|marmelade|gelee|compote|chocolat (noir|au lait|blanc)|cacao|creme de marron|edulcorant|stevia|xylitol|sorbet|melasse|marron|fructose|glucose|nougat|meringue|caramel liquide|pate d'amande|puree de)/.test(n) && !/(barre|fourre|cereale|biscuit|nappage|croustill)/.test(n) ? 'sans' : 'verifier'
  }
  if (family === 'laitier') return /nature/.test(n) && !/cereale/.test(n) ? 'sans' : /(dessert|creme dessert|gateau|mousse|cereale|speculoos|milkshake|liegeois|flan|fondant)/.test(n) ? 'verifier' : 'sans'
  if (family === 'compose') return 'verifier'
  return 'sans'
}

// ── Lactose ─────────────────────────────────────────────────────────────────
// Laits, crèmes et beurres végétaux : retirés du nom avant de chercher du lait.
const PLANT_MILK = /(laits? (de|d'|a la|a l'|au) ?(coco|amandes?|soja|riz|avoine|noisettes?|cajou|chanvre|epeautre|chataigne)|cremes? (de|d'|a base de|vegetale?s?|au|a la) ?(coco|amandes?|soja|riz|avoine|cajou|marrons?|chataignes?|cassis|sesame|balsamique|mure|peche|noisettes?)|creme de tartre|beurre (de|d') ?(cacahu\w*|cacao|amandes?|cajou|noisettes?|sesame|karite|coco)|yaourts? au soja|desserts? au soja|(yaourt|dessert|creme|fromage|mousse)s?[^,]* veget\w*|type "creme de soja"|acide lactique|haricots? beurre|laitues?|laitances?|lactoferment\w*|radis beurre|pomme de lait|kaki de brousse)/g
const HIGH_LACTOSE = /(\blait\b|\blaits\b|lactee?s?\b|\bcremes?\b|cremeux|yaourt|yogourt|skyr|fromage (blanc|frais|fondu)|faisselle|petits?[- ]suisses?|petite suisse|ricotta|mascarpone|brousse|broccio|brocciu|brucciu|cottage|labne|kefir (de|au)|kefir de vache|babeurre|lactoserum|petit-lait|\bbeurre\b|bechamel|\bglaces?\b|creme glacee|burrata|halloumi|mozzarella|creamed|beurre blanc|carbonara|isey|\blassi\b|cappuccino|milkshake|dulce de leche|chocolat (au lait|blanc)|brioche|\bcrepes?\b|gaufre|quiche|\bflans?\b|panna cotta|crumble|clafoutis|tiramisu|cheesecake|liegeois|profiterole|tzatziki|tikka|dauphinois|viennois|milk|lactose)/
const AGED_CHEESE = /(fromage|comte|parmesan|gruyere|emmental|cantal|cheddar|gouda|edam|mimolette|roquefort|bleu|brie|camembert|reblochon|raclette|feta|pecorino|manchego|taleggio|scamorza|tomme|munster|morbier|beaufort|provolone|grana|crottin|chevre|gorgonzola|saint-|fourme|abondance|asiago|fontina|salers|laguiole|pont l'eveque|neufchatel|coulommiers|vacherin|appenzell|maasdam|tete de moine|carre de l'est|epoisses|boulette d'avesne)/
const MAYBE_LACTOSE = /(biscuit|gateau|cookie|cake|madeleine|muffin|croissant|pain (de mie|au lait|au chocolat|aux raisins|brioche|perdu|pour hamburger|sans gluten)|viennoiserie|pate (brisee|feuilletee|sablee)|\btarte|pizza|margarine|matiere grasse|panee?s?\b|nuggets|burger|cordon bleu|chocolat|pate a tartiner|barre|cereales? (pour|du|chocolat)|petales|muesli|proteine (vanille|chocolat)|feuillete|sandwich|sables?\b|naan|blini|pudding|caramel|bonbon|nougat|puree (de pommes? de terre|instantanee)|lasagne|raviol|gnocchi|cannelloni|tortellini|croque|eclair|beignet|churros|chou a la)/

function lactoseVerdict(raw, family, lactose) {
  if (/(sans lactose|delactose|reduite en lactose|sans lait\b)/.test(raw)) return 'sans'
  if (/(ghee|beurre clarifie|sans beurre)/.test(raw)) return 'sans'
  const n = raw.replace(PLANT_MILK, ' ')
  const dairy = HIGH_LACTOSE.test(n)
  if (/^farine/.test(n) || PLANT_CREAM.test(raw)) return 'sans'
  if (lactose != null && lactose > LACTOSE_FREE_MAX) return 'contient'
  // Sauces liées à la crème, au beurre ou au fromage : le 0 mesuré ne dit pas tout.
  if (/\bsauce\b.*(fromage|roquefort|bearnaise|hollandaise|poivre|curry|chocolat|burger|fromage)/.test(n)) return 'verifier'
  if (lactose != null && lactose > 0 && /beurre/.test(n)) return 'contient'
  // Plats et gâteaux : la valeur moyenne mesurée ne dit rien du fromage, du beurre
  // ou de la crème que telle ou telle recette contient.
  if (family === 'compose' && !/^(bouillon|nems?|falafel|feuilles? de vigne|haricots|chili|couscous|piperade|choucroute|ratatouille|taboule|sushi|maki|pain|wrap|granola|miso|sauce (soja|tomate)|harissa|houmous|tapenade|ketchup|mayonnaise|vinaigrette)\b/.test(n)) return dairy ? 'contient' : 'verifier'
  if (family === 'sucre' && !dairy && /(biscuit|gateau|cookie|\bcakes?\b|madeleine|croissant|brownie|chausson|tart|galette des rois|fraisier|charlotte|macaron|barre|chouquette|patisserie|pain )/.test(n)) return 'verifier'
  // Mesuré nul : on y croit, sauf si le nom annonce du lait frais ou de la crème.
  if (lactose != null && (!dairy || (lactose === 0 && family === 'laitier'))) return 'sans'
  if (/fromage a pate|(de chevre|de brebis)[^,]*(affine|sec\b|demi-sec|croute|bleu)|fromage bleu/.test(n)) return 'sans'
  if (dairy) return 'contient'
  if (family === 'laitier' || AGED_CHEESE.test(n)) {
    return family === 'compose' && PREPARED.test(n) ? 'verifier' : AGED_CHEESE.test(n) || n !== raw ? 'sans' : 'verifier'
  }
  if (/chocolat noir/.test(n) && !/(biscuit|barre|fourre|enrobe)/.test(n)) return 'sans'
  if (/\bbouillon\b/.test(n)) return 'sans'
  if (MAYBE_LACTOSE.test(n) || CURED.test(n) || PREPARED.test(n)) return 'verifier'
  if (STOCK.test(n)) return /maison/.test(n) ? 'sans' : 'verifier'
  if (/(soja|tamari|nuoc|huitre|teriyaki|vinaigrette|mayonnaise|houmous|tapenade|harissa|ketchup|miso|sauce tomate|caviar d|guacamole|barbecue)/.test(n)) return 'sans'
  if (SAUCE.test(n)) return 'verifier'
  if (family === 'sucre') return /(\bsucres?\b|miel|sirop|confiture|marmelade|gelee|compote|edulcorant|stevia|xylitol|sorbet|melasse|marron|fructose|glucose|flocons|pate d'amande|pates? de fruits?|cacao|puree de|meringue)/.test(n) ? 'sans' : 'verifier'
  if (family === 'compose') return /\b(pain|wrap|granola)\b.*maison|maison.*\b(pain|wrap|granola)\b/.test(n) ? 'sans' : 'verifier'
  return 'sans'
}

// ── Sucre ───────────────────────────────────────────────────────────────────
const NO_SUGAR = /(sans sucres?( |,|$|\))|sans sucres? ajoutes?|non sucree?s?|sans sirop|100 ?% cacao|pur(s)? jus)/
// Sucrants peu transformés : du sucre ajouté, mais pas raffiné.
const NATURAL_SWEETENER = /(\bmiel\b|sirop (d'|de )(erable|agave|dattes?|riz|coco|yacon)|sucre (de (fleur de )?coco|complet|muscovado|de dattes?)|rapadura|muscovado|panela|melasse)/
const SWEETENER_ONLY = /(edulcorant|stevia|xylitol|erythritol|aspartame|sucralose|sucre de bouleau)/
const SUGARY = /(\bsucres?\b|\bsucree?s?\b|sirop|cassonade|vergeoise|glucose|dextrose|fructose|caramel|confiture|marmelade|gelee (de|d')|creme de marron|pate a tartiner|chocolat|praline|bonbon|confiserie|nougat|biscuit|gateau|\bcakes?\b|madeleine|muffin|cookie|brioche|croissant|viennois|pain (d'epices|au lait|au chocolat|aux raisins|perdu|de mie)|\bglaces?\b|creme glacee|sorbet|\bdesserts?\b|ketchup|teriyaki|aigre[- ]dou|barbecue|\bcolas?\b|limonade|\bnectar\b|\btonic|liqueur|creme de (cassis|mure|peche)|granola(?! sale)|petales|cereales? (pour|du) petit|barre|meringue|macaron|tiramisu|cheesecake|liegeois|\bflans?\b|panna cotta|crumble|clafoutis|eclair\b|profiterole|chou a la creme|beignet|churros|speculoos|sables?\b|halva|loukoum|compote|fruits? confits?|confite?s? .*sucre|mousse (au chocolat|aux fruits|a la creme)|creme (dessert|anglaise|brulee|caramel|patissiere|chantilly|aux oeufs)|ile flottante|riz au lait|pudding|baklava|energisante|aromatisee?s?|aux fruits|sur lit de fruits|diabolo|cocktail|punch|\bkir\b|bubble|isey vanille|proteine vanille|milkshake|quatre-quarts|millefeuille|reglisse|marsala|\bporto\b|vermouth|kombucha|apericube sucre|pate d'amande|pates? de fruits?|tarte (aux|a la|au) (pomme|fruit|citron|poire|abricot|fraise|chocolat|framboise|cerise|prune)|cacaotee?|chocolatee?)/
const SUGAR_VARIES = /(\bpains?\b|baguette viennoise|pizza|burger|sandwich|biscotte|cracker|\bwraps?\b|tortilla|pate (brisee|feuilletee|sablee)|pates? de curry|boisson|muesli|boissons? veget|crispies|crispy|kefir d'eau|cidre (aromatise|doux)|panee?s?\b|surimi|petits? pois.*appertise|moutarde a|cornichon|lait de croissance|canneberge.*sech|airelle|cereales|toast|feuillete|fourree?s?|enrobee?s?)/

// → 'sans' | 'naturel' (sucrant peu transformé) | 'contient' | 'verifier'
function sugarVerdict(raw, family, sucres) {
  // « sucré, avec édulcorants » : il y a bien du sucre.
  const sweet = /\bsucree?s?\b(?! ?\()/.test(raw.replace(/non sucree?s?|sans sucres?( ajoutes?)?/g, ' ')) && !/(teneur en sucre)/.test(raw)
  if (/^farine (?!.*(pizza|gateau))|creme de coco/.test(raw)) return 'sans'
  if (/sans precision sur la teneur en sucres?/.test(raw)) return 'verifier'
  if (/(souffle|gaufre).*(miel|caramel)|au coulis de fruits/.test(raw)) return 'contient'
  if (/(chips|cacahuete|amandes?|noix|pistache|cajou).*aromatisee?/.test(raw)) return 'verifier'
  if (/au miel/.test(raw) && !/chocolat|biscuit|nougat|petales|cereales/.test(raw)) return 'naturel'
  if (!sweet && NO_SUGAR.test(raw)) return 'sans'
  if (!sweet && SWEETENER_ONLY.test(raw)) return 'sans'
  if (NATURAL_SWEETENER.test(raw) && !/(chocolat|biscuit|barre|nougat|bonbon|petales|cereales|sirop de riz)/.test(raw)) return 'naturel'
  if (/cacao/.test(raw) && /(grue|feve|poudre)/.test(raw) && !/sucree|cacaotee/.test(raw)) return 'sans'
  if (/\bsucres?\b/.test(raw) && /(pomme de terre|patate|petits? pois|pois) sucree?s?/.test(raw)) return 'sans'
  // Jambons et lardons : un peu de dextrose pour la salaison, compté comme négligeable.
  if (HAM.test(raw) && !/(vegetal|miel|epices)/.test(raw) && (sucres == null || sucres <= 1.5)) return 'sans'
  // Bouillons et moutardes : la pincée de sucre éventuelle compte comme négligeable.
  if (STOCK.test(raw) || (/^moutarde/.test(raw) && !/miel/.test(raw))) return 'sans'
  if (!sweet && sucres != null && sucres <= SUGAR_FREE_MAX && family !== 'sucre') return 'sans'
  if (/(fruit a pain|patate douce|eau de coco|lait concentre sans)/.test(raw)) return 'sans'
  if (!sweet && family === 'boisson' && /(eau (minerale|de source|du robinet)|^jus |\bthe\b|\bcafe\b|tisane|vin\b|biere|champagne|rhum|gin\b|vodka|whisky|eau de vie|alcool pur)/.test(raw) && !/(aromatis|sucree|sirop|boisson|cocktail|aperitif|cappuccino|au lait|concentree? a diluer)/.test(raw)) return 'sans'
  if (/fruits?.*appertise|appertise.*(sirop|sucre)/.test(raw) && /sirop/.test(raw)) return 'contient'
  if (/(flocons d'avoine|flocons de)/.test(raw) && !/miel|chocolat|sucre/.test(raw)) return 'sans'
  if (/galette de sarrasin|mousse de (foie|canard|volaille)|flan de legumes|mousse de (poisson|legume)/.test(raw)) return family === 'sucre' ? 'sans' : 'verifier'
  if (/(yaourt|dessert)s? veget/.test(raw)) return 'verifier'
  if (SUGARY.test(raw)) return 'contient'
  if (/(baguette|pain (au levain|complet|de campagne|azyme|pita)|^pain,? (blanc|courant))/.test(raw) && !/(preemballe|viennoise|mie|hamburger)/.test(raw)) return 'sans'
  if (/pain.*maison|wrap.*maison/.test(raw)) return 'sans'
  if (/vegetale?s?, preemballe|boisson/.test(raw) && /nature/.test(raw)) return 'sans'
  if (SUGAR_VARIES.test(raw) || CURED.test(raw) || HAM.test(raw) || PREPARED.test(raw)) return 'verifier'
  if (STOCK.test(raw)) return /maison/.test(raw) ? 'sans' : 'verifier'
  if (/(nuoc|sauce (soja|tamari)|tamari|miso|houmous|tapenade|harissa|guacamole|tzatziki|caviar d|pesto)/.test(raw)) return 'sans'
  if (SAUCE.test(raw)) return 'verifier'
  if (family === 'sucre' || family === 'compose') return 'verifier'
  return 'sans'
}

// Verdicts d'un aliment d'après son nom, sa catégorie et ses valeurs /100 g.
export function classifyFood({ nom, categorie = null, sucres = null, lactose = null }) {
  const name = normalize(nom).replace(MISLEADING, m => PLAIN_NAME[m.match(/\w+?(?=s? )/)[0]])
  const family = familyOf(name, categorie)
  const num = (v) => (v == null || v === '' ? null : Number(v))
  const sugar = sugarVerdict(name, family, num(sucres))
  return {
    gluten: glutenVerdict(name, family),
    lactose: lactoseVerdict(name, family, num(lactose)),
    sucre_raffine: sugar === 'naturel' ? 'sans' : sugar,
    sucre_ajoute: sugar === 'naturel' ? 'contient' : sugar,
  }
}

// ── Corrections et recettes ─────────────────────────────────────────────────
// Verdicts retenus pour un aliment. `stored` : colonne ciqual.regimes ou null ;
// `correction` : ce qui a été choisi à la main, étiquette par étiquette.
export function resolveRegimes(food, { stored = null, correction = null } = {}) {
  const base = stored || classifyFood(food)
  const out = {}
  for (const key of REGIME_KEYS) {
    const fixed = correction?.[key]
    out[key] = VERDICTS.includes(fixed) ? fixed : VERDICTS.includes(base[key]) ? base[key] : 'verifier'
  }
  return out
}

// Étiquettes d'une recette ou d'un repas type : pour chaque clé, le verdict et les
// ingrédients qui l'empêchent. `verdictsOf(row)` rend les verdicts d'un ingrédient,
// ou null si on ne le connaît pas (il est alors à vérifier). Sans ingrédient : null.
export function recipeRegimes(rows, verdictsOf) {
  if (!rows?.length) return null
  const out = {}
  for (const key of REGIME_KEYS) {
    const contains = new Set()
    const toCheck = new Set()
    for (const row of rows) {
      const verdict = verdictsOf(row)?.[key] || 'verifier'
      if (verdict === 'contient') contains.add(row.food_name)
      else if (verdict === 'verifier') toCheck.add(row.food_name)
    }
    out[key] = {
      verdict: contains.size ? 'contient' : toCheck.size ? 'verifier' : 'sans',
      contains: [...contains],
      toCheck: [...toCheck],
    }
  }
  return out
}

// Filtres : toutes les étiquettes demandées doivent être acquises.
export const matchesRegimes = (regimes, keys) =>
  !keys?.length || (!!regimes && keys.every(k => (regimes[k]?.verdict ?? regimes[k]) === 'sans'))

// Étiquettes à montrer sur une recette : acquises, et non masquées dans
// « Affichage des recettes ». « Sans sucre ajouté » dit déjà « sans sucre
// raffiné » : inutile de montrer les deux.
export function visibleRegimes(regimes, prefs = {}) {
  if (!regimes) return []
  const shown = REGIMES.filter(r => prefs[r.pref] !== false && regimes[r.key]?.verdict === 'sans')
  return shown.some(r => r.key === 'sucre_ajoute') ? shown.filter(r => r.key !== 'sucre_raffine') : shown
}
