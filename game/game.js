"use strict";
/* Ringlight Skies — an original dusk flight game.
   Chase view over a patchwork valley: thread 12 golden rings, collect star
   shards, dodge storm orbs. Mouse or WASD/arrows steer, Space boosts.
   No network, no assets: everything is drawn on one canvas. */
(() => {
  const W = 1280, H = 800;
  const canvas = document.getElementById("sky");
  const ctx = canvas.getContext("2d");
  const titleScreen = document.getElementById("title-screen");
  const endScreen = document.getElementById("end-screen");
  const pauseBanner = document.getElementById("pause-banner");

  const params = new URLSearchParams(location.search);
  let seed = (parseInt(params.get("seed") || "20261219", 10) >>> 0) || 1;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const RINGS_TO_WIN = 12;
  const TIME_LIMIT = 90;

  const game = {
    state: "title", // title | playing | victory | defeat
    paused: false,
    t: 0,
    score: 0, hearts: 3, rings: 0, stars: 0, combo: 0, bestCombo: 0,
    timeLeft: TIME_LIMIT,
    plane: { x: 0, y: 0, vx: 0, vy: 0, bank: 0 },
    target: null, // mouse target in plane coords
    keys: {},
    entities: [], // {kind:'ring'|'star'|'storm', x, y, z, spin}
    particles: [],
    floaters: [], // {x,y,text,color,age}
    spawnTimer: 0.4,
    invuln: 0, shake: 0, flash: 0, boost: 0,
    distance: 0,
  };

  // ---------- scenery data (seeded once) ----------
  const starfield = Array.from({ length: 170 }, () => ({ x: rnd(), y: rnd() * 0.55, r: 0.6 + rnd() * 1.7, tw: rnd() * 6.28 }));
  const clouds = Array.from({ length: 26 }, () => ({ x: rnd() * 1.6 - 0.3, y: 0.12 + rnd() * 0.5, s: 0.5 + rnd() * 1.3, drift: 0.004 + rnd() * 0.01 }));
  const islands = Array.from({ length: 7 }, (_, i) => ({ x: 0.06 + i * 0.15 + rnd() * 0.05, y: 0.3 + rnd() * 0.22, s: 0.7 + rnd() * 0.9, ph: rnd() * 6.28 }));

  function reset() {
    game.score = 0; game.hearts = 3; game.rings = 0; game.stars = 0;
    game.combo = 0; game.bestCombo = 0; game.timeLeft = TIME_LIMIT;
    game.plane = { x: 0, y: 0, vx: 0, vy: 0, bank: 0 };
    game.entities = []; game.particles = []; game.floaters = [];
    game.spawnTimer = 0.35; game.invuln = 0; game.shake = 0; game.flash = 0;
    game.distance = 0; game.paused = false;
  }

  function start() {
    reset();
    game.state = "playing";
    titleScreen.classList.add("hidden");
    endScreen.classList.add("hidden");
    pauseBanner.classList.add("hidden");
    SkySound.unlock();
    // first ring is already ahead: a goal in sight within the first second
    game.entities.push({ kind: "ring", x: 0.18, y: -0.12, z: 0.72, spin: 0 });
    game.entities.push({ kind: "star", x: -0.3, y: 0.22, z: 0.85, spin: 1 });
    addFloater(0, -0.42, "Thread the golden rings! ◎", "#ffe9a8", 30);
  }

  function grade() {
    if (game.state !== "victory") return game.rings >= 8 ? "C" : "D";
    if (game.hearts === 3 && game.bestCombo >= 6) return "S";
    if (game.hearts >= 2) return "A";
    return "B";
  }

  function finish(win, reason) {
    game.state = win ? "victory" : "defeat";
    if (win) { game.score += Math.round(game.timeLeft) * 10 + game.hearts * 150; SkySound.win(); burst(game.plane.x, game.plane.y, "#ffd23e", 90); }
    else SkySound.lose();
    document.getElementById("end-kicker").textContent = win ? "✦ FLIGHT COMPLETE ✦" : "FLIGHT OVER";
    document.getElementById("end-title").textContent = win ? "You lit up the sky!" : reason;
    document.getElementById("end-grade").textContent = grade();
    document.getElementById("end-stats").innerHTML =
      `<div><dt>Score</dt><dd>${game.score}</dd></div>` +
      `<div><dt>Rings</dt><dd>${game.rings}/${RINGS_TO_WIN}</dd></div>` +
      `<div><dt>Stars</dt><dd>★ ${game.stars}</dd></div>` +
      `<div><dt>Best combo</dt><dd>×${game.bestCombo}</dd></div>`;
    endScreen.classList.remove("hidden");
  }

  // ---------- spawning ----------
  function spawn() {
    const roll = rnd();
    const near = game.entities.filter(e => e.z > 0.75).length;
    if (roll < 0.52 || near === 0) {
      // golden ring: reachable from the plane's current lane
      game.entities.push({ kind: "ring", x: clamp(game.plane.x + (rnd() * 1.5 - 0.75), -0.78, 0.78), y: clamp((rnd() * 1.3 - 0.65), -0.68, 0.68), z: 1, spin: rnd() * 6.28 });
    } else if (roll < 0.78) {
      const cx = rnd() * 1.4 - 0.7, cy = rnd() * 1.2 - 0.6;
      for (let i = 0; i < 3; i++) game.entities.push({ kind: "star", x: cx + i * 0.14, y: cy + Math.sin(i * 1.2) * 0.1, z: 1 + i * 0.05, spin: rnd() * 6.28 });
    } else {
      game.entities.push({ kind: "storm", x: rnd() * 1.6 - 0.8, y: rnd() * 1.3 - 0.65, z: 1, spin: rnd() * 6.28 });
    }
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, sp = 0.15 + rnd() * 0.75;
      game.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.12, age: 0, life: 0.55 + rnd() * 0.7, color, r: 2 + rnd() * 4 });
    }
  }
  function addFloater(x, y, text, color, size) {
    game.floaters.push({ x, y, text, color: color || "#fff3d6", age: 0, size: size || 34 });
  }

  // ---------- update ----------
  function update(dt) {
    game.t += dt;
    for (const c of clouds) { c.x -= c.drift * dt; if (c.x < -0.45) c.x = 1.45; }

    // particles & floaters always animate (title/end screens stay alive)
    for (const p of game.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.35 * dt; }
    game.particles = game.particles.filter(p => p.age < p.life);
    for (const f of game.floaters) f.age += dt;
    game.floaters = game.floaters.filter(f => f.age < 1.5);

    if (game.state === "title") {
      // gentle autopilot drift behind the title panel
      game.plane.x = -0.66 + Math.sin(game.t * 0.35) * 0.09;
      game.plane.y = 0.22 + Math.sin(game.t * 0.5) * 0.1;
      game.plane.bank = Math.cos(game.t * 0.35) * 0.35;
      game.distance += dt * 0.55;
      trail(dt);
      return;
    }
    if (game.state !== "playing" || game.paused) return;

    game.timeLeft -= dt;
    if (game.timeLeft <= 0) { game.timeLeft = 0; finish(false, "Out of daylight…"); return; }
    game.invuln = Math.max(0, game.invuln - dt);
    game.shake = Math.max(0, game.shake - dt * 2.2);
    game.flash = Math.max(0, game.flash - dt * 2.6);

    // steering: keys give velocity, mouse gives a target lane
    const p = game.plane;
    let ax = 0, ay = 0;
    if (game.keys.left) ax -= 1;
    if (game.keys.right) ax += 1;
    if (game.keys.up) ay -= 1;
    if (game.keys.down) ay += 1;
    if (ax || ay) {
      game.target = null;
      p.vx = lerp(p.vx, ax * 1.55, 1 - Math.pow(0.0015, dt));
      p.vy = lerp(p.vy, ay * 1.25, 1 - Math.pow(0.0015, dt));
    } else if (game.target) {
      p.vx = clamp((game.target.x - p.x) * 4.2, -1.9, 1.9);
      p.vy = clamp((game.target.y - p.y) * 4.2, -1.6, 1.6);
    } else { p.vx *= Math.pow(0.02, dt); p.vy *= Math.pow(0.02, dt); }
    p.x = clamp(p.x + p.vx * dt, -0.92, 0.92);
    p.y = clamp(p.y + p.vy * dt, -0.82, 0.82);
    p.bank = lerp(p.bank, clamp(p.vx * 0.55, -0.85, 0.85), 1 - Math.pow(0.002, dt));

    const boosting = !!game.keys.boost;
    game.boost = lerp(game.boost, boosting ? 1 : 0, 1 - Math.pow(0.01, dt));
    const speed = 0.34 + game.rings * 0.012 + game.boost * 0.22; // z per second
    game.distance += dt * (0.55 + game.boost * 0.5);
    trail(dt);

    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) { spawn(); game.spawnTimer = 1.3 + rnd() * 0.8 - game.boost * 0.25; }

    for (const e of game.entities) {
      e.z -= speed * dt;
      e.spin += dt * (e.kind === "ring" ? 1.6 : 3.2);
      if (!e.passed && e.z <= 0) { e.passed = true; resolve(e); }
    }
    game.entities = game.entities.filter(e => e.z > -0.16);
  }

  function resolve(e) {
    const dx = game.plane.x - e.x, dy = game.plane.y - e.y;
    const d = Math.hypot(dx, dy);
    if (e.kind === "ring") {
      if (d < 0.34) {
        const perfect = d < 0.13;
        game.combo += 1;
        game.bestCombo = Math.max(game.bestCombo, game.combo);
        game.rings += 1;
        const pts = 100 + game.combo * 25 + (perfect ? 100 : 0);
        game.score += pts;
        burst(e.x, e.y, perfect ? "#fff3b0" : "#ffc95e", perfect ? 46 : 30);
        addFloater(e.x, e.y - 0.18, (perfect ? "PERFECT +" : "+") + pts + (game.combo > 1 ? `  ×${game.combo}` : ""), perfect ? "#fff3b0" : "#ffd68c", perfect ? 40 : 34);
        SkySound.ring(game.combo);
        if (perfect) SkySound.perfect();
        if (game.rings >= RINGS_TO_WIN) finish(true);
      } else {
        game.combo = 0;
        addFloater(e.x, e.y - 0.15, "MISS", "#c9c2f2", 30);
        SkySound.miss();
      }
    } else if (e.kind === "star") {
      if (d < 0.3) {
        game.stars += 1; game.score += 50;
        burst(e.x, e.y, "#ffe97a", 16);
        addFloater(e.x, e.y - 0.14, "★ +50", "#ffe97a", 28);
        SkySound.star();
      }
    } else if (e.kind === "storm") {
      if (d < 0.3 && game.invuln <= 0) {
        game.hearts -= 1; game.combo = 0; game.invuln = 1.6;
        game.shake = 1; game.flash = 1;
        burst(e.x, e.y, "#8fa2ff", 40);
        addFloater(game.plane.x, game.plane.y - 0.22, "⚡ STORM HIT!", "#aebaff", 36);
        SkySound.hit();
        if (game.hearts <= 0) finish(false, "The storm got you…");
      }
    }
  }

  function trail(dt) {
    if (rnd() < 0.85) {
      game.particles.push({
        x: game.plane.x + (rnd() - 0.5) * 0.03, y: game.plane.y + 0.05,
        vx: (rnd() - 0.5) * 0.08, vy: 0.32 + rnd() * 0.2,
        age: 0, life: 0.5 + rnd() * 0.4,
        color: game.boost > 0.4 ? "#ffb52e" : "#ffd9ec", r: 2.5 + rnd() * 3.5,
      });
    }
  }

  // ---------- projection ----------
  // plane coords: x,y in [-1,1]; z: 1 = far, 0 = at the plane
  function project(x, y, z) {
    const s = 1 / (0.22 + Math.max(z, 0) * 1.9);
    const horizonX = W / 2 - game.plane.x * 60;
    const horizonY = H * 0.46 - game.plane.y * 46;
    return {
      sx: horizonX + (x - game.plane.x * 0.35) * 430 * s * 0.62,
      sy: horizonY + (y - game.plane.y * 0.3) * 330 * s * 0.62,
      s,
    };
  }
  const planeScreen = () => ({ sx: W / 2 + game.plane.x * 430, sy: H * 0.58 + game.plane.y * 300 });

  // ---------- drawing ----------
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#1b1e5e");
    g.addColorStop(0.34, "#4b3a8f");
    g.addColorStop(0.58, "#b5527d");
    g.addColorStop(0.74, "#ff9a5c");
    g.addColorStop(1, "#ffd68c");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // stars
    for (const s of starfield) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(game.t * 0.9 + s.tw));
      ctx.globalAlpha = a * (1 - s.y * 1.1);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // aurora ribbons
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const y = 60 + band * 44 + Math.sin(x * 0.004 + game.t * 0.35 + band * 1.7) * 34 + Math.sin(x * 0.011 - game.t * 0.2) * 12;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = ["rgba(110,255,205,.34)", "rgba(140,220,255,.26)", "rgba(255,170,230,.2)"][band];
      ctx.lineWidth = 26 - band * 6;
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // low sun with glow
    const sunX = W * 0.72 - game.plane.x * 40, sunY = H * 0.62;
    const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 340);
    glow.addColorStop(0, "rgba(255,230,170,.95)");
    glow.addColorStop(0.25, "rgba(255,180,100,.45)");
    glow.addColorStop(1, "rgba(255,150,80,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 340, sunY - 340, 680, 680);
    ctx.fillStyle = "#fff0c4";
    ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, 6.283); ctx.fill();
  }

  function ridge(baseY, amp, color, seedOff, par) {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 32) {
      const u = x / W + game.plane.x * par + seedOff;
      const y = baseY - Math.abs(Math.sin(u * 9.1)) * amp - Math.sin(u * 23.7) * amp * 0.32;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawTerrain() {
    ridge(H * 0.66, 120, "rgba(74,58,140,.75)", 0.13, 0.03);
    ridge(H * 0.72, 92, "rgba(52,46,116,.9)", 0.47, 0.06);

    // patchwork valley floor in perspective, scrolling toward the viewer
    const horizonY = H * 0.735;
    const rows = 9;
    const scroll = (game.distance % 1);
    const fieldColors = ["#3f7d5a", "#57915f", "#7fae56", "#c9a959", "#4c8a6d", "#8fae4e", "#b98a4a"];
    for (let r = rows - 1; r >= 0; r--) {
      const t0 = (r + scroll) / rows, t1 = (r + 1 + scroll) / rows;
      const y0 = horizonY + Math.pow(t0, 2.1) * (H - horizonY + 60);
      const y1 = horizonY + Math.pow(t1, 2.1) * (H - horizonY + 60);
      const half0 = lerp(90, W * 0.95, Math.pow(t0, 1.6));
      const half1 = lerp(90, W * 0.95, Math.pow(t1, 1.6));
      const cx = W / 2 - game.plane.x * 130;
      const cols = 9;
      for (let c = 0; c < cols; c++) {
        const u0 = c / cols * 2 - 1, u1 = (c + 1) / cols * 2 - 1;
        const rowIndex = Math.floor(game.distance) + r;
        ctx.fillStyle = fieldColors[Math.abs((rowIndex * 5 + c * 3 + ((rowIndex + c) % 2)) % fieldColors.length)];
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.moveTo(cx + u0 * half0, y0);
        ctx.lineTo(cx + u1 * half0, y0);
        ctx.lineTo(cx + u1 * half1, y1);
        ctx.lineTo(cx + u0 * half1, y1);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // winding river catching the sunset
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const y = horizonY + Math.pow(t, 2.1) * (H - horizonY + 60);
      const x = W / 2 - game.plane.x * 130 + Math.sin(t * 5.2 + game.distance * 0.9) * lerp(24, 300, t) - lerp(10, 190, t);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(255,205,150,.85)";
    ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.stroke();
    ctx.strokeStyle = "rgba(140,200,255,.75)";
    ctx.lineWidth = 4; ctx.stroke();

    // home runway with edge lights, sliding past below-left
    const rt = (game.distance * 0.16) % 1.6;
    if (rt < 1) {
      const y = horizonY + Math.pow(rt, 2.1) * (H - horizonY + 40);
      const wdt = lerp(22, 240, Math.pow(rt, 1.7));
      const x = W / 2 - game.plane.x * 130 + lerp(60, 330, rt);
      ctx.save();
      ctx.translate(x, y);
      ctx.transform(1, 0, -0.35 * rt, 1, 0, 0);
      ctx.fillStyle = "#2c3050";
      ctx.fillRect(-wdt / 2, -wdt * 0.16, wdt, wdt * 0.32);
      ctx.fillStyle = "#fff3d6";
      for (let i = -2; i <= 2; i++) ctx.fillRect(i * wdt * 0.18 - 2, -1.5, Math.max(3, wdt * 0.07), 3);
      for (let i = 0; i <= 6; i++) {
        const lx = -wdt / 2 + (i / 6) * wdt;
        ctx.fillStyle = i % 2 ? "#ffd23e" : "#7ae0ff";
        ctx.beginPath(); ctx.arc(lx, -wdt * 0.16, Math.max(1.6, wdt * 0.022), 0, 6.283); ctx.fill();
        ctx.beginPath(); ctx.arc(lx, wdt * 0.16, Math.max(1.6, wdt * 0.022), 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawIslandsAndClouds() {
    for (const isl of islands) {
      const x = isl.x * W - game.plane.x * 46;
      const y = isl.y * H + Math.sin(game.t * 0.5 + isl.ph) * 7;
      const s = isl.s;
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      ctx.fillStyle = "rgba(43,40,96,.92)";
      ctx.beginPath();
      ctx.moveTo(-58, 0); ctx.quadraticCurveTo(0, -20, 58, 0);
      ctx.quadraticCurveTo(30, 34, 4, 58); ctx.quadraticCurveTo(-26, 32, -58, 0);
      ctx.fill();
      ctx.fillStyle = "rgba(88,160,110,.95)";
      ctx.beginPath(); ctx.ellipse(0, -4, 56, 13, 0, 0, 6.283); ctx.fill();
      // tiny lit lighthouse
      ctx.fillStyle = "#f4ead2"; ctx.fillRect(-4, -34, 8, 26);
      ctx.fillStyle = "#e4572e"; ctx.fillRect(-4, -27, 8, 5); ctx.fillRect(-4, -17, 8, 5);
      const lamp = 0.6 + 0.4 * Math.sin(game.t * 2.4 + isl.ph);
      ctx.fillStyle = `rgba(255,230,150,${lamp})`;
      ctx.beginPath(); ctx.arc(0, -38, 5, 0, 6.283); ctx.fill();
      ctx.restore();
    }
    for (const c of clouds) {
      const x = c.x * W - game.plane.x * 70;
      const y = c.y * H;
      const s = c.s;
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s * 0.55);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 90);
      g.addColorStop(0, "rgba(255,235,240,.34)");
      g.addColorStop(1, "rgba(255,200,220,0)");
      ctx.fillStyle = g;
      for (const [ox, oy, r] of [[-46, 8, 44], [0, -8, 58], [48, 8, 42], [8, 14, 50]]) {
        ctx.beginPath(); ctx.arc(ox, oy, r, 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawEntity(e) {
    const { sx, sy, s } = project(e.x, e.y, e.z);
    const fade = clamp(1 - e.z, 0.25, 1);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.globalAlpha = fade;
    if (e.kind === "ring") {
      const r = 128 * s * 0.62;
      const pulse = 1 + Math.sin(game.t * 4 + e.spin) * 0.03;
      ctx.scale(pulse, pulse);
      const glow = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.45);
      glow.addColorStop(0, "rgba(255,200,80,0)");
      glow.addColorStop(0.72, "rgba(255,190,70,.4)");
      glow.addColorStop(1, "rgba(255,170,60,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.45, 0, 6.283); ctx.fill();
      ctx.lineWidth = Math.max(3, r * 0.13);
      const ringGrad = ctx.createLinearGradient(-r, -r, r, r);
      ringGrad.addColorStop(0, "#fff3b0"); ringGrad.addColorStop(0.5, "#ffb52e"); ringGrad.addColorStop(1, "#ff8a3c");
      ctx.strokeStyle = ringGrad;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.stroke();
      ctx.lineWidth = Math.max(1.5, r * 0.045);
      ctx.strokeStyle = "rgba(255,246,216,.9)";
      ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, 6.283); ctx.stroke();
      // orbiting sparkles + chevron pointing to center
      for (let i = 0; i < 6; i++) {
        const a = e.spin + (i / 6) * 6.283;
        ctx.fillStyle = "#ffe97a";
        ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, Math.max(2, r * 0.05), 0, 6.283); ctx.fill();
      }
      if (e.z < 0.55) {
        ctx.fillStyle = "rgba(255,240,200,.95)";
        ctx.font = `800 ${Math.max(13, r * 0.3)}px "Trebuchet MS", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("◎", 0, r * 0.11);
      }
    } else if (e.kind === "star") {
      const r = 34 * s * 0.62 * (1 + Math.sin(game.t * 6 + e.spin) * 0.12);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.1);
      glow.addColorStop(0, "rgba(255,240,170,.9)");
      glow.addColorStop(1, "rgba(255,220,90,0)");
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, r * 2.1, 0, 6.283); ctx.fill();
      ctx.rotate(Math.sin(e.spin) * 0.35);
      ctx.fillStyle = "#ffd23e";
      ctx.strokeStyle = "#fff3b0"; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * 6.283;
        const rr = i % 2 ? r * 0.48 : r;
        const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else { // storm orb
      const r = 62 * s * 0.62;
      const wob = Math.sin(game.t * 5 + e.spin) * r * 0.05;
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.15, 0, 0, r * 1.25);
      g.addColorStop(0, "#6b74ad"); g.addColorStop(0.6, "#343b6e"); g.addColorStop(1, "rgba(24,28,64,.92)");
      ctx.fillStyle = g;
      for (const [ox, oy, rr] of [[-0.55, 0.18, 0.62], [0, -0.28, 0.78], [0.58, 0.16, 0.6], [0.05, 0.34, 0.72]]) {
        ctx.beginPath(); ctx.arc(ox * r, oy * r + wob, rr * r, 0, 6.283); ctx.fill();
      }
      // crackling lightning
      ctx.strokeStyle = "rgba(190,220,255,.95)";
      ctx.lineWidth = Math.max(2, r * 0.07);
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(r * 0.12, -r * 0.3);
      ctx.lineTo(-r * 0.14, r * 0.12);
      ctx.lineTo(r * 0.08, r * 0.12);
      ctx.lineTo(-r * 0.2, r * 0.62);
      ctx.stroke();
      if (e.z < 0.5) {
        ctx.fillStyle = "rgba(220,232,255,.95)";
        ctx.font = `800 ${Math.max(12, r * 0.34)}px "Trebuchet MS", sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("!", 0, -r * 0.95);
      }
    }
    ctx.restore();
  }

  function drawPlane() {
    const { sx, sy } = planeScreen();
    const bob = Math.sin(game.t * 2.6) * 5;
    ctx.save();
    ctx.translate(sx, sy + bob);
    ctx.rotate(game.plane.bank * 0.55);
    if (game.invuln > 0 && Math.floor(game.t * 14) % 2 === 0) ctx.globalAlpha = 0.45;

    // warm halo
    const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 150);
    halo.addColorStop(0, "rgba(255,220,160,.5)");
    halo.addColorStop(1, "rgba(255,200,120,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, 150, 0, 6.283); ctx.fill();

    // wings (chase view, slight dihedral, banked)
    const wingGrad = ctx.createLinearGradient(-150, 0, 150, 0);
    wingGrad.addColorStop(0, "#ff8a5c"); wingGrad.addColorStop(0.5, "#ffc95e"); wingGrad.addColorStop(1, "#ff8a5c");
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-152, 14); ctx.quadraticCurveTo(-150, -2, -128, -4);
    ctx.quadraticCurveTo(-64, -12, -16, -4);
    ctx.lineTo(16, -4); ctx.quadraticCurveTo(64, -12, 128, -4);
    ctx.quadraticCurveTo(150, -2, 152, 14);
    ctx.quadraticCurveTo(80, 24, 18, 18); ctx.lineTo(-18, 18);
    ctx.quadraticCurveTo(-80, 24, -152, 14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(146,64,20,.55)"; ctx.lineWidth = 2; ctx.stroke();
    // wingtip lights
    ctx.fillStyle = "#ff5a5a"; ctx.beginPath(); ctx.arc(-149, 12, 6, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#5aff8a"; ctx.beginPath(); ctx.arc(149, 12, 6, 0, 6.283); ctx.fill();

    // tail fin + stabilizers
    ctx.fillStyle = "#e4572e";
    ctx.beginPath();
    ctx.moveTo(-6, -8); ctx.quadraticCurveTo(0, -58, 8, -62);
    ctx.quadraticCurveTo(14, -30, 10, -4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffb52e";
    ctx.beginPath();
    ctx.moveTo(-56, 20); ctx.quadraticCurveTo(0, 6, 56, 20);
    ctx.quadraticCurveTo(0, 30, -56, 20); ctx.closePath(); ctx.fill();

    // fuselage
    const body = ctx.createLinearGradient(0, -34, 0, 42);
    body.addColorStop(0, "#fff6e0"); body.addColorStop(0.55, "#ffd9a0"); body.addColorStop(1, "#f0a35e");
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(0, 4, 27, 40, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "rgba(146,64,20,.5)"; ctx.stroke();
    // canopy with lit instruments glow
    const canopy = ctx.createRadialGradient(-6, -22, 3, 0, -14, 30);
    canopy.addColorStop(0, "#cfeeff"); canopy.addColorStop(0.6, "#5aa7d6"); canopy.addColorStop(1, "#2c5d8f");
    ctx.fillStyle = canopy;
    ctx.beginPath(); ctx.ellipse(0, -14, 17, 21, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.beginPath(); ctx.ellipse(-6, -24, 5, 8, -0.5, 0, 6.283); ctx.fill();
    // scarf streaming
    ctx.strokeStyle = "#ff5a7a"; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(10, -6);
    ctx.quadraticCurveTo(38 + Math.sin(game.t * 9) * 6, 8, 58 + Math.sin(game.t * 9 + 1) * 9, 26);
    ctx.stroke();
    // exhaust glow when boosting
    if (game.boost > 0.15) {
      const fl = ctx.createRadialGradient(0, 46, 2, 0, 58, 42 * game.boost + 12);
      fl.addColorStop(0, "rgba(255,240,190,.95)");
      fl.addColorStop(0.5, "rgba(255,160,60,.7)");
      fl.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = fl;
      ctx.beginPath(); ctx.ellipse(0, 56, 15, 34 * game.boost + 10, 0, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }

  function drawParticlesAndFloaters() {
    for (const p of game.particles) {
      const { sx, sy } = planeScreen();
      const px = sx + (p.x - game.plane.x) * 430;
      const py = H * 0.58 + p.y * 300;
      ctx.globalAlpha = clamp(1 - p.age / p.life, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(px, py, p.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    for (const f of game.floaters) {
      const px = W / 2 + f.x * 430;
      const py = H * 0.58 + f.y * 300 - f.age * 64;
      ctx.globalAlpha = clamp(1.4 - f.age, 0, 1);
      ctx.font = `900 ${f.size}px "Trebuchet MS", sans-serif`;
      ctx.lineWidth = 6; ctx.strokeStyle = "rgba(30,20,70,.75)";
      ctx.strokeText(f.text, px, py);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, px, py);
    }
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    if (game.state === "title") return;
    // top bar
    ctx.save();
    const bar = ctx.createLinearGradient(0, 0, 0, 86);
    bar.addColorStop(0, "rgba(12,14,52,.78)");
    bar.addColorStop(1, "rgba(12,14,52,0)");
    ctx.fillStyle = bar;
    ctx.fillRect(0, 0, W, 86);

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffd68c";
    ctx.font = '800 15px "Trebuchet MS", sans-serif';
    ctx.fillText("SCORE", 28, 30);
    ctx.fillStyle = "#ffffff";
    ctx.font = '900 38px "Trebuchet MS", sans-serif';
    ctx.fillText(String(game.score), 26, 66);
    if (game.combo > 1) {
      ctx.fillStyle = "#ffe97a";
      ctx.font = '900 24px "Trebuchet MS", sans-serif';
      ctx.fillText(`COMBO ×${game.combo}`, 190, 64);
    }

    // rings progress center
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd68c";
    ctx.font = '800 15px "Trebuchet MS", sans-serif';
    ctx.fillText(`◎ RINGS  ${game.rings} / ${RINGS_TO_WIN}`, W / 2, 30);
    for (let i = 0; i < RINGS_TO_WIN; i++) {
      const x = W / 2 - (RINGS_TO_WIN - 1) * 17 + i * 34;
      ctx.beginPath(); ctx.arc(x, 54, 11, 0, 6.283);
      if (i < game.rings) { ctx.fillStyle = "#ffb52e"; ctx.fill(); ctx.strokeStyle = "#fff3b0"; }
      else { ctx.strokeStyle = "rgba(255,214,140,.55)"; }
      ctx.lineWidth = 3; ctx.stroke();
    }

    // hearts + timer right
    ctx.textAlign = "right";
    ctx.font = '30px "Trebuchet MS", sans-serif';
    let hearts = "";
    for (let i = 0; i < 3; i++) hearts += i < game.hearts ? "❤" : "🖤";
    ctx.fillText(hearts, W - 26, 40);
    const secs = Math.ceil(game.timeLeft);
    ctx.fillStyle = secs <= 10 ? "#ff8a8a" : "#ffffff";
    ctx.font = '900 30px "Trebuchet MS", sans-serif';
    ctx.fillText(`⏱ ${secs}s`, W - 26, 72);

    // flight instruments: altitude / speed / heading
    const alt = Math.round(820 + (0.82 - game.plane.y) * 640);
    const spd = Math.round(96 + game.boost * 64 + game.rings * 2);
    const hdg = Math.round((268 + game.plane.x * 38 + 360) % 360);
    ctx.textAlign = "left";
    const gauges = [[`ALT`, `${alt} m`], [`SPD`, `${spd} kt`], [`HDG`, `${String(hdg).padStart(3, "0")}°`]];
    gauges.forEach(([label, value], i) => {
      const x = 26, y = H - 158 + i * 44;
      ctx.fillStyle = "rgba(12,16,56,.62)";
      ctx.strokeStyle = "rgba(140,220,255,.5)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(x, y - 28, 138, 38, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#8cdcff";
      ctx.font = '800 13px "Trebuchet MS", sans-serif';
      ctx.fillText(label, x + 12, y - 3);
      ctx.fillStyle = "#eaffff";
      ctx.font = '900 21px "Trebuchet MS", sans-serif';
      ctx.fillText(value, x + 52, y - 2);
    });
    // artificial horizon mini gauge
    const hx = W - 92, hy = H - 104;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, 44, 0, 6.283); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(-game.plane.bank * 0.6);
    ctx.fillStyle = "#3a6fd8"; ctx.fillRect(-60, -60 + game.plane.y * 18, 120, 60);
    ctx.fillStyle = "#8a5a33"; ctx.fillRect(-60, game.plane.y * 18, 120, 60);
    ctx.restore();
    ctx.strokeStyle = "rgba(255,214,140,.85)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hx, hy, 44, 0, 6.283); ctx.stroke();
    ctx.strokeStyle = "#ffe97a"; ctx.lineWidth = 4; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hx - 26, hy); ctx.lineTo(hx - 8, hy); ctx.lineTo(hx, hy + 6); ctx.lineTo(hx + 8, hy); ctx.lineTo(hx + 26, hy);
    ctx.stroke();
    ctx.fillStyle = "#ffd68c";
    ctx.font = '800 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("HORIZON", hx, hy + 62);
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (game.shake > 0) ctx.translate((rnd() - 0.5) * 22 * game.shake, (rnd() - 0.5) * 16 * game.shake);
    drawSky();
    drawTerrain();
    drawIslandsAndClouds();
    const sorted = [...game.entities].sort((a, b) => b.z - a.z);
    for (const e of sorted) drawEntity(e);
    drawPlane();
    drawParticlesAndFloaters();
    ctx.restore();
    if (game.flash > 0) {
      ctx.fillStyle = `rgba(120,150,255,${game.flash * 0.32})`;
      ctx.fillRect(0, 0, W, H);
    }
    // vignette
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, "rgba(8,8,40,0)");
    v.addColorStop(1, "rgba(8,8,40,.34)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    drawHUD();
  }

  // ---------- input ----------
  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
    ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
    Space: "boost", ShiftLeft: "boost", ShiftRight: "boost",
  };
  addEventListener("keydown", (ev) => {
    if (KEYMAP[ev.code]) { game.keys[KEYMAP[ev.code]] = true; ev.preventDefault(); }
    if (ev.code === "Enter" && game.state !== "playing") start();
    if (ev.code === "KeyR" && game.state !== "title") start();
    if (ev.code === "KeyM") SkySound.toggleMute();
    if (ev.code === "KeyP" && game.state === "playing") {
      game.paused = !game.paused;
      pauseBanner.classList.toggle("hidden", !game.paused);
    }
  });
  addEventListener("keyup", (ev) => { if (KEYMAP[ev.code]) game.keys[KEYMAP[ev.code]] = false; });

  function pointerToLane(ev) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / rect.height - 0.58) / 0.375;
    game.target = { x: clamp(nx * 1.35, -0.92, 0.92), y: clamp(ny, -0.82, 0.82) };
  }
  canvas.addEventListener("pointermove", pointerToLane);
  canvas.addEventListener("pointerdown", (ev) => { pointerToLane(ev); SkySound.unlock(); });

  document.getElementById("start-btn").addEventListener("click", start);
  document.getElementById("again-btn").addEventListener("click", start);

  // ---------- deterministic screenshot scenes (?shot=play|win|lose) ----------
  const shot = params.get("shot");
  if (shot === "title") {
    game.t = 7.3; game.distance = 3.42;
    game.plane.x = -0.68; game.plane.y = 0.24; game.plane.bank = 0.3;
    game.entities = [
      { kind: "ring", x: 0.62, y: -0.42, z: 0.55, spin: 1.2 },
      { kind: "star", x: 0.78, y: 0.1, z: 0.7, spin: 2.1 },
      { kind: "storm", x: -0.85, y: -0.55, z: 0.8, spin: 0.4 },
    ];
  }
  if (shot === "play" || shot === "win" || shot === "lose") {
    start();
    game.t = 7.3; game.distance = 3.42;
    game.score = 2475; game.rings = 7; game.stars = 9; game.combo = 5; game.bestCombo = 5;
    game.hearts = shot === "lose" ? 0 : 2;
    game.timeLeft = 47;
    game.plane.x = 0.12; game.plane.y = -0.05; game.plane.bank = 0.42; game.boost = 0.7;
    game.entities = [
      { kind: "ring", x: 0.14, y: -0.08, z: 0.34, spin: 1.2 },
      { kind: "ring", x: -0.55, y: -0.28, z: 0.6, spin: 3.4 },
      { kind: "ring", x: 0.58, y: -0.38, z: 0.82, spin: 5.1 },
      { kind: "star", x: -0.3, y: -0.34, z: 0.5, spin: 0.7 },
      { kind: "star", x: -0.16, y: -0.42, z: 0.56, spin: 2.1 },
      { kind: "star", x: 0.48, y: 0.34, z: 0.62, spin: 4.0 },
      { kind: "storm", x: -0.74, y: 0.3, z: 0.44, spin: 1.9 },
      { kind: "storm", x: 0.74, y: 0.28, z: 0.66, spin: 0.4 },
    ];
    game.floaters = [];
    burst(0.12, -0.08, "#ffc95e", 42);
    burst(-0.3, -0.34, "#ffe97a", 18);
    for (const p of game.particles) p.age = p.life * (0.25 + rnd() * 0.4);
    addFloater(0.12, -0.3, "PERFECT +350  ×5", "#fff3b0", 42);
    addFloater(-0.3, -0.5, "★ +50", "#ffe97a", 28);
    if (shot === "win") { game.rings = 12; game.hearts = 3; game.combo = 8; game.bestCombo = 8; game.score = 4825; finish(true); }
    if (shot === "lose") { game.rings = 7; finish(false, "The storm got you…"); }
  }

  window.__ringlight = { game, start, finish };

  let last = performance.now();
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    update(shot ? 0 : dt); // ?shot=… freezes a composed scene for screenshots
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
