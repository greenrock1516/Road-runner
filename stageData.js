export const STAGE_DATA = [
  { id: 1, startScore: 0, gapMultiplier: 1.15 },
  { id: 2, startScore: 10, gapMultiplier: 0.92 },
  { id: 3, startScore: 25, gapMultiplier: 0.84 },
];

export function getSpeedMultiplier(score) {
  return 0.7 + 1.8 * score / (score + 40);
}
