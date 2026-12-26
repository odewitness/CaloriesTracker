// ─────────────────────────────────────────────────────────────────────────────
// inflammationData.js — groupes d'aliments du score anti-inflammatoire, leur
// note et les sources (voir docs/score-anti-inflammatoire.md).
//
// Il n'existe pas de liste officielle notant chaque aliment. On croise cinq
// sources qui classent des GROUPES d'aliments :
//   DIS, EDIP et eADI : scores bâtis sur des prises de sang ;
//   Harvard : pages de Harvard Health et de The Nutrition Source ;
//   SFR : recommandations de la Société française de rhumatologie.
// Règle : trois sources au moins vont dans le même sens → ±2 ; tendance avec
// une réserve, ou deux sources → ±1 ; désaccord ou une seule source → 0.
// ─────────────────────────────────────────────────────────────────────────────

export const INFLAMMATION_SOURCES = [
  { key: 'dis', label: 'DIS (2019)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6887697' },
  { key: 'edip', label: 'EDIP (2016)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4958288' },
  { key: 'eadi', label: 'eADI-17 (2025)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12183828/' },
  { key: 'harvard', label: 'Harvard', url: 'https://nutritionsource.hsph.harvard.edu/healthy-weight/diet-reviews/anti-inflammatory-diet/' },
  { key: 'sfr', label: 'Société française de rhumatologie', url: 'https://www.larevuedupraticien.fr/article/quelle-alimentation-dans-les-rhumatismes-inflammatoires' },
]

// Portions de référence (g), par variante de poids.
//   label   : nom affiché ;
//   score   : −2 à +2, null = jamais noté ;
//   portion : poids d'une portion, qui dit combien l'aliment pèse dans la note
//             d'un repas (une cuillère d'huile compte autant que 80 g de légumes) ;
//   why     : pourquoi cette note ;
//   counted : false = étiquette seulement, ne pèse pas dans les notes (sinon
//             trois cafés rattraperaient une journée entière).
export const INFLAMMATION_GROUPS = {
  // ── Légumes, fruits ──
  legumes_verts: { label: 'Légumes-feuilles et choux', score: 2, portion: 80, why: 'Les cinq sources sont d’accord pour les légumes-feuilles ; les choux sont cités par le DIS et Harvard.' },
  legumes_orange: { label: 'Légumes orange', score: 2, portion: 80, why: 'Les cinq sources sont d’accord : carotte, courge, patate douce.' },
  legumes: { label: 'Autres légumes', score: 1, portion: 80, why: 'Quatre sources sur cinq les associent à moins d’inflammation ; l’EDIP dit l’inverse.' },
  tomate: { label: 'Tomate', score: 0, portion: 80, why: 'Les sources se contredisent : trois favorables, l’EDIP défavorable. Elle compte quand même dans tes légumes de la semaine.' },
  pommes_baies: { label: 'Pommes, poires et baies', score: 2, portion: 100, why: 'Les fruits les plus souvent cités : le DIS leur donne un groupe à part, Harvard et la SFR vont dans le même sens.' },
  fruits: { label: 'Autres fruits', score: 1, portion: 100, why: 'Fruits favorables pour le DIS, Harvard et la SFR, avec moins de données que pour les pommes et les baies.' },
  fruits_transformes: { label: 'Fruits secs, au sirop ou sucrés', score: 0, portion: 40, why: 'Des fruits, mais avec beaucoup de sucre concentré ou ajouté. Les sources ne les classent pas à part.' },
  jus: { label: 'Jus de fruits', score: 0, portion: 200, why: 'Favorables dans l’EDIP seulement ; ils apportent les sucres du fruit sans ses fibres.' },

  // ── Protéines ──
  legumineuses: { label: 'Légumineuses', score: 2, portion: 100, sec: 40, why: 'Le DIS (faiblement), l’eADI et Harvard sont d’accord. Elles sont souvent riches en FODMAP.' },
  soja: { label: 'Soja (tofu, tempeh, boisson)', score: 1, portion: 100, why: 'Une légumineuse, mais les sources ne parlent pas du tofu ni des boissons au soja.' },
  noix: { label: 'Fruits à coque et graines', score: 2, portion: 30, why: 'Quatre sources sur cinq sont d’accord : noix, amandes, graines.' },
  poisson_gras: { label: 'Poissons gras', score: 2, portion: 100, why: 'Riches en oméga-3 ; favorables pour le DIS (faiblement), Harvard et la SFR.' },
  poissons_maigres: { label: 'Autres poissons et fruits de mer', score: 0, portion: 100, why: 'Les sources se contredisent : l’EDIP classe le thon en boîte et les crustacés du mauvais côté.' },
  volaille: { label: 'Volaille et lapin', score: 1, portion: 100, why: 'Favorable dans le DIS et l’eADI, les autres sources n’en disent rien.' },
  oeufs: { label: 'Œufs', score: 0, portion: 100, why: 'Une seule source les classe (l’eADI, favorable) : pas assez pour les noter.' },
  viande_rouge: { label: 'Viande rouge et abats', score: -1, portion: 120, why: 'Défavorable pour l’EDIP et Harvard, à limiter pour la SFR, mais effet presque nul dans le DIS.' },
  charcuterie: { label: 'Charcuterie', score: -2, portion: 50, why: 'Les cinq sources sont d’accord.' },
  substituts_vegetaux: { label: 'Substituts de viande', score: 0, portion: 100, why: 'Produits trop différents les uns des autres, et absents des sources.' },

  // ── Produits laitiers ──
  laitages: { label: 'Lait, yaourt, fromage blanc nature', score: 0, portion: 125, why: 'Les sources se contredisent : favorables dans le DIS (faiblement), défavorables dans l’eADI, à limiter pour la SFR.' },
  laitages_sucres: { label: 'Laitages sucrés', score: -1, portion: 125, why: 'Sucre ajouté, que quatre sources associent à plus d’inflammation, dans un laitage plutôt neutre.' },
  fromages: { label: 'Fromages', score: 0, portion: 30, why: 'Les sources se contredisent sur les produits laitiers.' },

  // ── Céréales, féculents ──
  cereales_completes: { label: 'Céréales complètes', score: 2, portion: 150, pain: 50, sec: 60, why: 'L’eADI, Harvard et la SFR sont d’accord.' },
  feculents_raffines: { label: 'Pain blanc, pâtes, riz blanc', score: -1, portion: 150, pain: 50, sec: 60, why: 'Quatre sources les classent du mauvais côté ou à limiter. On reste à « plutôt » : ce sont des aliments de base, pas des produits à éviter.' },
  pommes_de_terre: { label: 'Pommes de terre et tubercules', score: 0, portion: 150, why: 'Les sources se contredisent : défavorables dans le DIS et l’eADI, favorables pour Harvard.' },
  frits_sales: { label: 'Frites et chips', score: -1, portion: 100, why: 'Les fritures sont citées par Harvard ; les chips font partie des produits défavorables du DIS et de l’eADI.' },
  cereales_sucrees: { label: 'Céréales sucrées', score: -1, portion: 40, why: 'Sucre ajouté, avec parfois des céréales complètes.' },

  // ── Matières grasses, assaisonnements ──
  huile_olive: { label: 'Huile d’olive', score: 2, portion: 10, why: 'Favorable pour l’eADI, Harvard et la SFR, et base du régime méditerranéen, le mieux étudié.' },
  huiles_omega3: { label: 'Huiles riches en oméga-3 (colza, lin, noix)', score: 1, portion: 10, why: 'Conseillées pour leurs oméga-3, mais peu étudiées seules.' },
  autres_huiles: { label: 'Autres huiles et margarines', score: 0, portion: 10, why: 'Pas assez de données pour les noter.' },
  gras_satures: { label: 'Beurre, crème, coco', score: -1, portion: 10, why: 'Riches en graisses saturées, à limiter pour Harvard et la SFR.' },
  avocat_olives: { label: 'Avocat et olives', score: 1, portion: 50, why: 'Mêmes graisses que l’huile d’olive ; Harvard cite l’avocat.' },
  sauces: { label: 'Sauces industrielles', score: -1, portion: 20, why: 'Souvent transformées, avec sucre, sel ou graisses saturées.' },
  sauces_vegetales: { label: 'Sauces à base de légumes ou d’huile', score: 0, portion: 20, why: 'Bonne base, mais recettes trop variables.' },
  herbes_epices: { label: 'Herbes et épices', score: 1, portion: 5, counted: false, why: 'Curcuma, gingembre et herbes sont cités par Harvard, mais les quantités d’un plat sont trop petites pour compter dans la note.' },

  // ── Sucré, boissons ──
  chocolat_noir: { label: 'Chocolat noir (70 % et plus)', score: 1, portion: 20, why: 'Cité par Harvard à partir de 70 % de cacao.' },
  chocolat_noir_doux: { label: 'Chocolat noir (moins de 70 %)', score: 0, portion: 20, why: 'Moins de cacao, plus de sucre que le chocolat noir cité par Harvard.' },
  cacao: { label: 'Cacao sans sucre', score: 1, portion: 10, why: 'La partie intéressante du chocolat noir, sans le sucre.' },
  sucre_ajoute: { label: 'Sucre, miel, confiture', score: -2, portion: 20, why: 'Quatre sources sur cinq associent les sucres ajoutés à plus d’inflammation.' },
  desserts_sucres: { label: 'Desserts, gâteaux et biscuits', score: -2, portion: 60, why: 'Sucre ajouté et farine raffinée : deux groupes défavorables dans presque toutes les sources.' },
  confiseries: { label: 'Bonbons, barres et chocolat au lait', score: -2, portion: 30, why: 'Quatre sources sur cinq associent les sucres ajoutés à plus d’inflammation.' },
  boissons_sucrees: { label: 'Boissons sucrées', score: -2, portion: 250, why: 'Les sodas sont défavorables dans quatre sources sur cinq.' },
  boissons_light: { label: 'Boissons avec édulcorants ou peu sucrées', score: -1, portion: 250, why: 'L’EDIP classe aussi les boissons light du mauvais côté ; peu d’autres données.' },
  boissons_vegetales: { label: 'Boissons et desserts végétaux', score: 0, portion: 200, why: 'Absents des sources.' },
  cafe_the: { label: 'Café et thé', score: 2, portion: 200, poudre: 5, counted: false, why: 'Quatre sources sont d’accord. Ils ne comptent pas dans la note, sinon quelques tasses rattraperaient toute une journée.' },

  // ── Plats tout prêts ──
  plat_plus: { label: 'Plat à base de légumes', score: 1, portion: 250, estimated: true, why: 'Estimé : surtout des légumes ou des légumineuses, peu de graisses saturées.' },
  plat_neutre: { label: 'Plat tout prêt équilibré', score: 0, portion: 250, estimated: true, why: 'Estimé d’après son nom et ses nutriments : du bon et du moins bon.' },
  plat_moins: { label: 'Plat gras, salé ou frit', score: -1, portion: 200, estimated: true, why: 'Estimé d’après son nom et ses nutriments : beaucoup de graisses saturées, de sel ou de féculents raffinés.' },

  // ── Jamais notés ──
  alcool: { label: 'Alcool', score: null, portion: 0, why: 'Certains scores classent le vin et la bière du bon côté, mais ce n’est pas un conseil : l’alcool n’est donc pas noté.' },
  non_note: { label: 'Non noté', score: null, portion: 0, why: 'Eau, sel, bouillon, complément… : cet aliment ne compte pas dans la note.' },
}

// Groupes proposés dans la fiche d'un aliment perso, rangés par famille.
export const INFLAMMATION_GROUP_FAMILIES = [
  { label: 'Légumes et fruits', keys: ['legumes_verts', 'legumes_orange', 'legumes', 'tomate', 'pommes_baies', 'fruits', 'fruits_transformes', 'jus'] },
  { label: 'Protéines', keys: ['legumineuses', 'soja', 'noix', 'poisson_gras', 'poissons_maigres', 'volaille', 'oeufs', 'viande_rouge', 'charcuterie', 'substituts_vegetaux'] },
  { label: 'Produits laitiers', keys: ['laitages', 'laitages_sucres', 'fromages'] },
  { label: 'Pain, céréales, féculents', keys: ['cereales_completes:pain', 'cereales_completes', 'cereales_completes:sec', 'feculents_raffines:pain', 'feculents_raffines', 'feculents_raffines:sec', 'cereales_sucrees', 'pommes_de_terre', 'frits_sales'] },
  { label: 'Matières grasses et sauces', keys: ['huile_olive', 'huiles_omega3', 'autres_huiles', 'gras_satures', 'avocat_olives', 'sauces', 'sauces_vegetales', 'herbes_epices'] },
  { label: 'Sucré et boissons', keys: ['chocolat_noir', 'chocolat_noir_doux', 'cacao', 'sucre_ajoute', 'desserts_sucres', 'confiseries', 'boissons_sucrees', 'boissons_light', 'boissons_vegetales', 'cafe_the'] },
  { label: 'Plats tout prêts', keys: ['plat_plus', 'plat_neutre', 'plat_moins'] },
  { label: 'Autre', keys: ['alcool', 'non_note'] },
]

const VARIANT_LABEL = { pain: 'pain', sec: 'cru ou sec', poudre: 'poudre' }

// « cereales_completes:pain » → { key, label, score, portion, why… } avec la
// portion de la variante. null si la clé est inconnue.
export function getInflammationGroup(id) {
  if (!id) return null
  const [key, variant] = String(id).split(':')
  const g = INFLAMMATION_GROUPS[key]
  if (!g) return null
  return { ...g, id, key, portion: (variant && g[variant]) || g.portion, counted: g.counted !== false && g.score != null }
}

export function inflammationGroupLabel(id) {
  const g = getInflammationGroup(id)
  if (!g) return ''
  const variant = VARIANT_LABEL[String(id).split(':')[1]]
  if (variant) return `${g.label} (${variant})`
  return g.sec ? `${g.label} (cuit)` : g.label
}

// ── Groupe deviné d'après le nom (aliments perso, produits scannés) ─────────
// Testés dans l'ordre, le premier qui correspond gagne : les cas particuliers
// d'abord. Nom normalisé (minuscules, sans accents).
export const INFLAMMATION_KEYWORDS = [
  { re: /graines? de (moutarde|nigelle|coriandre|cumin|fenouil|carvi|pavot)/, group: 'herbes_epices' },
  // Jamais notés
  { re: /^(eau|eaux)\b(?! de coco)|^(gros |fleur de )?sel\b|bouillon|\bmiso\b|tamari|sauce soja|levure|vinaigre|vitamine|magnesium|\bfer\b|\bzinc\b|omega.?3|proteines?\b.*(poudre|whey|isolat|vanille|chocolat|pois|riz)|^proteines?\b|whey|creatine|collagene|psyllium|spiruline|gelatine|agar|edulcorant|stevia|erythritol|xylitol|sucralose|probiotique|complement|gelule|bicarbonate|moutarde|electrolyte|konjac|shirataki/, unless: /graines? de moutarde|yaourt|skyr|barre|boisson|pain|huile|granola|pancake/, group: 'non_note' },
  { re: /\bvins?\b|\bbiere\b|champagne|prosecco|whisky|vodka|\brhum\b|\bgin\b|cocktail alcool|spritz|\bcidre\b|liqueur/, unless: /vinaigre|sans alcool|sauce/, group: 'alcool' },

  // Boissons
  { re: /kombucha|kefir de fruits|kefir d.eau|\b(zero|light)\b|sans sucres?.*(cola|soda|the glace)|(cola|soda|limonade).*sans sucre|biere sans alcool/, unless: /yaourt|lait|fromage|creme/, group: 'boissons_light' },
  { re: /\bsoda\b|\bcola\b|coca|limonade|the glace|ice tea|boisson (gazeuse|aux fruits|energisante)|nectar|sirop de (menthe|grenadine|fraise|citron|peche)|smoothie sucre/, group: 'boissons_sucrees' },
  { re: /matcha|\bcafe\b|expresso|espresso|\bthe\b.*(vert|noir|blanc|oolong|earl)|^thes?\b|rooibos/, unless: /latte|glace|cappuccino|sucre|gateau|biscuit|yaourt|eclair/, group: 'cafe_the' },
  { re: /cappuccino|latte|chocolat chaud|chocolatee? en poudre|nesquik|ovomaltine/, group: 'boissons_sucrees' },
  { re: /infusion|tisane/, group: 'non_note' },
  { re: /^jus\b|pur jus|smoothie/, unless: /tomate|citron/, group: 'jus' },
  { re: /jus de citron|citron.*jus/, group: 'fruits' },
  { re: /(boisson|lait|yaourt|dessert|skyr).*(soja)|soja.*(boisson|yaourt|dessert)/, group: 'soja' },
  { re: /(boisson|lait|creme|yaourt|dessert).*(amande|avoine|\briz\b|noisette|epeautre)|vegetal.*(yaourt|dessert)/, unless: /flan|gateau|riz au lait/, group: 'boissons_vegetales' },
  { re: /(lait|creme|yaourt).*\bcoco\b|\bcoco\b.*(rape|huile)|huile.*coco/, group: 'gras_satures' },

  // Sucré
  { re: /cacao|grue/, unless: /barre|biscuit|gateau|yaourt|sucre|cereales|granola|muesli|creme|pate a tartiner|tablette|chocolat|dessert|glace|boule/, group: 'cacao' },
  { re: /chocolat.*noir.*(7\d|8\d|9\d|100)|(7\d|8\d|9\d|100) ?%.*(cacao|chocolat)|chocolat.*(7\d|8\d|9\d|100) ?%/, unless: /biscuit|gateau|barre|cereales/, group: 'chocolat_noir' },
  { re: /chocolat noir/, unless: /biscuit|gateau|barre|cereales|granola|muesli|glace|yaourt|mousse|cookie/, group: 'chocolat_noir_doux' },
  { re: /pate a tartiner|nutella|confiture|marmelade|\bmiel\b|^sucre\b|sirop|\bcaramel\b|melasse|sucre (de|blanc|roux|complet|glace|vanille)/, unless: /yaourt|glace|biscuit|gateau|barre|cereales|bonbon|granola|muesli/, group: 'sucre_ajoute' },
  { re: /bonbon|kinder|snickers|\bmars\b|twix|bounty|haribo|guimauve|nougat|dragee|chocolat (au lait|blanc)|barre (chocolatee|cerealiere|de cereales|proteinee)|\bbarre\b|\bgrany\b/, group: 'confiseries' },
  { re: /granola|muesli|cereales.*(petit|chocolat|miel|croustillant)|corn ?flakes|petales|chocapic|frosties/, unless: /sans sucre|nature|\bsale\b|barre/, group: 'cereales_sucrees' },
  { re: /granola|muesli/, group: 'cereales_completes:sec' },
  { re: /sorbet|\bglaces?\b|creme glacee|magnum|biscuit|cookie|gateau|\bcake\b|brownie|tarte (?!.*(legume|poireau|epinard|oignon|chevre|tomate|courgette))|brioche|croissant|pain au (chocolat|lait|raisin)|viennoiserie|madeleine|gaufre|beignet|donut|muffin|eclair|\bflan\b|mousse au|creme (dessert|brulee|caramel|patissiere|anglaise)|tiramisu|cheesecake|\bprince\b|\boreo\b|speculoos|petit beurre|\bsables?\b|macaron|meringue|riz au lait|semoule au lait|liegeois|fondant|pancake|crepe sucree|pain d.epice|financier|dessert/, unless: /sarrasin|poisson|legume|sans glace/, group: 'desserts_sucres' },

  // Plats tout prêts
  { re: /pizza|burger|quiche|lasagne|nugget|cordon bleu|\bkebab|tacos|hot.?dog|croque|tartiflette|hachis|parmentier|carbonara|pane\b|feuillete|\bnems?\b|samoussa|accra|quenelle|surimi|tarama|croquette|fish.*chips|fondue|knacki/, unless: /pain|bun|sauce|epices|feta|mozzarella|farine|pate a pizza/, group: 'plat_moins' },
  { re: /soupe|veloute|gaspacho|ratatouille|minestrone|\bsalade (de|composee|verte|carotte|chou)|falafel|chili|\bdahl?\b|poelee de legumes|curry de (legumes|lentilles|pois)/, unless: /fruit|deshydrat|cantal|pates|riz|pomme de terre|piemontaise/, group: 'plat_plus' },
  { re: /bo ?bun|\bbowl\b|couscous (royal|poulet|legume)|paella|risotto|sushi|\bmaki|california|gyoza|wrap (poulet|crudites|saumon)|sandwichs?\b|pad thai|\bramen\b|\bpho\b|taboule|moussaka|bibimbap|poke|plat cuisine|gratin|bourguignon|bolognaise|raviolis?|tortellini/, group: 'plat_neutre' },

  // Légumineuses, soja, noix (avant les légumes et les féculents)
  { re: /pates.*(lentille|pois chiche|pois casse|haricot)|(farine|flocons) de (pois|lentille|lupin|soja)/, group: 'legumineuses:sec' },
  { re: /edamame|tofu|tempeh|\bpst\b|proteines? de soja|soja texture/, unless: /saucisse|boulette|nugget/, group: 'soja' },
  { re: /lentille|pois chiche|pois casse|houmous|hummus|haricots? (rouge|blanc|noir|coco|mungo|azuki|sec|borlotti|beurre sec)|flageolet|\bfeves?\b|lupin|black beans/, group: 'legumineuses' },
  { re: /beurre de (cacahuete|amande|noisette|cajou)|puree (d.amande|de (cacahuete|noisette|cajou|sesame|pistache|noix))|amande|noisette|\bnoix\b(?! de (coco|muscade|saint|st|jambon|veau))|\bcajou\b|pistache|cacahuete|pecan|macadamia|\bpignons?\b|graines? (de|d.)|\bchia\b|graines?\b.*(lin|courge|tournesol|chanvre|sesame)|\blin\b.*(moulu|graine|brun|dore)|sesame|tahin/, unless: /huile|sirop|lait|boisson|germee|moutarde|coriandre|cumin|fenouil|pain|cracker|gressin|crackers/, group: 'noix' },

  // Matières grasses
  { re: /huile d.olive|olive.*huile/, unless: /sardine|thon|anchois|tomate|maquereau/, group: 'huile_olive' },
  { re: /huile.*(colza|lin|noix|cameline|chanvre)|(colza|cameline).*huile/, unless: /noix de coco|sardine|thon|maquereau/, group: 'huiles_omega3' },
  { re: /^huile|margarine|matiere grasse/, group: 'autres_huiles' },
  { re: /^beurre|\bghee\b|creme (fraiche|liquide|entiere|epaisse|legere|fluide|chantilly|cuisine)|saindoux|\bcoco\b/, unless: /haricot|eau de coco/, group: 'gras_satures' },
  { re: /avocat|guacamole|^olives?\b/, group: 'avocat_olives' },

  // Viandes, poissons, œufs
  { re: /jambon|saucisse|saucisson|lardon|bacon|chorizo|salami|\bpate de (campagne|foie)|rillette|terrine|boudin|andouill|merguez|chipolata|coppa|pancetta|mortadelle|bresaola|foie gras|rosette|(blanc|roti) de (dinde|poulet).*tranche|dinde fumee|poulet fume|aiguillettes? fumee/, group: 'charcuterie' },
  { re: /saumon|sardine|maquereau|hareng|anchois|truite|anguille/, group: 'poisson_gras' },
  { re: /poisson|cabillaud|\bcolin\b|\blieu\b|merlu|merlan|\bthon\b|\bbar\b|dorade|daurade|\bsole\b|crevette|moule\b|moules\b|saint.jacques|calamar|poulpe|crabe|homard|huitre|gambas|\blotte\b|\braie\b|morue|seiche/, group: 'poissons_maigres' },
  { re: /\boeufs?\b|omelette/, group: 'oeufs' },
  { re: /poulet|dinde|volaille|canard|pintade|lapin|\bcailles?\b/, unless: /lait caille/, group: 'volaille' },
  { re: /boeuf|steak|\bveau\b|agneau|\bporc\b|mouton|entrecote|bavette|rumsteck|viande hachee|\bfoie\b|rognon|\bcheval\b|gibier/, unless: /vegetal|vegetarien|vegan|soja/, group: 'viande_rouge' },
  { re: /(steak|saucisse|hache|boulette|galette|escalope).*(vegetal|vegetarien|vegan|soja)|seitan|simili/, group: 'substituts_vegetaux' },

  // Produits laitiers
  { re: /(yaourt|yogourt|yoghourt|skyr|fromage blanc|petit.suisse|kefir|lait).*(fruits?\b|vanille|fraise|framboise|myrtille|peche|citron|coco|chocolat|caramel|aromatis|sucre)/, unless: /sans sucre|chocolat (au )?lait|0 ?% de sucre/, group: 'laitages_sucres' },
  { re: /yaourt|yogourt|yoghourt|skyr|fromage blanc|petit.suisse|faisselle|kefir|labn|cottage|fromage frais|\blait\b|quark/, group: 'laitages' },
  { re: /fromage|mozzarella|\bfeta\b|emmental|gruyere|comte\b|parmesan|camembert|\bbrie\b|chevre|roquefort|cheddar|gouda|ricotta|mascarpone|halloumi|burrata|reblochon|cantal|\bbleu\b|philadelphia|kiri|scamorza|provolone|boursin|raclette/, group: 'fromages' },

  // Pain, céréales, féculents
  { re: /(pain|baguette|wrap|tortilla|crackers?|biscottes?|galettes?|bun|cracotte|wasa|krisprolls?|bagel|pita).*(complet|integral|seigle|cereales|graines|sarrasin|epeautre|son\b|avoine|multi|quinoa|lin\b|noir)|feed your brain|pumpernickel|galettes? de sarrasin|wrap.*sarrasin/, unless: /epices/, group: 'cereales_completes:pain' },
  { re: /\bpain\b|baguette|biscotte|cracker|\bbun\b|\bpita\b|tortilla|\bwrap\b|\bnaan\b|focaccia|bagel|galettes? de (riz|mais)|gressin|blini|toast/, group: 'feculents_raffines:pain' },
  { re: /frites?\b|\bchips\b|potatoes|tortilla chips|doritos|pringles/, group: 'frits_sales' },
  { re: /quinoa|sarrasin|kasha|boulgour|boulghour|\bmillet\b|epeautre|avoine|porridge|\bseigle\b|\borge\b|\bteff\b|sorgho|amarante|freekeh|frik|khorasan|kamut|\bfonio\b|riz (complet|semi|noir|rouge|sauvage)|pates.*(complete|integrale)|farine.*(complete|t1[015]0|t80)|semoule complete|son de|germe de ble/, unless: /cuit/, group: 'cereales_completes:sec' },
  { re: /quinoa|sarrasin|boulgour|\bmillet\b|epeautre|riz (complet|semi|noir|rouge|sauvage)|pates completes|orge/, group: 'cereales_completes' },
  { re: /\briz\b.*cuit|pates.*cuite|gnocchi|semoule.*cuite/, group: 'feculents_raffines' },
  { re: /\briz\b|\bpates\b|spaghetti|penne|fusilli|tagliatelle|macaroni|coquillettes|linguine|farfalle|nouille|vermicelle|semoule|couscous|polenta|farine|maizena|fecule|amidon|pate (feuilletee|brisee|sablee|a pizza)|chapelure|crouton/, group: 'feculents_raffines:sec' },
  { re: /pommes? de terre|puree mousseline|\bpuree\b|manioc|igname|plantain|chataigne|marrons?\b|tapioca/, unless: /patate douce|legume|carotte|brocoli|fruit|courge|tomate|epice/, group: 'pommes_de_terre' },

  // Herbes, épices
  { re: /curcuma|gingembre|cannelle|cumin|curry|paprika|piment|gochugaru|gochujang|zaatar|ras el hanout|garam masala|epices?\b|poivre|origan|basilic|persil|coriandre|ciboulette|menthe|thym|romarin|herbes|aneth|estragon|laurier|safran|vanille|cardamome|muscade|sumac|harissa|ail en poudre|badiane|girofle|pesto/, unless: /yaourt|glace|creme|pesto/, group: 'herbes_epices' },

  // Sauces
  { re: /pesto|tapenade|caviar d.aubergine|vinaigrette/, group: 'sauces_vegetales' },
  { re: /ketchup|mayonnaise|sauce (barbecue|burger|algerienne|samourai|tartare|blanche|au|cesar|cocktail|bearnaise|huitre|teriyaki|sriracha)|sriracha|aioli/, group: 'sauces' },

  // Légumes et fruits
  { re: /tomate|passata/, group: 'tomate' },
  { re: /carotte|potiron|potimarron|courge\b|butternut|citrouille|patate douce/, group: 'legumes_orange' },
  { re: /epinard|salade|laitue|\bmache\b|roquette|cresson|\bkale\b|\bchoux?\b|brocoli|blette|endive|mesclun|batavia|pak choi|jeunes pousses|choucroute|kimchi|pissenlit|oseille/, group: 'legumes_verts' },
  { re: /legume|courgette|aubergine|poivron|concombre|haricots? verts?|haricot beurre|champignon|shiitake|shitake|enoki|portobello|pleurote|girolle|cepe|morille|oignon|echalote|\bail\b|poireau|asperge|artichaut|betterave|radis|navet|panais|celeri|fenouil|petits? pois|\bmais\b|salsifis|topinambour|\bpousses?\b|cornichon|germe|algue|nori|wakame/, group: 'legumes' },
  { re: /(compote|fruits?).*(sans sucre)|puree de (pomme|fruit)/, group: 'fruits' },
  { re: /compote|raisins? secs?|pruneau|datte|abricots? secs?|figues? seches?|cranberr(y|ies) sech|fruits? secs?|mangue sechee|banane sechee|baies? de goji|au sirop/, group: 'fruits_transformes' },
  { re: /\bpommes?\b|\bpoires?\b|fraise|framboise|myrtille|cassis|groseille|\bmures?\b|cranberry|cerise|fruits rouges|\bbaies\b/, group: 'pommes_baies' },
  { re: /\bfruits?\b|banane|orange|citron|clementine|mandarine|kiwi|mangue|ananas|peche|abricot|nectarine|brugnon|prune|melon|pasteque|raisin|figue|grenade|pamplemousse|pomelo|litchi|papaye|passion|rhubarbe|\bkaki\b|goyave/, group: 'fruits' },
]
