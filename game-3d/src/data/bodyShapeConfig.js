// Body Shape slider limits for each character style.
// Edit min and max below to change a slider's range, then reload or rebuild the game.
// Keep min below max. For Chest, Hips, Waist and Build, 1 = +100% and 2.5 = +250%.
// Height is a multiplier: 1 = 100%. Saved values outside these limits are clamped.
export const BODY_SHAPE_LIMITS = {
  blocky: {
    chest_size: { min: -1,    max: 2.5 },
    hips_size:  { min: -1,    max: 2.5 },
    waist:      { min: -1,    max: 1.25 },
    build:      { min: -1,    max: 1.25 },
    height:     { min:  0.85, max: 1.15 }
  },
  ps1: {
    chest_size: { min: -1,    max: 1.25 },
    hips_size:  { min: -1,    max: 1.25 },
    waist:      { min: -1,    max: 1.25 },
    build:      { min: -1,    max: 1.25 },
    height:     { min:  0.85, max: 1.15 }
  },
  realistic: {
    chest_size: { min: -1,    max: 1.25 },
    hips_size:  { min: -1,    max: 1.25 },
    waist:      { min: -1,    max: 1.25 },
    build:      { min: -1,    max: 1.25 },
    height:     { min:  0.85, max: 1.15 }
  }
};
