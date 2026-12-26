(() => {
  'use strict';
  const canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  const mini = document.getElementById('minimap'), mctx = mini.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const W = 2600, H = 1900, TAU = Math.PI * 2;
  let vw = 900, vh = 650, dpr = 1, last = 0, fpsFrames = 0, fpsClock = 0;
  let running = false, paused = true, elapsed = 0, gameTime = 21.66, weatherTick = 0;
  let camera = { x: 0, y: 0 }, mouse = { x: 0, y: 0, down: false }, touch = { x: 0, y: 0, fire: false };
  let keys = Object.create(null), shots = [], particles = [], toastTimer = 0;
  let cash = 2450, kills = 0, districtIndex = 0, weatherIndex = 0, rain = false, radioIndex = 0, soundOn = false;
  const weatherTypes = [{ icon: '☀', name: 'DESPEJADO' }, { icon: '☂', name: 'LLUVIA' }, { icon: '❄', name: 'NEVADA' }];
  const gangNames = ['VULTURES', 'COBRAS', 'JACKALS'];
  const districts = [
    { name: 'MUELLE ROJO', gang: 'VULTURES', x: 455, y: 475, color: '#ee7957', guards: 5, count: 5, captured: false },
    { name: 'CASCO VIEJO', gang: 'COBRAS', x: 1310, y: 1120, color: '#e2ae54', guards: 6, count: 6, captured: false },
    { name: 'ALTOS DEL SOL', gang: 'JACKALS', x: 2160, y: 440, color: '#bd79d3', guards: 6, count: 6, captured: false }
  ];
  const player = { x: 990, y: 910, angle: -0.3, health: 100, armor: 65, speed: 175, fire: 0, ammo: 24, reserve: 96, reload: 0, vehicle: -1, invuln: 0, capture: 0 };
  const vehicles = [
    { x: 840, y: 875, angle: -0.45, color: '#d9d766', type: 'coupe', name: 'FALCON GT', speed: 290, occupied: false },
    { x: 575, y: 450, angle: 0.6, color: '#c74b3c', type: 'bike', name: 'VULTURE BIKE', speed: 260, occupied: false },
    { x: 1420, y: 950, angle: -1.1, color: '#5b8a91', type: 'buggy', name: 'DUNE RUNNER', speed: 250, occupied: false },
    { x: 1900, y: 1450, angle: 0.3, color: '#d7d9dc', type: 'police', name: 'INTERCEPTOR', speed: 300, occupied: false }
  ];
  let enemies = [];
  function addEnemy(x, y, district, index) { enemies.push({ x, y, homeX: x, homeY: y, district, hp: 2, alive: true, angle: 0, fire: Math.random() * 1.2, speed: 52 + Math.random() * 20, alert: false, index }); }
  districts.forEach((d, di) => { for (let i = 0; i < d.count; i++) { const a = i * TAU / d.count + di * .7, r = 88 + (i % 2) * 33; addEnemy(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r, di, i); } });
  const buildings = [], trees = [], props = [];
  let seed = 123456;
  function rand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function makeWorld() {
    // City blocks sit between broad avenues; varied footprints make the same world readable at every zoom.
    for (let gy = 145; gy < H - 130; gy += 205) for (let gx = 130; gx < W - 120; gx += 230) {
      const bx = gx + (rand() - .5) * 48, by = gy + (rand() - .5) * 38;
      if ((bx < 730 && by < 750) || (bx > 1830 && by < 820)) continue;
      const n = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < n; i++) {
        const ww = 42 + rand() * 66, hh = 38 + rand() * 62, x = bx + (rand() - .5) * 105, y = by + (rand() - .5) * 85;
        buildings.push({ x, y, w: ww, h: hh, tone: Math.floor(rand() * 4), roof: rand(), angle: (rand() - .5) * .05 });
      }
    }
    for (let i = 0; i < 145; i++) {
      let x = rand() * W, y = rand() * H;
      if ((x < 740 && y < 760) || (x > 1800 && y < 820)) continue;
      trees.push({ x, y, r: 8 + rand() * 12, tone: rand() });
    }
    for (let i = 0; i < 75; i++) props.push({ x: rand() * W, y: rand() * H, type: Math.floor(rand() * 4) });
  }
  makeWorld();
  const roads = [
    { x1: -40, y1: 780, x2: W + 40, y2: 780, w: 78 }, { x1: -40, y1: 1370, x2: W + 40, y2: 1370, w: 70 },
    { x1: 820, y1: -40, x2: 820, y2: H + 40, w: 70 }, { x1: 1635, y1: -40, x2: 1635, y2: H + 40, w: 74 },
    { x1: 130, y1: 1630, x2: 2470, y2: 280, w: 52 }, { x1: 230, y1: 200, x2: 2350, y2: 1170, w: 50 }
  ];
  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2); vw = r.width; vh = r.height;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize); new ResizeObserver(resize).observe(canvas);
  function screen(x, y) { return { x: x - camera.x, y: y - camera.y }; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function dist(a, b, c, d) { return Math.hypot(a - c, b - d); }
  function notify(text) { const el = $('toast'); el.textContent = text; el.classList.add('show'); toastTimer = 2.5; }
  function updateUI() {
    $('health-text').textContent = Math.ceil(player.health); $('health-bar').style.width = player.health + '%';
    $('armor-text').textContent = Math.ceil(player.armor); $('armor-bar').style.width = player.armor + '%';
    $('ammo').innerHTML = player.reload > 0 ? '••• <i>/</i> ' + player.reserve : player.ammo + ' <i>/</i> ' + player.reserve;
    $('cash').textContent = cash.toLocaleString('en-US');
    $('clock').textContent = String(Math.floor(gameTime) % 24).padStart(2, '0') + ':' + String(Math.floor((gameTime % 1) * 60)).padStart(2, '0');
    const d = districts[districtIndex];
    $('mission-title').textContent = districtIndex >= 3 ? 'DISTRITO ASEGURADO' : 'TOMA: ' + d.name;
    $('objective-title').textContent = districtIndex >= 3 ? 'SAN PALOMA ES TUYA' : d.guards ? 'ROMPE SU LÍNEA' : 'MANTÉN LA POSICIÓN';
    $('objective-copy').textContent = districtIndex >= 3 ? 'Las tres bandas han caído. Tu ley manda en cada calle.' : d.guards ? 'Elimina a los ' + d.gang + ' y reclama su territorio. Mantente alerta: los refuerzos no tardarán.' : 'Sin defensas en el perímetro. Quédate en la zona marcada hasta que la bandera sea tuya.';
    $('progress-label').textContent = districtIndex >= 3 ? '3 / 3' : d.guards ? (d.count - d.guards) + ' / ' + d.count : Math.floor(player.capture * 100) + ' %';
    $('progress-bar').style.width = districtIndex >= 3 ? '100%' : d.guards ? ((d.count - d.guards) / d.count * 100) + '%' : Math.floor(player.capture * 100) + '%';
    $('district-count').textContent = districtIndex + ' / 3';
    document.querySelectorAll('.district-row').forEach((el, i) => {
      const owned = districts[i].captured; el.classList.toggle('owned', owned);
      el.querySelector('.district-state').textContent = owned ? 'ALIADO' : (i === districtIndex ? 'ACTIVO' : 'HOSTIL');
      if (owned) el.querySelector('.district-state').style.color = 'var(--lime)'; else el.querySelector('.district-state').style.color = i === districtIndex ? '#f5c05a' : '';
    });
    $('stars').textContent = '◆ '.repeat(Math.min(5, 1 + Math.floor(kills / 3))) + '◇ '.repeat(Math.max(0, 4 - Math.floor(kills / 3))).trim();
    $('weather-icon').textContent = weatherTypes[weatherIndex].icon; $('weather-label').textContent = weatherTypes[weatherIndex].name;
    $('status-message').textContent = districtIndex >= 3 ? 'SAN PALOMA ESTÁ BAJO TU CONTROL' : (d.guards ? 'OBJETIVO: ' + d.gang + ' · ' + d.guards + ' ENEMIGOS' : 'CAPTURA EL PERÍMETRO');
  }
  function updateMini() {
    const sx = mini.width / W, sy = mini.height / H;
    mctx.fillStyle = '#182622'; mctx.fillRect(0, 0, mini.width, mini.height);
    // Water edge / industrial harbor
    mctx.fillStyle = '#20383b'; mctx.fillRect(0, 0, 88 * sx, 440 * sy);
    roads.forEach(r => { mctx.strokeStyle = '#778078'; mctx.lineWidth = Math.max(2, r.w * sx * .45); mctx.beginPath(); mctx.moveTo(r.x1 * sx, r.y1 * sy); mctx.lineTo(r.x2 * sx, r.y2 * sy); mctx.stroke(); });
    buildings.forEach(b => { mctx.fillStyle = ['#566258', '#615f50', '#525a53', '#6d6556'][b.tone]; mctx.fillRect(b.x * sx, b.y * sy, b.w * sx, b.h * sy); });
    districts.forEach((d, i) => { mctx.beginPath(); mctx.arc(d.x * sx, d.y * sy, 6, 0, TAU); mctx.fillStyle = d.captured ? '#d3f46a' : (i === districtIndex ? '#ff7957' : '#d49e4d'); mctx.fill(); });
    mctx.fillStyle = '#e8f3d5'; mctx.beginPath(); mctx.arc(player.x * sx, player.y * sy, 3.3, 0, TAU); mctx.fill();
    mctx.strokeStyle = '#d3f46a'; mctx.lineWidth = 1; mctx.beginPath(); mctx.arc(player.x * sx, player.y * sy, 7, 0, TAU); mctx.stroke();
  }
  function drawWorld() {
    ctx.fillStyle = '#34453c'; ctx.fillRect(0, 0, vw, vh);
    // blocky scrub and grass variation
    const x0 = Math.floor(camera.x / 120) * 120, y0 = Math.floor(camera.y / 120) * 120;
    for (let x = x0; x < camera.x + vw + 120; x += 120) for (let y = y0; y < camera.y + vh + 120; y += 120) {
      const n = (Math.floor(x / 120) * 17 + Math.floor(y / 120) * 37) % 7;
      ctx.fillStyle = ['#35483e', '#384b40', '#33463d', '#394b41', '#36473c', '#3b4d42', '#34453b'][Math.abs(n)];
      ctx.fillRect(x - camera.x, y - camera.y, 120, 120);
      if (n % 3 === 0) { ctx.fillStyle = '#81906418'; ctx.fillRect(x - camera.x + 10, y - camera.y + 17, 30, 2); ctx.fillRect(x - camera.x + 68, y - camera.y + 81, 34, 2); }
    }
    // harbor water, docks, and a winding river branch
    ctx.fillStyle = '#24444a'; ctx.fillRect(-camera.x, -camera.y, 88, 470);
    ctx.fillStyle = '#35575a'; for (let y = 12; y < 460; y += 34) { ctx.fillRect(10 - camera.x, y - camera.y, 39, 2); ctx.fillRect(60 - camera.x, y + 14 - camera.y, 22, 1); }
    ctx.fillStyle = '#766c50'; ctx.fillRect(84 - camera.x, 76 - camera.y, 115, 22); ctx.fillRect(84 - camera.x, 235 - camera.y, 145, 24);
    // road beds and worn lane markings
    roads.forEach((r, i) => {
      ctx.lineCap = 'butt'; ctx.strokeStyle = '#6a6d5d'; ctx.lineWidth = r.w + 8; ctx.beginPath(); ctx.moveTo(r.x1 - camera.x, r.y1 - camera.y); ctx.lineTo(r.x2 - camera.x, r.y2 - camera.y); ctx.stroke();
      ctx.strokeStyle = i % 2 ? '#484f47' : '#50554b'; ctx.lineWidth = r.w; ctx.beginPath(); ctx.moveTo(r.x1 - camera.x, r.y1 - camera.y); ctx.lineTo(r.x2 - camera.x, r.y2 - camera.y); ctx.stroke();
      ctx.setLineDash([19, 25]); ctx.strokeStyle = '#b9ad7950'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(r.x1 - camera.x, r.y1 - camera.y); ctx.lineTo(r.x2 - camera.x, r.y2 - camera.y); ctx.stroke(); ctx.setLineDash([]);
    });
    // neighborhood labels
    ctx.font = '700 13px "DM Mono",monospace'; ctx.fillStyle = '#d6ddbe4c';
    [['MUELLE ROJO', 280, 260], ['CASCO VIEJO', 1110, 850], ['ALTOS DEL SOL', 1970, 230], ['DISTRITO INDUSTRIAL', 1880, 1550]].forEach(l => ctx.fillText(l[0], l[1] - camera.x, l[2] - camera.y));
    // small ground cover
    for (const t of trees) if (t.x > camera.x - 25 && t.x < camera.x + vw + 25 && t.y > camera.y - 25 && t.y < camera.y + vh + 25) {
      const x = t.x - camera.x, y = t.y - camera.y;
      ctx.fillStyle = '#15211d55'; ctx.beginPath(); ctx.ellipse(x + 3, y + 5, t.r * .8, t.r * .45, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = t.tone > .5 ? '#5a714d' : '#506a49'; ctx.beginPath(); ctx.arc(x, y, t.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#82926566'; ctx.beginPath(); ctx.arc(x - 3, y - 4, t.r * .44, 0, TAU); ctx.fill();
    }
    for (const b of buildings) if (b.x + b.w > camera.x - 30 && b.x < camera.x + vw + 30 && b.y + b.h > camera.y - 30 && b.y < camera.y + vh + 30) drawBuilding(b);
    for (const p of props) if (p.x > camera.x - 25 && p.x < camera.x + vw + 25 && p.y > camera.y - 25 && p.y < camera.y + vh + 25) {
      const x = p.x - camera.x, y = p.y - camera.y;
      if (p.type === 0) { ctx.fillStyle = '#c5a34c'; ctx.fillRect(x - 6, y - 4, 13, 8); ctx.fillStyle = '#eee0a4'; ctx.fillRect(x - 4, y - 2, 8, 3); }
      else if (p.type === 1) { ctx.fillStyle = '#a34836'; ctx.fillRect(x - 7, y - 5, 14, 10); ctx.fillStyle = '#493b2e'; ctx.fillRect(x - 5, y - 7, 10, 3); }
      else if (p.type === 2) { ctx.strokeStyle = '#e2c45a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.stroke(); }
      else { ctx.fillStyle = '#64776b'; ctx.fillRect(x - 2, y - 7, 4, 14); ctx.fillStyle = '#ced56c'; ctx.fillRect(x - 4, y - 6, 8, 2); }
    }
    districts.forEach((d, i) => {
      if (d.captured) return;
      const x = d.x - camera.x, y = d.y - camera.y, active = i === districtIndex;
      if (x < -180 || x > vw + 180 || y < -180 || y > vh + 180) return;
      ctx.save(); ctx.setLineDash([9, 8]); ctx.strokeStyle = active ? '#ed795b9c' : '#c79b5780'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 134, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = active ? '#e8795720' : '#d49e4d12'; ctx.beginPath(); ctx.arc(x, y, 134, 0, TAU); ctx.fill();
      ctx.fillStyle = '#131b19'; ctx.fillRect(x - 33, y - 15, 66, 26); ctx.strokeStyle = d.color; ctx.strokeRect(x - 33, y - 15, 66, 26);
      ctx.fillStyle = '#f3f0df'; ctx.font = '800 11px "Barlow Condensed",sans-serif'; ctx.textAlign = 'center'; ctx.fillText(d.guards ? d.gang : 'CAPTURANDO', x, y - 3);
      ctx.fillStyle = d.color; ctx.font = '8px "DM Mono",monospace'; ctx.fillText(d.guards ? d.guards + ' ENEMIGOS' : Math.floor(player.capture * 100) + '%', x, y + 7); ctx.textAlign = 'left'; ctx.restore();
    });
  }
  function drawBuilding(b) {
    const x = b.x - camera.x, y = b.y - camera.y, tones = ['#73715e', '#676b5b', '#77705a', '#686453'];
    ctx.save(); ctx.translate(x + b.w / 2, y + b.h / 2); ctx.rotate(b.angle); ctx.translate(-b.w / 2, -b.h / 2);
    ctx.fillStyle = '#18211d66'; ctx.fillRect(5, 7, b.w, b.h);
    ctx.fillStyle = '#45483e'; ctx.fillRect(-4, -4, b.w + 8, b.h + 8);
    ctx.fillStyle = tones[b.tone]; ctx.fillRect(0, 0, b.w, b.h);
    ctx.fillStyle = '#999174'; ctx.fillRect(4, 4, b.w - 8, 3);
    ctx.fillStyle = b.roof > .5 ? '#514e42' : '#5d5847'; ctx.fillRect(8, 10, b.w - 16, b.h - 18);
    if (b.roof > .38) { ctx.fillStyle = '#77715d'; ctx.fillRect(b.w * .55, b.h * .25, b.w * .24, b.h * .27); ctx.fillStyle = '#343c35'; ctx.fillRect(b.w * .59, b.h * .3, b.w * .16, b.h * .18); }
    ctx.fillStyle = '#d7cb9a'; for (let ix = 13; ix < b.w - 6; ix += 23) { ctx.fillRect(ix, b.h - 7, 8, 3); }
    ctx.restore();
  }
  function drawCar(v) {
    const x = v.x - camera.x, y = v.y - camera.y; ctx.save(); ctx.translate(x, y); ctx.rotate(v.angle);
    ctx.fillStyle = '#0e14128a'; ctx.beginPath(); ctx.ellipse(2, 5, v.type === 'bike' ? 18 : 25, v.type === 'bike' ? 8 : 13, 0, 0, TAU); ctx.fill();
    if (v.type === 'bike') {
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(-12, 0, 5, 3, 0, 0, TAU); ctx.ellipse(12, 0, 5, 3, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = v.color; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(0, -2); ctx.lineTo(12, 0); ctx.stroke();
      ctx.fillStyle = '#ddd'; ctx.fillRect(10, -2, 4, 2);
    } else {
      const len = v.type === 'buggy' ? 32 : 39, wid = v.type === 'buggy' ? 21 : 19;
      ctx.fillStyle = '#111'; for (const xx of [-len * .28, len * .28]) for (const yy of [-wid * .63, wid * .63]) ctx.fillRect(xx - 5, yy - 2, 10, 5);
      ctx.fillStyle = v.color; ctx.beginPath(); ctx.roundRect(-len / 2, -wid / 2, len, wid, 5); ctx.fill();
      ctx.fillStyle = '#283a39'; ctx.beginPath(); ctx.roundRect(-5, -wid / 2 + 2, 14, wid - 4, 3); ctx.fill();
      ctx.fillStyle = '#eee5be'; ctx.fillRect(len / 2 - 3, -wid / 2 + 2, 3, 5); ctx.fillRect(len / 2 - 3, wid / 2 - 7, 3, 5);
      if (v.type === 'police') { ctx.fillStyle = '#ff443a'; ctx.fillRect(-3, -2, 5, 3); ctx.fillStyle = '#46b5ff'; ctx.fillRect(2, -2, 5, 3); }
    }
    if (v.occupied) { ctx.fillStyle = '#f7f2dc'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  function drawPerson(x, y, angle, color, playerChar = false) {
    ctx.save(); ctx.translate(x - camera.x, y - camera.y); ctx.rotate(angle);
    ctx.fillStyle = '#11191588'; ctx.beginPath(); ctx.ellipse(2, 5, 10, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = playerChar ? '#d9e3c6' : color; ctx.beginPath(); ctx.arc(0, 0, playerChar ? 8 : 7.5, 0, TAU); ctx.fill();
    ctx.fillStyle = playerChar ? '#343b35' : '#28302a'; ctx.fillRect(-4, -4, 8, 8);
    ctx.fillStyle = playerChar ? '#d3f46a' : '#df6950'; ctx.fillRect(0, -3, 11, 3);
    ctx.fillStyle = '#171e1a'; ctx.fillRect(7, -2, 11, 2);
    if (playerChar) { ctx.fillStyle = '#e4d9b8'; ctx.beginPath(); ctx.arc(-1, -5, 4.2, 0, TAU); ctx.fill(); ctx.fillStyle = '#314338'; ctx.fillRect(-4, -8, 7, 3); }
    ctx.restore();
  }
  function drawScene(now) {
    ctx.clearRect(0, 0, vw, vh); drawWorld();
    vehicles.forEach(drawCar);
    enemies.forEach(e => {
      if (!e.alive || e.x < camera.x - 25 || e.x > camera.x + vw + 25 || e.y < camera.y - 25 || e.y > camera.y + vh + 25) return;
      drawPerson(e.x, e.y, e.angle, e.district === 1 ? '#d19f50' : e.district === 2 ? '#bb70c5' : '#c25440');
      if (e.hp < 2) { ctx.fillStyle = '#18201b'; ctx.fillRect(e.x - camera.x - 9, e.y - camera.y - 15, 18, 3); ctx.fillStyle = '#ef6a4b'; ctx.fillRect(e.x - camera.x - 9, e.y - camera.y - 15, e.hp * 9, 3); }
    });
    shots.forEach(b => { ctx.fillStyle = b.enemy ? '#ff9d65' : '#f4f3bb'; ctx.shadowColor = b.enemy ? '#ff704b' : '#f6eea3'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(b.x - camera.x, b.y - camera.y, b.enemy ? 2.4 : 2.2, 0, TAU); ctx.fill(); ctx.shadowBlur = 0; });
    particles.forEach(p => { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x - camera.x, p.y - camera.y, p.size * p.life / p.max, 0, TAU); ctx.fill(); }); ctx.globalAlpha = 1;
    if (player.vehicle < 0) drawPerson(player.x, player.y, player.angle, '#e1e5d4', true);
    else { const v = vehicles[player.vehicle]; if (v) { v.occupied = true; drawCar(v); } }
    // Soft atmospheric tint / day-night cycle
    const hour = gameTime % 24; let darkness = hour < 5 || hour > 20 ? .44 : hour < 7 ? .44 * (7 - hour) / 2 : hour > 18 ? .44 * (hour - 18) / 2 : 0;
    if (darkness > 0) { ctx.fillStyle = `rgba(11,19,39,${darkness})`; ctx.fillRect(0, 0, vw, vh); }
    if (rain) {
      ctx.strokeStyle = '#c5d7db39'; ctx.lineWidth = 1;
      for (let i = 0; i < 55; i++) { const x = (i * 97 + now * .23) % vw, y = (i * 61 + now * .5) % vh; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 13); ctx.stroke(); }
    } else if (weatherIndex === 2) {
      ctx.fillStyle = '#eef6f488'; for (let i = 0; i < 30; i++) { const x = (i * 137 + now * .015) % vw, y = (i * 79 + now * .04) % vh; ctx.beginPath(); ctx.arc(x, y, 1.2, 0, TAU); ctx.fill(); }
    }
    if (districtIndex < 3 && !districts[districtIndex].guards) {
      const d = districts[districtIndex], x = d.x - camera.x, y = d.y - camera.y;
      if (x > 0 && x < vw && y > 0 && y < vh) { ctx.strokeStyle = '#d3f46a99'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 22 + Math.sin(now / 180) * 3, 0, TAU); ctx.stroke(); }
    }
    updateMini();
  }
  function firePlayer() {
    if (player.reload > 0 || player.ammo <= 0 || player.fire > 0 || paused) return;
    player.fire = player.vehicle >= 0 ? .24 : .17; player.ammo--;
    const angle = player.angle + (Math.random() - .5) * .045, sx = player.x + Math.cos(angle) * 18, sy = player.y + Math.sin(angle) * 18;
    shots.push({ x: sx, y: sy, vx: Math.cos(angle) * 570, vy: Math.sin(angle) * 570, life: 1.1, enemy: false });
    for (let i = 0; i < 3; i++) particles.push({ x: sx, y: sy, vx: Math.cos(angle + (Math.random() - .5) * .8) * (45 + Math.random() * 70), vy: Math.sin(angle + (Math.random() - .5) * .8) * 60, size: 3, life: .16, max: .16, color: '#f6d77b' });
    if (player.ammo <= 0) beginReload();
  }
  function beginReload() { if (player.reload > 0 || player.reserve <= 0 || player.ammo === 24) return; player.reload = 1.05; }
  function playerHit(damage) {
    if (player.invuln > 0 || paused) return; player.invuln = .28;
    const absorbed = Math.min(player.armor, damage * .65); player.armor -= absorbed; player.health -= damage - absorbed;
    if (player.health <= 0) {
      player.health = 0; paused = true;
      $('pause-screen').classList.remove('hidden');
      $('pause-screen').querySelector('h2').textContent = 'OPERACIÓN FALLIDA';
      $('pause-screen').querySelector('p').textContent = 'Tu equipo te extrajo del distrito. Reinicia la operación para volver a desplegarte.';
      $('resume-button').classList.add('hidden');
    }
  }
  function update(dt) {
    if (paused) return;
    elapsed += dt; gameTime = (gameTime + dt * .025) % 24;
    weatherTick += dt; if (weatherTick > 52) { weatherTick = 0; weatherIndex = (weatherIndex + 1) % weatherTypes.length; rain = weatherIndex === 1; notify('CLIMA ACTUALIZADO · ' + weatherTypes[weatherIndex].name); }
    if (toastTimer > 0 && (toastTimer -= dt) <= 0) $('toast').classList.remove('show');
    player.fire = Math.max(0, player.fire - dt); player.invuln = Math.max(0, player.invuln - dt);
    if (player.reload > 0 && (player.reload -= dt) <= 0) { const n = Math.min(24 - player.ammo, player.reserve); player.ammo += n; player.reserve -= n; }
    const v = player.vehicle >= 0 ? vehicles[player.vehicle] : null;
    let mx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + touch.x;
    let my = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + touch.y;
    const mag = Math.hypot(mx, my); if (mag > 1) { mx /= mag; my /= mag; }
    if (v) {
      if (mag > .05) { v.angle = Math.atan2(my, mx); v.x += mx * v.speed * dt; v.y += my * v.speed * dt; }
      player.x = v.x; player.y = v.y; player.angle = v.angle;
    } else {
      if (mag > .05) { player.x += mx * player.speed * (keys.shift ? 1.45 : 1) * dt; player.y += my * player.speed * (keys.shift ? 1.45 : 1) * dt; }
      if (mouse.active) { const p = screen(player.x, player.y); player.angle = Math.atan2(mouse.y - p.y, mouse.x - p.x); }
    }
    player.x = clamp(player.x, 25, W - 25); player.y = clamp(player.y, 25, H - 25);
    if (touch.fire && player.vehicle < 0) {
      const target = enemies.reduce((nearest, enemy) => {
        if (!enemy.alive) return nearest;
        const distance = dist(player.x, player.y, enemy.x, enemy.y);
        return distance < 520 && (!nearest || distance < nearest.distance) ? { enemy, distance } : nearest;
      }, null);
      if (target) player.angle = Math.atan2(target.enemy.y - player.y, target.enemy.x - player.x);
    }
    if (mouse.down || touch.fire) firePlayer();
    if (districtIndex < 3) {
      const d = districts[districtIndex];
      if (d.guards === 0 && dist(player.x, player.y, d.x, d.y) < 137) { player.capture = Math.min(1, player.capture + dt / 5.2); if (player.capture >= 1) captureDistrict(); }
      else if (d.guards === 0) player.capture = Math.max(0, player.capture - dt * .06);
    }
    enemies.forEach(e => {
      if (!e.alive) return;
      const distance = dist(e.x, e.y, player.x, player.y); e.alert = distance < 390;
      if (e.alert) {
        e.angle = Math.atan2(player.y - e.y, player.x - e.x);
        if (distance > 120) { e.x += Math.cos(e.angle) * e.speed * dt; e.y += Math.sin(e.angle) * e.speed * dt; }
        e.fire -= dt; if (distance < 340 && e.fire <= 0) { e.fire = 1.05 + Math.random() * .9; const a = e.angle + (Math.random() - .5) * .2; shots.push({ x: e.x + Math.cos(a) * 12, y: e.y + Math.sin(a) * 12, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 1.3, enemy: true }); }
      } else if (dist(e.x, e.y, e.homeX, e.homeY) > 12) { const a = Math.atan2(e.homeY - e.y, e.homeX - e.x); e.angle = a; e.x += Math.cos(a) * e.speed * .35 * dt; e.y += Math.sin(a) * e.speed * .35 * dt; }
    });
    shots.forEach(b => {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (!b.enemy) {
        for (const e of enemies) if (e.alive && dist(b.x, b.y, e.x, e.y) < 13) {
          e.hp--; b.life = 0; if (e.hp <= 0) { e.alive = false; kills++; cash += 80; districts[e.district].guards = Math.max(0, districts[e.district].guards - 1); particles.push({ x: e.x, y: e.y, vx: 0, vy: 0, size: 17, life: .35, max: .35, color: '#e35f49' }); if (districts[e.district].guards === 0 && e.district === districtIndex) notify('PERÍMETRO DESPEJADO · TOMA LA ZONA'); else if (e.district === districtIndex) notify('OBJETIVO ELIMINADO · ' + districts[e.district].guards + ' RESTANTES'); }
          else notify('IMPACTO CONFIRMADO'); break;
        }
      } else if (dist(b.x, b.y, player.x, player.y) < (player.vehicle >= 0 ? 23 : 13)) { b.life = 0; playerHit(11); }
    });
    shots = shots.filter(b => b.life > 0); particles.forEach(p => { p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.life -= dt; }); particles = particles.filter(p => p.life > 0);
    camera.x = clamp(player.x - vw / 2, 0, W - vw); camera.y = clamp(player.y - vh / 2, 0, H - vh);
    $('center-prompt').textContent = !v && vehicles.some(c => dist(player.x, player.y, c.x, c.y) < 56) ? 'PRESIONA E PARA CONDUCIR' : v ? 'PRESIONA E PARA BAJAR' : '';
    updateUI();
  }
  function captureDistrict() {
    const d = districts[districtIndex]; d.captured = true; cash += 1200; player.capture = 0; player.armor = Math.min(100, player.armor + 20); districtIndex++;
    if (districtIndex >= 3) { $('win-copy').textContent = 'Capturaste los tres distritos, eliminaste ' + kills + ' rivales y cobraste $' + cash.toLocaleString('en-US') + '.'; $('win-screen').classList.remove('hidden'); paused = true; }
    else {
      notify('TERRITORIO TOMADO · +$1,200 · REFUERZOS ALIADOS');
      const next = districts[districtIndex];
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI + .4;
        addEnemy(next.x + Math.cos(a) * 160, next.y + Math.sin(a) * 160, districtIndex, next.count++);
        next.guards++;
      }
    }
    updateUI();
  }
  function resetOperation() {
    player.x = 990; player.y = 910; player.angle = -0.3; player.health = 100; player.armor = 65; player.ammo = 24; player.reserve = 96; player.vehicle = -1; player.capture = 0; player.reload = 0; player.fire = 0; player.invuln = 0;
    cash = 2450; kills = 0; districtIndex = 0; shots = []; particles = []; elapsed = 0; gameTime = 21.66; weatherIndex = 0; rain = false; weatherTick = 0; toastTimer = 0; touch.x = 0; touch.y = 0; touch.fire = false; mouse.down = false; mouse.active = false; radioIndex = 0;
    $('toast').classList.remove('show');
    $('radio-name').textContent = 'MARA “SWITCH” VEGA'; $('radio-line').textContent = '«No hay salida fácil. Haz que cuente.»';
    $('pause-screen').querySelector('h2').textContent = 'PAUSA TÁCTICA';
    $('pause-screen').querySelector('p').textContent = 'La calle puede esperar. Tus rivales no.';
    $('resume-button').classList.remove('hidden');
    districts.forEach((d, i) => { d.captured = false; d.guards = d.count = i === 0 ? 5 : 6; });
    enemies = []; districts.forEach((d, di) => { for (let i = 0; i < d.count; i++) { const a = i * TAU / d.count + di * .7, r = 88 + (i % 2) * 33; addEnemy(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r, di, i); } });
    const initialVehicleState = [
      [840, 875, -0.45, false], [575, 450, 0.6, false],
      [1420, 950, -1.1, false], [1900, 1450, 0.3, false]
    ];
    vehicles.forEach((v, i) => { v.x = initialVehicleState[i][0]; v.y = initialVehicleState[i][1]; v.angle = initialVehicleState[i][2]; v.occupied = initialVehicleState[i][3]; });
    updateUI();
  }
  function enterVehicle() {
    if (player.vehicle >= 0) { const v = vehicles[player.vehicle]; v.occupied = false; player.vehicle = -1; player.x += 25; notify('A PIE · ' + v.name); return; }
    let chosen = -1, nearest = 58;
    vehicles.forEach((v, i) => { const d = dist(player.x, player.y, v.x, v.y); if (d < nearest) { nearest = d; chosen = i; } });
    if (chosen >= 0) { player.vehicle = chosen; vehicles[chosen].occupied = true; player.x = vehicles[chosen].x; player.y = vehicles[chosen].y; notify('AL VOLANTE · ' + vehicles[chosen].name); }
  }
  function startGame() {
    $('start-screen').classList.add('hidden'); $('pause-screen').classList.add('hidden'); $('win-screen').classList.add('hidden');
    paused = false; running = true; mouse.down = false; touch.fire = false; keys = Object.create(null); last = performance.now();
  }
  function togglePause() { if (!running || (paused && player.health <= 0)) return; paused = !paused; $('pause-screen').classList.toggle('hidden', !paused); }
  canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.active = true; });
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { mouse.down = true; canvas.setPointerCapture(e.pointerId); } });
  window.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') mouse.down = false; });
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(); keys[k] = true;
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (k === 'e' && !e.repeat && running && !paused) enterVehicle();
    if (k === 'r' && !e.repeat && running && !paused) beginReload();
    if ((k === 'escape' || k === 'p') && !e.repeat) togglePause();
    if (k === 'enter' && !running) startGame();
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  $('deploy-button').addEventListener('click', startGame);
  $('resume-button').addEventListener('click', () => { paused = false; $('pause-screen').classList.add('hidden'); });
  $('restart-button').addEventListener('click', () => { resetOperation(); startGame(); });
  $('continue-button').addEventListener('click', () => { $('win-screen').classList.add('hidden'); paused = false; });
  $('pause-button').addEventListener('click', togglePause);
  $('sound-toggle').addEventListener('click', () => { soundOn = !soundOn; $('sound-toggle').style.color = soundOn ? 'var(--lime)' : ''; notify(soundOn ? 'RADIO DE BANDA ACTIVADA' : 'RADIO SILENCIADA'); });
  $('radio-button').addEventListener('click', () => {
    const lines = [['MARA “SWITCH” VEGA', '«No hay salida fácil. Haz que cuente.»'], ['MARA “SWITCH” VEGA', '«Punto caliente al noreste. No te quedes quieto.»'], ['MARA “SWITCH” VEGA', '«Cuando caiga el jefe, la banda se dispersa.»']];
    radioIndex = (radioIndex + 1) % lines.length; $('radio-name').textContent = lines[radioIndex][0]; $('radio-line').textContent = lines[radioIndex][1];
  });
  const stick = $('stick'), knob = stick.querySelector('.stick-knob'); let stickPointer = null;
  function moveStick(e) { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy, max = 31, len = Math.hypot(dx, dy); if (len > max) { dx = dx / len * max; dy = dy / len * max; } touch.x = dx / max; touch.y = dy / max; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  stick.addEventListener('pointerdown', e => { stickPointer = e.pointerId; stick.setPointerCapture(e.pointerId); moveStick(e); });
  stick.addEventListener('pointermove', e => { if (stickPointer === e.pointerId) moveStick(e); });
  function resetStick(e) { if (stickPointer === e.pointerId) { stickPointer = null; touch.x = 0; touch.y = 0; knob.style.transform = ''; } }
  stick.addEventListener('pointerup', resetStick); stick.addEventListener('pointercancel', resetStick);
  const fireTouch = $('fire-touch'); fireTouch.addEventListener('pointerdown', e => { e.preventDefault(); touch.fire = true; fireTouch.setPointerCapture(e.pointerId); });
  fireTouch.addEventListener('pointerup', () => touch.fire = false); fireTouch.addEventListener('pointercancel', () => touch.fire = false);
  $('interact-touch').addEventListener('pointerdown', e => { e.preventDefault(); if (!paused) enterVehicle(); });
  function frame(now) {
    if (!last) last = now; const dt = Math.min(.04, (now - last) / 1000); last = now;
    if (running && !paused) update(dt); drawScene(now);
    fpsFrames++; fpsClock += dt; if (fpsClock > .6) { $('fps').textContent = Math.round(fpsFrames / fpsClock); fpsFrames = 0; fpsClock = 0; }
    requestAnimationFrame(frame);
  }
  resize(); updateUI(); requestAnimationFrame(frame);
})();
