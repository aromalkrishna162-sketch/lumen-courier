(() => {
  'use strict';

  const canvas = document.querySelector('#gameCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const stage = document.querySelector('#stage');
  const screens = [...document.querySelectorAll('.screen')];
  const sectorNames = ['GLASS RAIN', 'DRIFT CATHEDRAL', 'THE QUIET CORE'];
  const sectorSubtitles = ['THE QUIET ARCHIVE', 'THE DRIFTING WING', 'THE LAST BEACON'];
  const SETTINGS_KEY = 'lumenCourier.settings.v1';
  const BEST_KEY = 'lumenCourier.best.v1';
  const defaults = { music: 30, effects: 65, difficulty: 'standard', muted: false };
  let settings = { ...defaults };
  let state = 'home';
  let settingsReturn = 'home';
  let w = 960;
  let h = 600;
  let lastTime = 0;
  let uiClock = 0;
  let stars = [];
  let particles = [];
  let hazards = [];
  let shards = [];
  let keys = new Set();
  let heldTouch = new Set();
  let pointerTouches = new Map();
  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { best = 0; }
  let audioContext = null;
  let masterGain = null;
  let effectsGain = null;
  let musicGain = null;
  let musicTimer = null;
  let musicStep = 0;
  let toastTimer = null;
  let bannerTimer = null;
  let screenShake = 0;
  let run = null;

  const $ = (id) => document.getElementById(id);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const random = (min, max) => min + Math.random() * (max - min);
  const formatScore = (value) => String(Math.max(0, Math.floor(value))).padStart(5, '0');

  function readSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      settings = { ...defaults, ...saved };
      if (!['calm', 'standard', 'storm'].includes(settings.difficulty)) settings.difficulty = 'standard';
      settings.music = clamp(Number(settings.music) || 0, 0, 100);
      settings.effects = clamp(Number(settings.effects) || 0, 0, 100);
      settings.muted = Boolean(settings.muted);
    } catch { settings = { ...defaults }; }
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* Settings still work for this visit. */ }
    syncSettingsUI();
    updateAudioLevels();
  }

  function syncSettingsUI() {
    $('musicVolume').value = settings.music;
    $('effectsVolume').value = settings.effects;
    $('musicOutput').value = `${settings.music}%`;
    $('effectsOutput').value = `${settings.effects}%`;
    document.querySelectorAll('[data-difficulty]').forEach((button) => {
      button.classList.toggle('selected', button.dataset.difficulty === settings.difficulty);
      button.setAttribute('aria-pressed', String(button.dataset.difficulty === settings.difficulty));
    });
    const soundButton = $('soundToggle');
    soundButton.textContent = settings.muted ? '♫̸' : '♫';
    soundButton.setAttribute('aria-label', settings.muted ? 'Turn sound on' : 'Mute sound');
    soundButton.title = settings.muted ? 'Turn sound on' : 'Mute sound';
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    w = rect.width;
    h = rect.height;
    stars = Array.from({ length: Math.round((w * h) / 4500) }, () => ({ x: Math.random() * w, y: Math.random() * h, z: random(.25, 1), phase: Math.random() * Math.PI * 2 }));
    if (run) {
      run.player.x = clamp(run.player.x, 25, w - 25);
      run.player.y = clamp(run.player.y, 25, h - 25);
    }
  }

  function setScreen(name) {
    state = name;
    screens.forEach((screen) => {
      const active = screen.id === (name === 'paused' ? 'pauseScreen' : `${name}Screen`);
      screen.classList.toggle('active', active);
      screen.setAttribute('aria-hidden', String(!active));
    });
    $('touchControls').style.display = name === 'playing' && window.matchMedia('(max-width: 760px)').matches ? 'flex' : '';
    $('toolbarActions').hidden = !['playing', 'paused'].includes(name);
    $('pauseButton').setAttribute('aria-label', name === 'paused' ? 'Resume game' : 'Pause game');
    if (name === 'home') $('bestScore').textContent = formatScore(best);
  }

  function unlockAudio() {
    if (audioContext) {
      if (audioContext.state === 'suspended') audioContext.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioContext = new AudioCtx();
    masterGain = audioContext.createGain();
    musicGain = audioContext.createGain();
    effectsGain = audioContext.createGain();
    musicGain.connect(masterGain);
    effectsGain.connect(masterGain);
    masterGain.connect(audioContext.destination);
    updateAudioLevels();
    startMusic();
  }

  function updateAudioLevels() {
    if (!audioContext) return;
    const mutedFactor = settings.muted ? 0 : 1;
    masterGain.gain.setTargetAtTime(mutedFactor, audioContext.currentTime, .04);
    musicGain.gain.setTargetAtTime(settings.music / 100 * .16, audioContext.currentTime, .08);
    effectsGain.gain.setTargetAtTime(settings.effects / 100 * .4, audioContext.currentTime, .035);
  }

  function startMusic() {
    if (musicTimer || !audioContext) return;
    const notes = [220, 277.18, 329.63, 277.18, 196, 246.94, 293.66, 246.94, 174.61, 220, 261.63, 220, 196, 246.94, 293.66, 370];
    musicTimer = window.setInterval(() => {
      if (!audioContext || audioContext.state !== 'running') return;
      const frequency = notes[musicStep % notes.length];
      const time = audioContext.currentTime;
      const osc = audioContext.createOscillator();
      const env = audioContext.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, time);
      env.gain.setValueAtTime(.0001, time);
      env.gain.exponentialRampToValueAtTime(.24, time + .04);
      env.gain.exponentialRampToValueAtTime(.0001, time + .42);
      osc.connect(env);
      env.connect(musicGain);
      osc.start(time);
      osc.stop(time + .45);
      if (musicStep % 4 === 0) {
        const low = audioContext.createOscillator();
        const lowEnv = audioContext.createGain();
        low.type = 'triangle';
        low.frequency.setValueAtTime(frequency / 2, time);
        lowEnv.gain.setValueAtTime(.0001, time);
        lowEnv.gain.exponentialRampToValueAtTime(.11, time + .05);
        lowEnv.gain.exponentialRampToValueAtTime(.0001, time + .7);
        low.connect(lowEnv);
        lowEnv.connect(musicGain);
        low.start(time);
        low.stop(time + .72);
      }
      musicStep++;
    }, 390);
  }

  function sound(type) {
    if (!audioContext || !effectsGain || settings.muted || settings.effects <= 0 || audioContext.state !== 'running') return;
    const now = audioContext.currentTime;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const soundMap = {
      collect: { freq: 620, end: 1050, duration: .18, wave: 'sine', volume: .25 },
      dash: { freq: 190, end: 510, duration: .22, wave: 'triangle', volume: .22 },
      hit: { freq: 130, end: 48, duration: .35, wave: 'sawtooth', volume: .28 },
      sector: { freq: 330, end: 720, duration: .55, wave: 'sine', volume: .22 },
      win: { freq: 440, end: 880, duration: .95, wave: 'sine', volume: .2 }
    }[type];
    osc.type = soundMap.wave;
    osc.frequency.setValueAtTime(soundMap.freq, now);
    osc.frequency.exponentialRampToValueAtTime(soundMap.end, now + soundMap.duration);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(soundMap.volume, now + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, now + soundMap.duration);
    osc.connect(gain);
    gain.connect(effectsGain);
    osc.start(now);
    osc.stop(now + soundMap.duration + .02);
  }

  function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 1250);
  }

  function showSectorBanner(name) {
    $('bannerName').textContent = name;
    $('sectorBanner').classList.add('visible');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => $('sectorBanner').classList.remove('visible'), 1750);
  }

  function spawnShard(x = random(48, w - 48), y = random(60, h - 115)) {
    shards.push({ x, y, radius: 10, phase: random(0, Math.PI * 2), pulse: random(0, Math.PI * 2), life: 0 });
  }

  function spawnHazard() {
    const sector = run.sector;
    const radius = random(11, 17);
    const isWisp = Math.random() < .42;
    hazards.push({
      x: random(radius + 18, w - radius - 18), y: -radius - 10,
      vx: random(-33, 33), vy: random(66, 103) + sector * 15,
      radius, phase: random(0, Math.PI * 2), spin: random(-2.5, 2.5),
      kind: isWisp ? 'wisp' : 'mine', passed: false, seek: isWisp ? random(.08, .18) + sector * .025 : 0
    });
  }

  function startRun() {
    unlockAudio();
    run = {
      score: 0,
      health: 3,
      sector: 0,
      fragments: 0,
      player: { x: w / 2, y: h * .76, vx: 0, vy: 0, angle: -Math.PI / 2, radius: 12, invuln: 0, dashTimer: 0, dashCooldown: 0 },
      hazardClock: 1,
      shardClock: 0,
      elapsed: 0,
      totalFragments: 0,
      nearMisses: 0
    };
    hazards = [];
    shards = [];
    particles = [];
    heldTouch.clear();
    keys.clear();
    screenShake = 0;
    spawnShard(w * .5, h * .36);
    spawnShard(w * .27, h * .55);
    setScreen('playing');
    $('sectorName').textContent = sectorSubtitles[0];
    $('sectorValue').textContent = '1 / 3';
    $('shardValue').textContent = '0 / 4';
    $('scoreValue').textContent = formatScore(0);
    updateHUD();
    showSectorBanner(sectorNames[0]);
    sound('sector');
    $('announcer').textContent = 'Run started. Sector one: Glass Rain. Collect four signal shards.';
  }

  function updateHUD() {
    if (!run) return;
    $('sectorName').textContent = sectorSubtitles[run.sector];
    $('sectorValue').textContent = `${run.sector + 1} / 3`;
    $('shardValue').textContent = `${run.fragments} / 4`;
    $('scoreValue').textContent = formatScore(run.score);
    $('hullValue').textContent = '◆'.repeat(run.health) + '◇'.repeat(3 - run.health);
    $('hullValue').setAttribute('aria-label', `${run.health} hull remaining`);
    $('dashButton').classList.toggle('cooldown', run.player.dashCooldown > 0);
    $('dashButton').setAttribute('aria-label', run.player.dashCooldown > 0 ? `Dash recharging, ${run.player.dashCooldown.toFixed(1)} seconds` : 'Dash');
  }

  function enterSettings() {
    settingsReturn = state;
    setScreen('settings');
  }

  function returnFromSettings() {
    setScreen(settingsReturn);
    if (settingsReturn === 'playing') setScreen('paused');
  }

  function pauseRun() {
    if (state === 'playing') {
      heldTouch.clear();
      keys.clear();
      setScreen('paused');
      $('announcer').textContent = 'Game paused.';
    }
  }

  function resumeRun() {
    if (state === 'paused') {
      unlockAudio();
      setScreen('playing');
      lastTime = performance.now();
      $('announcer').textContent = 'Run resumed.';
    }
  }

  function endRun(won) {
    if (!run) return;
    const score = run.score;
    if (score > best) {
      best = score;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch { /* The run can still finish without a saved record. */ }
    }
    const target = won ? 'victory' : 'gameOver';
    $(won ? 'victoryScore' : 'finalScore').textContent = formatScore(score);
    setScreen(target);
    sound(won ? 'win' : 'hit');
    $('announcer').textContent = won ? `Beacon restored. Final score ${formatScore(score)}.` : `Run ended. Score ${formatScore(score)}.`;
    updateHUD();
  }

  function nextSector() {
    if (run.sector >= 2) {
      endRun(true);
      return;
    }
    run.sector++;
    run.fragments = 0;
    run.health = Math.min(3, run.health + 1);
    hazards = [];
    shards = [];
    particles = [];
    run.hazardClock = 1.3;
    run.shardClock = 0;
    spawnShard(random(w * .25, w * .75), random(h * .26, h * .48));
    showSectorBanner(sectorNames[run.sector]);
    sound('sector');
    $('announcer').textContent = `Sector ${run.sector + 1}: ${sectorNames[run.sector]}. Hull repaired. Collect four signal shards.`;
    updateHUD();
  }

  function particleBurst(x, y, color, amount = 12, speed = 120) {
    for (let i = 0; i < amount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const force = random(speed * .25, speed);
      particles.push({ x, y, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force, life: random(.24, .62), maxLife: .62, size: random(1.5, 3.5), color });
    }
  }

  function dash() {
    if (state !== 'playing' || !run || run.player.dashCooldown > 0) return;
    const player = run.player;
    let dx = Number(keys.has('ArrowRight') || keys.has('d') || heldTouch.has('right')) - Number(keys.has('ArrowLeft') || keys.has('a') || heldTouch.has('left'));
    let dy = Number(keys.has('ArrowDown') || keys.has('s') || heldTouch.has('down')) - Number(keys.has('ArrowUp') || keys.has('w') || heldTouch.has('up'));
    if (!dx && !dy) { dx = Math.cos(player.angle); dy = Math.sin(player.angle); }
    const len = Math.hypot(dx, dy) || 1;
    player.vx = dx / len * 610;
    player.vy = dy / len * 610;
    player.dashTimer = .19;
    player.dashCooldown = 1.8;
    player.invuln = Math.max(player.invuln, .25);
    particleBurst(player.x, player.y, '#77f1e4', 9, 155);
    sound('dash');
  }

  function collide() {
    const player = run.player;
    for (let index = shards.length - 1; index >= 0; index--) {
      const shard = shards[index];
      if (Math.hypot(player.x - shard.x, player.y - shard.y) < player.radius + shard.radius + 5) {
        shards.splice(index, 1);
        run.fragments++;
        run.totalFragments++;
        run.score += 100 + run.sector * 35;
        particleBurst(shard.x, shard.y, '#8ffff0', 14, 105);
        sound('collect');
        showToast(`SIGNAL RECOVERED  +${100 + run.sector * 35}`);
        if (run.fragments >= 4) { nextSector(); return; }
        if (state !== 'playing') return;
      }
    }
    if (player.invuln > 0 || player.dashTimer > 0) return;
    for (let index = hazards.length - 1; index >= 0; index--) {
      const hazard = hazards[index];
      const distance = Math.hypot(player.x - hazard.x, player.y - hazard.y);
      if (distance < player.radius + hazard.radius - 2) {
        hazards.splice(index, 1);
        run.health--;
        player.invuln = settings.difficulty === 'calm' ? 1.9 : 1.45;
        player.vx = player.x - hazard.x > 0 ? 120 : -120;
        player.vy = -140;
        screenShake = .3;
        particleBurst(player.x, player.y, '#ff87b8', 18, 170);
        sound('hit');
        showToast(run.health ? `HULL HIT  ·  ${run.health} REMAINING` : 'HULL CRITICAL');
        if (run.health <= 0) endRun(false);
        break;
      }
    }
  }

  function update(dt) {
    if (state !== 'playing' || !run) return;
    run.elapsed += dt;
    const player = run.player;
    const left = keys.has('ArrowLeft') || keys.has('a') || heldTouch.has('left');
    const right = keys.has('ArrowRight') || keys.has('d') || heldTouch.has('right');
    const up = keys.has('ArrowUp') || keys.has('w') || heldTouch.has('up');
    const down = keys.has('ArrowDown') || keys.has('s') || heldTouch.has('down');
    let ix = Number(right) - Number(left);
    let iy = Number(down) - Number(up);
    const length = Math.hypot(ix, iy) || 1;
    if (ix || iy) player.angle = Math.atan2(iy, ix);
    const targetSpeed = 245;
    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
    } else {
      const blend = Math.min(1, dt * 11);
      player.vx += (ix / length * targetSpeed - player.vx) * blend;
      player.vy += (iy / length * targetSpeed - player.vy) * blend;
    }
    player.x = clamp(player.x + player.vx * dt, player.radius + 8, w - player.radius - 8);
    player.y = clamp(player.y + player.vy * dt, player.radius + 8, h - player.radius - 8);
    player.invuln = Math.max(0, player.invuln - dt);
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);

    const profiles = { calm: 3.8, standard: 1.85, storm: 1.35 };
    const profileFactor = profiles[settings.difficulty];
    run.hazardClock -= dt;
    if (run.hazardClock <= 0) {
      spawnHazard();
      const ramp = Math.min(.6, run.elapsed / 160 + run.sector * .11);
      run.hazardClock = Math.max(.58, (profileFactor - ramp) * random(.76, 1.22));
    }
    run.shardClock -= dt;
    if (run.shardClock <= 0 && shards.length < 3) {
      spawnShard();
      run.shardClock = random(2.2, 3.4);
    }

    for (const hazard of hazards) {
      hazard.phase += dt * hazard.spin;
      if (hazard.seek) {
        hazard.vx += clamp((player.x - hazard.x) * hazard.seek * dt, -20 * dt, 20 * dt);
      }
      hazard.x += (hazard.vx + Math.sin(hazard.phase * 1.7) * 17) * dt;
      hazard.y += hazard.vy * dt;
      if (hazard.x < hazard.radius + 10 || hazard.x > w - hazard.radius - 10) hazard.vx *= -1;
      const gap = Math.hypot(player.x - hazard.x, player.y - hazard.y);
      if (!hazard.passed && hazard.y > player.y + hazard.radius && gap < 54) {
        hazard.passed = true;
        run.nearMisses++;
        run.score += 15;
        showToast('CLOSE CALL  +15');
      }
    }
    hazards = hazards.filter((hazard) => hazard.y < h + 45);

    for (const shard of shards) {
      shard.life += dt;
      shard.phase += dt * 1.4;
      shard.pulse += dt * 2.7;
      shard.y += Math.sin(shard.phase) * 5 * dt;
    }
    for (const particle of particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= .985;
      particle.vy *= .985;
      particle.life -= dt;
    }
    particles = particles.filter((particle) => particle.life > 0);
    screenShake = Math.max(0, screenShake - dt);
    collide();
    uiClock += dt;
    if (uiClock > .12) {
      updateHUD();
      uiClock = 0;
    }
  }

  function drawBackground(time) {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, '#0a1427');
    gradient.addColorStop(.48, '#0a1021');
    gradient.addColorStop(1, '#101427');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * .52, h * .47, 5, w * .52, h * .47, Math.max(w, h) * .62);
    glow.addColorStop(0, 'rgba(43,100,143,.17)');
    glow.addColorStop(.45, 'rgba(32,55,93,.1)');
    glow.addColorStop(1, 'rgba(4,9,19,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (const star of stars) {
      const twinkle = .35 + (Math.sin(time * (1 + star.z) + star.phase) + 1) * .27;
      ctx.globalAlpha = twinkle * star.z;
      ctx.fillStyle = star.z > .82 ? '#b6fff5' : '#9dbce8';
      const size = star.z > .82 ? 1.5 : 1;
      ctx.fillRect(star.x, (star.y + time * (8 + star.z * 17)) % h, size, size);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(w * .5, h * .52);
    const radius = Math.min(w, h) * .36;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * (1 + i * .24), radius * (.36 + i * .11), -.14, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(105,177,220,${.065 - i * .012})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(126,188,220,.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const scanY = (time * 24) % h;
    ctx.moveTo(0, scanY);
    ctx.lineTo(w, scanY);
    ctx.stroke();

    const margin = 14;
    ctx.strokeStyle = 'rgba(138,195,224,.17)';
    ctx.lineWidth = 1;
    const corner = 19;
    ctx.beginPath();
    ctx.moveTo(margin, margin + corner); ctx.lineTo(margin, margin); ctx.lineTo(margin + corner, margin);
    ctx.moveTo(w - margin - corner, margin); ctx.lineTo(w - margin, margin); ctx.lineTo(w - margin, margin + corner);
    ctx.moveTo(margin, h - margin - corner); ctx.lineTo(margin, h - margin); ctx.lineTo(margin + corner, h - margin);
    ctx.moveTo(w - margin - corner, h - margin); ctx.lineTo(w - margin, h - margin); ctx.lineTo(w - margin, h - margin - corner);
    ctx.stroke();
  }

  function drawShard(shard, time) {
    const pulse = 1 + Math.sin(shard.pulse) * .14;
    const radius = shard.radius * pulse;
    const halo = ctx.createRadialGradient(shard.x, shard.y, 1, shard.x, shard.y, radius * 3.3);
    halo.addColorStop(0, 'rgba(118,255,232,.26)');
    halo.addColorStop(1, 'rgba(118,255,232,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(shard.x, shard.y, radius * 3.3, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(time + shard.phase);
    ctx.beginPath();
    ctx.moveTo(0, -radius * 1.25); ctx.lineTo(radius * .84, 0); ctx.lineTo(0, radius * 1.25); ctx.lineTo(-radius * .84, 0); ctx.closePath();
    ctx.fillStyle = '#a6fff2';
    ctx.shadowColor = '#70f7e5'; ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(0, 0, radius * .25, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  }

  function drawHazard(hazard, time) {
    ctx.save();
    ctx.translate(hazard.x, hazard.y);
    ctx.rotate(time * hazard.spin + hazard.phase);
    if (hazard.kind === 'mine') {
      ctx.shadowColor = '#ff719f'; ctx.shadowBlur = 18;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        const radius = i % 2 ? hazard.radius * .66 : hazard.radius * 1.28;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = '#b94776'; ctx.fill();
      ctx.strokeStyle = '#ff92bb'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, hazard.radius * .28, 0, Math.PI * 2); ctx.fillStyle = '#ffe4ee'; ctx.fill();
    } else {
      ctx.shadowColor = '#d380ff'; ctx.shadowBlur = 19;
      ctx.beginPath(); ctx.arc(0, 0, hazard.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(127,77,174,.84)'; ctx.fill();
      ctx.strokeStyle = '#e1adff'; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.ellipse(0, 0, hazard.radius * 1.6, hazard.radius * .45, .38, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(236,191,255,.72)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(hazard.radius * .15, -hazard.radius * .1, hazard.radius * .2, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer(time) {
    if (!run) return;
    const player = run.player;
    if (player.invuln > 0 && Math.floor(time * 16) % 2 === 0) return;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle + Math.PI / 2);
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > 20 || player.dashTimer > 0) {
      const tail = 13 + Math.min(20, speed * .035) + (player.dashTimer > 0 ? 21 : 0);
      const flame = ctx.createLinearGradient(0, 13, 0, tail + 14);
      flame.addColorStop(0, 'rgba(145,255,240,.78)');
      flame.addColorStop(1, 'rgba(87,144,255,0)');
      ctx.beginPath(); ctx.moveTo(-5, 12); ctx.quadraticCurveTo(0, tail + 13, 5, 12); ctx.closePath();
      ctx.fillStyle = flame; ctx.fill();
    }
    ctx.shadowColor = '#7bf5eb'; ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(11, 12); ctx.lineTo(0, 8); ctx.lineTo(-11, 12); ctx.closePath();
    ctx.fillStyle = '#d6fff7'; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(4, 6); ctx.lineTo(-4, 6); ctx.closePath();
    ctx.fillStyle = '#3d9ed0'; ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (const particle of particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function render(timeMs) {
    const time = timeMs / 1000;
    ctx.save();
    if (screenShake > 0) ctx.translate(random(-3, 3) * screenShake * 4, random(-3, 3) * screenShake * 4);
    drawBackground(time);
    for (const shard of shards) drawShard(shard, time);
    for (const hazard of hazards) drawHazard(hazard, time);
    drawParticles();
    drawPlayer(time);
    ctx.restore();
  }

  function frame(time) {
    const dt = Math.min(.034, Math.max(0, (time - lastTime) / 1000 || 0));
    lastTime = time;
    update(dt);
    render(time);
    requestAnimationFrame(frame);
  }

  function normalizeKey(key) {
    if (key === ' ') return 'space';
    return key.length === 1 ? key.toLowerCase() : key;
  }

  function bindEvents() {
    $('startButton').addEventListener('click', startRun);
    $('openSettings').addEventListener('click', () => enterSettings());
    $('settingsBack').addEventListener('click', returnFromSettings);
    $('pauseButton').addEventListener('click', () => state === 'playing' ? pauseRun() : resumeRun());
    $('resumeButton').addEventListener('click', resumeRun);
    $('pauseSettings').addEventListener('click', enterSettings);
    $('pauseRestart').addEventListener('click', startRun);
    $('quitButton').addEventListener('click', () => { run = null; hazards = []; shards = []; particles = []; setScreen('home'); });
    $('restartButton').addEventListener('click', () => { if (run && state !== 'settings') startRun(); });
    $('retryButton').addEventListener('click', startRun);
    $('playAgainButton').addEventListener('click', startRun);
    $('gameOverHome').addEventListener('click', () => { run = null; setScreen('home'); });
    $('victoryHome').addEventListener('click', () => { run = null; setScreen('home'); });
    $('soundToggle').addEventListener('click', () => {
      unlockAudio();
      settings.muted = !settings.muted;
      saveSettings();
      if (!settings.muted) sound('collect');
    });
    $('musicVolume').addEventListener('input', (event) => { settings.music = Number(event.target.value); saveSettings(); unlockAudio(); });
    $('effectsVolume').addEventListener('input', (event) => { settings.effects = Number(event.target.value); saveSettings(); unlockAudio(); });
    document.querySelectorAll('[data-difficulty]').forEach((button) => button.addEventListener('click', () => {
      settings.difficulty = button.dataset.difficulty;
      saveSettings();
      sound('collect');
    }));
    window.addEventListener('keydown', (event) => {
      const key = normalizeKey(event.key);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'space'].includes(key)) event.preventDefault();
      if (key === 'Escape' || key === 'p') {
        if (state === 'playing') pauseRun();
        else if (state === 'paused') resumeRun();
        else if (state === 'settings') returnFromSettings();
        return;
      }
      if (key === 'space' && !event.repeat) { unlockAudio(); dash(); }
      keys.add(key);
      if (['Enter', ' '].includes(event.key) && state === 'home' && event.target === document.body) startRun();
    });
    window.addEventListener('keyup', (event) => keys.delete(normalizeKey(event.key)));
    window.addEventListener('blur', () => { keys.clear(); heldTouch.clear(); if (state === 'playing') pauseRun(); });
    document.querySelectorAll('[data-control]').forEach((button) => {
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        unlockAudio();
        button.setPointerCapture(event.pointerId);
        pointerTouches.set(event.pointerId, button.dataset.control);
        heldTouch.add(button.dataset.control);
      });
      const release = (event) => {
        const control = pointerTouches.get(event.pointerId);
        if (control) heldTouch.delete(control);
        pointerTouches.delete(event.pointerId);
      };
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
    });
    $('dashButton').addEventListener('pointerdown', (event) => { event.preventDefault(); unlockAudio(); dash(); });
    window.addEventListener('resize', resize);
  }

  readSettings();
  syncSettingsUI();
  $('bestScore').textContent = formatScore(best);
  bindEvents();
  resize();
  setScreen('home');
  requestAnimationFrame((time) => { lastTime = time; frame(time); });
})();
