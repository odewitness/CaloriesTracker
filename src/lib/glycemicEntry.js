// Constructeurs des entrées de la table d'IG (glycemicData.js et
// glycemicDataComplement.js). Niveaux de confiance : voir glycemicData.js.
export const measured = (gi, source, note) => ({ gi, confidence: 'measured', source, note })
export const similar = (gi, source, note) => ({ gi, confidence: 'similar', source, note })
// `source` facultatif : tables ou livre sur lesquels s'appuie l'estimation.
export const estimated = (gi, note, source) => ({ gi, confidence: 'estimated', note, ...(source ? { source } : {}) })
