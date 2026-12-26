// The rules of the colony game, with no drawing. Runs in the browser and in node (for balance tests).
// Population is in millions. Time is in game years. Distances are in AU.
(function (root) {
'use strict';
const climateFn = typeof climate === 'function' ? climate : require('./climate.js').climate;

const P = {
    growth: 0.035,         // share of the population added per year when there is room
    income: 0.05,          // materials per million people per year
    science: 0.02,         // research points per million people per year
    shipCost: 8, warCost: 12, colonists: 8, minSource: 18, startMat: 10,
    caps: { garden: 100, harsh: 24, barren: 6 },
    terraCaps: { garden: 100, harsh: 70, barren: 18 },
    warPower: 10, arms: 1.5, tradeBonus: 1.25,
    peaceUntil: 45,        // the rival never starts a war before this year
    mobilise: 1.5,         // years between a war declaration and the first strike
    cooldown: 2,           // years between the rival's attacks
    thriveWorlds: 4, thrivePop: 150, thriveHold: 5, eraEnds: 220,
};

const TECHS = [
    { id: 'rockets', name: 'Better rockets', cost: 4, text: 'Ships fly 1.5 times faster.' },
    { id: 'ion', name: 'Ion drive', cost: 10, needs: 'rockets', text: 'Ships fly 2.4 times faster than at the start. Simplified: real ion engines push gently for months.' },
    { id: 'terra', name: 'Terraforming', cost: 12, text: 'Harsh worlds hold up to 70 million people and barren ones 18. A what-if: no one has ever terraformed a world.' },
    { id: 'arms', name: 'Warship armour and guns', cost: 8, text: 'Your warships are 1.5 times stronger.' },
];
const SPEED = { none: 1, rockets: 1.5, ion: 2.4 };

const WORLD_DEFS = [
    { id: 'cinder',  name: 'Cinder',  a: 0.40, air: 0.1, water: 0.0,  rich: 2.0, phase: 4.2, size: 7,  note: 'Scorched and packed with metal.' },
    { id: 'ember',   name: 'Ember',   a: 0.72, air: 1.2, water: 0.2,  rich: 1.2, phase: 1.1, size: 10, note: 'Hot and dry, under a thick sky.' },
    { id: 'nova',    name: 'Nova',    a: 1.00, air: 1.0, water: 0.68, rich: 1.0, phase: 0.0, size: 13, note: 'Mild, with oceans. A home for life like ours.' },
    { id: 'vesper',  name: 'Vesper',  a: 1.25, air: 2.3, water: 0.5,  rich: 1.0, phase: 2.6, size: 13, note: 'Thick air traps enough heat to keep it mild.' },
    { id: 'rust',    name: 'Rust',    a: 1.70, air: 2.0, water: 0.3,  rich: 1.2, phase: 5.3, size: 10, note: 'A cold desert under a thick sky.' },
    { id: 'tern',    name: 'Tern',    a: 3.00, air: 0.3, water: 0.3,  rich: 1.4, phase: 3.4, size: 9,  note: 'A frozen world rich in ore.' },
    { id: 'halcyon', name: 'Halcyon', a: 5.20, air: 0.2, water: 1.0,  rich: 1.0, phase: 0.8, size: 9,  note: 'A cold world with a deep ocean under ice.' },
    { id: 'frost',   name: 'Frost',   a: 9.50, air: 0.1, water: 0.9,  rich: 1.0, phase: 5.9, size: 8,  note: 'A distant ball of ice.' },
];

const PERSONALITIES = {
    warlord:      { label: 'Warlord',      text: 'Builds warships early and strikes when it feels strong.', war: -10, fleet: 8, reserve: 0 },
    trader:       { label: 'Trader',       text: 'Prefers trade. Fights only when pushed.',                 war: -50, fleet: 3, reserve: 6 },
    isolationist: { label: 'Isolationist', text: 'Expands slowly and rarely starts a war.',                 war: -80, fleet: 2, reserve: 10 },
};
const TECH_ORDER = {
    warlord: ['arms', 'rockets', 'ion', 'terra'], trader: ['rockets', 'terra', 'ion', 'arms'], isolationist: ['terra', 'rockets', 'ion', 'arms'],
};

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// ---- geometry ----
const angleOf = (w, year) => w.phase + 2 * Math.PI * year / Math.pow(w.a, 1.5);
const posOf = (w, year) => { const t = angleOf(w, year); return { x: w.a * Math.cos(t), y: w.a * Math.sin(t) }; };
// Hohmann transfer between circular orbits: half of an ellipse whose long axis spans both orbits
const hohmann = (r1, r2) => Math.max(0.12, 0.5 * Math.pow((r1 + r2) / 2, 1.5));

function createGame(opts = {}) {
    const rng = mulberry(opts.seed === undefined ? 1 : opts.seed);
    const keys = Object.keys(PERSONALITIES);
    const personality = opts.personality || keys[Math.floor(rng() * keys.length)];
    const worlds = WORLD_DEFS.map(d => {
        const w = { ...d, owner: null, pop: 0, ships: 0 };
        const c = climateFn({ distance: w.a, air: w.air, water: w.water });
        w.temp = c.temp;
        w.tier = c.habitable ? 'garden' : (c.temp >= 233 && c.temp <= 345 && w.air >= 0.15) ? 'harsh' : 'barren';
        return w;
    });
    const byId = Object.fromEntries(worlds.map(w => [w.id, w]));
    const mk = name => ({ name, mat: P.startMat, sci: 0, techs: new Set(), sentColony: 0 });
    const g = {
        year: 0, rng, worlds, byId, fleets: [], nextId: 1, log: [], fx: [], alerts: 0, over: null,
        civs: { you: mk('You'), rival: mk('The Vesper Concord') },
        personality, rel: PERSONALITIES[personality].war === -10 ? -10 : personality === 'trader' ? 10 : 0,
        war: false, warSince: 0, trade: false, proposal: null, hold: { you: 0, rival: 0 }, aiClock: 0,
        impact: { year: 40 + rng() * 30, warned: false, done: false, target: null },
        stats: { colonies: { you: 1, rival: 1 } },
    };
    byId.nova.owner = 'you'; byId.nova.pop = 35;
    byId.vesper.owner = 'rival'; byId.vesper.pop = 35;
    note(g, 'Your world Nova has 35 million people. Send a colony ship to start your first new colony.', 'good');
    return g;
}

function note(g, text, tone, important) { g.log.push({ year: g.year, text, tone: tone || '' }); if (g.log.length > 80) g.log.shift(); if (important) g.alerts++; }

// ---- queries ----
const other = civ => civ === 'you' ? 'rival' : 'you';
const owned = (g, civ) => g.worlds.filter(w => w.owner === civ);
const capOf = (g, w, civ) => (g.civs[civ || w.owner] && g.civs[civ || w.owner].techs.has('terra') ? P.terraCaps : P.caps)[w.tier];
const speedOf = (g, civ) => { const t = g.civs[civ].techs; return t.has('ion') ? SPEED.ion : t.has('rockets') ? SPEED.rockets : SPEED.none; };
const armsOf = (g, civ) => g.civs[civ].techs.has('arms') ? P.arms : 1;
const travelTime = (g, civ, from, to) => hohmann(from.a, to.a) / speedOf(g, civ);
function summary(g, civ) {
    const ws = owned(g, civ);
    return { worlds: ws.length, pop: ws.reduce((s, w) => s + w.pop, 0), ships: ws.reduce((s, w) => s + w.ships, 0) + g.fleets.filter(f => f.civ === civ && f.kind === 'war').reduce((s, f) => s + f.ships, 0) };
}
const incoming = (g, civ, id) => g.fleets.some(f => f.civ === civ && f.kind === 'colony' && f.to === id);
const defenceOf = (g, w) => 4 + w.pop / 5 + w.ships * P.warPower * armsOf(g, w.owner);

function sourceFor(g, civ, target) {
    let best = null, bt = Infinity;
    for (const w of owned(g, civ)) if (w.pop >= P.minSource) { const t = travelTime(g, civ, w, target); if (t < bt) { bt = t; best = w; } }
    return best;
}

// ---- actions (the same ones for you and for the rival) ----
function canSendColony(g, civ, id) {
    const t = g.byId[id], c = g.civs[civ];
    if (!t || t.owner) return { ok: false, reason: 'Someone already lives here.' };
    if (incoming(g, civ, id)) return { ok: false, reason: 'A colony ship is already on its way.' };
    const src = sourceFor(g, civ, t);
    if (!src) return { ok: false, reason: 'No world has ' + P.minSource + ' million people to spare yet.' };
    if (c.mat < P.shipCost) return { ok: false, reason: 'Needs ' + P.shipCost + ' materials.', source: src };
    return { ok: true, source: src, time: travelTime(g, civ, src, t) };
}
function sendColony(g, civ, id) {
    const chk = canSendColony(g, civ, id);
    if (!chk.ok) return chk;
    const t = g.byId[id], src = chk.source, c = g.civs[civ];
    c.mat -= P.shipCost; src.pop -= P.colonists;
    launch(g, { civ, kind: 'colony', ships: 0, colonists: P.colonists, from: src.id, to: id });
    if (civ === 'you') note(g, 'A colony ship leaves ' + src.name + ' for ' + t.name + '. It will take ' + chk.time.toFixed(1) + ' years.');
    else note(g, 'The Concord launches a colony ship toward ' + t.name + '.', '', false);
    return { ok: true };
}
function launch(g, f) {
    const from = g.byId[f.from], to = g.byId[f.to], T = travelTime(g, f.civ, from, to);
    Object.assign(f, { id: g.nextId++, t0: g.year, t1: g.year + T, p0: posOf(from, g.year), p1: posOf(to, g.year + T) });
    g.fleets.push(f);
}
function buildShip(g, civ, id) {
    const w = g.byId[id], c = g.civs[civ];
    if (!w || w.owner !== civ) return { ok: false, reason: 'Build ships at one of your worlds.' };
    if (c.mat < P.warCost) return { ok: false, reason: 'Needs ' + P.warCost + ' materials.' };
    c.mat -= P.warCost; w.ships++;
    return { ok: true };
}
function canSendFleet(g, civ, fromId, toId, count) {
    const f = g.byId[fromId], t = g.byId[toId];
    if (!f || f.owner !== civ || f.ships < 1) return { ok: false, reason: 'No warships here.' };
    if (!t || t.id === f.id) return { ok: false, reason: 'Pick another world.' };
    if (t.owner && t.owner !== civ && !g.war) return { ok: false, reason: 'Declare war first.' };
    if (!t.owner) return { ok: false, reason: 'Warships only go to worlds that someone lives on.' };
    return { ok: true, time: travelTime(g, civ, f, t) };
}
function sendFleet(g, civ, fromId, toId, count) {
    const chk = canSendFleet(g, civ, fromId, toId);
    if (!chk.ok) return chk;
    const f = g.byId[fromId], n = Math.max(1, Math.min(f.ships, count || f.ships));
    f.ships -= n;
    launch(g, { civ, kind: 'war', ships: n, from: fromId, to: toId });
    if (civ === 'you') note(g, n + (n > 1 ? ' warships leave ' : ' warship leaves ') + f.name + ' for ' + g.byId[toId].name + '.');
    else if (g.byId[toId].owner === 'you') note(g, 'The Concord sends ' + n + (n > 1 ? ' warships' : ' warship') + ' against ' + g.byId[toId].name + '. They arrive in ' + chk.time.toFixed(1) + ' years.', 'bad', true);
    return { ok: true };
}
function research(g, civ, id) {
    const t = TECHS.find(x => x.id === id), c = g.civs[civ];
    if (!t || c.techs.has(id)) return { ok: false, reason: 'Already known.' };
    if (t.needs && !c.techs.has(t.needs)) return { ok: false, reason: 'Needs ' + TECHS.find(x => x.id === t.needs).name + ' first.' };
    if (c.sci < t.cost) return { ok: false, reason: 'Needs ' + t.cost + ' research points.' };
    c.sci -= t.cost; c.techs.add(id);
    if (civ === 'you') note(g, t.name + ' researched.', 'good');
    return { ok: true };
}

// ---- diplomacy ----
const clampRel = g => { g.rel = Math.max(-100, Math.min(100, g.rel)); };
function diplomacy(g, action) {
    const ai = PERSONALITIES[g.personality];
    if (action === 'gift') {
        if (g.civs.you.mat < 6) return { ok: false, reason: 'A gift costs 6 materials.' };
        g.civs.you.mat -= 6; g.civs.rival.mat += 6; g.rel += 10; clampRel(g);
        note(g, 'You send the Concord a gift of 6 materials.', 'good');
        return { ok: true };
    }
    if (action === 'trade') {
        if (g.war) return { ok: false, reason: 'Not while at war.' };
        if (g.trade) return { ok: false, reason: 'You already trade.' };
        if (g.rel < (g.personality === 'trader' ? -5 : 5)) return { ok: false, reason: 'The Concord does not trust you enough yet. A gift may help.' };
        g.trade = true; note(g, 'A trade pact begins. Both sides earn 25% more materials.', 'good', true);
        return { ok: true };
    }
    if (action === 'acceptTrade') { if (g.proposal) { g.proposal = null; g.trade = true; g.rel += 5; note(g, 'You accept the trade pact. Both sides earn 25% more materials.', 'good', true); } return { ok: true }; }
    if (action === 'declineTrade') { g.proposal = null; g.rel -= 3; return { ok: true }; }
    if (action === 'endTrade') { g.trade = false; g.rel -= 15; clampRel(g); note(g, 'You end the trade pact.'); return { ok: true }; }
    if (action === 'war') {
        if (g.war) return { ok: false, reason: 'You are already at war.' };
        declareWar(g, 'you');
        return { ok: true };
    }
    if (action === 'peace') {
        if (!g.war) return { ok: false, reason: 'You are not at war.' };
        const mine = summary(g, 'you').ships, theirs = summary(g, 'rival').ships;
        if (theirs > mine * 1.2 + 1 && g.year - g.warSince < 25) return { ok: false, reason: 'The Concord thinks it is winning and refuses.' };
        g.war = false; g.rel = -20; note(g, 'The war ends. Relations stay poor.', 'good', true);
        return { ok: true };
    }
    return { ok: false, reason: 'Unknown action.' };
}
function declareWar(g, by) {
    g.war = true; g.warSince = g.year; g.aiReady = g.year + P.mobilise; g.warned = false; g.trade = false; g.rel = Math.min(g.rel, -60); g.proposal = null;
    note(g, by === 'you' ? 'You declare war on the Concord.' : 'The Concord declares war on you!', 'bad', true);
}

// ---- the world moves ----
function arrive(g, f) {
    const to = g.byId[f.to], from = g.byId[f.from];
    if (f.kind === 'colony') {
        if (to.owner) {                                             // someone got there first
            if (from.owner === f.civ) from.pop += f.colonists;
            if (f.civ === 'you') note(g, 'The colony ship found ' + to.name + ' already settled and turned back.', 'bad', true);
            else note(g, 'The Concord\'s colony ship turned back from ' + to.name + '.');
            if (to.owner !== f.civ) { g.rel -= 6; clampRel(g); }
            return;
        }
        to.owner = f.civ; to.pop = f.colonists; to.ships = 0;
        if (f.civ === 'you') note(g, 'Colony founded on ' + to.name + '. ' + (to.tier === 'garden' ? 'Life should thrive here.' : to.tier === 'harsh' ? 'A harsh world: the colony lives under domes.' : 'A barren world: a small outpost.'), 'good', true);
        else note(g, 'The Concord settles ' + to.name + '.', '');
        const rivalWanted = g.fleets.some(o => o !== f && o.kind === 'colony' && o.to === to.id && o.civ !== f.civ);
        if (rivalWanted) { g.rel -= 6; clampRel(g); }
        return;
    }
    // warships
    if (to.owner === f.civ) { to.ships += f.ships; if (f.civ === 'you') note(g, 'The fleet reaches ' + to.name + '.'); return; }
    if (!to.owner || !g.war) { from.owner === f.civ ? from.ships += f.ships : (g.worlds.find(w => w.owner === f.civ) || { ships: 0 }).ships += f.ships; return; }
    const def = to.owner, att = f.civ, r = () => 0.8 + g.rng() * 0.4;
    const A = f.ships * P.warPower * armsOf(g, att) * r();
    const D = defenceOf(g, to) * r();
    const p = posOf(to, g.year);
    g.fx.push({ type: 'battle', x: p.x, y: p.y });
    if (A > D) {
        const left = Math.max(1, Math.round(f.ships * (1 - D / A)));
        to.ships = 0; to.pop = Math.max(1, to.pop * 0.5); to.owner = att; to.ships = left;
        note(g, att === 'you' ? 'Victory! You capture ' + to.name + '.' : 'The Concord captures ' + to.name + '!', att === 'you' ? 'good' : 'bad', true);
        g.fx.push({ type: 'capture', x: p.x, y: p.y });
    } else {
        to.ships = Math.max(0, Math.round(to.ships * (1 - A / D))); to.pop = Math.max(1, to.pop * 0.9);
        note(g, att === 'you' ? 'Your fleet is destroyed over ' + to.name + '.' : 'Your defenders beat back an attack on ' + to.name + '.', att === 'you' ? 'bad' : 'good', true);
    }
}

function step(g, dt) {
    if (g.over) return;
    const sub = Math.min(dt, 0.05);
    g.year += sub; dt = sub;
    // people and production
    for (const civ of ['you', 'rival']) {
        const c = g.civs[civ];
        for (const w of owned(g, civ)) {
            const cap = capOf(g, w, civ);
            w.pop = Math.max(0.5, w.pop + P.growth * w.pop * (1 - w.pop / cap) * dt);
            c.mat += w.pop * P.income * w.rich * (g.trade ? P.tradeBonus : 1) * dt;
            c.sci += w.pop * P.science * dt;
        }
    }
    // ships arriving
    for (const f of g.fleets.slice()) if (g.year >= f.t1) { g.fleets.splice(g.fleets.indexOf(f), 1); arrive(g, f); }
    // relations
    if (g.trade) { g.rel += 1.2 * dt; if (g.rel < -10) { g.trade = false; note(g, 'The Concord cancels the trade pact.', 'bad', true); } }
    else if (g.war) g.rel -= 2 * dt;
    else if (g.personality === 'warlord') g.rel -= 0.35 * dt;
    else g.rel += (0 - g.rel) * 0.02 * dt;
    clampRel(g);
    if (g.proposal && g.year - g.proposal.year > 6) g.proposal = null;
    // the asteroid
    const im = g.impact;
    if (!im.warned && g.year >= im.year - 1.5) {
        const pool = g.worlds.filter(w => w.owner);
        im.target = pool[Math.floor(g.rng() * pool.length)].id; im.warned = true;
        note(g, 'An asteroid is heading for ' + g.byId[im.target].name + '. It will hit in 1.5 years.', 'bad', true);
    }
    if (im.warned && !im.done && g.year >= im.year) {
        im.done = true; const w = g.byId[im.target], p = posOf(w, g.year);
        if (w.owner) { w.pop = Math.max(1, w.pop * 0.6); note(g, 'The asteroid hits ' + w.name + ' and kills 40% of its people.', 'bad', true); g.fx.push({ type: 'impact', x: p.x, y: p.y }); }
    }
    aiTick(g, dt);
    check(g, dt);
}

// ---- the rival plays by the same rules ----
function aiTick(g, dt) {
    g.aiClock += dt;
    if (g.aiClock < 0.5) return;
    g.aiClock = 0;
    const me = 'rival', c = g.civs[me], per = PERSONALITIES[g.personality];
    // research
    const next = TECH_ORDER[g.personality].map(id => TECHS.find(t => t.id === id)).find(t => !c.techs.has(t.id) && (!t.needs || c.techs.has(t.needs)));
    if (next && c.sci >= next.cost) research(g, me, next.id);
    if (!g.war && !g.warned && summary(g, me).ships >= 3 && g.rel <= per.war + 25 && g.year >= P.peaceUntil - 10) {
        g.warned = true; note(g, 'The Concord is massing warships and relations are souring. A gift may calm them, or build your own defences.', 'bad', true);
    }
    // trade offers and wars
    if (!g.war && !g.trade && !g.proposal && g.rel >= 15 && g.rng() < 0.2) { g.proposal = { type: 'trade', year: g.year }; note(g, 'The Concord offers you a trade pact.', 'good', true); }
    if (!g.war && g.year >= P.peaceUntil && g.rel <= per.war && summary(g, me).ships >= (g.personality === 'warlord' ? 3 : 2)) declareWar(g, me);
    // expand
    const mine = summary(g, me);
    const colonies = g.fleets.filter(f => f.civ === me && f.kind === 'colony').length;
    const free = g.worlds.filter(w => !w.owner && !incoming(g, me, w.id) && sourceFor(g, me, w));
    if (free.length && colonies < 2 && c.mat >= P.shipCost + per.reserve * 0.3) {
        const score = w => (P.caps[w.tier] + (c.techs.has('terra') ? P.terraCaps[w.tier] : 0)) * w.rich / (1 + travelTime(g, me, sourceFor(g, me, w), w));
        free.sort((a, b) => score(b) - score(a));
        sendColony(g, me, free[0].id);
    }
    // warships
    if (mine.ships < per.fleet && c.mat >= P.warCost + per.reserve && mine.worlds >= 2 || (mine.ships < 1 && c.mat >= P.warCost + 14)) {
        const home = owned(g, me).sort((a, b) => b.pop - a.pop)[0];
        if (home) buildShip(g, me, home.id);
    }
    // attack
    if (g.war) {
        const armed = owned(g, me).filter(w => w.ships >= 2).sort((a, b) => b.ships - a.ships)[0];
        const targets = owned(g, 'you').sort((a, b) => defenceOf(g, a) - defenceOf(g, b));
        const send = armed ? (armed.ships >= 4 ? armed.ships - 1 : armed.ships) : 0;      // a few ships stay home
        if (armed && targets.length && g.year >= g.aiReady && g.year >= (g.aiNext || 0) && send * P.warPower * armsOf(g, me) > defenceOf(g, targets[0]) * 1.35) {
            sendFleet(g, me, armed.id, targets[0].id, send); g.aiNext = g.year + P.cooldown;
        }
    }
}

// ---- who wins ----
function check(g, dt) {
    for (const civ of ['you', 'rival']) {
        const s = summary(g, civ);
        g.hold[civ] = (s.worlds >= P.thriveWorlds && s.pop >= P.thrivePop) ? g.hold[civ] + dt : 0;
        if (g.hold[civ] >= P.thriveHold) {
            g.over = civ === 'you'
                ? { win: true, kind: 'thrive', title: 'Your civilisation thrives', text: 'You hold ' + s.worlds + ' worlds with ' + Math.round(s.pop) + ' million people, and have held that for ' + P.thriveHold + ' years.' }
                : { win: false, kind: 'outgrown', title: 'The Concord outgrew you', text: 'The Concord holds ' + s.worlds + ' worlds with ' + Math.round(s.pop) + ' million people. Your civilisation survives, but only in its shadow.' };
            return;
        }
    }
    const mine = summary(g, 'you'), theirs = summary(g, 'rival');
    const flying = civ => g.fleets.some(f => f.civ === civ && f.kind === 'colony');
    if (mine.worlds === 0 && !flying('you')) g.over = { win: false, kind: 'extinct', title: 'Your civilisation is gone', text: 'Your last colony has fallen.' };
    else if (theirs.worlds === 0 && !flying('rival')) g.over = { win: true, kind: 'conquest', title: 'The Concord is conquered', text: 'You took every one of their worlds.' };
    else if (g.year >= P.eraEnds) {
        const score = s => s.pop + s.worlds * 15;
        g.over = score(mine) >= score(theirs)
            ? { win: true, kind: 'era', title: 'You lead at the end of the era', text: 'After ' + P.eraEnds + ' years your civilisation is larger than the Concord.' }
            : { win: false, kind: 'era', title: 'The Concord leads at the end of the era', text: 'After ' + P.eraEnds + ' years the Concord is larger than you.' };
    }
}

function advance(g, years) { let left = years; while (left > 1e-9 && !g.over) { const d = Math.min(left, 0.05); step(g, d); left -= d; } }

const api = { P, TECHS, PERSONALITIES, WORLD_DEFS, createGame, step, advance, posOf, angleOf, hohmann, summary, owned, capOf, defenceOf, travelTime, speedOf, canSendColony, sendColony, buildShip, canSendFleet, sendFleet, research, diplomacy, sourceFor, incoming };
if (typeof module !== 'undefined') module.exports = api; else root.Colony = api;
})(typeof window !== 'undefined' ? window : globalThis);
