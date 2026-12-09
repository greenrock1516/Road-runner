export const GAME_CONFIG = {
  columns: 9,
  visibleRows: 16,
  safeRowInterval: 5,
  initialMapRows: 12,
  futureMapRows: 8,
  playerStartColumn: 4,
  cameraFollowOffset: 7,
  moveDuration: 110,
  policeStartScore: 5,
  policeFollowDistance: 5,
  policeApproachSpeed: 1 / 0.5,
  crashDuration: 1000,
  maxFrameDelta: 50,
  minVehicleGap: 2.8,
  maxVehicleGap: 4.6,
  minSwipeDistance: 24,
  highScoreKey: 'road-runner-best-score',
};

export const VEHICLE_TYPES = [
  { name: '오토바이', color: '#f4c95d', length: 1.15, speed: 125, image: 'vehicle-motorcycle-yellow.png' },
  { name: '자동차', color: '#e86d5a', length: 2.05, speed: 86, image: 'vehicle-car-red.png' },
  { name: '버스', color: '#6597d2', length: 2.7, speed: 68, image: 'vehicle-bus-blue.png' },
];
