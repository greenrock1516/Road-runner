const TRANSITION_TIME = 3000;
const JUMP_TIME = 500;

export class FloodStage {
  constructor(player, policeY, policeX, lanes = new Map(), types = []) {
    this.elapsed = 0;
    this.phase = 'transition';
    this.startX = player.x;
    this.row = player.y;
    this.types = types;
    this.platforms = new Map();
    this.bushes = new Map();
    for (const [row, lane] of lanes) {
      this.platforms.set(row, lane.vehicles.map(vehicle => ({ x: vehicle.x, type: vehicle.type, direction: lane.direction })));
      if (lane.safe) this.bushes.set(row, [1, 4, 7].map(x => ({ x, expires: null, gone: false })));
    }
    const nearby = (this.platforms.get(player.y) || []).filter(vehicle => vehicle.x < 9 && vehicle.x + vehicle.type.length > 0);
    const nearest = nearby.reduce((best, vehicle) => !best || Math.abs(vehicle.x + vehicle.type.length / 2 - player.x - 0.5) < Math.abs(best.x + best.type.length / 2 - player.x - 0.5) ? vehicle : best, null);
    this.x = nearest ? Math.max(0, Math.min(8, nearest.x + nearest.type.length / 2 - 0.5)) : player.x;
    this.y = player.y;
    this.jump = null;
    this.platform = null;
    this.policeY = policeY ?? Math.max(0, this.row - 5);
    this.policeX = policeX;
    this.policeJump = 0;
    this.policeFromY = this.policeY;
    this.policeToY = this.policeY;
    this.drift = 0;
    this.maxRow = Infinity;
    this.drainElapsed = 0;
    this.playerAspect = 2 / 3;
  }

  platformLength(vehicle) {
    return vehicle.type.name === '버스' ? 2 : 1;
  }

  platformOffset(row, index, time = this.elapsed) {
    return 0.12 * Math.sin(Math.max(0, time - TRANSITION_TIME) / 750 + row * 0.7 + index) - 0.12 * Math.sin(row * 0.7 + index);
  }

  rowPlatforms(row) {
    let vehicles = this.platforms.get(row);
    if (!vehicles) {
      vehicles = [0, 2, 4, 6, 8].map((x, index) => ({ x, type: this.types[(row + index) % this.types.length], direction: 1 }));
      this.platforms.set(row, vehicles);
    }
    return vehicles;
  }

  platformAt(x, row) {
    if (row < 50) return null;
    const vehicles = this.rowPlatforms(row);
    for (let index = 0; index < vehicles.length; index++) {
      const left = vehicles[index].x + this.platformOffset(row, index);
      if (x + 0.5 >= left && x + 0.5 <= left + vehicles[index].type.length) return { row, index, kind: 'vehicle' };
    }
    for (const bush of this.rowBushes(row)) {
      if (!bush.gone && x + 0.5 >= bush.x && x + 0.5 <= bush.x + 1) return { row, kind: 'bush', bush };
    }
    return null;
  }

  landingAt(x, y) {
    const width = 0.85 * this.playerAspect;
    const player = { left: x + 0.5 - width / 2, right: x + 0.5 + width / 2, top: -y - 1.06, bottom: -y - 0.21 };
    for (let row = Math.max(50, Math.floor(y) - 2); row <= Math.ceil(y) + 2; row++) this.rowPlatforms(row);
    let best = null;
    let bestOverlap = 0;
    for (const [row, vehicles] of this.platforms) {
      if (row < 50) continue;
      for (let index = 0; index < vehicles.length; index++) {
        const vehicle = vehicles[index];
        const left = vehicle.x + this.platformOffset(row, index);
        const bob = Math.sin(this.elapsed / 500 + row + index) * 0.06;
        const overlapX = Math.min(player.right, left + vehicle.type.length) - Math.max(player.left, left);
        const overlapY = Math.min(player.bottom, -row - 0.1 + bob) - Math.max(player.top, -row - 0.9 + bob);
        const overlap = Math.max(0, overlapX) * Math.max(0, overlapY);
        if (overlap > bestOverlap) {
          best = { row, index, kind: 'vehicle' };
          bestOverlap = overlap;
        }
      }
    }
    if (best) return best;
    const row = Math.round(y);
    for (const bush of this.rowBushes(row)) {
      if (!bush.gone && x + 0.5 >= bush.x && x + 0.5 <= bush.x + 1) return { row, kind: 'bush', bush };
    }
    return null;
  }

  rowBushes(row) {
    if (!this.bushes.has(row) && row % 5 === 0) this.bushes.set(row, [1, 4, 7].map(x => ({ x, expires: null, gone: false })));
    return this.bushes.get(row) || [];
  }

  aimJump(x, y) {
    if (!this.jump) return;
    this.jump.toX = Math.max(0, Math.min(8, x));
    this.jump.toY = Math.min(this.maxRow, Math.max(this.jump.fromY + 1, Math.min(this.jump.fromY + 2, y)));
  }

  startJump(x, y) {
    if (this.phase !== 'playing' || this.jump) return false;
    this.jump = { fromX: this.x, fromY: this.y, toX: this.x, toY: this.y + 1, elapsed: 0 };
    this.aimJump(x, y);
    this.platform = null;
    return true;
  }

  update(delta) {
    this.elapsed += delta;
    if (this.phase === 'draining') {
      this.drainElapsed = Math.min(TRANSITION_TIME, this.drainElapsed + delta);
      return this.drainElapsed >= TRANSITION_TIME ? 'dry' : null;
    }
    if (this.phase === 'transition') {
      if (this.elapsed >= TRANSITION_TIME) {
        this.phase = 'playing';
        if (this.platforms.has(this.row) && this.platforms.get(this.row).length === 0) {
          this.platforms.get(this.row).push({ x: this.x, type: this.types[1], direction: 1 });
        }
        if (!this.platformAt(this.x, this.row)) {
          const vehicles = this.platforms.get(this.row) || [];
          vehicles.push({ x: this.x, type: this.types[1], direction: 1 });
          this.platforms.set(this.row, vehicles);
        }
        this.platform = this.platformAt(this.x, this.row);
        if (this.platform?.kind === 'bush' && this.platform.bush.expires === null) this.platform.bush.expires = this.elapsed + 500;
      }
      return null;
    }
    if (this.phase === 'swept') {
      this.drift += delta;
      return this.drift >= 1400 ? 'water' : null;
    }
    if (this.phase !== 'playing') return null;
    for (const bushes of this.bushes.values()) {
      for (const bush of bushes) {
        if (bush.expires !== null && this.elapsed >= bush.expires && !bush.gone) {
          bush.gone = true;
          if (!this.jump && this.platform?.kind === 'bush' && this.platform.bush === bush) {
            this.platform = null; this.phase = 'swept'; return null;
          }
        }
      }
    }
    if (this.jump) {
      this.jump.elapsed += delta;
      const p = Math.min(1, this.jump.elapsed / JUMP_TIME);
      this.x = this.jump.fromX + (this.jump.toX - this.jump.fromX) * p;
      this.y = this.jump.fromY + (this.jump.toY - this.jump.fromY) * p;
      if (p === 1) {
        this.platform = this.landingAt(this.x, this.y);
        this.row = this.platform ? this.platform.row : Math.round(this.y);
        this.y = this.row;
        this.jump = null;
        if (!this.platform) { this.phase = 'swept'; return null; }
        if (this.platform.kind === 'bush' && this.platform.bush.expires === null) this.platform.bush.expires = this.elapsed + 500;
      }
    } else if (this.platform?.kind === 'vehicle') {
      this.x += this.platformOffset(this.platform.row, this.platform.index) - this.platformOffset(this.platform.row, this.platform.index, this.elapsed - delta);
    }
    this.policeJump += delta;
    if (this.policeFromY !== this.policeToY) {
      const p = Math.min(1, this.policeJump / 350);
      this.policeY = this.policeFromY + (this.policeToY - this.policeFromY) * p;
      if (p === 1) { this.policeFromY = this.policeToY; this.policeJump = 0; }
    } else if (this.policeJump >= 550 && this.policeY < this.y) {
      const nextY = Math.min(Math.ceil(this.policeY + 1), Math.floor(this.y));
      let targetY = nextY;
      let vehicles = this.rowPlatforms(targetY);
      if (!vehicles.length && targetY < this.y) {
        targetY += 1;
        vehicles = this.rowPlatforms(targetY);
      }
      if (vehicles.length) {
        this.policeFromY = this.policeY;
        this.policeToY = targetY;
        const target = vehicles.reduce((best, vehicle) => Math.abs(vehicle.x - this.x) < Math.abs(best.x - this.x) ? vehicle : best);
        this.policeX = target.x + this.platformLength(target) / 2 - 0.5;
      }
      this.policeJump = 0;
    }
    if (Math.abs(this.policeY - this.y) < 0.5 && Math.abs(this.policeX - this.x) < 1) return 'police';
    return null;
  }

  draw(context, canvas, cell, cameraY, drawVehicle, types, playerImage, policeImage) {
    if (playerImage.complete && playerImage.naturalWidth && playerImage.naturalHeight) this.playerAspect = playerImage.naturalWidth / playerImage.naturalHeight;
    const rowY = row => canvas.height - (row - cameraY + 1) * cell;
    const floodAmount = this.phase === 'transition' ? Math.min(1, this.elapsed / TRANSITION_TIME) : this.phase === 'draining' ? 1 - this.drainElapsed / TRANSITION_TIME : 1;
    if (this.phase !== 'transition' && this.phase !== 'draining') {
      context.fillStyle = '#47515D';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.fillStyle = `rgba(85, 137, 157, ${floodAmount})`;
    context.fillRect(0, canvas.height * (1 - floodAmount), canvas.width, canvas.height * floodAmount);
    context.strokeStyle = 'rgba(255, 249, 232, 0.35)';
    context.lineWidth = 2;
    for (let row = 0; row < 8; row++) {
      const waveY = canvas.height * (1 - floodAmount) + row * cell * 2 + (this.elapsed * 0.04) % (cell * 2);
      context.beginPath();
      for (let x = 0; x <= canvas.width; x += 12) {
        const wave = waveY + Math.sin(x / 30 + this.elapsed / 300 + row) * 4;
        if (x === 0) context.moveTo(x, wave); else context.lineTo(x, wave);
      }
      context.stroke();
    }
    const start = Math.max(0, Math.floor(cameraY) - 1);
    const end = Math.ceil(cameraY + canvas.height / cell) + 1;
    for (let row = start; this.phase !== 'transition' && this.phase !== 'draining' && row <= end; row++) {
      const vehicles = this.rowPlatforms(row);
      for (let index = 0; index < vehicles.length; index++) {
        const vehicle = vehicles[index];
        const x = vehicle.x + this.platformOffset(row, index);
        const bob = Math.sin(this.elapsed / 500 + row + index) * cell * 0.06;
        drawVehicle({ x, type: vehicle.type }, rowY(row) + bob, vehicle.direction);
      }
      for (const bush of this.rowBushes(row)) {
        if (bush.gone || (bush.expires !== null && Math.floor(this.elapsed / 100) % 2 === 0)) continue;
        const x = (bush.x + 0.5) * cell;
        const y = rowY(row) + cell * 0.58 + Math.sin(this.elapsed / 600 + bush.x) * cell * 0.04;
        context.fillStyle = '#5D9D58';
        context.beginPath(); context.arc(x - cell * 0.15, y, cell * 0.17, 0, Math.PI * 2); context.arc(x, y - cell * 0.1, cell * 0.22, 0, Math.PI * 2); context.arc(x + cell * 0.15, y, cell * 0.17, 0, Math.PI * 2); context.fill();
      }
    }
    const drawCharacter = (image, x, y, jump) => {
      if (!image.complete || !image.naturalWidth) return;
      const height = cell * 0.85;
      const width = height * image.naturalWidth / image.naturalHeight;
      context.drawImage(image, (x + 0.5) * cell - width / 2, rowY(y) + cell * 0.79 - height - jump, width, height);
    };
    const policeArc = this.policeFromY !== this.policeToY ? Math.sin(Math.min(1, this.policeJump / 350) * Math.PI) * cell * 0.18 : 0;
    drawCharacter(policeImage, this.policeX, this.policeY, policeArc);
    const jumpHeight = this.jump ? Math.sin(Math.PI * Math.min(1, this.jump.elapsed / JUMP_TIME)) * cell * 0.55 : 0;
    const driftY = this.phase === 'swept' ? this.drift / 1400 * cell * 4 : 0;
    const transition = this.phase === 'transition' ? Math.min(1, this.elapsed / TRANSITION_TIME) : 1;
    const floatHeight = this.phase === 'transition' ? Math.sin(transition * Math.PI) * cell * 0.35 : 0;
    drawCharacter(playerImage, this.startX + (this.x - this.startX) * transition, this.y, jumpHeight + floatHeight - driftY);
    context.strokeStyle = `rgba(255, 249, 232, ${0.55 * floodAmount})`;
    context.lineWidth = 1;
    context.beginPath();
    for (let i = 0; i < 42; i++) {
      const x = (i * 83 + this.elapsed * 0.08) % canvas.width;
      const y = (i * 137 + this.elapsed * 0.32) % canvas.height;
      context.moveTo(x, y); context.lineTo(x - 4, y + 12);
    }
    context.stroke();
  }
}
