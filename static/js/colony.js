// The colony game: drawing the system, the panels and the controls. The rules live in colony-sim.js.
(() => {
'use strict';
const C = window.Colony, { P, TECHS } = C;
const $ = id => document.getElementById(id);
const RATE = { 1: 0.1, 4: 0.4, 12: 1.2 };               // game years per real second
const TILT = 0.82, YOU = '#5ad2ff', RIVAL = '#ff6bd0';
const LOOK = {
    cinder: ['#e0773a', '#3d1409'], ember: ['#e8b56e', '#5a3416'], nova: ['#5aa8f0', '#0e2c55'], vesper: ['#63c2b0', '#0b3535'],
    rust: ['#dc8556', '#4a1f10'], tern: ['#aeb4c6', '#2a2e3e'], halcyon: ['#e3f3fc', '#38566e'], frost: ['#d3e6f4', '#37546b'],
};
const TIER = { garden: 'Garden world', harsh: 'Harsh world', barren: 'Barren world' };
const TIER_HELP = { garden: 'Life like ours can thrive here.', harsh: 'People can live, but only under domes.', barren: 'Only a small outpost is possible.' };

const view = $('view'), ctx = view.getContext('2d'), portrait = $('portrait'), pctx = portrait.getContext('2d');
const effects = createEffects();
let g, speed = 0, selected = 'ember', mode = null, lastAlerts = 0, started = false, guideUntil = 0, logSig = '', actSig = '', techSig = '', rivalSig = '', helpOverride = '', confirmWar = false;
let W, H, dpr, cx, cy, k, bg;
const scr = {};                                           // where each world is on screen this frame

// ---------- setup ----------
function seededRng(str) { let h = 1779033703; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } let a = h; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function newGame() {
    const q = new URLSearchParams(location.search);
    g = C.createGame({ seed: q.get('seed') ? +q.get('seed') : Math.floor(Math.random() * 1e9), personality: q.get('rival') || undefined });
    for (const w of g.worlds) {                           // fixed spots for city lights, on the side facing away from the star
        const r = seededRng(w.id); w.pts = [];
        while (w.pts.length < 260) { const x = 0.05 + r() * 0.95, y = r() * 2 - 1; if (x * x + y * y < 0.84) w.pts.push({ x, y }); }
    }
    speed = 0; started = false; mode = null; selected = 'ember'; lastAlerts = 0; guideUntil = 0; helpOverride = '';
    logSig = actSig = techSig = rivalSig = '';
    effects.clear();
    $('end').hidden = true; $('tech-card').hidden = true; $('rival-card').hidden = true; $('proposal').hidden = true;
    setSpeed(0);
}

function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    view.width = Math.round(W * dpr); view.height = Math.round(H * dpr);
    const narrow = W <= 900;
    cx = narrow ? W / 2 : (W - 340) / 2 + 0; cy = narrow ? H * 0.3 : H / 2 - 6;
    const rMax = Math.min(cx - 36, (narrow ? H * 0.26 : H / 2 - 72) / TILT);
    k = Math.max(60, rMax) / Math.pow(9.5, 0.55);
    bg = document.createElement('canvas'); bg.width = W; bg.height = H;
    const b = bg.getContext('2d'), r = seededRng('stars');
    for (let i = 0; i < 320; i++) { const s = r(), a = 0.25 + r() * 0.6; b.fillStyle = s < 0.15 ? `rgba(255,200,160,${a})` : s < 0.3 ? `rgba(170,200,255,${a})` : `rgba(235,240,255,${a})`; b.beginPath(); b.arc(r() * W, r() * H, r() < 0.04 ? 1.5 : 0.8, 0, 7); b.fill(); }
}

// Orbits are squeezed (radius grows like distance^0.55) so Frost at 9.5 AU and Cinder at 0.4 AU both fit.
function toScreen(x, y) {
    const r = Math.hypot(x, y); if (r < 1e-6) return { x: cx, y: cy };
    const s = k * Math.pow(r, 0.55) / r;
    return { x: cx + x * s, y: cy + y * s * TILT };
}

// ---------- drawing ----------
function drawBody(c, x, y, r, w, sun, detail) {
    const look = LOOK[w.id];
    c.save();
    c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
    const gr = c.createRadialGradient(x + sun.x * r * 0.45, y + sun.y * r * 0.45, r * 0.1, x, y, r * 1.15);
    gr.addColorStop(0, look[0]); gr.addColorStop(1, look[1]);
    c.fillStyle = gr; c.fillRect(x - r, y - r, 2 * r, 2 * r);
    if (detail) {                                         // a few patches of land and cloud
        const rr = seededRng('land' + w.id);
        for (let i = 0; i < 9; i++) {
            const px = x + (rr() * 2 - 1) * r * 0.8, py = y + (rr() * 2 - 1) * r * 0.8;
            c.fillStyle = (w.id === 'nova' || w.id === 'vesper') && i % 2 ? 'rgba(70,150,80,0.42)' : i % 3 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
            c.beginPath(); c.ellipse(px, py, r * (0.16 + rr() * 0.28), r * (0.1 + rr() * 0.2), rr() * 3, 0, 7); c.fill();
        }
    }
    const sh = c.createLinearGradient(x + sun.x * r, y + sun.y * r, x - sun.x * r, y - sun.y * r);
    sh.addColorStop(0.32, 'rgba(0,0,10,0)'); sh.addColorStop(0.82, 'rgba(0,0,14,0.8)');
    c.fillStyle = sh; c.fillRect(x - r, y - r, 2 * r, 2 * r);
    if (w.owner && w.pop > 1) {                           // lights on the night side: more people, more lights
        const n = Math.min(w.pts.length, Math.floor(w.pop * (detail ? 2.2 : 0.55))), ax = -sun.x, ay = -sun.y;
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = 'rgba(255, 222, 140, 0.95)';
        const s = detail ? 1.5 : 0.9;
        for (let i = 0; i < n; i++) { const p = w.pts[i]; c.fillRect(x + (ax * p.x - ay * p.y) * r * 0.97 - s / 2, y + (ay * p.x + ax * p.y) * r * 0.97 - s / 2, s, s); }
    }
    c.restore();
    if (w.air >= 0.25) {                                  // thin glow for worlds with air
        c.save(); c.globalCompositeOperation = 'lighter';
        const a = c.createRadialGradient(x, y, r * 0.92, x, y, r * 1.22);
        const col = w.tier === 'garden' ? '90,160,255' : w.tier === 'harsh' ? '255,170,110' : '200,210,230';
        a.addColorStop(0, `rgba(${col},0.35)`); a.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = a; c.beginPath(); c.arc(x, y, r * 1.22, 0, 7); c.fill(); c.restore();
    }
}

function drawFleet(f) {
    const t = Math.min(1, (g.year - f.t0) / (f.t1 - f.t0)), mix = (u) => ({ x: f.p0.x + (f.p1.x - f.p0.x) * u, y: f.p0.y + (f.p1.y - f.p0.y) * u });
    const col = f.civ === 'you' ? YOU : RIVAL, here = mix(t), s = toScreen(here.x, here.y), ahead = toScreen(mix(Math.min(1, t + 0.03)).x, mix(Math.min(1, t + 0.03)).y);
    ctx.save();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.setLineDash([3, 5]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(s.x, s.y);
    for (let i = 1; i <= 14; i++) { const u = t + (1 - t) * i / 14, p = toScreen(mix(u).x, mix(u).y); ctx.lineTo(p.x, p.y); }
    ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    const back = toScreen(mix(Math.max(0, t - 0.08)).x, mix(Math.max(0, t - 0.08)).y);   // a short glowing trail
    const tr = ctx.createLinearGradient(back.x, back.y, s.x, s.y); tr.addColorStop(0, 'rgba(255,255,255,0)'); tr.addColorStop(1, col);
    ctx.strokeStyle = tr; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(back.x, back.y); ctx.lineTo(s.x, s.y); ctx.stroke();
    const ang = Math.atan2(ahead.y - s.y, ahead.x - s.x);
    ctx.translate(s.x, s.y); ctx.rotate(ang); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8;
    ctx.beginPath();
    if (f.kind === 'war') { ctx.moveTo(8, 0); ctx.lineTo(-5, 5); ctx.lineTo(-2, 0); ctx.lineTo(-5, -5); }
    else { ctx.moveTo(6, 0); ctx.lineTo(0, 4); ctx.lineTo(-5, 0); ctx.lineTo(0, -4); }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    if (f.kind === 'war') { ctx.fillStyle = col; ctx.font = '11px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(f.ships + ' ships', s.x, s.y - 12); }
}

function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(bg, 0, 0);
    // orbit rings
    ctx.lineWidth = 1;
    for (const w of g.worlds) { ctx.strokeStyle = 'rgba(190,205,255,0.1)'; ctx.beginPath(); ctx.ellipse(cx, cy, k * Math.pow(w.a, 0.55), k * Math.pow(w.a, 0.55) * TILT, 0, 0, 7); ctx.stroke(); }
    // the star
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    let s = ctx.createRadialGradient(cx, cy, 4, cx, cy, 64); s.addColorStop(0, 'rgba(255,220,150,0.9)'); s.addColorStop(0.25, 'rgba(255,170,80,0.35)'); s.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = s; ctx.beginPath(); ctx.arc(cx, cy, 64, 0, 7); ctx.fill(); ctx.restore();
    s = ctx.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, 20); s.addColorStop(0, '#fff6dc'); s.addColorStop(1, '#ffb04d');
    ctx.fillStyle = s; ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 7); ctx.fill();
    // worlds
    ctx.textAlign = 'center';
    for (const w of g.worlds) {
        const p = C.posOf(w, g.year), q = toScreen(p.x, p.y), r = w.size * (W < 900 ? 0.8 : 1);
        scr[w.id] = { x: q.x, y: q.y, r };
        const dx = cx - q.x, dy = cy - q.y, d = Math.hypot(dx, dy) || 1, sun = { x: dx / d, y: dy / d };
        drawBody(ctx, q.x, q.y, r, w, sun, false);
        if (w.owner) { ctx.strokeStyle = w.owner === 'you' ? YOU : RIVAL; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, r + 3, 0, 7); ctx.stroke(); }
        if (w.id === selected) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(q.x, q.y, r + 9, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
        if (!started && w.id === 'ember') { const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260); ctx.strokeStyle = `rgba(255,180,92,${0.4 + 0.6 * pulse})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, r + 13 + pulse * 5, 0, 7); ctx.stroke(); }
        ctx.font = '600 12px Inter, sans-serif'; ctx.fillStyle = 'rgba(233,236,248,0.95)'; ctx.shadowColor = '#000'; ctx.shadowBlur = 6;
        ctx.fillText(w.name, q.x, q.y + r + 17);
        if (w.owner) { ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = w.owner === 'you' ? YOU : RIVAL; ctx.fillText(Math.round(w.pop) + ' M' + (w.ships ? '   \u25B2' + w.ships + (w.ships === 1 ? ' warship' : ' warships') : ''), q.x, q.y + r + 30); }
        ctx.shadowBlur = 0;
    }
    // the asteroid on its way
    const im = g.impact;
    if (im.warned && !im.done) {
        const t = scr[im.target], u = Math.min(1, (g.year - (im.year - 1.5)) / 1.5), ax = t.x + (1 - u) * 260, ay = t.y - (1 - u) * 170;
        ctx.strokeStyle = 'rgba(255,154,130,0.5)'; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#c9b8a8'; ctx.beginPath(); ctx.arc(ax, ay, 4.5, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,154,130,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 16 + 3 * Math.sin(performance.now() / 160), 0, 7); ctx.stroke();
    }
    for (const f of g.fleets) drawFleet(f);
    effects.draw(ctx, toScreen, 38, TILT);
}

// ---------- the side panels ----------
const fmt1 = n => n >= 100 ? Math.round(n) : n.toFixed(1);
function btn(parent, label, run, opts = {}) {
    const b = document.createElement('button'); b.textContent = label;
    if (opts.primary) b.className = 'primary'; if (opts.danger) b.className = 'danger';
    b.disabled = !!opts.disabled; b.onclick = run; parent.append(b); return b;
}
function say(text) { helpOverride = text; $('w-help').textContent = text; }

function colonyAction(id) {
    const r = C.sendColony(g, 'you', id);
    if (!r.ok) return say(r.reason);
    if (!started) { started = true; setSpeed(1); }
}
function startAim(from, count) { mode = { from, count }; view.classList.add('aim'); actSig = ''; }
function cancelAim() { mode = null; view.classList.remove('aim'); actSig = ''; }

function worldCard() {
    const w = g.byId[selected], y = C.summary(g, 'you'), mat = g.civs.you.mat;
    $('w-name').textContent = w.name;
    $('w-tag').textContent = TIER[w.tier] + ' \u00B7 ' + (w.owner === 'you' ? 'yours' : w.owner === 'rival' ? 'the Concord\u2019s' : 'unclaimed') + ' \u00B7 ' + w.a.toFixed(2) + ' AU from the star';
    $('w-pop').textContent = w.owner ? Math.round(w.pop) + ' M' : '\u2013';
    const cap = C.capOf(g, w, w.owner || 'you');
    $('w-cap').textContent = cap + ' M';
    $('w-temp').textContent = Math.round(w.temp - 273.15) + ' \u00B0C';
    $('w-note').textContent = w.note + ' ' + TIER_HELP[w.tier];
    // buttons depend on the situation; rebuild only when that changes
    const acts = [];
    let help = '';
    if (mode) { acts.push({ label: 'Cancel', run: cancelAim }); help = 'Click the world these ' + mode.count + ' warship' + (mode.count > 1 ? 's' : '') + ' should fly to.'; }
    else if (!w.owner) {
        const c = C.canSendColony(g, 'you', w.id);
        acts.push({ label: 'Send a colony ship (' + P.shipCost + ' materials)', primary: true, disabled: !c.ok, run: () => colonyAction(w.id) });
        help = c.ok ? 'Leaves ' + c.source.name + ' and takes ' + c.time.toFixed(1) + ' years. This is a Hohmann transfer: the cheapest path between two circular orbits. Simplified, since real launches also wait for the planets to line up.' : c.reason;
    } else if (w.owner === 'you') {
        acts.push({ label: 'Build a warship (' + P.warCost + ' materials)', disabled: mat < P.warCost, run: () => { C.buildShip(g, 'you', w.id); actSig = ''; } });
        if (w.ships > 0) acts.push({ label: 'Send ' + (w.ships > 1 ? 'all ' + w.ships + ' warships' : 'the warship') + '\u2026', run: () => startAim(w.id, w.ships) });
        if (w.ships > 3) acts.push({ label: 'Send half\u2026', run: () => startAim(w.id, Math.floor(w.ships / 2)) });
        help = 'Defence of this world: ' + Math.round(C.defenceOf(g, w)) + ' (people count for a little, each warship for ' + Math.round(P.warPower * (g.civs.you.techs.has('arms') ? P.arms : 1)) + '). ' + (w.ships ? w.ships + ' warship' + (w.ships > 1 ? 's are' : ' is') + ' stationed here.' : 'No warships are stationed here.');
    } else {
        const src = C.owned(g, 'you').sort((a, b) => b.ships - a.ships)[0];
        if (g.war && src && src.ships > 0) {
            const c = C.canSendFleet(g, 'you', src.id, w.id);
            acts.push({ label: 'Attack with ' + src.ships + ' warship' + (src.ships > 1 ? 's' : '') + ' from ' + src.name, danger: true, disabled: !c.ok, run: () => { const r = C.sendFleet(g, 'you', src.id, w.id); if (!r.ok) say(r.reason); } });
        }
        help = (g.war ? 'You are at war. ' : 'You are at peace. Declare war from the Concord card to attack. ') + 'Their defence is about ' + (Math.round(C.defenceOf(g, w) / 5) * 5) + '. Your attack succeeds if your fleet strength beats it.';
        if (g.war && (!src || src.ships < 1)) help += ' You have no warships yet.';
    }
    const sig = JSON.stringify([selected, acts.map(a => [a.label, !!a.disabled])]);
    if (sig !== actSig) {
        actSig = sig; const box = $('w-actions'); box.textContent = '';
        for (const a of acts) btn(box, a.label, a.run, a);
        helpOverride = '';
    }
    if (!helpOverride) $('w-help').textContent = help;
    drawPortrait(w);
}

function drawPortrait(w) {
    const c = pctx, Wd = portrait.width, Hd = portrait.height, r = 66, x = Wd * 0.58, y = Hd / 2;
    c.clearRect(0, 0, Wd, Hd); c.fillStyle = '#02030a'; c.fillRect(0, 0, Wd, Hd);
    const rr = seededRng('pstars'); for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(235,240,255,${0.2 + rr() * 0.5})`; c.fillRect(rr() * Wd, rr() * Hd, 1.2, 1.2); }
    const star = c.createRadialGradient(0, y, 2, 0, y, 70); star.addColorStop(0, 'rgba(255,200,120,0.55)'); star.addColorStop(1, 'rgba(255,150,60,0)');
    c.fillStyle = star; c.fillRect(0, 0, 120, Hd);
    drawBody(c, x, y, r, w, { x: -1, y: -0.12 }, true);
    if (w.owner) { c.strokeStyle = w.owner === 'you' ? YOU : RIVAL; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + 4, 0, 7); c.stroke(); }
    for (let i = 0; i < Math.min(w.ships, 12); i++) {      // warships circling the world
        const a = 0.4 + i * (2 * Math.PI / Math.max(w.ships, 6)), px = x + Math.cos(a) * (r + 18), py = y + Math.sin(a) * (r * 0.45 + 12);
        c.save(); c.translate(px, py); c.rotate(a + Math.PI / 2); c.fillStyle = w.owner === 'you' ? YOU : RIVAL; c.beginPath(); c.moveTo(0, -6); c.lineTo(4, 4); c.lineTo(0, 1); c.lineTo(-4, 4); c.fill(); c.restore();
    }
}

function techCard() {
    const you = g.civs.you, sig = JSON.stringify([...you.techs, Math.floor(you.sci * 2)]);
    if (sig === techSig) return; techSig = sig;
    const ul = $('techs'); ul.textContent = '';
    for (const t of TECHS) {
        const li = document.createElement('li'), have = you.techs.has(t.id), locked = t.needs && !you.techs.has(t.needs);
        if (have) { li.className = 'have'; const b = document.createElement('b'); b.textContent = t.name; li.append(b); }
        else btn(li, t.name + ' \u2013 ' + t.cost + ' points', () => { const r = C.research(g, 'you', t.id); if (!r.ok) say(r.reason); techSig = ''; }, { disabled: locked || you.sci < t.cost });
        const s = document.createElement('small'); s.textContent = t.text; li.append(s); ul.append(li);
    }
}

function rivalCard() {
    const per = C.PERSONALITIES[g.personality];
    $('r-personality').textContent = per.label + ': ' + per.text + ' It plays by the same rules as you.';
    $('r-fill').style.left = ((g.rel + 100) / 2) + '%';
    const status = g.war ? 'At war since year ' + Math.floor(g.warSince) + '.' : g.trade ? 'Trade pact: both sides earn 25% more materials.' : 'At peace.';
    $('r-status').textContent = status + ' They hold ' + C.summary(g, 'rival').worlds + (C.summary(g, 'rival').worlds === 1 ? ' world and ' : ' worlds and ') + C.summary(g, 'rival').ships + ' warships.';
    const sig = JSON.stringify([confirmWar, g.war, g.trade, g.rel > 5, g.rel > -5, g.civs.you.mat >= 6]);
    if (sig === rivalSig) return; rivalSig = sig;
    const box = $('r-actions'); box.textContent = '';
    const run = a => () => { const r = C.diplomacy(g, a); $('r-help').textContent = r.ok ? '' : r.reason; rivalSig = ''; };
    btn(box, 'Send a gift (6 materials)', run('gift'), { disabled: g.civs.you.mat < 6 });
    if (g.war) btn(box, 'Ask for peace', run('peace'));
    else {
        if (g.trade) btn(box, 'End the trade pact', run('endTrade')); else btn(box, 'Propose a trade pact', run('trade'));
        btn(box, confirmWar ? 'Really declare war?' : 'Declare war', () => { if (!confirmWar) { confirmWar = true; rivalSig = ''; setTimeout(() => { confirmWar = false; rivalSig = ''; }, 4000); } else { confirmWar = false; run('war')(); } }, { danger: true });
    }
    $('r-help').textContent = g.war ? '' : 'Gifts raise their opinion of you. A friendly Concord is less likely to attack.';
}

function hud() {
    const y = C.summary(g, 'you'), r = C.summary(g, 'rival');
    $('year').textContent = 'Year ' + Math.floor(g.year) + ' of ' + P.eraEnds;
    $('mat').textContent = Math.floor(g.civs.you.mat); $('sci').textContent = fmt1(g.civs.you.sci);
    $('people').textContent = Math.round(y.pop) + ' M'; $('worlds').textContent = y.worlds;
    const hold = g.hold.you > 0 ? ' Holding for ' + g.hold.you.toFixed(1) + ' of ' + P.thriveHold + ' years.' : '';
    $('goal').innerHTML = 'Goal: hold <b>' + P.thriveWorlds + ' worlds</b> with <b>' + P.thrivePop + ' million people</b> for ' + P.thriveHold + ' years, before the Concord does. The Concord has ' + r.worlds + (r.worlds === 1 ? ' world and ' : ' worlds and ') + Math.round(r.pop) + ' M.' + hold + (y.worlds >= 3 && !g.civs.you.techs.has('terra') ? ' Outposts hold few people. Terraforming raises the limits.' : '');
    portrait.style.display = y.worlds >= 2 ? 'none' : '';
    if (y.worlds >= 2 && $('tech-card').hidden) { $('tech-card').hidden = false; $('rival-card').hidden = false; }
    // the guide
    let text = '';
    const mine = g.fleets.some(f => f.civ === 'you' && f.kind === 'colony');
    if (!started) text = 'Welcome. You lead the people of Nova, and time is paused. Ember is already selected. Press \u201CSend a colony ship\u201D to start your first new colony.';
    else if (mine && y.worlds < 2) text = 'Your colony ship is on its way. Press 4\u00D7 to speed up. Time drops back to 1\u00D7 by itself whenever something important happens.';
    else if (y.worlds >= 2 && !guideUntil) guideUntil = performance.now() + 16000;
    if (guideUntil && performance.now() < guideUntil && y.worlds >= 2) text = 'Colony founded. Materials build ships and research makes them better. The Concord shares this system, so watch the relations panel on the right. Click any world to see it.';
    if (mode) text = 'Click a world to send the fleet there. Esc cancels.';
    $('guide').hidden = !text; if (text) $('guide').textContent = text;
    // the log
    const lines = g.log.slice(-7), lsig = g.log.length + '|' + (lines.length ? lines[lines.length - 1].text : '');
    if (lsig !== logSig) { logSig = lsig; const box = $('log'); box.textContent = ''; for (const l of lines) { const p = document.createElement('p'); p.className = l.tone; const b = document.createElement('b'); b.textContent = 'Y' + Math.floor(l.year); p.append(b, document.createTextNode(l.text)); box.append(p); } }
    $('proposal').hidden = !g.proposal;
}

// ---------- controls ----------
function setSpeed(n) {
    speed = n;
    for (const b of document.querySelectorAll('#speed button')) b.setAttribute('aria-pressed', String(+b.dataset.speed === n));
}
for (const b of document.querySelectorAll('#speed button')) b.onclick = () => { setSpeed(+b.dataset.speed); if (+b.dataset.speed) started = true; };
addEventListener('keydown', e => {
    if (e.key === 'Escape') cancelAim();
    else if (e.key === ' ') { e.preventDefault(); setSpeed(speed ? 0 : 1); started = true; }
    else if (e.key === '1') setSpeed(1); else if (e.key === '2') setSpeed(4); else if (e.key === '3') setSpeed(12);
});
const pick = (mx, my) => { let best = null, bd = 1e9; for (const w of g.worlds) { const s = scr[w.id]; if (!s) continue; const d = Math.hypot(mx - s.x, my - s.y); if (d < s.r + 12 && d < bd) { bd = d; best = w; } } return best; };
view.addEventListener('click', e => {
    const w = pick(e.clientX, e.clientY);
    if (mode) {
        if (!w) return;
        const r = C.sendFleet(g, 'you', mode.from, w.id, mode.count);
        if (r.ok) { cancelAim(); selected = w.id; } else say(r.reason);
        return;
    }
    if (w) { selected = w.id; actSig = ''; helpOverride = ''; }
});
view.addEventListener('mousemove', e => {
    const w = pick(e.clientX, e.clientY), tip = $('tip');
    if (!w) { tip.hidden = true; return; }
    tip.hidden = false; tip.style.left = Math.min(e.clientX + 14, W - 260) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
    tip.textContent = ''; const b = document.createElement('b'); b.textContent = w.name; tip.append(b, document.createTextNode(TIER[w.tier] + ' \u00B7 ' + (w.owner === 'you' ? 'yours' : w.owner === 'rival' ? 'the Concord' : 'unclaimed')));
});
view.addEventListener('mouseleave', () => { $('tip').hidden = true; });
$('accept').onclick = () => C.diplomacy(g, 'acceptTrade');
$('decline').onclick = () => C.diplomacy(g, 'declineTrade');
$('again').onclick = () => newGame();
addEventListener('resize', layout);

// ---------- the loop ----------
function toEffects() {
    for (const e of g.fx.splice(0)) {
        const r = Math.hypot(e.x, e.y) || 1, v = 2 * Math.PI / Math.sqrt(r);
        effects.add(e.type === 'battle' ? 'shatter' : 'merge', e.x, e.y, -e.y / r * v, e.x / r * v);
    }
}
function endScreen() {
    const o = g.over, y = C.summary(g, 'you'), r = C.summary(g, 'rival');
    $('end').className = o.win ? '' : 'lose';
    $('end-kind').textContent = o.win ? 'You won' : 'You lost';
    $('end-title').textContent = o.title; $('end-text').textContent = o.text;
    const f = $('end-figs'); f.textContent = '';
    for (const [k2, v] of [['Years', Math.floor(g.year)], ['Your worlds', y.worlds], ['Your people', Math.round(y.pop) + ' M'], ['Their worlds', r.worlds]]) { const d = document.createElement('div'); const s = document.createElement('span'); s.textContent = k2; const b = document.createElement('b'); b.textContent = v; d.append(s, b); f.append(d); }
    $('end').hidden = false; setSpeed(0);
}
let last = performance.now();
function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    let years = 0;
    if (speed && !g.over) { years = dt * RATE[speed]; C.advance(g, years); }
    effects.update(dt, years); toEffects();
    if (g.alerts !== lastAlerts) { lastAlerts = g.alerts; if (speed > 1) setSpeed(1); }
    if (g.over && $('end').hidden) endScreen();
    draw(); hud(); worldCard();
    if (!$('tech-card').hidden) { techCard(); rivalCard(); }
    requestAnimationFrame(frame);
}

layout(); newGame();
window.__colony = { game: () => g, setSpeed, select: id => { selected = id; actSig = ''; }, newGame };
requestAnimationFrame(frame);
})();
