import { GAME_CONFIG, VEHICLE_TYPES } from './config.js';
import { STAGE_DATA, getSpeedMultiplier } from './stageData.js';
import { FloodStage } from './flood.js';

const canvas = document.querySelector('#game-canvas');
const context = canvas.getContext('2d');
const backgroundImage = new Image();
backgroundImage.src = './assets/images/background.png';
backgroundImage.addEventListener('load', () => {
  if (isBooted) render();
});
const playerImages = {};
for (const direction of ['front', 'back', 'left', 'right']) {
  const image = new Image();
  image.addEventListener('load', () => {
    if (isBooted) render();
  });
  image.src = `./assets/images/player-${direction}.png`;
  playerImages[direction] = image;
}
const vehicleImages = new Map();
for (const type of VEHICLE_TYPES) {
  const image = new Image();
  image.addEventListener('load', () => {
    if (isBooted) render();
  });
  image.src = `./assets/images/${type.image}`;
  vehicleImages.set(type, image);
}
const crashImage = new Image();
crashImage.src = './assets/images/collision-burst.png';
const policeImage = new Image();
policeImage.src = './assets/images/police-back.png';
const sounds = Object.fromEntries(['start', 'move', 'crash', 'game-over', 'record', 'police-whistle'].map((name) => {
  const filename = name === 'crash' ? 'crash-impact.wav' : name === 'game-over' ? 'game-over-sad.wav' : name === 'police-whistle' ? 'police-whistle.mp3' : `${name}.wav`;
  const sound = new Audio(`./assets/audio/${filename}`);
  sound.preload = 'auto';
  return [name, sound];
}));
sounds.move.volume = 0.45;
const backgroundMusic = new Audio('./assets/audio/background-music.mp3');
backgroundMusic.loop = true;
backgroundMusic.volume = 0.12;
let musicStarted = false;

function playSound(name, onEnded) {
  const sound = sounds[name];
  sound.pause();
  sound.currentTime = 0;
  sound.onended = onEnded || null;
  sound.play().catch(() => {});
}

function stopSounds() {
  for (const sound of Object.values(sounds)) {
    sound.onended = null;
    sound.pause();
    sound.currentTime = 0;
  }
}
const startScreen = document.querySelector('#start-screen');
const gameoverScreen = document.querySelector('#gameover-screen');
const startButton = document.querySelector('#start-button');
const restartButton = document.querySelector('#restart-button');
const statusMessage = document.querySelector('#status-message');
const scoreElement = document.querySelector('#score');
const bestScoreElement = document.querySelector('#best-score');
const finalScoreElement = document.querySelector('#final-score');
const finalBestScoreElement = document.querySelector('#final-best-score');
const newRecordElement = document.querySelector('#new-record');
const soundToggle = document.querySelector('#sound-toggle');

const COLUMNS = GAME_CONFIG.columns;
const ROWS = GAME_CONFIG.visibleRows;
const CELL = canvas.width / COLUMNS;

let gameState = 'start';
let animationFrameId = null;
let lastFrameTime = 0;
let lanes = new Map();
let player;
let score = 0;
let bestScore = Number(localStorage.getItem(GAME_CONFIG.highScoreKey)) || 0;
let cameraY = 0;
let generatedTo = 0;
let crashUntil = 0;
let crashPosition = null;
let caughtByPolice = false;
let policeY = null;
let policeX = GAME_CONFIG.playerStartColumn;
let flood = null;
let nextStageScore = 50;
let floodCursor = null;
let touchStart = null;
let isBooted = false;
let isGameStartEnabled = false;
let isPaused = false;
let wasRunningBeforePause = false;
let pausedCrashTime = 0;
let pausedAudio = [];

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function isSafeRow(row) {
  return row === 0 || row % GAME_CONFIG.safeRowInterval === 0;
}

function getStage(scoreValue) {
  return STAGE_DATA.reduce(
    (currentStage, stage) => (scoreValue >= stage.startScore ? stage : currentStage),
    STAGE_DATA[0],
  );
}

function createLane(row) {
  if (isSafeRow(row)) return { row, safe: true, vehicles: [] };

  const stage = getStage(score);
  const type = VEHICLE_TYPES[row % VEHICLE_TYPES.length];
  const direction = row % 2 === 0 ? 1 : -1;
  const gap = randomBetween(GAME_CONFIG.minVehicleGap, GAME_CONFIG.maxVehicleGap) * stage.gapMultiplier;

  return { row, safe: false, direction, type, gap, vehicles: [], spawnIn: 0 };
}

function ensureMap(targetRow) {
  while (generatedTo < targetRow) {
    generatedTo += 1;
    lanes.set(generatedTo, createLane(generatedTo));
  }
}

function resetGame() {
  lanes = new Map();
  generatedTo = 0;
  score = 0;
  lanes.set(0, createLane(0));
  ensureMap(ROWS + GAME_CONFIG.initialMapRows);
  player = {
    x: GAME_CONFIG.playerStartColumn,
    y: 0,
    fromX: GAME_CONFIG.playerStartColumn,
    fromY: 0,
    movingUntil: 0,
    direction: 'back',
  };
  cameraY = 0;
  crashUntil = 0;
  crashPosition = null;
  caughtByPolice = false;
  policeY = null;
  policeX = GAME_CONFIG.playerStartColumn;
  flood = null;
  nextStageScore = 50;
  floodCursor = null;
  updateScore();
}

function updateScore() {
  scoreElement.textContent = score;
  bestScoreElement.textContent = bestScore;
}

function setGameState(nextState) {
  gameState = nextState;
  startScreen.classList.toggle('is-hidden', nextState !== 'start');
  gameoverScreen.classList.toggle('is-hidden', nextState !== 'gameover');

  if (nextState === 'playing') {
    statusMessage.textContent = '방향키 또는 WASD, 스와이프로 한 칸씩 이동하세요.';
    startLoop();
  } else {
    stopLoop();
    statusMessage.textContent = nextState === 'gameover' ? (caughtByPolice ? '경찰에게 잡혔습니다. 다시 도전하세요.' : '충돌했습니다. 다시 시작해 기록을 넘어서세요.') : '방향키 또는 WASD로 움직일 수 있습니다.';
  }
}

function startGame() {
  if (!isGameStartEnabled || isPaused) return;
  const isRestart = backgroundMusic.paused && musicStarted;
  stopSounds();
  resetGame();
  setGameState('playing');
  if (isRestart) {
    backgroundMusic.currentTime = 0;
    backgroundMusic.play().then(() => { musicStarted = true; }).catch(() => {});
  }
  playSound('start');
}

export function pauseGame() {
  if (isPaused) return;

  isPaused = true;
  wasRunningBeforePause = gameState === 'playing' || gameState === 'crashing';
  pausedCrashTime = gameState === 'crashing' ? Math.max(0, crashUntil - performance.now()) : 0;
  pausedAudio = [backgroundMusic, ...Object.values(sounds), ...document.querySelectorAll('audio')].filter((audio) => !audio.paused);
  pausedAudio.forEach((audio) => audio.pause());
  stopLoop();
}

export function resumeGame() {
  if (!isPaused) return;

  isPaused = false;
  if (gameState === 'crashing') crashUntil = performance.now() + pausedCrashTime;
  pausedAudio.forEach((audio) => audio.play().catch(() => {}));
  pausedAudio = [];
  if (wasRunningBeforePause) startLoop();
  wasRunningBeforePause = false;
}

export function enableGameStart() {
  isGameStartEnabled = true;
  startButton.disabled = false;
}

function showGameOver() {
  const isNewRecord = score > bestScore;
  if (isNewRecord) {
    bestScore = score;
    localStorage.setItem(GAME_CONFIG.highScoreKey, bestScore);
  }
  updateScore();
  finalScoreElement.textContent = score;
  finalBestScoreElement.textContent = bestScore;
  newRecordElement.classList.toggle('is-hidden', !isNewRecord);
  setGameState('start');
  const playResult = () => {
    if (gameState !== 'start') return;
    playSound('game-over', isNewRecord ? () => {
      if (gameState === 'start') playSound('record');
    } : null);
  };
  const endingSound = sounds[caughtByPolice ? 'police-whistle' : 'crash'];
  if (!endingSound.paused && !endingSound.ended) endingSound.onended = playResult;
  else playResult();
}

function beginCrash(police = false) {
  caughtByPolice = police;
  backgroundMusic.pause();
  const progress = Math.min(1, Math.max(0, (performance.now() - (player.movingUntil - GAME_CONFIG.moveDuration)) / GAME_CONFIG.moveDuration));
  const eased = 1 - (1 - progress) * (1 - progress);
  crashPosition = {
    x: (player.fromX + (player.x - player.fromX) * eased + 0.5) * CELL,
    y: rowScreenY(player.fromY + (player.y - player.fromY) * eased) + CELL * 0.5,
  };
  crashUntil = performance.now() + GAME_CONFIG.crashDuration;
  gameState = 'crashing';
  playSound(police ? 'police-whistle' : 'crash');
  statusMessage.textContent = police ? '경찰에게 잡혔습니다.' : '충돌했습니다.';
}

function movePlayer(dx, dy) {
  if (gameState !== 'playing' || isPaused || performance.now() < player.movingUntil) return;
  player.direction = dy > 0 ? 'back' : dy < 0 ? 'front' : dx < 0 ? 'left' : 'right';
  const nextX = Math.max(0, Math.min(COLUMNS - 1, player.x + dx));
  const nextY = Math.max(0, player.y + dy);
  if (nextX === player.x && nextY === player.y) return;
  statusMessage.textContent = '방향키 또는 WASD, 스와이프로 한 칸씩 이동하세요.';
  playSound('move');

  player.fromX = player.x;
  player.fromY = player.y;
  player.x = nextX;
  player.y = nextY;
  player.movingUntil = performance.now() + GAME_CONFIG.moveDuration;
  ensureMap(player.y + ROWS + GAME_CONFIG.futureMapRows);

  if (player.y > score) {
    score = player.y;
    if (score >= GAME_CONFIG.policeStartScore && policeY === null) {
      policeY = Math.max(0, player.y - GAME_CONFIG.policeFollowDistance);
      policeX = player.x;
    }
    updateScore();
    if (score >= nextStageScore && !flood) {
      nextStageScore += 50;
      flood = new FloodStage(player, policeY, policeX, lanes, VEHICLE_TYPES);
      flood.maxRow = nextStageScore;
      statusMessage.textContent = '물이 몰려옵니다! 차량 위로 올라가세요.';
    }
  }
}

function update(deltaTime) {
  if (gameState === 'crashing') {
    if (performance.now() >= crashUntil) showGameOver();
    return;
  }

  const seconds = Math.min(deltaTime, GAME_CONFIG.maxFrameDelta) / 1000;
  if (flood) {
    cameraY += (Math.max(0, flood.y - GAME_CONFIG.cameraFollowOffset) - cameraY) * Math.min(1, seconds * 8);
    if (flood.jump && floodCursor) flood.aimJump(...cursorPosition(floodCursor));
    const previousPhase = flood.phase;
    const outcome = flood.update(seconds * 1000);
    if (previousPhase === 'transition' && flood.phase === 'playing') {
      statusMessage.textContent = '클릭해 점프하고 마우스로 착지 위치를 정하세요.';
    }
    if (previousPhase !== 'swept' && flood.phase === 'swept') {
      backgroundMusic.pause();
      statusMessage.textContent = '물에 휩쓸렸습니다!';
    }
    player.x = flood.x; player.y = flood.y;
    player.fromX = player.x; player.fromY = player.y; player.movingUntil = 0;
    if (!flood.jump && flood.phase === 'playing' && flood.row > score) {
      score = flood.row; updateScore();
    }
    if (!outcome && flood.phase === 'playing' && !flood.jump && score >= nextStageScore) {
      flood.phase = 'draining';
      flood.drainElapsed = 0;
      ensureMap(flood.row + ROWS + GAME_CONFIG.futureMapRows);
      statusMessage.textContent = '물이 빠지고 도로가 드러납니다.';
      nextStageScore += 50;
    }
    if (outcome === 'police') beginCrash(true);
    if (outcome === 'water') showGameOver();
    if (outcome === 'dry') {
      player.x = Math.max(0, Math.min(COLUMNS - 1, Math.round(flood.x)));
      player.y = flood.row;
      player.fromX = player.x; player.fromY = player.y; player.movingUntil = 0;
      policeX = flood.policeX; policeY = flood.policeY;
      flood = null;
      statusMessage.textContent = '방향키 또는 WASD, 스와이프로 한 칸씩 이동하세요.';
    }
    return;
  }
  if (policeY !== null) {
    const lane = lanes.get(Math.round(policeY));
    const nextX = policeX + Math.max(-seconds * 0.7, Math.min(seconds * 0.7, player.x - policeX));
    if (!lane || lane.safe || !lane.vehicles.some((vehicle) => nextX + 0.75 > vehicle.x && nextX + 0.25 < vehicle.x + vehicle.type.length)) {
      policeX = nextX;
    }
    const nextY = Math.max(policeY, Math.min(player.y, policeY + GAME_CONFIG.policeApproachSpeed * seconds));
    const nextLane = lanes.get(Math.round(nextY));
    const blocked = Math.round(nextY) !== Math.round(policeY) && nextLane && !nextLane.safe
      && nextLane.vehicles.some((vehicle) => policeX + 0.75 > vehicle.x && policeX + 0.25 < vehicle.x + vehicle.type.length);
    if (!blocked) policeY = nextY;
    if (Math.abs(player.y - policeY) <= 1.5) statusMessage.textContent = '경찰이 다가옵니다! 움직이세요.';
    if (Math.abs(player.y - policeY) <= 0.4 && Math.abs(player.x - policeX) <= 0.65) {
      beginCrash(true);
      return;
    }
  }
  const speedMultiplier = getSpeedMultiplier(score);
  const targetCamera = Math.max(0, player.y - GAME_CONFIG.cameraFollowOffset);
  cameraY += (targetCamera - cameraY) * Math.min(1, seconds * 8);

  for (const lane of lanes.values()) {
    if (lane.safe) continue;
    if (policeY !== null && lane.row === Math.round(policeY)) continue;
    const speed = lane.type.speed * speedMultiplier / CELL;
    for (const vehicle of lane.vehicles) vehicle.x += lane.direction * speed * seconds;

    lane.vehicles = lane.vehicles.filter((vehicle) => (
      lane.direction === 1 ? vehicle.x < COLUMNS : vehicle.x + vehicle.type.length > 0
    ));
    lane.spawnIn -= seconds;

    while (lane.spawnIn <= 0) {
      lane.vehicles.push({
        x: lane.direction === 1 ? -lane.type.length : COLUMNS,
        type: lane.type,
      });
      lane.spawnIn += (lane.type.length + lane.gap) / speed;
    }
  }

  checkCollision();
}

function checkCollision() {
  const lane = lanes.get(player.y);
  if (!lane || lane.safe) return;
  const movingProgress = Math.min(1, Math.max(0, (performance.now() - (player.movingUntil - GAME_CONFIG.moveDuration)) / GAME_CONFIG.moveDuration));
  const playerX = player.fromX + (player.x - player.fromX) * movingProgress;
  const playerLeft = playerX + 0.18;
  const playerRight = playerX + 0.82;
  const collision = lane.vehicles.some((vehicle) => {
    const left = vehicle.x + 0.08;
    const right = vehicle.x + vehicle.type.length - 0.08;
    return playerRight > left && playerLeft < right;
  });

  if (collision) {
    beginCrash();
  }
}

function rowScreenY(row) {
  return canvas.height - (row - cameraY + 1) * CELL;
}

function drawMap() {
  context.fillStyle = '#6eae64';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const startRow = Math.max(0, Math.floor(cameraY) - 1);
  const endRow = Math.ceil(cameraY + ROWS) + 1;

  for (let row = startRow; row <= endRow; row += 1) {
    const lane = lanes.get(row);
    if (!lane) continue;
    const y = rowScreenY(row);
    if (backgroundImage.complete && backgroundImage.naturalWidth) {
      const sourceY = lane.safe ? 0.21 : 0.11;
      const sourceHeight = lane.safe ? 0.1 : 0.09;
      context.drawImage(backgroundImage, 0, backgroundImage.height * sourceY, backgroundImage.width, backgroundImage.height * sourceHeight, 0, y, canvas.width, CELL);
      if (!lane.safe) {
        for (const vehicle of lane.vehicles) drawVehicle(vehicle, y, lane.direction);
      }
      continue;
    }
    if (lane.safe) {
      context.fillStyle = '#5d9d58';
      context.fillRect(0, y, canvas.width, CELL);
      context.fillStyle = '#7abd67';
      for (let column = 0; column < COLUMNS; column += 2) {
        context.fillRect((column + 0.25) * CELL, y + CELL * 0.24, CELL * 0.16, CELL * 0.16);
      }
      continue;
    }

    context.fillStyle = '#47515d';
    context.fillRect(0, y, canvas.width, CELL);
    context.fillStyle = '#f5e7a6';
    for (let column = 0; column < COLUMNS; column += 2) {
      context.fillRect(column * CELL + CELL * 0.2, y + CELL * 0.48, CELL * 0.58, CELL * 0.07);
    }
    for (const vehicle of lane.vehicles) drawVehicle(vehicle, y, lane.direction);
  }
}

function drawVehicle(vehicle, y, direction, length = vehicle.type.length) {
  const x = vehicle.x * CELL;
  const width = length * CELL;
  const image = vehicleImages.get(vehicle.type);
  if (image.complete && image.naturalWidth) {
    context.save();
    if (direction < 0) {
      context.translate(x + width, 0);
      context.scale(-1, 1);
    } else {
      context.translate(x, 0);
    }
    context.drawImage(image, 0, y + CELL * 0.1, width, CELL * 0.8);
    context.restore();
    return;
  }
  context.fillStyle = '#1c2931';
  context.fillRect(x + CELL * 0.1, y + CELL * 0.7, width - CELL * 0.18, CELL * 0.14);
  context.fillStyle = vehicle.type.color;
  context.fillRect(x + CELL * 0.06, y + CELL * 0.2, width - CELL * 0.12, CELL * 0.46);
  context.fillStyle = '#d7eff0';
  context.fillRect(x + CELL * 0.28, y + CELL * 0.27, Math.max(CELL * 0.18, width - CELL * 0.62), CELL * 0.17);
}

function drawRoundedRect(x, y, width, height, radius) {
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(x, y, width, height, radius);
  } else {
    context.rect(x, y, width, height);
  }
  context.closePath();
}

function drawPlayer() {
  const progress = Math.min(1, Math.max(0, (performance.now() - (player.movingUntil - GAME_CONFIG.moveDuration)) / GAME_CONFIG.moveDuration));
  const eased = 1 - (1 - progress) * (1 - progress);
  const x = (player.fromX + (player.x - player.fromX) * eased) * CELL;
  const y = rowScreenY(player.fromY + (player.y - player.fromY) * eased);
  const arc = Math.sin(eased * Math.PI);
  const jump = arc * CELL * 0.18;
  const scale = CELL * 0.007;
  const centerX = x + CELL * 0.5;
  const groundY = y + CELL * 0.59;
  const shadowScale = scale * (1 - arc * 0.22);

  context.save();
  context.fillStyle = 'rgba(71, 81, 93, 0.28)';
  context.beginPath();
  context.ellipse(centerX, groundY + 23 * scale, 34 * shadowScale, 13 * shadowScale, 0, 0, Math.PI * 2);
  context.fill();

  const image = playerImages[player.direction];
  if (image.complete && image.naturalWidth) {
    const height = CELL * 0.85;
    const width = height * image.naturalWidth / image.naturalHeight;
    context.drawImage(image, centerX - width / 2, groundY + 0.2 * CELL - jump - height, width, height);
    context.restore();
    return;
  }

  context.translate(centerX, groundY - jump);
  context.scale(scale, scale);

  // 뒤쪽 빨간 배낭
  context.fillStyle = '#E86D5A';
  drawRoundedRect(-32, -26, 64, 34, 14);
  context.fill();

  // 신발
  context.fillStyle = '#47515D';
  drawRoundedRect(-18, 12, 13, 14, 6);
  context.fill();
  drawRoundedRect(5, 12, 13, 14, 6);
  context.fill();

  // 노란 우비 몸통
  context.fillStyle = '#F4C95D';
  drawRoundedRect(-26, -24, 52, 42, 20);
  context.fill();

  // 후드와 얼굴
  context.beginPath();
  context.arc(0, -42, 29, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = '#FFF9E8';
  context.beginPath();
  context.arc(0, -38, 21, 0, Math.PI * 2);
  context.fill();

  // 눈
  context.fillStyle = '#47515D';
  context.beginPath();
  context.arc(-10, -38, 4.2, 0, Math.PI * 2);
  context.arc(10, -38, 4.2, 0, Math.PI * 2);
  context.fill();

  // 단추
  context.fillStyle = '#E86D5A';
  context.beginPath();
  context.arc(0, -4, 4, 0, Math.PI * 2);
  context.arc(0, 7, 4, 0, Math.PI * 2);
  context.fill();

  context.restore();
}

function drawPolice() {
  if (policeY === null) return;
  const x = (policeX + 0.5) * CELL;
  const y = rowScreenY(policeY) + CELL * 0.5;

  if (policeImage.complete && policeImage.naturalWidth) {
    const height = CELL * 0.85;
    const width = height * policeImage.naturalWidth / policeImage.naturalHeight;
    context.drawImage(policeImage, x - width / 2, y + CELL * 0.29 - height, width, height);
    return;
  }

  context.save();
  context.translate(x, y);
  context.fillStyle = '#47515D';
  drawRoundedRect(-CELL * 0.25, -CELL * 0.05, CELL * 0.5, CELL * 0.45, CELL * 0.12);
  context.fill();
  context.fillStyle = '#FFF9E8';
  context.beginPath();
  context.arc(0, -CELL * 0.14, CELL * 0.19, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#47515D';
  drawRoundedRect(-CELL * 0.23, -CELL * 0.34, CELL * 0.46, CELL * 0.17, CELL * 0.06);
  context.fill();
  context.fillStyle = '#F4C95D';
  context.fillRect(-CELL * 0.06, -CELL * 0.31, CELL * 0.12, CELL * 0.06);
  context.restore();
}

function render() {
  if (flood) {
    if (flood.phase === 'transition' || flood.phase === 'draining') drawMap();
    flood.draw(context, canvas, CELL, cameraY, drawVehicle, VEHICLE_TYPES, playerImages[player.direction], policeImage);
    return;
  }
  drawMap();
  if (player && (gameState === 'playing' || (gameState === 'crashing' && caughtByPolice))) drawPolice();
  if (player) drawPlayer();
  if (gameState === 'crashing') {
    const remaining = isPaused ? pausedCrashTime : Math.max(0, crashUntil - performance.now());
    const progress = 1 - remaining / GAME_CONFIG.crashDuration;
    if (crashImage.complete && crashImage.naturalWidth) {
      const expansion = Math.min(1, progress / 0.22);
      const size = CELL * (0.3 + 2.2 * (1 - (1 - expansion) ** 3));
      context.save();
      context.globalAlpha = progress < 0.35 ? 1 : Math.max(0, (1 - progress) / 0.65);
      context.drawImage(crashImage, crashPosition.x - size / 2, crashPosition.y - size / 2, size, size);
      context.restore();
    }
  }
}

function gameLoop(timestamp) {
  const deltaTime = timestamp - lastFrameTime;
  lastFrameTime = timestamp;
  update(deltaTime);
  render();
  animationFrameId = gameState === 'playing' || gameState === 'crashing'
    ? requestAnimationFrame(gameLoop)
    : null;
}

function startLoop() {
  if (animationFrameId !== null) return;
  lastFrameTime = performance.now();
  animationFrameId = requestAnimationFrame(gameLoop);
}

function stopLoop() {
  if (animationFrameId === null) return;
  cancelAnimationFrame(animationFrameId);
  animationFrameId = null;
}

function handleDirection(key) {
  const directions = {
    ArrowUp: [0, 1], w: [0, 1], W: [0, 1],
    ArrowDown: [0, -1], s: [0, -1], S: [0, -1],
    ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
    ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
  };
  return directions[key];
}

function cursorPosition(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * canvas.width / rect.width;
  const y = (event.clientY - rect.top) * canvas.height / rect.height;
  return [x / CELL - 0.5, cameraY + (canvas.height - y) / CELL - 0.5];
}

export function bootGame() {
  if (isBooted) return;

  isBooted = true;
  window.addEventListener('pointerdown', () => {
    if (musicStarted || isPaused || gameState === 'crashing' || gameState === 'gameover') return;
    backgroundMusic.play().then(() => { musicStarted = true; }).catch(() => {});
  });
  soundToggle.addEventListener('click', () => {
    const muted = !backgroundMusic.muted;
    backgroundMusic.muted = muted;
    Object.values(sounds).forEach((sound) => { sound.muted = muted; });
    soundToggle.textContent = muted ? '소리 꺼짐' : '소리 켜짐';
    soundToggle.setAttribute('aria-pressed', String(!muted));
    soundToggle.setAttribute('aria-label', muted ? '소리 켜기' : '소리 끄기');
  });
  startButton.disabled = true;
  startButton.addEventListener('click', startGame);
  restartButton.addEventListener('click', startGame);

  window.addEventListener('keydown', (event) => {
    const direction = handleDirection(event.key);
    if (direction) {
      event.preventDefault();
      if (!flood) movePlayer(...direction);
    }
    if ((event.key === 'Enter' || event.key === ' ') && gameState === 'gameover') startGame();
  });

  canvas.addEventListener('click', (event) => {
    if (!flood || isPaused || gameState !== 'playing') return;
    floodCursor = { clientX: event.clientX, clientY: event.clientY };
    if (flood.startJump(...cursorPosition(event))) {
      player.direction = 'back';
      playSound('move');
    }
  });
  window.addEventListener('mousemove', (event) => {
    if (flood && !isPaused && gameState === 'playing') {
      floodCursor = { clientX: event.clientX, clientY: event.clientY };
      flood.aimJump(...cursorPosition(floodCursor));
    }
  });

  canvas.addEventListener('touchstart', (event) => {
    if (flood) return;
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY, time: performance.now() };
  }, { passive: true });

  canvas.addEventListener('touchend', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < GAME_CONFIG.minSwipeDistance) return;
    if (flood) return;
    movePlayer(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0, Math.abs(dy) >= Math.abs(dx) ? -Math.sign(dy) : 0);
  }, { passive: true });

  resetGame();
  render();
}
