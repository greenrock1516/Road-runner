import { GAME_CONFIG, VEHICLE_TYPES } from './config.js';
import { STAGE_DATA } from './stageData.js';

const canvas = document.querySelector('#game-canvas');
const context = canvas.getContext('2d');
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
let flashTime = 0;
let crashUntil = 0;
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
  lanes.set(0, createLane(0));
  ensureMap(ROWS + GAME_CONFIG.initialMapRows);
  player = {
    x: GAME_CONFIG.playerStartColumn,
    y: 0,
    fromX: GAME_CONFIG.playerStartColumn,
    fromY: 0,
    movingUntil: 0,
  };
  score = 0;
  cameraY = 0;
  flashTime = 0;
  crashUntil = 0;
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
    statusMessage.textContent = nextState === 'gameover' ? '충돌했습니다. 다시 시작해 기록을 넘어서세요.' : '방향키 또는 WASD로 움직일 수 있습니다.';
  }
}

function startGame() {
  if (!isGameStartEnabled || isPaused) return;
  resetGame();
  setGameState('playing');
}

export function pauseGame() {
  if (isPaused) return;

  isPaused = true;
  wasRunningBeforePause = gameState === 'playing' || gameState === 'crashing';
  pausedCrashTime = gameState === 'crashing' ? Math.max(0, crashUntil - performance.now()) : 0;
  pausedAudio = [...document.querySelectorAll('audio')].filter((audio) => !audio.paused);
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
  setGameState('gameover');
}

function beginCrash() {
  flashTime = GAME_CONFIG.crashDuration;
  crashUntil = performance.now() + GAME_CONFIG.crashDuration;
  gameState = 'crashing';
  statusMessage.textContent = '충돌했습니다.';
}

function movePlayer(dx, dy) {
  if (gameState !== 'playing' || performance.now() < player.movingUntil) return;
  const nextX = Math.max(0, Math.min(COLUMNS - 1, player.x + dx));
  const nextY = Math.max(0, player.y + dy);
  if (nextX === player.x && nextY === player.y) return;

  player.fromX = player.x;
  player.fromY = player.y;
  player.x = nextX;
  player.y = nextY;
  player.movingUntil = performance.now() + GAME_CONFIG.moveDuration;
  ensureMap(player.y + ROWS + GAME_CONFIG.futureMapRows);

  if (player.y > score) {
    score = player.y;
    updateScore();
  }
}

function update(deltaTime) {
  flashTime = Math.max(0, flashTime - deltaTime);

  if (gameState === 'crashing') {
    if (performance.now() >= crashUntil) showGameOver();
    return;
  }

  const seconds = Math.min(deltaTime, GAME_CONFIG.maxFrameDelta) / 1000;
  const stage = getStage(score);
  const targetCamera = Math.max(0, player.y - GAME_CONFIG.cameraFollowOffset);
  cameraY += (targetCamera - cameraY) * Math.min(1, seconds * 8);

  for (const lane of lanes.values()) {
    if (lane.safe) continue;
    const speed = lane.type.speed * stage.speedMultiplier / CELL;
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
    for (const vehicle of lane.vehicles) drawVehicle(vehicle, y);
  }
}

function drawVehicle(vehicle, y) {
  const x = vehicle.x * CELL;
  const width = vehicle.type.length * CELL;
  context.fillStyle = '#1c2931';
  context.fillRect(x + CELL * 0.1, y + CELL * 0.7, width - CELL * 0.18, CELL * 0.14);
  context.fillStyle = vehicle.type.color;
  context.fillRect(x + CELL * 0.06, y + CELL * 0.2, width - CELL * 0.12, CELL * 0.46);
  context.fillStyle = '#d7eff0';
  context.fillRect(x + CELL * 0.28, y + CELL * 0.27, Math.max(CELL * 0.18, width - CELL * 0.62), CELL * 0.17);
}

function drawPlayer() {
  const progress = Math.min(1, Math.max(0, (performance.now() - (player.movingUntil - GAME_CONFIG.moveDuration)) / GAME_CONFIG.moveDuration));
  const eased = 1 - (1 - progress) * (1 - progress);
  const x = (player.fromX + (player.x - player.fromX) * eased) * CELL;
  const y = rowScreenY(player.fromY + (player.y - player.fromY) * eased);
  const jump = Math.sin(eased * Math.PI) * CELL * 0.18;
  context.fillStyle = '#203442';
  context.fillRect(x + CELL * 0.25, y + CELL * 0.71, CELL * 0.5, CELL * 0.1);
  context.fillStyle = '#f7d7b6';
  context.fillRect(x + CELL * 0.3, y + CELL * 0.17 - jump, CELL * 0.4, CELL * 0.3);
  context.fillStyle = '#f4c95d';
  context.fillRect(x + CELL * 0.23, y + CELL * 0.42 - jump, CELL * 0.54, CELL * 0.34);
}

function render() {
  drawMap();
  if (player) drawPlayer();
  if (flashTime > 0) {
    const progress = flashTime / GAME_CONFIG.crashDuration;
    const playerX = (player.x + 0.5) * CELL;
    const playerY = rowScreenY(player.y) + CELL * 0.5;
    context.fillStyle = `rgba(255, 245, 215, ${progress * 0.45})`;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = `rgba(255, 109, 69, ${progress})`;
    context.beginPath();
    context.arc(playerX, playerY, CELL * (0.35 + (1 - progress) * 0.9), 0, Math.PI * 2);
    context.fill();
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

export function bootGame() {
  if (isBooted) return;

  isBooted = true;
  startButton.disabled = true;
  startButton.addEventListener('click', startGame);
  restartButton.addEventListener('click', startGame);

  window.addEventListener('keydown', (event) => {
    const direction = handleDirection(event.key);
    if (direction) {
      event.preventDefault();
      movePlayer(...direction);
    }
    if ((event.key === 'Enter' || event.key === ' ') && gameState === 'gameover') startGame();
  });

  canvas.addEventListener('touchstart', (event) => {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });

  canvas.addEventListener('touchend', (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < GAME_CONFIG.minSwipeDistance) return;
    movePlayer(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0, Math.abs(dy) >= Math.abs(dx) ? -Math.sign(dy) : 0);
  }, { passive: true });

  resetGame();
  render();
}
