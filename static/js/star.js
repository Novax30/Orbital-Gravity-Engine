// A star's mass decides its whole life. Numbers are rounded textbook values.
// The view zooms to fit each star: one screen unit is sqrt(light) AU, so the warm zone
// stays in the same place on screen while real distances and year lengths change.
// Colours follow surface temperature. `light` tints what falls on the planets.
const RED = { low: [0.72, 0.2, 0.05], mid: [1, 0.48, 0.18], high: [1, 0.76, 0.42], glow: [1, 0.36, 0.1] };
const BLUE = { low: [0.5, 0.64, 1], mid: [0.72, 0.83, 1], high: [0.93, 0.96, 1], glow: [0.4, 0.55, 1] };
const STARS = {
    dwarf: { label: 'Red dwarf', mass: 0.25, light: 0.01, life: 300000, rate: 50, radius: 0.08,
        look: { ...RED, grain: 13, spots: 1 }, shine: [1.05, 0.66, 0.45],
        fact: 'About 3,000 °C. Small and dim, it will burn far longer than the universe has existed.' },
    sun: { label: 'Sun-like', mass: 1, light: 1, life: 10000, rate: 50, radius: 0.11,
        look: { low: [0.95, 0.64, 0.28], mid: [1, 0.86, 0.56], high: [1, 0.97, 0.86], glow: [1, 0.78, 0.45], grain: 20, spots: 1 }, shine: [1, 0.98, 0.95],
        fact: 'About 5,500 °C. Steady for about 10 billion years, then a red giant.',
        old: { seconds: 30, myr: 1000, radius: 0.9, light: 1000, look: { ...RED, grain: 3.5, spots: 0 }, shine: [1.15, 0.68, 0.42],
            name: 'Red giant', fact: 'Swollen to about a hundred times wider and far brighter. Inner planets are swallowed, the rest scorched.' },
        end: 'nebula' },
    giant: { label: 'Giant', mass: 10, light: 5000, life: 25, rate: 25 / 90, radius: 0.15,
        look: { ...BLUE, grain: 14, spots: 0 }, shine: [0.8, 0.88, 1.12],
        fact: 'About 25,000 °C, blue-white and short-lived. Life has no time to start here.',
        old: { seconds: 15, myr: 2.5, radius: 0.34, light: 1.5, look: { ...RED, grain: 3.2, spots: 0 }, shine: [1.15, 0.68, 0.42],
            name: 'Red supergiant', fact: 'The fuel is running out. A supernova is coming.' },
        end: 'supernova', remnant: 'neutron', left: 1.4 },
    supergiant: { label: 'Supergiant', mass: 25, light: 80000, life: 7, rate: 7 / 60, radius: 0.18,
        look: { ...BLUE, grain: 11, spots: 0 }, shine: [0.75, 0.84, 1.15],
        fact: 'About 35,000 °C. It lives only a few million years.',
        old: { seconds: 12, myr: 0.7, radius: 0.42, light: 1.5, look: { ...RED, grain: 3, spots: 0 }, shine: [1.15, 0.66, 0.4],
            name: 'Red supergiant', fact: 'The core is about to collapse under its own gravity.' },
        end: 'collapse', remnant: 'blackhole', left: 20 },
    feeding: { label: 'Feeding black hole', mass: 10, light: 1, life: Infinity, rate: 50, radius: 0.22, left: 10, remnant: 'blackhole',
        feeding: 30000, look: { ...BLUE, grain: 10, spots: 0 }, shine: [1.3, 0.98, 0.74],
        fact: 'Its glowing gas is as bright as 30,000 Suns and boils planets away, even outside the red circle.' },
    quiet: { label: 'Quiet black hole', mass: 10, light: 1, life: Infinity, rate: 50, radius: 0.22, left: 10, remnant: 'blackhole',
        look: { ...BLUE, grain: 10, spots: 0 }, shine: [1, 1, 1], fact: '' },
};
const REMNANTS = {
    whitedwarf: { name: 'White dwarf', light: 0.002, radius: 0.045, shine: [0.32, 0.38, 0.5], look: { ...BLUE, grain: 9, spots: 0 },
        fact: 'The hot, Earth-sized core of the old star. It gives little light, so its planets freeze.' },
    neutron: { name: 'Neutron star (pulsar)', light: 1e-6, radius: 0.035, shine: [0.025, 0.035, 0.07], look: { ...BLUE, grain: 9, spots: 0 },
        fact: 'A city-sized spinning core. 86% of the mass was blown away at once, so nothing can hold the planets.' },
    blackhole: { name: 'Black hole', light: 1e-6, radius: 0.22, shine: [0.012, 0.016, 0.03], look: { ...BLUE, grain: 9, spots: 0 },
        fact: 'It gives off no light. Planets outside the red circle orbit safely in the dark. Cross the circle and tides tear them apart.' },
};
const NEBULA_SECONDS = 20, SUN_LEFT = 0.54;

function createStar(type) {
    const kind = STARS[type];
    const s = { type, kind, phase: kind.remnant === 'blackhole' && !kind.old ? 'blackhole' : 'main', age: 0, t: 0, since: 0, swallowed: 99, feed: kind.feeding ? 0.8 : type === 'supergiant' ? 0.6 : 0 };
    const mix = (a, b, p) => a + (b - a) * p;
    const swell = () => s.phase === 'old' ? Math.min(1, s.t / (kind.old.seconds * 0.8)) : 0;

    return Object.assign(s, {
        // how bright it is compared with its own steady life
        light() {
            if (kind.feeding) return kind.feeding;
            if (s.phase === 'main') return 1;
            if (s.phase === 'old') return Math.pow(kind.old.light, swell());
            if (s.phase === 'nebula') return mix(kind.old.light, 0.002, Math.min(1, s.t / NEBULA_SECONDS));
            return REMNANTS[s.phase].light / (s.phase === 'whitedwarf' ? 1 : kind.light);
        },
        // colour and strength of the light falling on a planet in view
        shine() {
            const blend = (a, b, p) => a.map((v, i) => mix(v, b[i], p));
            if (s.phase === 'main') return kind.shine;
            if (s.phase === 'old') return blend(kind.shine, kind.old.shine, swell());
            if (s.phase === 'nebula') return blend(kind.old.shine, REMNANTS.whitedwarf.shine, Math.min(1, s.t / NEBULA_SECONDS));
            if (kind.feeding) return kind.shine;
            if (s.phase === 'blackhole') return REMNANTS.blackhole.shine.map((v, i) => v + s.flare() * [0.9, 0.85, 0.8][i]);
            return REMNANTS[s.phase].shine;
        },
        radius() {
            if (s.phase === 'main') return kind.radius;
            if (s.phase === 'old') return mix(kind.radius, kind.old.radius, swell());
            if (s.phase === 'nebula') return mix(kind.old.radius, REMNANTS.whitedwarf.radius, Math.min(1, s.t / 8));
            return REMNANTS[s.phase].radius;
        },
        // share of the original mass still holding the planets
        pull() {
            if (s.phase === 'main' || s.phase === 'old') return 1;
            if (s.phase === 'nebula') return mix(1, SUN_LEFT, Math.min(1, s.t / NEBULA_SECONDS));
            if (s.phase === 'whitedwarf') return SUN_LEFT;
            // a quiet collapse sheds little and slowly; a supernova loses it all at once
            if (kind.end === 'collapse') return mix(1, kind.left / kind.mass, Math.min(1, s.since / 8));
            return kind.left / kind.mass;
        },
        look() {
            if (s.phase === 'main') return kind.look;
            if (s.phase === 'old' || s.phase === 'nebula') {
                const p = s.phase === 'old' ? swell() : 1, out = {};
                for (const k in kind.look) out[k] = Array.isArray(kind.look[k]) ? kind.look[k].map((v, i) => mix(v, kind.old.look[k][i], p)) : mix(kind.look[k], kind.old.look[k], p);
                return out;
            }
            return REMNANTS[s.phase].look;
        },
        name: () => kind.feeding || type === 'quiet' ? kind.label : s.phase === 'main' ? kind.label + (type === 'sun' ? ' star' : '') : s.phase === 'old' ? kind.old.name : s.phase === 'nebula' ? 'Planetary nebula' : REMNANTS[s.phase].name,
        fact: () => kind.feeding ? kind.fact : s.phase === 'main' ? kind.fact : s.phase === 'old' ? kind.old.fact : s.phase === 'nebula' ? 'The outer layers drift away. Lighter now, the star lets its planets move outwards.' : REMNANTS[s.phase].fact,
        canAge: () => s.phase === 'main' && !!kind.old,
        skip() { if (s.canAge()) { s.age = kind.life; s.phase = 'old'; s.t = 0; return true; } return false; },
        dead: () => s.phase in REMNANTS,
        // gas from a swallowed planet heats up: the hole flares, then fades
        swallow() { if (s.swallowed > 3) s.swallowed = 0; s.feed = kind.feeding ? 1.5 : 1; },
        flare: () => Math.min(1, s.swallowed / 0.9) * Math.exp(-Math.max(0, s.swallowed - 0.9) / 2.5),
        // returns the millions of years that passed, and the event if the star changed
        update(dt, speed, running) {
            let passed = 0, event = null;
            s.since += dt; s.swallowed += dt;
            // the hot disc fades once there is nothing left to swallow
            if (s.phase === 'blackhole') s.feed += ((kind.feeding ? 0.8 : 0) - s.feed) * Math.min(1, dt / 9);
            if (s.phase === 'main') {
                if (running) passed = dt * speed * kind.rate;
                s.age += passed;
                if (kind.old && s.age >= kind.life) { s.age = kind.life; s.phase = 'old'; s.t = 0; event = 'old'; }
            } else if (s.phase === 'old') {
                passed = dt * speed * kind.old.myr / kind.old.seconds;
                s.age += passed; s.t += dt * speed;
                if (s.t >= kind.old.seconds) { s.phase = kind.end === 'nebula' ? 'nebula' : kind.remnant; s.t = s.since = 0; event = kind.end; }
            } else if (s.phase === 'nebula') {
                passed = dt * speed * 0.001; s.t += dt * speed;
                if (s.t >= NEBULA_SECONDS) { s.phase = 'whitedwarf'; event = 'whitedwarf'; }
            } else if (running) passed = dt * speed * 4;
            return { passed, event };
        },
    });
}

// Things around a dying star that are drawn on the flat layer
function drawStar(pen, star, x, y, px, tilt, time, W, H) {
    pen.save();
    pen.globalCompositeOperation = 'lighter';
    const ring = (radius, width, colour, alpha) => {
        if (alpha <= 0.01 || radius <= 0) return;
        const g = pen.createRadialGradient(0, 0, Math.max(0, radius - width), 0, 0, radius + width * 0.5);
        g.addColorStop(0, `rgba(${colour}, 0)`); g.addColorStop(0.65, `rgba(${colour}, ${alpha})`); g.addColorStop(1, `rgba(${colour}, 0)`);
        pen.save(); pen.translate(x, y); pen.scale(1, 0.72);
        pen.fillStyle = g; pen.beginPath(); pen.arc(0, 0, radius + width, 0, 2 * Math.PI); pen.fill();
        pen.restore();
    };
    const unit = px.unit;
    if (star.phase === 'nebula' || star.phase === 'whitedwarf') {
        const t = star.phase === 'nebula' ? star.t / 20 : 1 + Math.min(1, star.since / 90);
        ring(unit * (0.4 + 1.5 * t), unit * 0.5, '80, 220, 210', 0.3 * Math.max(0.25, 1 - t * 0.4));
        ring(unit * (0.25 + 1.05 * t), unit * 0.4, '255, 110, 170', 0.28 * Math.max(0.2, 1 - t * 0.4));
    }
    if (star.kind.end === 'supernova' && star.dead()) {
        const t = star.since;
        const out = 1 - Math.exp(-t / 3.5);
        ring(unit * (0.3 + 3.2 * out), unit * (0.3 + 0.4 * out), '255, 150, 70', Math.max(0.12, 0.9 - t / 8));
        ring(unit * (0.2 + 2.3 * out), unit * 0.4, '120, 170, 255', Math.max(0.08, 0.7 - t / 7));
        for (let i = 0; i < 260 && t < 14; i++) {                  // thrown-out gas
            const a = i * 2.39996, far = unit * (0.5 + (i * 0.618 % 1) * 3.4) * out;
            pen.fillStyle = `rgba(255, ${150 + i % 90}, ${70 + i % 150}, ${Math.max(0, 1 - t / 14)})`;
            pen.beginPath(); pen.arc(x + Math.cos(a) * far, y + Math.sin(a) * far * 0.72, 0.8 + (i % 7) * 0.3, 0, 2 * Math.PI); pen.fill();
        }
        const flash = Math.max(0, 1 - t / 1.6) * (px.calm ? 0.25 : 1);
        if (flash) {
            const g = pen.createRadialGradient(x, y, 0, x, y, Math.max(W, H));
            g.addColorStop(0, `rgba(255, 255, 255, ${flash})`); g.addColorStop(1, `rgba(150, 180, 255, ${flash * 0.6})`);
            pen.fillStyle = g; pen.fillRect(0, 0, W, H);
        }
    }
    if (star.phase === 'blackhole') {
        const f = star.flare();
        if (f > 0.02) {                                             // the burst of light as it feeds
            const glow = (radius, alpha) => {
                const g = pen.createRadialGradient(x, y, px.hole, x, y, radius);
                g.addColorStop(0, `rgba(235, 242, 255, ${alpha})`); g.addColorStop(0.3, `rgba(160, 195, 255, ${alpha * 0.35})`); g.addColorStop(1, 'rgba(120, 150, 255, 0)');
                pen.fillStyle = g; pen.beginPath(); pen.arc(x, y, radius, 0, 2 * Math.PI); pen.arc(x, y, px.hole, 0, 2 * Math.PI, true); pen.fill();
            };
            glow(unit * (0.35 + 0.5 * f), 0.85 * f);
            glow(unit * 1.6, 0.22 * f);
        }
    }
    if (star.phase === 'neutron') {                                // lighthouse beams
        const a = time * 2.4;
        for (const dir of [a, a + Math.PI]) {
            const long = unit * 2.2, ex = x + Math.cos(dir) * long, ey = y + Math.sin(dir) * long * tilt;
            const g = pen.createLinearGradient(x, y, ex, ey);
            g.addColorStop(0, 'rgba(190, 220, 255, 0.85)'); g.addColorStop(1, 'rgba(120, 160, 255, 0)');
            pen.fillStyle = g; pen.beginPath(); pen.moveTo(x, y);
            pen.lineTo(x + Math.cos(dir - 0.09) * long, y + Math.sin(dir - 0.09) * long * tilt);
            pen.lineTo(x + Math.cos(dir + 0.09) * long, y + Math.sin(dir + 0.09) * long * tilt);
            pen.fill();
        }
    }
    pen.restore();
}

if (typeof module !== 'undefined') module.exports = { STARS, createStar };
