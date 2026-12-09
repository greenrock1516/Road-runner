import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../flood.js', import.meta.url), 'utf8');
const { FloodStage } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const types = [{ name: '오토바이', length: 1.15 }, { name: '자동차', length: 2.05 }, { name: '버스', length: 2.7 }];
const makeStage = () => new FloodStage({ x: 4, y: 50 }, 40, 4, new Map(), types);

test('전환 중에는 입력할 수 없고 끝나면 차량 위에서 시작한다', () => {
  const stage = makeStage();
  assert.equal(stage.startJump(4, 51), false);
  stage.update(2999);
  assert.equal(stage.phase, 'transition');
  stage.update(1);
  assert.equal(stage.phase, 'playing');
  assert.ok(stage.platformAt(stage.x, 50));
});

test('점프 중 커서로 착지 지점을 변경하고 0.5초 후 착지한다', () => {
  const stage = makeStage();
  stage.update(3000);
  assert.equal(stage.startJump(4, 51), true);
  stage.aimJump(4, 51);
  stage.update(499);
  assert.ok(stage.jump);
  stage.update(1);
  assert.equal(stage.row, 51);
  assert.equal(stage.phase, 'playing');
  assert.equal(stage.startJump(4, 53), true);
  stage.update(500);
  assert.equal(stage.row, 53);
  assert.equal(stage.phase, 'playing');
});

test('차량을 놓치면 떠내려간 뒤 실패한다', () => {
  const stage = makeStage();
  stage.update(3000);
  stage.x = 1;
  assert.equal(stage.startJump(1, 51), true);
  stage.update(500);
  assert.equal(stage.phase, 'swept');
  assert.equal(stage.update(1399), null);
  assert.equal(stage.update(1), 'water');
});

test('경찰은 앞에 있는 플레이어를 추격하고 닿으면 체포한다', () => {
  const stage = new FloodStage({ x: 2, y: 50 }, 49, 2, new Map(), types);
  stage.update(3000);
  stage.update(549);
  assert.equal(stage.policeToY, 49);
  stage.update(1);
  assert.equal(stage.policeToY, 50);
  assert.equal(stage.update(350), 'police');
});

test('기존 차량의 위치와 종류를 유지하고 발판 길이를 차종별로 적용한다', () => {
  const lanes = new Map([[51, { direction: -1, vehicles: [{ x: 1.25, type: types[2] }, { x: 5, type: types[1] }] }]]);
  const stage = new FloodStage({ x: 4, y: 50 }, 40, 4, lanes, types);
  stage.update(3000);
  const vehicles = stage.rowPlatforms(51);
  assert.equal(vehicles[0].x, 1.25);
  assert.equal(vehicles[0].type, types[2]);
  assert.equal(stage.platformLength(vehicles[0]), 2);
  assert.equal(stage.platformLength(vehicles[1]), 1);
  assert.equal(stage.platformLength({ type: types[0] }), 1);
  assert.ok(stage.platformAt(1, 51));
  assert.ok(stage.platformAt(2, 51));
  assert.ok(stage.platformAt(3, 51));
  assert.equal(stage.platformAt(4, 51), null);
});

test('떠오른 차량의 보이는 가장자리는 인접한 줄로 반올림되어도 착지한다', () => {
  const stage = makeStage();
  stage.update(3000);
  stage.platforms.set(51, [{ x: 4, type: types[1], direction: 1 }]);
  stage.platforms.set(52, []);
  stage.elapsed = (Math.PI * 1.5 + Math.PI * 2 * 9 - 51) * 500;
  const platform = stage.landingAt(4, 51.52);
  assert.equal(platform?.row, 51);
  assert.equal(platform?.kind, 'vehicle');
  assert.equal(stage.landingAt(0, 51.52), null);
});

test('줄과 중심점이 벗어나도 캐릭터 이미지가 차량에 닿으면 착지하고 물 위는 실패한다', () => {
  const stage = makeStage();
  stage.update(3000);
  for (let row = 50; row <= 53; row++) stage.platforms.set(row, []);
  stage.bushes.set(50, []);
  stage.platforms.set(51, [{ x: 4, type: types[1], direction: 1 }]);
  const visibleLeft = 4 + stage.platformOffset(51, 0);
  const touchingX = visibleLeft - 0.5 - 0.1;
  assert.ok(touchingX + 0.5 < visibleLeft);
  assert.equal(stage.landingAt(touchingX, 50.4)?.row, 51);
  assert.equal(stage.landingAt(visibleLeft - 1.1, 50.4), null);
  assert.equal(stage.landingAt(touchingX, 48), null);
});

test('덤불 착지 후 0.5초에 사라지며 플레이어가 남아 있으면 떠내려간다', () => {
  const stage = makeStage();
  stage.update(3000);
  stage.platforms.set(55, []);
  stage.y = 54; stage.row = 54;
  assert.equal(stage.startJump(1, 55), true);
  stage.update(500);
  assert.equal(stage.platform.kind, 'bush');
  stage.update(499);
  assert.equal(stage.phase, 'playing');
  stage.update(1);
  assert.equal(stage.phase, 'swept');
});

test('사라지기 전에 덤불에서 뛰어내리면 덤불만 사라진다', () => {
  const stage = makeStage();
  stage.update(3000);
  stage.platforms.set(55, []);
  stage.y = 54; stage.row = 54;
  stage.startJump(1, 55);
  stage.update(500);
  const bush = stage.platform.bush;
  stage.startJump(2, 56);
  stage.update(500);
  assert.equal(bush.gone, true);
  assert.equal(stage.phase, 'playing');
});
