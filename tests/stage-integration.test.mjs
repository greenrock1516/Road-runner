import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('50점 전환, 클릭 점프, 물에 빠진 뒤 시작 화면 복귀', async () => {
  const read = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8');
  const config = (await read('config.js')).replaceAll('export const ', 'const ');
  const stage = (await read('stageData.js')).replace('export const ', 'const ').replace('export function ', 'function ');
  const flood = (await read('flood.js')).replace('export class ', 'class ');
  const game = (await read('game.js')).replace(/^import .*;\r?\n/gm, '').replaceAll('export function ', 'function ');
  const clock = { now: 1000 };
  const handlers = {};
  const canvasHandlers = {};
  const noop = () => {};
  const context = new Proxy({}, { get: () => noop, set: () => true });
  const element = { textContent: '', classList: { toggle: noop }, addEventListener: noop, setAttribute: noop };
  const canvas = { ...element, width: 360, height: 640, getContext: () => context, getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }), addEventListener: (name, fn) => { canvasHandlers[name] = fn; } };
  class Image { constructor() { this.complete = true; this.naturalWidth = 1024; this.naturalHeight = 1536; } addEventListener() {} }
  class Audio { constructor() { this.paused = true; } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } }
  const sandbox = { Image, Audio, clock, handlers, canvasHandlers, document: { querySelector: s => s === '#game-canvas' ? canvas : element, querySelectorAll: () => [] }, window: { addEventListener: (name, fn) => { handlers[name] = fn; } }, localStorage: { getItem: () => null, setItem: noop }, performance: { now: () => clock.now }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop };
  vm.runInNewContext(config + '\n' + stage + '\n' + flood + '\n' + game + `
    bootGame(); enableGameStart(); startGame();
    player.y = 49; player.fromY = 49; score = 49; policeY = 40; policeX = 4; player.movingUntil = 0;
    ensureMap(80);
    lanes.set(52, { row: 52, safe: false, direction: 1, type: VEHICLE_TYPES[1], gap: 3, spawnIn: 1, vehicles: [{ x: 4, type: VEHICLE_TYPES[1] }] });
    movePlayer(0, 1);
    if (!flood || flood.phase !== 'transition' || score !== 50) throw Error('50점 전환');
    render();
    for (let i = 0; i < 60; i++) { clock.now += 50; update(50); }
    if (flood.phase !== 'playing') throw Error('전환 완료');
    render();
    canvasHandlers.click({ clientX: 180, clientY: 640 - (51.2 - cameraY + 0.5) * 40 });
    const targetBeforeScroll = flood.jump.toY;
    cameraY += 0.3; update(0);
    if (flood.jump.toY <= targetBeforeScroll) throw Error('카메라 이동 후 커서 위치 갱신');
    flood.jump = null; cameraY -= 0.3;
    canvasHandlers.click({ clientX: 180, clientY: 640 - (52 - cameraY + 0.5) * 40 });
    handlers.mousemove({ clientX: 180, clientY: 640 - (52 - cameraY + 0.5) * 40 });
    if (!flood.jump || flood.jump.toY !== 52) throw Error('클릭 점프');
    for (let i = 0; i < 10; i++) { clock.now += 50; update(50); }
    if (score !== 52 || flood.phase !== 'playing') throw Error('착지 점수 ' + score + ' ' + flood.phase + ' x=' + flood.x + ' y=' + flood.y);
    flood.platforms.set(53, [{ x: 6, type: VEHICLE_TYPES[0], direction: 1 }]);
    flood.x = 1;
    canvasHandlers.click({ clientX: 60, clientY: 640 - (53 - cameraY + 0.5) * 40 });
    for (let i = 0; i < 10; i++) { clock.now += 50; update(50); }
    if (flood.phase !== 'swept') throw Error('물에 빠짐');
    for (let i = 0; i < 28; i++) { clock.now += 50; update(50); }
    if (gameState !== 'start') throw Error('시작 화면 복귀');
    startGame();
    if (gameState !== 'playing' || flood !== null || score !== 0) throw Error('처음부터 다시 시작');
    beginCrash(); clock.now += GAME_CONFIG.crashDuration; update(50);
    if (gameState !== 'start') throw Error('1단계 게임 오버 후 복귀');
    startGame();
    player.y = 49; player.fromY = 49; score = 49; policeY = 40; player.movingUntil = 0;
    ensureMap(160); movePlayer(0, 1);
    for (let i = 0; i < 60; i++) { clock.now += 50; update(50); }
    flood.y = 99; flood.row = 99; flood.x = 4; flood.policeY = 80;
    flood.platforms.set(100, [{ x: 4, type: VEHICLE_TYPES[1], direction: 1 }]);
    flood.startJump(4, 101);
    if (flood.jump.toY !== 100) throw Error('100칸 경계');
    for (let i = 0; i < 10; i++) { clock.now += 50; update(50); }
    if (score !== 100 || flood.phase !== 'draining') throw Error('물 빠짐 시작');
    if (flood.startJump(4, 101)) throw Error('전환 중 입력');
    for (let i = 0; i < 59; i++) { clock.now += 50; update(50); }
    if (!flood || flood.phase !== 'draining') throw Error('3초 전 종료');
    clock.now += 50; update(50);
    if (flood !== null || score !== 100 || player.y !== 100 || policeY === null) throw Error('도로 복귀');
    player.y = 149; player.fromY = 149; player.movingUntil = 0; score = 149;
    movePlayer(0, 1);
    if (!flood || score !== 150 || flood.maxRow !== 200) throw Error('150칸 재전환');
    for (let i = 0; i < 60; i++) { clock.now += 50; update(50); }
    flood.y = 199; flood.row = 199; flood.x = 4; flood.policeY = 180;
    flood.platforms.set(200, [{ x: 4, type: VEHICLE_TYPES[1], direction: 1 }]);
    flood.startJump(4, 201);
    for (let i = 0; i < 10; i++) { clock.now += 50; update(50); }
    if (score !== 200 || flood.phase !== 'draining') throw Error('200칸 배수');
    for (let i = 0; i < 60; i++) { clock.now += 50; update(50); }
    if (flood !== null || player.y !== 200 || nextStageScore !== 250) throw Error('200칸 도로 복귀');
  `, sandbox);
});
