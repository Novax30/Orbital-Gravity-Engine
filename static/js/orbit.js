// Real Newtonian orbits. Distances in AU, time in years, the star has one Sun's mass.
const GM = 4 * Math.PI * Math.PI;
const PLANET_GM = GM * 3e-6;            // each planet pulls like one Earth
let starPull = 1;                        // share of the star's mass still there
const setStarPull = value => { starPull = value; };
const starGM = () => GM * starPull;

function accelerate(bodies) {
    for (const b of bodies) {
        const r3 = Math.pow(b.x * b.x + b.y * b.y, 1.5);
        b.ax = -starGM() * b.x / r3; b.ay = -starGM() * b.y / r3;
    }
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j], dx = b.x - a.x, dy = b.y - a.y;
        const f = PLANET_GM / Math.pow(dx * dx + dy * dy + 1e-4, 1.5);
        a.ax += dx * f; a.ay += dy * f; b.ax -= dx * f; b.ay -= dy * f;
    }
}

// Leapfrog with small steps, so orbits keep their shape over long play
function advance(bodies, years) {
    const n = Math.max(1, Math.ceil(years / 0.002)), dt = years / n;
    for (let i = 0; i < n; i++) {
        accelerate(bodies);
        for (const b of bodies) { b.vx += b.ax * dt / 2; b.vy += b.ay * dt / 2; b.x += b.vx * dt; b.y += b.vy * dt; }
        accelerate(bodies);
        for (const b of bodies) { b.vx += b.ax * dt / 2; b.vy += b.ay * dt / 2; }
    }
}

// Shape of the orbit a body is on right now
function elements({ x, y, vx, vy }) {
    const mu = starGM();
    const r = Math.hypot(x, y), v2 = vx * vx + vy * vy, rv = x * vx + y * vy;
    const ex = ((v2 - mu / r) * x - rv * vx) / mu, ey = ((v2 - mu / r) * y - rv * vy) / mu;
    const e = Math.hypot(ex, ey), a = 1 / (2 / r - v2 / mu);
    return { a, e, angle: Math.atan2(ey, ex), bound: a > 0 && e < 1 };
}

// Distance that gives the same average starlight as this orbit
function lightDistance(body) {
    const o = elements(body);
    return o.bound ? o.a * Math.pow(Math.max(0.05, 1 - o.e * o.e), 0.25) : Math.hypot(body.x, body.y);
}

if (typeof module !== 'undefined') module.exports = { GM, advance, elements, lightDistance };
