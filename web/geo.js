// London 1814 geography, shared by the world builder (main.js) and the staging (story.js).
// Flat plain (y = 0) in every direction. The brewery street runs north-south at x ~ 0.
// The great wooden vat stands north (0, -38); brick buildings flank the street;
// the pub (the old fire-station mesh) is at (0, 6); the rookery room interior is south (0, 30).
export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const LAND_Y = 0, SEA_Y = 0;

/** normalised distance from the field centre (kept for engine compatibility) */
export const islandR = (x, z) => Math.hypot(x / 104, z / 88);

export const groundAt = (x, z, p = 0) => {
  void x; void z; void p;
  return LAND_Y;
};

// ---- world state derived from story progress p (here: 0 = the tank stands, 1 = the smell lingers) ----
/** story progress p (here: 0 = the tank stands, 1 = Boston remembers) */
export const shipsIn = (p) => sstep(0.55, 0.8, p);
