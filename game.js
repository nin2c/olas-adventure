const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const speedEl = document.getElementById("speed");
const goalEl = document.getElementById("goal");
const restartBtn = document.getElementById("restartBtn");

ctx.imageSmoothingEnabled = false;

const GROUND_Y = 300;
const GRAVITY = 2100;
const JUMP_VELOCITY = -820;
const SECOND_JUMP_VELOCITY = -760;
const MAX_JUMP_HOLD = 0.16;
const JUMP_HOLD_BOOST = 1450;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.16;
const START_SPEED = 360;
const GOAL_SCORE = 900;

// Spawn tuning: random window + hard minimum reaction time.
const MIN_REACTION_TIME = 0.14;
const SPAWN_WINDOW_BASE_MIN = 0.52;
const SPAWN_WINDOW_BASE_MAX = 1.08;

const FIREWORK_POINTS = [
  { x: 120, y: 68, period: 1700, hue: "#ffd663" },
  { x: 300, y: 95, period: 2100, hue: "#ff8f9a" },
  { x: 520, y: 76, period: 1900, hue: "#ffef99" },
  { x: 750, y: 98, period: 2300, hue: "#ffc36f" },
  { x: 900, y: 72, period: 1800, hue: "#ffd663" },
];

const state = {
  running: true,
  won: false,
  score: 0,
  speed: START_SPEED,
  distance: 0,
  spawnTimer: 0,
  nextSpawnIn: 0.8,
  groundOffset: 0,
  mountainOffset: 0,
  lastDroneBand: "mid",
  consecutiveHighDrones: 0,
  player: {
    x: 140,
    y: GROUND_Y,
    vy: 0,
    w: 26,
    h: 52,
    onGround: true,
    frame: 0,
    animTimer: 0,
    jumpsUsed: 0,
    isJumpHeld: false,
    holdTime: 0,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
  },
  companion: {
    y: GROUND_Y,
    vy: 0,
  },
  obstacles: [],
  clouds: makeClouds(),
  stars: makeStars(),
};

function makeClouds() {
  return Array.from({ length: 6 }, (_, i) => ({
    x: 80 + i * 180,
    y: 45 + (i % 3) * 24,
    w: 48 + (i % 2) * 16,
    s: 13 + i * 2,
  }));
}

function makeStars() {
  return Array.from({ length: 24 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * 120,
    s: 1 + Math.floor(Math.random() * 2),
  }));
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function getNextSpawnDelay() {
  const speedRatio = state.speed / START_SPEED;
  const ratioPenalty = Math.min(0.24, (speedRatio - 1) * 0.1);

  const dynamicMin = Math.max(MIN_REACTION_TIME, SPAWN_WINDOW_BASE_MIN - ratioPenalty);
  const dynamicMax = Math.max(dynamicMin + 0.05, SPAWN_WINDOW_BASE_MAX - ratioPenalty * 1.25);
  return randomBetween(dynamicMin, dynamicMax);
}

function resetGame() {
  state.running = true;
  state.won = false;
  state.score = 0;
  state.speed = START_SPEED;
  state.distance = 0;
  state.spawnTimer = 0;
  state.nextSpawnIn = getNextSpawnDelay();
  state.groundOffset = 0;
  state.mountainOffset = 0;
  state.obstacles = [];
  state.lastDroneBand = "mid";
  state.consecutiveHighDrones = 0;
  state.player.y = GROUND_Y;
  state.player.vy = 0;
  state.player.onGround = true;
  state.player.frame = 0;
  state.player.animTimer = 0;
  state.player.jumpsUsed = 0;
  state.player.isJumpHeld = false;
  state.player.holdTime = 0;
  state.player.coyoteTimer = COYOTE_TIME;
  state.player.jumpBufferTimer = 0;
  state.companion.y = GROUND_Y;
  state.companion.vy = 0;
  scoreEl.textContent = "分数: 0";
  speedEl.textContent = "速度: 1.0x";
  goalEl.textContent = `终点: 0 / ${GOAL_SCORE}`;
}

function pickDroneBand() {
  const r = Math.random();
  let band;

  if (state.consecutiveHighDrones >= 1) {
    // Prevent two consecutive high drones.
    band = r < 0.6 ? "mid" : "low";
  } else {
    if (r < 0.45) band = "high";
    else if (r < 0.85) band = "mid";
    else band = "low";
  }

  state.lastDroneBand = band;
  state.consecutiveHighDrones = band === "high" ? state.consecutiveHighDrones + 1 : 0;
  return band;
}

function spawnObstacle() {
  const type = Math.random() < 0.84 ? "cactus" : "drone";
  const spawnOffsetX = 20 + Math.floor(Math.random() * 90);

  if (type === "cactus") {
    const h = 38 + Math.floor(Math.random() * 32);
    const w = 22 + Math.floor(Math.random() * 14);
    state.obstacles.push({
      x: canvas.width + spawnOffsetX,
      y: GROUND_Y - h,
      w,
      h,
      type,
    });
  } else {
    const h = 24;
    const w = 42;
    const band = pickDroneBand();
    let baseY;

    if (band === "high") {
      baseY = 165 + Math.floor(Math.random() * 34);
    } else if (band === "mid") {
      baseY = 205 + Math.floor(Math.random() * 30);
    } else {
      baseY = 236 + Math.floor(Math.random() * 16);
    }

    const amp = band === "low" ? 6 + Math.random() * 8 : 8 + Math.random() * 12;
    const freq = 1.8 + Math.random() * 1.5;

    state.obstacles.push({
      x: canvas.width + spawnOffsetX,
      y: baseY,
      w,
      h,
      type,
      band,
      bob: Math.random() * Math.PI * 2,
      baseY,
      amp,
      freq,
    });
  }
}

function performJump() {
  const p = state.player;

  if (p.jumpsUsed === 0) {
    p.vy = JUMP_VELOCITY;
  } else {
    p.vy = SECOND_JUMP_VELOCITY;
  }

  p.onGround = false;
  p.jumpsUsed += 1;
  p.isJumpHeld = true;
  p.holdTime = 0;
  p.coyoteTimer = 0;
  p.jumpBufferTimer = 0;
}

function tryConsumeBufferedJump() {
  const p = state.player;
  if (p.jumpBufferTimer <= 0) return;

  const canFirstJump = p.jumpsUsed === 0 && (p.onGround || p.coyoteTimer > 0);
  const canSecondJump = p.jumpsUsed === 1;

  if (canFirstJump || canSecondJump) {
    performJump();
  }
}

function startJump() {
  if (!state.running) {
    if (!state.won) resetGame();
    return;
  }

  state.player.jumpBufferTimer = JUMP_BUFFER_TIME;
  tryConsumeBufferedJump();
}

function releaseJump() {
  const p = state.player;
  p.isJumpHeld = false;
  // Early release cuts vertical momentum for a lower jump.
  if (p.vy < 0) {
    p.vy *= 0.55;
  }
}

function updatePlayer(dt) {
  const p = state.player;

  if (p.jumpBufferTimer > 0) {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  if (p.onGround) {
    p.coyoteTimer = COYOTE_TIME;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  if (p.isJumpHeld && p.vy < 0 && p.holdTime < MAX_JUMP_HOLD) {
    p.vy -= JUMP_HOLD_BOOST * dt;
    p.holdTime += dt;
  }

  p.vy += GRAVITY * dt;
  p.y += p.vy * dt;

  if (p.y >= GROUND_Y) {
    p.y = GROUND_Y;
    p.vy = 0;
    p.onGround = true;
    p.jumpsUsed = 0;
    p.holdTime = 0;
  }

  tryConsumeBufferedJump();

  p.animTimer += dt;
  if (p.onGround) {
    if (p.animTimer > 0.12) {
      p.animTimer = 0;
      p.frame = (p.frame + 1) % 2;
    }
  } else {
    p.frame = 2;
  }
}

function updateObstacles(dt) {
  state.spawnTimer += dt;
  if (state.spawnTimer >= state.nextSpawnIn) {
    state.spawnTimer = 0;
    spawnObstacle();
    state.nextSpawnIn = getNextSpawnDelay();
  }

  for (const o of state.obstacles) {
    o.x -= state.speed * dt;
    if (o.type === "drone") {
      o.bob += dt * o.freq;
      o.y = o.baseY + Math.sin(o.bob) * o.amp;
    }
  }

  state.obstacles = state.obstacles.filter((o) => o.x + o.w > -30);
}

function playerHitbox() {
  const p = state.player;
  return {
    x: p.x + 4,
    y: p.y - p.h + 3,
    w: p.w - 8,
    h: p.h - 4,
  };
}

function collide(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function update(dt) {
  if (!state.running) return;

  updatePlayer(dt);
  updateObstacles(dt);

  state.distance += state.speed * dt;
  state.score = Math.floor(state.distance * 0.055);
  state.speed = Math.min(540, START_SPEED + state.score * 0.72);
  state.groundOffset += state.speed * dt;
  state.mountainOffset += state.speed * dt * 0.28;

  for (const c of state.clouds) {
    c.x -= c.s * dt;
    if (c.x + c.w < -20) {
      c.x = canvas.width + Math.random() * 150;
      c.y = 36 + Math.random() * 95;
    }
  }

  const comp = state.companion;
  const followTargetY = state.player.y + 2;
  comp.vy += (followTargetY - comp.y) * 38 * dt;
  comp.vy *= 0.82;
  comp.y += comp.vy;
  if (comp.y > GROUND_Y) {
    comp.y = GROUND_Y;
    comp.vy = 0;
  }

  const pBox = playerHitbox();
  const hit = state.obstacles.some((o) => collide(pBox, o));
  if (hit) {
    state.running = false;
    state.won = false;
  }

  if (state.score >= GOAL_SCORE) {
    state.running = false;
    state.won = true;
  }

  scoreEl.textContent = `分数: ${state.score}`;
  speedEl.textContent = `速度: ${(state.speed / START_SPEED).toFixed(1)}x`;
  goalEl.textContent = `终点: ${Math.min(state.score, GOAL_SCORE)} / ${GOAL_SCORE}`;
}

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, "#3d1123");
  g.addColorStop(0.38, "#7d1d32");
  g.addColorStop(0.7, "#b6383a");
  g.addColorStop(1, "#f2a055");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, GROUND_Y);

  const twinkle = (Date.now() % 1000) / 1000;
  for (const s of state.stars) {
    const glow = (Math.sin((s.x + s.y) * 0.1 + twinkle * Math.PI * 2) + 1) * 0.5;
    ctx.fillStyle = glow > 0.55 ? "#ffe58a" : "#ffd15d";
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
}

function drawFireworks() {
  const now = Date.now();

  for (const fw of FIREWORK_POINTS) {
    const phase = (now % fw.period) / fw.period;
    const pulse = Math.sin(phase * Math.PI);
    const radius = 8 + pulse * 16;

    if (phase < 0.14 || phase > 0.92) continue;

    ctx.fillStyle = fw.hue;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.round(fw.x + Math.cos(a) * radius);
      const y = Math.round(fw.y + Math.sin(a) * radius);
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.fillStyle = "#fff3b2";
    ctx.fillRect(fw.x - 1, fw.y - 1, 3, 3);
  }
}

function drawMountains() {
  const tile = 260;
  const offset = state.mountainOffset % tile;

  for (let x = -offset - tile; x < canvas.width + tile; x += tile) {
    ctx.fillStyle = "#7c2a45";
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y);
    ctx.lineTo(x + 90, 182);
    ctx.lineTo(x + 180, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#602037";
    ctx.beginPath();
    ctx.moveTo(x + 120, GROUND_Y);
    ctx.lineTo(x + 210, 198);
    ctx.lineTo(x + 300, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#e8bf66";
    ctx.fillRect(x + 88, 190, 10, 6);
    ctx.fillRect(x + 206, 202, 10, 6);
  }
}

function drawClouds() {
  ctx.fillStyle = "#f7d7c2";
  for (const c of state.clouds) {
    ctx.fillRect(c.x, c.y, c.w, 10);
    ctx.fillRect(c.x + 8, c.y - 8, c.w - 18, 8);
    ctx.fillRect(c.x + 12, c.y + 10, c.w - 24, 5);

    ctx.fillStyle = "#f2b8a3";
    ctx.fillRect(c.x + 5, c.y + 2, 4, 2);
    ctx.fillStyle = "#f7d7c2";
  }
}

function drawFestivalDecorations() {
  const sway = Math.sin(Date.now() * 0.003) * 2;

  ctx.fillStyle = "#7a1020";
  ctx.fillRect(0, 0, canvas.width, 7);

  ctx.fillStyle = "#ffd86e";
  for (let x = 20; x < canvas.width; x += 56) {
    ctx.fillRect(x, 6, 24, 2);

    const lanternY = 11 + ((x / 56) % 2 === 0 ? sway : -sway);
    ctx.fillStyle = "#d8282f";
    ctx.fillRect(x + 8, lanternY, 8, 10);
    ctx.fillRect(x + 6, lanternY + 2, 12, 6);
    ctx.fillStyle = "#ffd86e";
    ctx.fillRect(x + 9, lanternY + 4, 6, 2);
    ctx.fillRect(x + 11, lanternY + 10, 2, 4);
    ctx.fillStyle = "#ffd86e";
    ctx.fillRect(x + 10, 8, 4, 3);
  }

  // Center decoration with "福"
  ctx.fillStyle = "#c71f29";
  ctx.fillRect(canvas.width / 2 - 12, 12, 24, 24);
  ctx.fillStyle = "#ffd86e";
  ctx.fillRect(canvas.width / 2 - 9, 15, 18, 18);
  ctx.fillStyle = "#b81622";
  ctx.font = "bold 14px monospace";
  ctx.fillText("福", canvas.width / 2 - 6, 29);

  // Side couplets
  ctx.fillStyle = "#b81622";
  ctx.fillRect(6, 50, 14, 82);
  ctx.fillRect(canvas.width - 20, 50, 14, 82);
  ctx.fillStyle = "#ffd86e";
  ctx.fillRect(10, 54, 6, 72);
  ctx.fillRect(canvas.width - 16, 54, 6, 72);
}

function drawGround() {
  ctx.fillStyle = "#f0bb61";
  ctx.fillRect(0, GROUND_Y + 1, canvas.width, 3);

  ctx.fillStyle = "#7b2231";
  ctx.fillRect(0, GROUND_Y + 4, canvas.width, canvas.height - GROUND_Y - 4);

  const tile = 26;
  const offset = state.groundOffset % tile;
  for (let x = -offset; x < canvas.width + tile; x += tile) {
    ctx.fillStyle = "#9d2a3f";
    ctx.fillRect(x, GROUND_Y + 12, 14, 5);
    ctx.fillStyle = "#f0bb61";
    ctx.fillRect(x + 5, GROUND_Y + 13, 3, 3);

    ctx.fillStyle = "#8c2437";
    ctx.fillRect(x + 6, GROUND_Y + 24, 10, 4);
  }

  // tiny firecracker confetti bits
  for (let x = 16 - (offset % 18); x < canvas.width; x += 72) {
    ctx.fillStyle = "#ffd86e";
    ctx.fillRect(x, GROUND_Y + 34, 3, 3);
    ctx.fillStyle = "#ff7e6f";
    ctx.fillRect(x + 7, GROUND_Y + 38, 2, 2);
  }
}

function drawObstacle(o) {
  if (o.type === "cactus") {
    ctx.fillStyle = "#3ba667";
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillRect(o.x - 5, o.y + 10, 5, 12);
    ctx.fillRect(o.x + o.w, o.y + 16, 5, 14);
    ctx.fillStyle = "#79d199";
    ctx.fillRect(o.x + 3, o.y + 4, 3, o.h - 8);
  } else {
    ctx.fillStyle = "#566a87";
    ctx.fillRect(o.x, o.y + 6, o.w, o.h - 6);
    ctx.fillStyle = "#8eaad6";
    ctx.fillRect(o.x + 6, o.y, o.w - 12, 8);
    ctx.fillStyle = "#ff7a7a";
    ctx.fillRect(o.x + 9, o.y + 10, 5, 5);
    ctx.fillRect(o.x + o.w - 14, o.y + 10, 5, 5);
  }
}

function drawCompanionDino() {
  const p = state.player;
  const companion = state.companion;
  const px = Math.round(p.x - 42);
  const py = Math.round(companion.y + 1);
  const followerStep = p.onGround ? (p.frame === 0 ? 1 : 0) : 1;
  const bounce = py >= GROUND_Y ? followerStep : 2;
  const y = py + bounce;

  const body = "#ff98d2";
  const bodyShade = "#f06bb5";
  const belly = "#ffe6f6";
  const eye = "#5c2d54";

  ctx.fillStyle = body;
  ctx.fillRect(px - 11, y - 17, 16, 11);
  ctx.fillRect(px - 2, y - 24, 10, 11);
  ctx.fillRect(px + 5, y - 18, 8, 8);
  ctx.fillRect(px - 15, y - 13, 6, 5);

  ctx.fillStyle = belly;
  ctx.fillRect(px - 4, y - 15, 6, 8);

  ctx.fillStyle = bodyShade;
  ctx.fillRect(px - 10, y - 17, 2, 11);
  ctx.fillRect(px + 8, y - 18, 2, 8);

  ctx.fillStyle = eye;
  ctx.fillRect(px + 3, y - 20, 2, 2);

  ctx.fillStyle = bodyShade;
  ctx.fillRect(px - 7, y - 6, 3, 6);
  ctx.fillRect(px - 1, y - 6, 3, 6);

  ctx.fillStyle = "#ffc3e8";
  ctx.fillRect(px - 16, y - 12, 2, 2);
}

function drawPlayerPixelBoy() {
  const p = state.player;
  const px = Math.round(p.x);
  const footY = Math.round(p.y);

  const skin = "#f5dac9";
  const hair = "#fbfdff";
  const hairShade = "#d7e0f4";
  const shirt = "#7db8ff";
  const shirtShade = "#4f89dc";
  const pants = "#2f4e79";
  const eye = "#2f7dff";
  const line = "#203554";

  const runLegOffset = p.frame === 0 ? 2 : -2;

  ctx.fillStyle = shirt;
  ctx.fillRect(px - 9, footY - 29, 18, 16);
  ctx.fillStyle = shirtShade;
  ctx.fillRect(px - 9, footY - 14, 18, 2);

  ctx.fillStyle = skin;
  ctx.fillRect(px - 8, footY - 44, 16, 14);

  ctx.fillStyle = eye;
  ctx.fillRect(px - 4, footY - 39, 2, 2);
  ctx.fillRect(px + 2, footY - 39, 2, 2);

  ctx.fillStyle = hair;
  ctx.fillRect(px - 11, footY - 51, 22, 8);
  ctx.fillRect(px - 13, footY - 44, 5, 27);
  ctx.fillRect(px + 8, footY - 44, 5, 27);
  ctx.fillRect(px - 9, footY - 19, 18, 7);
  ctx.fillRect(px - 2, footY - 17, 4, 5);
  ctx.fillStyle = hairShade;
  ctx.fillRect(px - 13, footY - 44, 2, 27);
  ctx.fillRect(px + 11, footY - 44, 2, 27);

  ctx.fillStyle = skin;
  ctx.fillRect(px - 13, footY - 26, 4, 11);
  ctx.fillRect(px + 9, footY - 26, 4, 11);

  ctx.fillStyle = pants;
  ctx.fillRect(px - 8, footY - 13, 6, 12);
  ctx.fillRect(px + 2, footY - 13, 6, 12);
  if (p.onGround) {
    ctx.fillRect(px - 8 + runLegOffset, footY - 7, 6, 6);
    ctx.fillRect(px + 2 - runLegOffset, footY - 7, 6, 6);
  }

  ctx.fillStyle = line;
  ctx.fillRect(px - 9, footY - 30, 18, 1);
  ctx.fillRect(px - 8, footY - 1, 14, 1);
}

function drawResult() {
  if (state.running) return;

  ctx.fillStyle = "rgba(27,44,72,0.2)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.textAlign = "center";

  if (state.won) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 32px monospace";
    ctx.fillText("通关成功", canvas.width / 2, 124);
    ctx.font = "bold 56px monospace";
    ctx.fillStyle = "#ffe56c";
    ctx.fillText("宝宝新年快乐✨", canvas.width / 2, 194);
    ctx.font = "bold 20px monospace";
    ctx.fillStyle = "#eaf2ff";
    ctx.fillText("点击重新开始", canvas.width / 2, 225);
  } else {
    ctx.fillStyle = "#1b2c48";
    ctx.font = "bold 44px monospace";
    ctx.fillText("GAME OVER", canvas.width / 2, 130);
    ctx.font = "bold 22px monospace";
    ctx.fillText("按空格或点重新开始", canvas.width / 2, 170);
  }

  ctx.textAlign = "left";
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawSky();
  drawFireworks();
  drawMountains();
  drawClouds();
  drawFestivalDecorations();
  drawGround();

  for (const o of state.obstacles) {
    drawObstacle(o);
  }

  drawCompanionDino();
  drawPlayerPixelBoy();
  drawResult();
}

let lastTime = 0;
function gameLoop(ts) {
  if (!lastTime) lastTime = ts;
  const dt = Math.min((ts - lastTime) / 1000, 0.032);
  lastTime = ts;

  update(dt);
  render();
  requestAnimationFrame(gameLoop);
}

window.addEventListener("keydown", (e) => {
  if ([" ", "ArrowUp", "w", "W"].includes(e.key)) {
    e.preventDefault();
    if (!e.repeat) startJump();
  }
});

window.addEventListener("keyup", (e) => {
  if ([" ", "ArrowUp", "w", "W"].includes(e.key)) {
    e.preventDefault();
    releaseJump();
  }
});

canvas.addEventListener("pointerdown", startJump);
window.addEventListener("pointerup", releaseJump);
window.addEventListener("pointercancel", releaseJump);
restartBtn.addEventListener("click", resetGame);

resetGame();
requestAnimationFrame(gameLoop);
