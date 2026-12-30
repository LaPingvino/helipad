// 6-dot display mode: hide everything that needs dots 7/8, keep
// BRF / Unicode / plain text and 6-dot systems. Pure logic, tested.
export const isEightDotSystem = (s) =>
  s?.dots === '8' || /comp8|kantenji|8dot/i.test(s?.file || '');

export const visibleSystems = (systems, sixDot) =>
  sixDot ? systems.filter((s) => !isEightDotSystem(s)) : systems;

// Mixed-document system codes that need eight dots.
export const EIGHT_DOT_CODES = ['kan', 'comp8'];
export const visibleCodes = (codes, sixDot) =>
  sixDot ? codes.filter((c) => !EIGHT_DOT_CODES.includes(c)) : codes;

// Mixed output modes A/B are ANSI book + .asc table (8-dot);
// C is pure 6-dot BRF, the only one that stays.
export const visibleOutputModes = (sixDot) =>
  sixDot ? ['C'] : ['A', 'B', 'C'];
