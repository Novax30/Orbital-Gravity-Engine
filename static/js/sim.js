// Gravity on the graphics chip. Units: G = 1, length = 1 kpc, mass = 1e10 Suns,
// so one time unit = 4.715 million years and one speed unit = 207.4 km/s.
const UNIT_MYR = 4.715, KPC_LY = 3262, DT = 0.06, SOFT = 0.6, TEX_W = 256;

const QUALITY = {
    low:    { massive: 2048, total: 16384 },
    medium: { massive: 3072, total: 32768 },
    high:   { massive: 4096, total: 65536 },
};

function seeded(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Builds the starting positions and velocities of two galaxies.
// The first `massive` particles pull on everything; the rest only feel gravity.
function makeScenario(name, q) {
    const rnd = seeded(7);
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(6.2831853 * rnd());
    const ring = name === 'ring';
    const galaxies = [
        { mass: 1, size: 1, tilt: ring ? 0 : 0.45, node: 0 },
        { mass: ring ? 0.7 : 0.85, size: ring ? 0.3 : 0.92, tilt: ring ? 0.1 : -0.85, node: 1.2 },
    ];
    // Where each galaxy starts and how it moves
    const m1 = 24 * galaxies[0].mass, m2 = 24 * galaxies[1].mass, mt = m1 + m2;
    let rel, vel;
    if (ring) { // straight through the middle of the disc
        rel = [0.8, 34, 0]; vel = [-0.025, -1.55, 0];
    } else {    // near-parabolic flyby, closest approach a few kpc
        const d = 46, speed = Math.sqrt(2 * mt / Math.hypot(d, 14)), vt = Math.sqrt(2 * mt * 8) / d;
        rel = [d, 0, 0]; vel = [-Math.sqrt(speed * speed - vt * vt), 0, vt];
    }
    galaxies[0].pos = rel.map(v => -v * m2 / mt); galaxies[0].vel = vel.map(v => -v * m2 / mt);
    galaxies[1].pos = rel.map(v => v * m1 / mt);  galaxies[1].vel = vel.map(v => v * m1 / mt);

    const N = q.total;
    const pos = new Float32Array(N * 4), v = new Float32Array(N * 4);
    const look = new Float32Array(N * 4);  // r, g, b, size
    const kind = new Float32Array(N);      // 0 star, 1 glowing gas, 2 dark matter
    const owner = new Uint8Array(N);
    let i = 0;

    const put = (g, gi, p, u, mass, colour, size, k) => {
        const ct = Math.cos(g.tilt), st = Math.sin(g.tilt), cn = Math.cos(g.node), sn = Math.sin(g.node);
        const turn = ([x, y, z]) => {
            const y1 = y * ct - z * st, z1 = y * st + z * ct;
            return [x * cn + z1 * sn, y1, -x * sn + z1 * cn];
        };
        const P = turn(p), V = turn(u);
        pos.set([P[0] + g.pos[0], P[1] + g.pos[1], P[2] + g.pos[2], mass], i * 4);
        v.set([V[0] + g.vel[0], V[1] + g.vel[1], V[2] + g.vel[2], 0], i * 4);
        look.set([...colour, size], i * 4); kind[i] = k; owner[i] = gi; i++;
    };
    const direction = () => {
        const z = 2 * rnd() - 1, a = 6.2831853 * rnd(), s = Math.sqrt(1 - z * z);
        return [s * Math.cos(a), z, s * Math.sin(a)];
    };

    for (const pass of ['massive', 'tracer']) {
        const budget = pass === 'massive' ? q.massive : q.total - q.massive;
        const share = Math.round(budget * galaxies[0].mass / (galaxies[0].mass + galaxies[1].mass));
        galaxies.forEach((g, gi) => {
            const n = gi === 0 ? share : budget - share;
            const Mh = 20 * g.mass, Md = 4 * g.mass, a = 8 * g.size, Rd = 3 * g.size;
            const circular = r => Math.sqrt(r * r * (Mh / Math.pow(r * r + a * a, 1.5) +
                Md * (1 - (1 + r / Rd) * Math.exp(-r / Rd)) / Math.pow(r * r + SOFT * SOFT, 1.5)));
            const nHalo = pass === 'massive' ? n >> 1 : 0;

            // Dark matter halo: a Plummer sphere in equilibrium
            for (let k = 0; k < nHalo; k++) {
                let r; do r = a / Math.sqrt(Math.pow(rnd() || 1e-9, -2 / 3) - 1); while (!(r < 5 * a));
                let s; do s = rnd(); while (rnd() * 0.1 > s * s * Math.pow(1 - s * s, 3.5));
                const speed = s * Math.SQRT2 * Math.sqrt((Mh + Md / 2) / a) * Math.pow(1 + r * r / (a * a), -0.25);
                put(g, gi, direction().map(c => c * r), direction().map(c => c * speed), Mh / nHalo,
                    [0.45, 0.25, 0.9], 0.5, 2);
            }
            // Stars
            const nDisc = n - nHalo;
            for (let k = 0; k < nDisc; k++) {
                const mass = pass === 'massive' ? Md / nDisc : 0;
                const bulge = pass === 'tracer' && rnd() < 0.14;
                if (bulge) {
                    const r = Math.min(3, 0.7 / Math.sqrt(Math.pow(rnd() || 1e-9, -2 / 3) - 1)) * g.size + 0.05;
                    const d = direction(), e = direction();
                    let t = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
                    const len = Math.hypot(...t) || 1, s = circular(r);
                    put(g, gi, d.map(c => c * r), t.map(c => c / len * s), 0, [1.0, 0.72, 0.42], 0.11, 0);
                    continue;
                }
                let r; do r = -Rd * Math.log((rnd() || 1e-9) * (rnd() || 1e-9)); while (r > 5 * Rd);
                const th = 6.2831853 * rnd(), c = Math.cos(th), s = Math.sin(th), vc = circular(r);
                const heat = ring ? 0.025 : 0.06;    // random motion on top of the orbit
                const u = [-s * vc + gauss() * heat * vc, gauss() * 0.04 * vc, c * vc + gauss() * heat * vc];
                const p = [r * c, gauss() * 0.18 * g.size, r * s];
                const t = Math.min(1, r / (3 * Rd)), pick = rnd();
                let colour = [1.0 - 0.6 * t, 0.74 - 0.08 * t, 0.48 + 0.52 * t], size = 0.09 + 0.07 * rnd(), k2 = 0;
                if (pick < 0.07) { colour = gi ? [0.22, 0.34, 0.75] : [0.25, 0.42, 0.8]; size = 1.5; k2 = 1; }
                else if (pick < 0.08 && r > Rd) { colour = [1.0, 0.25, 0.45]; size = 0.3; }
                else if (pick < 0.12) { colour = [0.65, 0.8, 1.0]; size = 0.24; }
                put(g, gi, p, u, mass, colour, size, k2);
            }
        });
    }
    return { pos, vel: v, look, kind, owner, N, M: q.massive };
}

const QUAD_VS = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0, 1); }`;

// Kick: add gravity to the velocity. Also records each particle's energy in .w
const KICK_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel;
uniform int uMassive;
uniform float uKick, uSync;
out vec4 o;
void main() {
    ivec2 me = ivec2(gl_FragCoord.xy);
    vec4 p = texelFetch(uPos, me, 0);
    vec3 v = texelFetch(uVel, me, 0).xyz;
    vec3 a = vec3(0.0); float phi = 0.0;
    for (int j = 0; j < uMassive; j++) {
        vec4 q = texelFetch(uPos, ivec2(j % ${TEX_W}, j / ${TEX_W}), 0);
        vec3 d = q.xyz - p.xyz;
        float inv = inversesqrt(dot(d, d) + ${(SOFT * SOFT).toFixed(4)});
        phi -= q.w * inv;
        a += d * (q.w * inv * inv * inv);
    }
    phi += p.w / ${SOFT.toFixed(4)};          // a particle does not pull itself
    vec3 now = v + a * uSync;                 // velocity at the same moment as the position
    o = vec4(v + a * uKick, 0.5 * dot(now, now) + 0.5 * phi);
}`;

// Drift: move by the new velocity (kick then drift is the leapfrog method)
const DRIFT_FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uPos, uVel;
uniform float uDt;
out vec4 o;
void main() {
    ivec2 me = ivec2(gl_FragCoord.xy);
    vec4 p = texelFetch(uPos, me, 0);
    o = vec4(p.xyz + texelFetch(uVel, me, 0).xyz * uDt, p.w);
}`;

function compile(gl, vs, fs) {
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(program, i).name;
        u[n] = gl.getUniformLocation(program, n);
    }
    return { program, u };
}

function makeTarget(gl, w, h, internal, type, filter, data = null) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, data);
    for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
}

class Simulation {
    constructor(gl) {
        this.gl = gl;
        this.kick = compile(gl, QUAD_VS, KICK_FS);
        this.drift = compile(gl, QUAD_VS, DRIFT_FS);
    }

    load(scene) {
        const gl = this.gl, h = scene.N / TEX_W;
        for (const t of [...(this.pos || []), ...(this.vel || [])]) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
        const make = data => makeTarget(gl, TEX_W, h, gl.RGBA32F, gl.FLOAT, gl.NEAREST, data);
        this.pos = [make(scene.pos), make(null)];
        this.vel = [make(scene.vel), make(null)];
        this.scene = scene;
        this.steps = 0;
        this.energy0 = null;
    }

    pass(prog, target, pos, vel) {
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.viewport(0, 0, target.w, target.h);
        gl.useProgram(prog.program);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vel.tex);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pos.tex);
        gl.uniform1i(prog.u.uPos, 0); gl.uniform1i(prog.u.uVel, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    step() {
        const gl = this.gl, first = this.steps === 0;
        gl.disable(gl.BLEND);
        gl.useProgram(this.kick.program);
        gl.uniform1i(this.kick.u.uMassive, this.scene.M);
        gl.uniform1f(this.kick.u.uKick, first ? DT / 2 : DT);
        gl.uniform1f(this.kick.u.uSync, first ? 0 : DT / 2);
        this.pass(this.kick, this.vel[1], this.pos[0], this.vel[0]);
        gl.useProgram(this.drift.program);
        gl.uniform1f(this.drift.u.uDt, DT);
        this.pass(this.drift, this.pos[1], this.pos[0], this.vel[1]);
        this.pos.reverse(); this.vel.reverse();
        this.steps++;
        if (this.steps === 1) this.measure();     // remember the starting energy
    }

    read(target) {
        const gl = this.gl, rows = this.scene.M / TEX_W;
        const out = new Float32Array(this.scene.M * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.readPixels(0, 0, TEX_W, rows, gl.RGBA, gl.FLOAT, out);
        return out;
    }

    // Energy drift (a measure of numerical error) and distance between the galaxies
    measure() {
        if (!this.steps) return { error: 0, separation: null };
        const { M, pos, owner } = this.scene, v = this.read(this.vel[0]), p = this.read(this.pos[0]);
        let energy = 0;
        const c = [[[], [], []], [[], [], []]];
        for (let i = 0; i < M; i++) {
            energy += pos[i * 4 + 3] * v[i * 4 + 3];
            for (let k = 0; k < 3; k++) c[owner[i]][k].push(p[i * 4 + k]);
        }
        if (this.energy0 === null) this.energy0 = energy;
        const mid = list => list.sort((a, b) => a - b)[list.length >> 1];
        const [a, b] = c.map(g => g.map(mid));
        return {
            error: (energy - this.energy0) / Math.abs(this.energy0),
            separation: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
        };
    }
}
