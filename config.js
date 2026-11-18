export const GAME_CONFIG = {
  columns: 9,
  visibleRows: 16,
  safeRowInterval: 5,
  initialMapRows: 12,
  futureMapRows: 8,
  playerStartColumn: 4,
  cameraFollowOffset: 7,
  moveDuration: 110,
  crashDuration: 360,
  maxFrameDelta: 50,
  minVehicleGap: 2.5,
  maxVehicleGap: 4.2,
  minSwipeDistance: 24,
  highScoreKey: 'road-runner-best-score',
};

export const VEHICLE_TYPES = [
  { name: '택시', color: '#f4c95d', length: 1.15, speed: 125 },
  { name: '버스', color: '#e86d5a', length: 2.05, speed: 86 },
  { name: '트램', color: '#6597d2', length: 2.7, speed: 68 },
];
