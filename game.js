/* Orbit Bastion — Pure HTML5 Canvas Tactical Radial Merge Defense
 * Built with unified window.__GAME_BRIDGE + Playgama telemetry events (level_started, level_completed, level_failed)
 */
(function () {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const audio = new window.BastionAudio();

  const hudWave = document.getElementById("hudWave");
  const hudHp = document.getElementById("hudHp");
  const hudEnergy = document.getElementById("hudEnergy");
  const hudScore = document.getElementById("hudScore");
  const hudBest = document.getElementById("hudBest");
  const btnSpeed = document.getElementById("btnSpeed");
  const btnMute = document.getElementById("btnMute");
  const btnPause = document.getElementById("btnPause");
  const btnPlay = document.getElementById("btnPlay");
  const btnResume = document.getElementById("btnResume");
  const btnRestart = document.getElementById("btnRestart");
  const btnSpawn = document.getElementById("btnSpawn");
  const btnPulse = document.getElementById("btnPulse");
  const spawnCostLbl = document.getElementById("spawnCostLbl");
  const actionHint = document.getElementById("actionHint");
  const toastBanner = document.getElementById("toastBanner");
  const startOverlay = document.getElementById("startOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const overWave = document.getElementById("overWave");
  const overScore = document.getElementById("overScore");
  const overTier = document.getElementById("overTier");
  const overBest = document.getElementById("overBest");

  const PAD_COUNT = 8;
  const TIER_SPEC = [
    null,
    { name: "PULSE", color: "#38bdf8", dmg: 14, rate: 0.72, range: 215, splash: 0 },
    { name: "TWIN", color: "#34d399", dmg: 28, rate: 0.56, range: 245, splash: 0 },
    { name: "FROST", color: "#a78bfa", dmg: 52, rate: 0.48, range: 270, splash: 26, slow: 0.55 },
    { name: "RAIL", color: "#f59e0b", dmg: 110, rate: 0.42, range: 315, splash: 38 },
    { name: "NOVA", color: "#fb7185", dmg: 230, rate: 0.34, range: 360, splash: 58 }
  ];

  const STORAGE_KEY = "orbit_bastion_best_v1";
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || "0") || 0;

  const eventListeners = [];
  function emitGameEvent(type, payload) {
    for (const cb of eventListeners) {
      try { cb(type, payload || {}); } catch (e) {}
    }
  }

  let width = 960;
  let height = 640;
  let cx = 480;
  let cy = 320;
  let padOrbitR = 112;
  let arenaR = 290;

  const state = {
    mode: "start", // start | playing | paused | gameover
    wave: 1,
    hp: 10,
    maxHp: 10,
    energy: 100,
    score: 0,
    maxTier: 1,
    speedMult: 1,
    turretsBuilt: 0,
    selectedPad: -1,
    pads: new Array(PAD_COUNT).fill(null), // { tier, cd, angle, recoil }
    enemies: [],
    bullets: [],
    particles: [],
    floatTexts: [],
    rings: [],
    waveRemainingToSpawn: 0,
    spawnTimer: 0,
    waveClearDelay: 0,
    coreFlash: 0,
    pulseFlash: 0,
    time: 0
  };

  let toastTimer = null;
  function showToast(msg) {
    toastBanner.textContent = msg;
    toastBanner.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBanner.classList.add("hidden"), 1900);
  }

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(320, Math.floor(rect.width));
    height = Math.max(320, Math.floor(rect.height));
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = width / 2;
    cy = height / 2;
    const minDim = Math.min(width, height);
    padOrbitR = Math.max(66, Math.min(122, minDim * 0.21));
    arenaR = Math.max(150, minDim * 0.48);
    syncHud();
  }

  function getPadPos(idx) {
    const ang = (idx / PAD_COUNT) * Math.PI * 2 - Math.PI / 2;
    return {
      x: cx + Math.cos(ang) * padOrbitR,
      y: cy + Math.sin(ang) * padOrbitR,
      ang
    };
  }

  function getBuildCost() {
    const occupied = state.pads.filter(Boolean).length;
    return 30 + occupied * 5;
  }

  function syncHud() {
    hudWave.textContent = String(state.wave);
    hudHp.textContent = String(state.hp);
    hudEnergy.textContent = String(Math.floor(state.energy));
    hudScore.textContent = String(state.score);
    hudBest.textContent = String(bestScore);
    const compactHud = window.innerWidth <= 560;
    btnSpeed.textContent = state.speedMult === 2 ? "2×" : "1×";
    btnMute.textContent = compactHud ? (audio.muted ? "MUTE" : "SFX") : (audio.muted ? "SFX OFF" : "SFX ON");
    btnPause.textContent = compactHud ? (state.mode === "paused" ? "▶" : "❚❚") : (state.mode === "paused" ? "RESUME" : "PAUSE");

    const cost = getBuildCost();
    const hasEmpty = state.pads.some((p) => !p);
    spawnCostLbl.textContent = hasEmpty ? `${cost} ENERGY` : "PADS FULL · MERGE";
    btnSpawn.disabled = state.mode !== "playing" || !hasEmpty || state.energy < cost;
    btnPulse.disabled = state.mode !== "playing" || state.energy < 80;

    if (state.selectedPad >= 0 && state.pads[state.selectedPad]) {
      const t = state.pads[state.selectedPad].tier;
      actionHint.textContent = `Selected Tier ${t} · Tap another Tier ${t} turret to MERGE into Tier ${Math.min(5, t + 1)}`;
    } else if (!hasEmpty) {
      actionHint.textContent = "All 8 pads full · Tap two matching-tier turrets to merge & free a pad";
    } else {
      actionHint.textContent = "Tap empty pad to build · Tap matching turrets to merge";
    }
  }

  function setOverlays() {
    startOverlay.classList.toggle("hidden", state.mode !== "start");
    pauseOverlay.classList.toggle("hidden", state.mode !== "paused");
    gameOverOverlay.classList.toggle("hidden", state.mode !== "gameover");
  }

  function startWave(w) {
    state.wave = w;
    const isBoss = w % 5 === 0;
    state.waveRemainingToSpawn = isBoss ? 6 + Math.floor(w * 0.7) : 7 + w * 2;
    state.spawnTimer = 0.55;
    state.waveClearDelay = 0;
    emitGameEvent("level_started", { level: w, isBoss });
    showToast(isBoss ? `WAVE ${w} · BOSS INCOMING!` : `WAVE ${w} STARTED`);
    syncHud();
  }

  function resetAndStart() {
    state.mode = "playing";
    state.wave = 1;
    state.hp = 10;
    state.maxHp = 10;
    state.energy = 100;
    state.score = 0;
    state.maxTier = 1;
    state.turretsBuilt = 0;
    state.selectedPad = -1;
    state.pads = new Array(PAD_COUNT).fill(null);
    state.enemies = [];
    state.bullets = [];
    state.particles = [];
    state.floatTexts = [];
    state.rings = [];
    state.coreFlash = 0;
    state.pulseFlash = 0;

    // Start player with 2 free starter Tier-1 turrets on opposite pads for instant action
    state.pads[0] = { tier: 1, cd: 0, angle: -Math.PI / 2, recoil: 0 };
    state.pads[4] = { tier: 1, cd: 0, angle: Math.PI / 2, recoil: 0 };

    setOverlays();
    startWave(1);
    syncHud();
  }

  function spawnTurretAt(idx) {
    if (state.mode !== "playing") return false;
    if (idx < 0 || idx >= PAD_COUNT || state.pads[idx]) return false;
    const cost = getBuildCost();
    if (state.energy < cost) {
      showToast(`NEED ${cost} ENERGY`);
      return false;
    }
    state.energy -= cost;
    const pos = getPadPos(idx);
    state.pads[idx] = { tier: 1, cd: 0.1, angle: pos.ang, recoil: 0 };
    state.turretsBuilt++;
    audio.build();
    addBurst(pos.x, pos.y, TIER_SPEC[1].color, 10);
    state.rings.push({ x: pos.x, y: pos.y, r: 10, maxR: 38, color: TIER_SPEC[1].color, life: 1 });
    syncHud();
    return true;
  }

  function spawnTurretAuto() {
    const emptyIdx = state.pads.findIndex((p) => !p);
    if (emptyIdx === -1) {
      showToast("PADS FULL — MERGE MATCHING TURRETS");
      return false;
    }
    return spawnTurretAt(emptyIdx);
  }

  function triggerNovaPulse() {
    if (state.mode !== "playing" || state.energy < 80) return false;
    state.energy -= 80;
    state.pulseFlash = 1;
    audio.pulse();
    state.rings.push({ x: cx, y: cy, r: 24, maxR: arenaR * 0.95, color: "#f59e0b", life: 1 });
    const pulseDmg = 55 + state.wave * 18;
    for (const e of state.enemies) {
      e.hp -= pulseDmg;
      e.slowTimer = Math.max(e.slowTimer, 2.2);
      addBurst(e.x, e.y, "#fbbf24", 6);
    }
    showToast("NOVA PULSE FIRED!");
    syncHud();
    return true;
  }

  function addBurst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 130;
      state.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 2 + Math.random() * 2.6,
        color,
        life: 0.45 + Math.random() * 0.35
      });
    }
  }

  function addFloatText(x, y, text, color) {
    state.floatTexts.push({ x, y, text, color, life: 0.9 });
  }

  function spawnEnemy() {
    const w = state.wave;
    const isBoss = w % 5 === 0 && state.waveRemainingToSpawn === 1;
    const isFast = !isBoss && w >= 2 && Math.random() < 0.28;
    const isTank = !isBoss && !isFast && w >= 3 && Math.random() < 0.24;

    const ang = Math.random() * Math.PI * 2;
    const spawnDist = Math.hypot(width / 2, height / 2) + 26;
    const baseHp = 26 + w * 15 + Math.pow(w, 1.32) * 4;
    const hp = isBoss ? baseHp * 5.2 : isTank ? baseHp * 2.1 : isFast ? baseHp * 0.7 : baseHp;
    const speed = isBoss ? 27 : isFast ? 66 + Math.min(28, w * 1.6) : isTank ? 34 : 44 + Math.min(24, w * 1.2);
    const radius = isBoss ? 22 : isTank ? 14 : isFast ? 9 : 11;
    const reward = isBoss ? 75 + w * 4 : isTank ? 18 : 11 + Math.floor(w * 0.5);
    const color = isBoss ? "#f43f5e" : isFast ? "#facc15" : isTank ? "#fb923c" : "#e879f9";

    state.enemies.push({
      x: cx + Math.cos(ang) * spawnDist,
      y: cy + Math.sin(ang) * spawnDist,
      hp,
      maxHp: hp,
      speed,
      radius,
      reward,
      color,
      isBoss,
      slowTimer: 0,
      hitFlash: 0
    });
  }

  function handleCanvasTap(clientX, clientY) {
    if (state.mode !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // Check pads
    let hitPad = -1;
    for (let i = 0; i < PAD_COUNT; i++) {
      const p = getPadPos(i);
      if (Math.hypot(x - p.x, y - p.y) <= 30) {
        hitPad = i;
        break;
      }
    }

    if (hitPad === -1) {
      state.selectedPad = -1;
      syncHud();
      return;
    }

    const clickedTurret = state.pads[hitPad];
    if (!clickedTurret) {
      state.selectedPad = -1;
      spawnTurretAt(hitPad);
      return;
    }

    if (state.selectedPad === -1) {
      state.selectedPad = hitPad;
      syncHud();
      return;
    }

    if (state.selectedPad === hitPad) {
      state.selectedPad = -1;
      syncHud();
      return;
    }

    const srcTurret = state.pads[state.selectedPad];
    if (srcTurret && srcTurret.tier === clickedTurret.tier && clickedTurret.tier < 5) {
      const nextTier = clickedTurret.tier + 1;
      state.pads[state.selectedPad] = null;
      state.pads[hitPad] = { tier: nextTier, cd: 0, angle: clickedTurret.angle, recoil: 0 };
      state.selectedPad = -1;
      state.maxTier = Math.max(state.maxTier, nextTier);
      state.score += nextTier * 40;
      const pos = getPadPos(hitPad);
      audio.merge(nextTier);
      addBurst(pos.x, pos.y, TIER_SPEC[nextTier].color, 18);
      state.rings.push({ x: pos.x, y: pos.y, r: 10, maxR: 56, color: TIER_SPEC[nextTier].color, life: 1 });
      addFloatText(pos.x, pos.y - 20, `MERGED T${nextTier} ${TIER_SPEC[nextTier].name}!`, TIER_SPEC[nextTier].color);
      syncHud();
    } else {
      state.selectedPad = hitPad;
      syncHud();
    }
  }

  function triggerGameOver() {
    state.mode = "gameover";
    if (state.score > bestScore) {
      bestScore = state.score;
      try { localStorage.setItem(STORAGE_KEY, String(bestScore)); } catch (e) {}
    }
    overWave.textContent = String(state.wave);
    overScore.textContent = String(state.score);
    overTier.textContent = `T${state.maxTier}`;
    overBest.textContent = String(bestScore);
    audio.gameOver();
    setOverlays();
    syncHud();
    emitGameEvent("level_failed", { level: state.wave, score: state.score });
    emitGameEvent("round_end", { level: state.wave, score: state.score });
  }

  function update(rawDt) {
    if (state.mode !== "playing") return;
    const dt = Math.min(0.05, rawDt) * state.speedMult;
    state.time += dt;
    state.coreFlash = Math.max(0, state.coreFlash - dt * 3);
    state.pulseFlash = Math.max(0, state.pulseFlash - dt * 2.5);

    // Passive energy trickle
    state.energy += dt * 3.5;

    // Spawn wave enemies
    if (state.waveRemainingToSpawn > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnEnemy();
        state.waveRemainingToSpawn--;
        state.spawnTimer = Math.max(0.32, 1.15 - state.wave * 0.045);
      }
    } else if (state.enemies.length === 0) {
      if (state.waveClearDelay === 0) {
        const bonus = 25 + state.wave * 5;
        state.energy += bonus;
        state.score += state.wave * 100;
        if (state.score > bestScore) {
          bestScore = state.score;
          try { localStorage.setItem(STORAGE_KEY, String(bestScore)); } catch (e) {}
        }
        audio.waveClear();
        addFloatText(cx, cy - 42, `WAVE ${state.wave} CLEARED +${bonus}E`, "#34d399");
        emitGameEvent("level_completed", { level: state.wave, score: state.score });
        state.waveClearDelay = 1.8;
      } else {
        state.waveClearDelay -= dt;
        if (state.waveClearDelay <= 0) {
          startWave(state.wave + 1);
        }
      }
    }

    // Turrets aim & fire
    for (let i = 0; i < PAD_COUNT; i++) {
      const t = state.pads[i];
      if (!t) continue;
      t.cd = Math.max(0, t.cd - dt);
      t.recoil = Math.max(0, t.recoil - dt * 5);
      const spec = TIER_SPEC[t.tier];
      const pos = getPadPos(i);

      // Target enemy closest to core within range
      let bestTarget = null;
      let bestDistCore = Infinity;
      for (const e of state.enemies) {
        const dPad = Math.hypot(e.x - pos.x, e.y - pos.y);
        if (dPad <= spec.range) {
          const dCore = Math.hypot(e.x - cx, e.y - cy);
          if (dCore < bestDistCore) {
            bestDistCore = dCore;
            bestTarget = e;
          }
        }
      }

      if (bestTarget) {
        t.angle = Math.atan2(bestTarget.y - pos.y, bestTarget.x - pos.x);
        if (t.cd <= 0) {
          t.cd = spec.rate;
          t.recoil = 1;
          audio.shoot(t.tier);
          state.bullets.push({
            x: pos.x + Math.cos(t.angle) * 16,
            y: pos.y + Math.sin(t.angle) * 16,
            vx: Math.cos(t.angle) * 480,
            vy: Math.sin(t.angle) * 480,
            dmg: spec.dmg,
            color: spec.color,
            splash: spec.splash || 0,
            slow: spec.slow || 0,
            life: 1.1
          });
        }
      }
    }

    // Update bullets
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let hit = false;
      for (const e of state.enemies) {
        if (Math.hypot(e.x - b.x, e.y - b.y) <= e.radius + 7) {
          hit = true;
          if (b.splash > 0) {
            for (const o of state.enemies) {
              if (Math.hypot(o.x - b.x, o.y - b.y) <= b.splash + o.radius) {
                o.hp -= b.dmg * (o === e ? 1 : 0.6);
                o.hitFlash = 0.12;
                if (b.slow) o.slowTimer = Math.max(o.slowTimer, 1.5);
              }
            }
            state.rings.push({ x: b.x, y: b.y, r: 4, maxR: b.splash, color: b.color, life: 0.7 });
          } else {
            e.hp -= b.dmg;
            e.hitFlash = 0.12;
            if (b.slow) e.slowTimer = Math.max(e.slowTimer, 1.5);
          }
          addBurst(b.x, b.y, b.color, 4);
          break;
        }
      }
      if (hit || b.life <= 0) state.bullets.splice(i, 1);
    }

    // Update enemies
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (e.hp <= 0) {
        state.energy += e.reward;
        state.score += e.isBoss ? 350 : 25 + state.wave * 5;
        if (state.score > bestScore) {
          bestScore = state.score;
          try { localStorage.setItem(STORAGE_KEY, String(bestScore)); } catch (err) {}
        }
        addBurst(e.x, e.y, e.color, e.isBoss ? 24 : 10);
        addFloatText(e.x, e.y - 10, `+${e.reward}E`, "#fbbf24");
        state.enemies.splice(i, 1);
        continue;
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      const dx = cx - e.x;
      const dy = cy - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const spd = e.speed * (e.slowTimer > 0 ? 0.52 : 1);
      e.x += (dx / dist) * spd * dt;
      e.y += (dy / dist) * spd * dt;

      if (dist <= 34 + e.radius) {
        const dmgCore = e.isBoss ? 3 : 1;
        state.hp = Math.max(0, state.hp - dmgCore);
        state.coreFlash = 1;
        audio.hitCore();
        addBurst(e.x, e.y, "#f43f5e", 14);
        state.enemies.splice(i, 1);
        if (state.hp <= 0) {
          triggerGameOver();
          return;
        }
      }
    }

    // Particles, rings, float texts
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.rings.length - 1; i >= 0; i--) {
      const r = state.rings[i];
      r.r += (r.maxR - r.r) * Math.min(1, dt * 8);
      r.life -= dt * 2.2;
      if (r.life <= 0) state.rings.splice(i, 1);
    }
    for (let i = state.floatTexts.length - 1; i >= 0; i--) {
      const f = state.floatTexts[i];
      f.y -= 28 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floatTexts.splice(i, 1);
    }

    syncHud();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    // Subtle radar grid rings
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.09)";
    ctx.lineWidth = 1;
    [padOrbitR, arenaR * 0.68, arenaR].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    for (let i = 0; i < PAD_COUNT; i++) {
      const ang = (i / PAD_COUNT) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 34, cy + Math.sin(ang) * 34);
      ctx.lineTo(cx + Math.cos(ang) * arenaR, cy + Math.sin(ang) * arenaR);
      ctx.stroke();
    }
    ctx.restore();

    // Pulse rings
    for (const r of state.rings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.life * 0.75);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Selected turret range preview
    if (state.selectedPad >= 0 && state.pads[state.selectedPad]) {
      const pos = getPadPos(state.selectedPad);
      const spec = TIER_SPEC[state.pads[state.selectedPad].tier];
      ctx.save();
      ctx.strokeStyle = spec.color;
      ctx.globalAlpha = 0.25;
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, spec.range, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Central energy core
    ctx.save();
    const coreColor = state.coreFlash > 0.1 ? "#f43f5e" : "#38bdf8";
    const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 44);
    glow.addColorStop(0, coreColor);
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Core HP arc
    const hpRatio = Math.max(0, state.hp / state.maxHp);
    ctx.strokeStyle = hpRatio > 0.4 ? "#34d399" : "#f43f5e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpRatio);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 13px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(state.hp), cx, cy + 1);
    ctx.restore();

    // 8 Orbital Turret Pads
    const selTier = state.selectedPad >= 0 && state.pads[state.selectedPad] ? state.pads[state.selectedPad].tier : -1;
    for (let i = 0; i < PAD_COUNT; i++) {
      const pos = getPadPos(i);
      const t = state.pads[i];
      const isSel = i === state.selectedPad;
      const isMergeMatch = !isSel && t && selTier > 0 && t.tier === selTier && t.tier < 5;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.fillStyle = t ? "rgba(15, 23, 42, 0.92)" : "rgba(30, 41, 59, 0.45)";
      ctx.strokeStyle = isSel ? "#ffffff" : isMergeMatch ? "#fbbf24" : t ? TIER_SPEC[t.tier].color : "rgba(148, 163, 184, 0.32)";
      ctx.lineWidth = isSel || isMergeMatch ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!t) {
        ctx.fillStyle = "rgba(148, 163, 184, 0.45)";
        ctx.font = "700 16px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("+", 0, 1);
      } else {
        const spec = TIER_SPEC[t.tier];
        // Turret barrel
        ctx.save();
        ctx.rotate(t.angle);
        ctx.fillStyle = spec.color;
        const kick = t.recoil * 3;
        ctx.fillRect(4 - kick, -3.5, 16, 7);
        ctx.restore();

        // Turret body
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#04101c";
        ctx.font = "900 11px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`T${t.tier}`, 0, 0.5);
      }
      ctx.restore();
    }

    // Enemies
    for (const e of state.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = e.hitFlash > 0 ? "#ffffff" : e.slowTimer > 0 ? "#a78bfa" : e.color;
      ctx.beginPath();
      if (e.isBoss) {
        for (let s = 0; s < 6; s++) {
          const a = (s / 6) * Math.PI * 2 + state.time * 0.9;
          const rx = Math.cos(a) * e.radius;
          const ry = Math.sin(a) * e.radius;
          if (s === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
      } else {
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
      }
      ctx.fill();

      // HP bar above enemy
      const bw = e.radius * 2.2;
      const ratio = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
      ctx.fillRect(-bw / 2, -e.radius - 9, bw, 4);
      ctx.fillStyle = e.isBoss ? "#f43f5e" : "#34d399";
      ctx.fillRect(-bw / 2, -e.radius - 9, bw * ratio, 4);
      ctx.restore();
    }

    // Bullets
    for (const b of state.bullets) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Particles
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating combat / merge text
    for (const f of state.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = "800 12px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  let lastTs = performance.now();
  function loop(ts) {
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function pauseGame() {
    if (state.mode === "playing") {
      state.mode = "paused";
      setOverlays();
      syncHud();
    }
  }

  function resumeGame() {
    if (state.mode === "paused") {
      state.mode = "playing";
      setOverlays();
      syncHud();
    }
  }

  canvas.addEventListener("pointerdown", (e) => {
    handleCanvasTap(e.clientX, e.clientY);
  });
  btnPlay.addEventListener("click", resetAndStart);
  btnRestart.addEventListener("click", resetAndStart);
  btnResume.addEventListener("click", resumeGame);
  btnSpawn.addEventListener("click", spawnTurretAuto);
  btnPulse.addEventListener("click", triggerNovaPulse);
  btnSpeed.addEventListener("click", () => {
    state.speedMult = state.speedMult === 1 ? 2 : 1;
    syncHud();
  });
  btnMute.addEventListener("click", () => {
    audio.setMuted(!audio.muted);
    syncHud();
  });
  btnPause.addEventListener("click", () => {
    if (state.mode === "playing") pauseGame();
    else if (state.mode === "paused") resumeGame();
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyP" || e.code === "Escape") {
      if (state.mode === "playing") pauseGame();
      else if (state.mode === "paused") resumeGame();
    } else if (e.code === "KeyM") {
      audio.setMuted(!audio.muted);
      syncHud();
    } else if (e.code === "KeyB") {
      spawnTurretAuto();
    } else if (e.code === "Space" && state.mode === "start") {
      e.preventDefault();
      resetAndStart();
    }
  });

  window.addEventListener("resize", resize);
  resize();
  syncHud();
  setOverlays();
  requestAnimationFrame(loop);

  // Unified multi-portal SDK bridge (Playgama 2.5.3 / GameMonetize / Y8 / GamePix)
  window.__GAME_BRIDGE = {
    getState: () => ({
      mode: state.mode,
      wave: state.wave,
      hp: state.hp,
      energy: Math.floor(state.energy),
      score: state.score,
      maxTier: state.maxTier,
      turretCount: state.pads.filter(Boolean).length,
      enemyCount: state.enemies.length,
      muted: audio.muted
    }),
    pause: pauseGame,
    resume: resumeGame,
    setMuted: (v) => { audio.setMuted(!!v); syncHud(); },
    start: resetAndStart,
    spawnTurret: spawnTurretAuto,
    triggerPulse: triggerNovaPulse,
    mergeMatching: () => {
      for (let i = 0; i < PAD_COUNT; i++) {
        for (let j = i + 1; j < PAD_COUNT; j++) {
          if (state.pads[i] && state.pads[j] && state.pads[i].tier === state.pads[j].tier && state.pads[i].tier < 5) {
            state.selectedPad = i;
            const pos = getPadPos(j);
            const rect = canvas.getBoundingClientRect();
            handleCanvasTap(rect.left + pos.x, rect.top + pos.y);
            return true;
          }
        }
      }
      return false;
    },
    grantRewardBoost: () => {
      state.energy += 150;
      state.hp = Math.min(state.maxHp, state.hp + 3);
      if (state.mode === "gameover") {
        state.mode = "playing";
        state.enemies = [];
        setOverlays();
      }
      showToast("REWARDED BOOST: +150 ENERGY & +3 CORE HP!");
      syncHud();
    },
    onEvent: (cb) => { if (typeof cb === "function") eventListeners.push(cb); }
  };
})();
