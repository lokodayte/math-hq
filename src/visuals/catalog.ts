/** Which pictures exist and which supplied lessons they belong to. Kept apart from the pictures so that menus stay light. */
export const GROUPS = {
  number: ['place', 'line', 'round', 'array', 'division', 'equivalent', 'fcircle', 'fraction', 'multiply', 'decimal', 'percent', 'ratio'],
  algebra: ['balance', 'tiles', 'point', 'linear', 'system', 'parabola', 'quadineq', 'inequality', 'abs', 'transform', 'poly', 'exp', 'log'],
  geometry: ['angle', 'parallel', 'triangle', 'sides', 'congruent', 'similar', 'pyth', 'quad', 'rect', 'area', 'circleArea', 'inscribed', 'symmetry', 'vector', 'distance', 'solids'],
  analysis: ['rt', 'circle', 'wave', 'arith', 'geom', 'limit', 'derivative', 'extrema', 'integral'],
  data: ['mean', 'hist', 'dice', 'indep', 'normal', 'corr', 'pascal', 'sets'],
} as const;
export type LabId = (typeof GROUPS)[keyof typeof GROUPS][number];
export const LESSON_LABS: Record<string, readonly LabId[]> = {
  'n4-place': ['place'], 'n4-mul': ['array'], 'n4-div': ['division'], 'n4-round': ['round'], 'n4-part': ['fcircle'], 'g4-angle': ['angle'], 'g4-area': ['rect'],
  'n4-fcomp': ['equivalent'], 'n5-frac': ['equivalent'], 'n5-mixed': ['fcircle'], 'n5-compare': ['equivalent'], 'n5-fadd': ['fraction'], 'n5-fmul': ['multiply'], 'g5-circle': ['circleArea'], 'g5-angle': ['angle'], 'g5-volume': ['solids'], 'd5-mean': ['mean'],
  'n6-dec': ['decimal'], 'n6-decround': ['decimal'], 'n6-int': ['line'], 'n6-signed': ['line'], 'n6-ratio': ['ratio'], 'n6-prop': ['ratio'], 'n6-percent': ['percent'], 'g6-coord': ['point'], 'g6-sym': ['symmetry', 'circleArea'], 'd6-prob': ['dice'], 'n6-eq': ['balance'], 'w6-share': ['ratio'],
  'a7-poly': ['tiles'], 'a7-factor': ['tiles'], 'a7-eq': ['balance'], 'a7-set': ['sets'], 'a7-func': ['linear'], 'g7-tri': ['triangle'], 'g7-cong': ['congruent'], 'g7-par': ['parallel', 'triangle'], 'g7-ineq': ['sides'],
  'a8-sys': ['system'], 'a8-quad': ['quadineq'], 'a8-vieta': ['tiles'], 'a8-ineq': ['inequality'], 'a8-abs': ['abs'], 'g8-quad': ['quad'], 'g8-area': ['area'], 'g8-pyth': ['pyth'], 'g8-sim': ['similar'], 'g8-trig': ['rt'], 'g8-coordinate': ['distance'], 'g8-vector': ['vector'], 'd8-stats': ['mean'], 'd8-geoprob': ['dice'],
  'a9-poldiv': ['poly'], 'a9-parab': ['parabola'], 'a9-qineq': ['quadineq'], 'a9-sign': ['poly'], 'a9-seq': ['arith'], 'a9-geomseq': ['geom'], 'd9-var': ['hist', 'mean'], 'd9-prob': ['indep'], 'g9-circle': ['inscribed'], 'g9-dot': ['vector'], 'a9-ineqsys': ['inequality'],
  'a10-radian': ['circle'], 'a10-trig': ['circle'], 'a10-transform': ['transform'], 'a10-triggraph': ['wave'], 'a11-exp': ['exp'], 'a11-log': ['log'], 'a11-limit': ['limit'], 'a11-deriv': ['derivative'], 'a11-extrema': ['extrema'], 'd11-corr': ['corr'], 'g11-prism': ['solids'], 'g11-rotate': ['solids'],
  'a12-defint': ['integral'], 'a12-area': ['integral'], 'd12-sets': ['sets'], 'd12-binomial': ['pascal'], 'd12-normal': ['normal'], 'g12-vol': ['solids'], 'g12-rotvol': ['solids'],
};
export const lessonsOf = (id: LabId) => Object.keys(LESSON_LABS).filter((l) => LESSON_LABS[l]!.includes(id));
