// A star's mass decides its whole life. Numbers are rounded textbook values.
// The view zooms to fit each star: one screen unit is sqrt(light) AU, so the warm zone
// stays in the same place on screen while real distances and year lengths change.
const STARS = {
    dwarf: { label: 'Red dwarf', mass: 0.25, light: 0.01, life: 300000, rate: 4, radius: 0.08,
        look: { low: [0.45, 0.04, 0.01], mid: [0.85, 0.2, 0.05], high: [1, 0.5, 0.22], glow: [0.85, 0.2, 0.06] },
        fact: 'Small and dim. It will burn for longer than the universe has existed.' },
    sun: { label: 'Sun-like', mass: 1, light: 1, life: 10000, rate: 4, radius: 0.11,
        look: { low: [0.85, 0.22, 0.01], mid: [1, 0.62, 0.08], high: [1, 0.93, 0.62], glow: [1, 0.46, 0.13] },
        fact: 'Steady for about 10 billion years, then a red giant.',
        old: { seconds: 30, myr: 1000, radius: 0.9, light: 12, look: { low: [0.55, 0.05, 0], mid: [0.95, 0.27, 0.03], high: [1, 0.62, 0.22], glow: [1, 0.26, 0.05] },
            name: 'Red giant', fact: 'The star is swelling. Inner planets will be swallowed, outer ones will thaw.' },
        end: 'nebula' },
    giant: { label: 'Giant', mass: 10, light: 5000, life: 25, rate: 25 / 90, radius: 0.15,
        look: { low: [0.22, 0.4, 0.95], mid: [0.6, 0.76, 1], high: [0.96, 0.98, 1], glow: [0.32, 0.5, 1] },
        fact: 'Very bright and short-lived. Life has little time here.',
        old: { seconds: 15, myr: 2.5, radius: 0.34, light: 1.5, look: { low: [0.6, 0.07, 0.01], mid: [0.95, 0.33, 0.05], high: [1, 0.7, 0.3], glow: [1, 0.3, 0.06] },
            name: 'Red supergiant', fact: 'The fuel is running out. A supernova is coming.' },
        end: 'supernova', remnant: 'neutron', left: 1.4 },
    supergiant: { label: 'Supergiant', mass: 25, light: 80000, life: 7, rate: 7 / 60, radius: 0.18,
        look: { low: [0.14, 0.28, 0.9], mid: [0.48, 0.66, 1], high: [0.9, 0.95, 1], glow: [0.24, 0.38, 1] },
        fact: 'Enormous and brilliant. It lives only a few million years.',
        old: { seconds: 12, myr: 0.7, radius: 0.42, light: 1.5, look: { low: [0.55, 0.05, 0.01], mid: [0.9, 0.27, 0.05], high: [1, 0.66, 0.28], glow: [1, 0.24, 0.05] },
            name: 'Red supergiant', fact: 'The core is about to collapse.' },
        end: 'supernova', remnant: 'blackhole', left: 10 },
};
const REMNANTS = {
    whitedwarf: { name: 'White dwarf', light: 0.002, radius: 0.045, fact: 'The hot, Earth-sized core of the old star. Its planets are freezing.' },
    neutron: { name: 'Neutron star (pulsar)', light: 1e-6, radius: 0.035, fact: 'A city-sized spinning core. With most of the mass blown away, planets drift off.' },
    blackhole: { name: 'Black hole', light: 1e-6, radius: 0.09, fact: 'The core collapsed completely. Not even light escapes it.' },
};
const NEBULA_SECONDS = 20, SUN_LEFT = 0.54;

function createStar(type) {
    const kind = STARS[type];
    const s = { type, kind, phase: 'main', age: 0, t: 0, since: 0 };
    const mix = (a, b, p) => a + (b - a) * p;
    const swell = () => s.phase === 'old' ? Math.min(1, s.t / (kind.old.seconds * 0.8)) : 0;

    return Object.assign(s, {
        // how bright it is compared with its own steady life
        light() {
            if (s.phase === 'main') return 1;
            if (s.phase === 'old') return Math.pow(kind.old.light, swell());
            if (s.phase === 'nebula') return mix(kind.old.light, 0.002, Math.min(1, s.t / NEBULA_SECONDS));
            return REMNANTS[s.phase].light / (s.phase === 'whitedwarf' ? 1 : kind.light);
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
            return kind.left / kind.mass;
        },
        look() {
            if (s.phase === 'main') return kind.look;
            if (s.phase === 'old' || s.phase === 'nebula') {
                const p = s.phase === 'old' ? swell() : 1, out = {};
                for (const k in kind.look) out[k] = kind.look[k].map((v, i) => mix(v, kind.old.look[k][i], p));
                return out;
            }
            return { low: [0.6, 0.75, 1], mid: [0.85, 0.92, 1], high: [1, 1, 1], glow: [0.55, 0.7, 1] };
        },
        name: () => s.phase === 'main' ? kind.label + (type === 'sun' ? ' star' : '') : s.phase === 'old' ? kind.old.name : s.phase === 'nebula' ? 'Planetary nebula' : REMNANTS[s.phase].name,
        fact: () => s.phase === 'main' ? kind.fact : s.phase === 'old' ? kind.old.fact : s.phase === 'nebula' ? 'The outer layers drift away. Lighter now, the star lets its planets move outwards.' : REMNANTS[s.phase].fact,
        canAge: () => s.phase === 'main' && !!kind.old,
        skip() { if (s.canAge()) { s.age = kind.life; s.phase = 'old'; s.t = 0; return true; } return false; },
        dead: () => s.phase in REMNANTS,
        // returns the millions of years that passed, and the event if the star changed
        update(dt, speed, running) {
            let passed = 0, event = null;
            s.since += dt;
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
    if (star.phase === 'blackhole') {
        const r = px.radius;
        const disc = (from, to) => {                               // hot gas circling the hole
            for (let i = 0; i < 9; i++) {
                const k = 1.5 + i * 0.22;
                pen.strokeStyle = `rgba(255, ${220 - i * 18}, ${160 - i * 17}, ${0.75 - i * 0.07})`;
                pen.lineWidth = r * 0.2;
                pen.beginPath(); pen.ellipse(x, y, r * k, r * k * 0.34, 0, from, to); pen.stroke();
            }
        };
        disc(Math.PI, 2 * Math.PI);
        pen.globalCompositeOperation = 'source-over';
        pen.fillStyle = '#000'; pen.beginPath(); pen.arc(x, y, r, 0, 2 * Math.PI); pen.fill();
        pen.globalCompositeOperation = 'lighter';
        pen.strokeStyle = 'rgba(255, 214, 160, 0.9)'; pen.lineWidth = 2;
        pen.beginPath(); pen.arc(x, y, r * 1.08, 0, 2 * Math.PI); pen.stroke();   // bent light
        disc(0, Math.PI);
    }
    pen.restore();
}

if (typeof module !== 'undefined') module.exports = { STARS, createStar };
