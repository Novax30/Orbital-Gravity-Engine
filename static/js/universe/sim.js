// The universe simulation. Every heavy particle pulls on every particle, on the graphics chip.
// Units: G = 1, length = 1 kpc, mass = 1e10 Suns, so 1 time = 4.715 million years, 1 speed = 207.4 km/s.
const UNIT_MYR = 4.715, UNIT_KMS = 207.4, C_REAL = 299792, DT = 0.06, SOFT = 0.6, TEX_W = 256;
const HOLES = 8, GIANTS = 8, CAPTURE = 0.25, LAMBDA = 7.3e-8, GONE = -5000;
const QUALITY = { low: { massive: 2048, total: 16384 }, medium: { massive: 3072, total: 32768 }, high: { massive: 4096, total: 49152 } };

function seeded(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const QUAD_VS = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0, 1); }`;

// Kick: add gravity and dark energy to the momentum. .w keeps the gravitational potential.
// Dark matter is stored as a negative mass so its strength can be changed on its own.
// A removed (or never used) particle is marked with a mass far below zero and stays where it is.
const KICK_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel;
uniform int uMassive;
uniform float uDt, uG, uDark, uLambda;
out vec4 o;
void main() {
    ivec2 me = ivec2(gl_FragCoord.xy);
    vec4 p = texelFetch(uPos, me, 0);
    if (p.w < -1000.0) { o = vec4(0.0); return; }
    vec3 a = vec3(0.0); float phi = 0.0;
    for (int j = 0; j < uMassive; j++) {
        vec4 q = texelFetch(uPos, ivec2(j % ${TEX_W}, j / ${TEX_W}), 0);
        float m = q.w < -1000.0 ? 0.0 : max(q.w, 0.0) + max(-q.w, 0.0) * uDark;
        vec3 d = q.xyz - p.xyz;
        float inv = inversesqrt(dot(d, d) + ${(SOFT * SOFT).toFixed(4)});
        phi -= m * inv;
        a += d * (m * inv * inv * inv);
    }
    phi += (max(p.w, 0.0) + max(-p.w, 0.0) * uDark) / ${SOFT.toFixed(4)};
    o = vec4(texelFetch(uVel, me, 0).xyz + (a * uG + p.xyz * uLambda) * uDt, phi * uG);
}`;

// Drift: move. The stored value is momentum, so speed can get close to light speed but never pass it.
// Stars are removed when they cross a black hole's horizon or touch antimatter.
const DRIFT_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel;
uniform float uDt, uC, uG;
uniform int uHoleStart;
uniform vec4 uAnti;
out vec4 o;
void main() {
    ivec2 me = ivec2(gl_FragCoord.xy);
    vec4 p = texelFetch(uPos, me, 0);
    if (p.w < -1000.0) { o = p; return; }
    vec3 u = texelFetch(uVel, me, 0).xyz;
    vec3 next = p.xyz + u * inversesqrt(1.0 + dot(u, u) / (uC * uC)) * uDt;
    int index = me.y * ${TEX_W} + me.x;
    bool gone = false;
    if (index < uHoleStart || index >= uHoleStart + ${HOLES}) {
        if (p.w >= 0.0 && uAnti.w > 0.0 && distance(next, uAnti.xyz) < uAnti.w) gone = true;
        for (int k = 0; k < ${HOLES}; k++) {
            int j = uHoleStart + k;
            vec4 h = texelFetch(uPos, ivec2(j % ${TEX_W}, j / ${TEX_W}), 0);
            float horizon = clamp(2.0 * uG * h.w / (uC * uC), ${CAPTURE.toFixed(2)}, 60.0);
            if (h.w > 0.0 && distance(next, h.xyz) < horizon) gone = true;
        }
    }
    o = vec4(next, gone ? ${GONE.toFixed(1)} : p.w);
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

class Universe {
    constructor(gl, quality) {
        this.gl = gl;
        this.kickProgram = compile(gl, QUAD_VS, KICK_FS);
        this.driftProgram = compile(gl, QUAD_VS, DRIFT_FS);
        this.laws = { gravity: 1, dark: 1, lambda: 1, light: C_REAL };
        this.setQuality(quality);
    }

    setQuality(quality) {
        const gl = this.gl, q = QUALITY[quality];
        for (const t of [...(this.pos || []), ...(this.vel || []), this.look, this.kind].filter(Boolean)) {
            gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo);
        }
        this.N = q.total; this.M = q.massive; this.H = this.N / TEX_W;
        this.holeStart = this.M - HOLES;
        this.giantStart = this.N - GIANTS;
        const make = () => makeTarget(gl, TEX_W, this.H, gl.RGBA32F, gl.FLOAT, gl.NEAREST);
        this.pos = [make(), make()]; this.vel = [make(), make()];
        this.look = make(); this.kind = make();
        this.clear();
    }

    // An empty universe
    clear() {
        const n = this.N;
        const pos = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) pos[i * 4 + 3] = GONE;
        this.star = new Uint8Array(n);        // 1 where a visible star was created
        this.steps = 0;
        this.galaxies = 0; this.holes = 0; this.giants = [];
        this.anti = null;
        this.gen = (this.gen || 0) + 1; this.busyCentres = this.busyHoles = this.busySurvey = false; this.waiting = [];
        this.holeCache = []; this.last = null;
        this.discs = [null, null, null];    // where each galaxy's disc is, for drawing
        this.write(0, pos, new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 4));
    }

    // Put particles into the textures, starting at slot `from`
    write(from, pos, vel, look, kind) {
        const gl = this.gl, count = pos.length / 4;
        for (const [target, data] of [[this.pos[0], pos], [this.vel[0], vel], [this.look, look], [this.kind, kind]]) {
            gl.bindTexture(gl.TEXTURE_2D, target.tex);
            for (let done = 0; done < count;) {
                const i = from + done, x = i % TEX_W, run = Math.min(count - done, TEX_W - x);
                gl.texSubImage2D(gl.TEXTURE_2D, 0, x, (i / TEX_W) | 0, run, 1, gl.RGBA, gl.FLOAT, data, done * 4);
                done += run;
            }
        }
        for (let k = 0; k < count; k++) {
            this.star[from + k] = pos[k * 4 + 3] >= 0 && kind[k * 4] < 1.5 ? 1 : 0;
        }
    }

    read(target, x, y, w, h) {
        const gl = this.gl, out = new Float32Array(w * h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.readPixels(x, y, w, h, gl.RGBA, gl.FLOAT, out);
        return out;
    }

    // Three galaxy slots share the particles; a fourth galaxy replaces the oldest
    addGalaxy(centre, velocity, { mass = 1, size = 1, tilt = 0, node = 0, blue = false } = {}) {
        const slot = this.galaxies % 3, rnd = seeded(7 + this.galaxies * 13);
        this.galaxies++;
        const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(6.2831853 * rnd());
        const nMassive = Math.floor((this.M - HOLES) / 3), nTracer = Math.floor((this.N - this.M - GIANTS) / 3);
        const Mh = 20 * mass, Md = 4 * mass, a = 8 * size, Rd = 3 * size;
        const circular = r => Math.sqrt(r * r * (Mh / Math.pow(r * r + a * a, 1.5) +
            Md * (1 - (1 + r / Rd) * Math.exp(-r / Rd)) / Math.pow(r * r + SOFT * SOFT, 1.5)));
        const ct = Math.cos(tilt), st = Math.sin(tilt), cn = Math.cos(node), sn = Math.sin(node);
        const turn = ([x, y, z]) => {
            const y1 = y * ct - z * st, z1 = y * st + z * ct;
            return [x * cn + z1 * sn, y1, -x * sn + z1 * cn];
        };
        const direction = () => {
            const z = 2 * rnd() - 1, t = 6.2831853 * rnd(), s = Math.sqrt(1 - z * z);
            return [s * Math.cos(t), z, s * Math.sin(t)];
        };

        const build = (from, n, heavy) => {
            const pos = new Float32Array(n * 4), vel = new Float32Array(n * 4), look = new Float32Array(n * 4), kind = new Float32Array(n * 4);
            let i = 0;
            const put = (p, u, m, colour, s, k) => {
                const P = turn(p), V = turn(u);
                pos.set([P[0] + centre[0], P[1] + centre[1], P[2] + centre[2], m], i * 4);
                vel.set([V[0] + velocity[0], V[1] + velocity[1], V[2] + velocity[2], 0], i * 4);
                look.set([...colour, s], i * 4); kind[i * 4] = k; i++;
            };
            const nHalo = heavy ? n >> 1 : 0, nDisc = n - nHalo;
            // Dark matter halo, in balance with itself
            for (let k = 0; k < nHalo; k++) {
                let r; do r = a / Math.sqrt(Math.pow(rnd() || 1e-9, -2 / 3) - 1); while (!(r < 5 * a));
                let s; do s = rnd(); while (rnd() * 0.1 > s * s * Math.pow(1 - s * s, 3.5));
                const speed = s * Math.SQRT2 * Math.sqrt((Mh + Md / 2) / a) * Math.pow(1 + r * r / (a * a), -0.25);
                put(direction().map(c => c * r), direction().map(c => c * speed), -Mh / nHalo, [0.45, 0.25, 0.9], 0.5, 2);
            }
            // Stars
            for (let k = 0; k < nDisc; k++) {
                const m = heavy ? Md / nDisc : 0;
                if (!heavy && rnd() < 0.14) {   // central bulge
                    const r = Math.min(3, 0.7 / Math.sqrt(Math.pow(rnd() || 1e-9, -2 / 3) - 1)) * size + 0.05;
                    const d = direction(), e = direction();
                    const t = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
                    const len = Math.hypot(...t) || 1, s = circular(r);
                    put(d.map(c => c * r), t.map(c => c / len * s), 0, [1.0, 0.72, 0.42], 0.11, 0);
                    continue;
                }
                let r; do r = -Rd * Math.log((rnd() || 1e-9) * (rnd() || 1e-9)); while (r > 5 * Rd);
                const th = 6.2831853 * rnd(), c = Math.cos(th), s = Math.sin(th), vc = circular(r);
                const u = [-s * vc + gauss() * 0.06 * vc, gauss() * 0.04 * vc, c * vc + gauss() * 0.06 * vc];
                const p = [r * c, gauss() * 0.18 * size, r * s];
                const t = Math.min(1, r / (3 * Rd)), pick = rnd();
                let colour = [1.0 - 0.6 * t, 0.74 - 0.08 * t, 0.48 + 0.52 * t], look_ = 0.09 + 0.07 * rnd(), k2 = 0;
                if (pick < 0.07) { colour = blue ? [0.22, 0.34, 0.75] : [0.25, 0.42, 0.8]; look_ = 1.5; k2 = 1; }
                else if (pick < 0.08 && r > Rd) { colour = [1.0, 0.25, 0.45]; look_ = 0.3; }
                else if (pick < 0.12) { colour = [0.65, 0.8, 1.0]; look_ = 0.24; }
                put(p, u, m, colour, look_, k2);
            }
            this.write(from, pos, vel, look, kind);
        };
        build(slot * nMassive, nMassive, true);
        build(this.M + slot * nTracer, nTracer, false);
        this.discs[slot] = { centre: [...centre], e1: turn([1, 0, 0]), e2: turn([0, 0, 1]), size, stars: nMassive };
    }

    // A toy young universe: an expanding ball of almost-even matter with small ripples in it
    youngUniverse() {
        this.clear();
        const rnd = seeded(31), R = 14, total = 22, H = Math.sqrt(2 * total / (R * R * R));
        const waves = Array.from({ length: 14 }, () => {
            const z = 2 * rnd() - 1, t = 6.2831853 * rnd(), s = Math.sqrt(1 - z * z);
            const dir = [s * Math.cos(t), z, s * Math.sin(t)], k = 6.2831853 / (6 + 10 * rnd());
            return { dir, k, phase: 6.2831853 * rnd(), amp: 0.16 / k };
        });
        const build = (from, n, heavy) => {
            const pos = new Float32Array(n * 4), vel = new Float32Array(n * 4), look = new Float32Array(n * 4), kind = new Float32Array(n * 4);
            for (let i = 0; i < n; i++) {
                let p; do p = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]; while (p[0] ** 2 + p[1] ** 2 + p[2] ** 2 > 1);
                p = p.map(v => v * R);
                const d = [0, 0, 0];
                for (const w of waves) {
                    const s = Math.sin(w.k * (w.dir[0] * p[0] + w.dir[1] * p[1] + w.dir[2] * p[2]) + w.phase) * w.amp;
                    for (let c = 0; c < 3; c++) d[c] += w.dir[c] * s;
                }
                const dark = heavy && i < n * 0.7;
                pos.set([p[0] + d[0], p[1] + d[1], p[2] + d[2], heavy ? (dark ? -total / n : total / n) : 0], i * 4);
                vel.set([0, 1, 2].map(c => H * (p[c] + 2 * d[c])).concat(0), i * 4);
                const gas = !dark && rnd() < 0.08;
                look.set(dark ? [0.45, 0.25, 0.9, 0.5] : gas ? [0.3, 0.4, 0.85, 1.3] : [0.8, 0.82, 1.0, 0.09 + 0.08 * rnd()], i * 4);
                kind[i * 4] = dark ? 2 : gas ? 1 : 0;
            }
            this.write(from, pos, vel, look, kind);
        };
        build(0, this.M - HOLES, true);
        build(this.M, this.N - this.M - GIANTS, false);
    }

    // Follow each galaxy's middle, so its arms and core stay with it
    // Reading numbers back from the graphics chip makes the picture wait, so these reads are sent off
    // and collected a few frames later, using a buffer and a fence.
    asyncRead(target, x, y, w, h, done) {
        const gl = this.gl, buf = gl.createBuffer(), bytes = w * h * 16, gen = this.gen;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.readPixels(x, y, w, h, gl.RGBA, gl.FLOAT, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        (this.waiting = this.waiting || []).push({ buf, sync, bytes, done, gen });
    }
    pump() {
        const gl = this.gl;
        this.waiting = (this.waiting || []).filter(job => {
            const state = gl.clientWaitSync(job.sync, 0, 0);
            if (state === gl.TIMEOUT_EXPIRED) return true;
            gl.deleteSync(job.sync);
            if (state !== gl.WAIT_FAILED) {
                const out = new Float32Array(job.bytes / 4);
                gl.bindBuffer(gl.PIXEL_PACK_BUFFER, job.buf);
                gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, out);
                gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
                if (job.gen === this.gen) job.done(out);
            }
            gl.deleteBuffer(job.buf);
            return false;
        });
    }

    findCentres() {
        if (this.busyCentres || !this.discs.some(Boolean)) return;
        this.busyCentres = true;
        this.asyncRead(this.pos[0], 0, 0, TEX_W, this.M / TEX_W, p => { this.busyCentres = false; this.computeCentres(p); });
    }
    computeCentres(p) {
        const rows = this.M / TEX_W;
        const each = Math.floor((this.M - HOLES) / 3);
        this.discs.forEach((disc, slot) => {
            if (!disc) return;
            let at = disc.centre, count = 0;
            for (const reach of [12, 5, 2.5]) {
                const sum = [0, 0, 0];
                let n = 0;
                for (let i = slot * each; i < (slot + 1) * each; i++) {
                    if (p[i * 4 + 3] <= 0) continue;    // only visible, living stars
                    if (Math.hypot(p[i * 4] - at[0], p[i * 4 + 1] - at[1], p[i * 4 + 2] - at[2]) > reach * disc.size) continue;
                    for (let k = 0; k < 3; k++) sum[k] += p[i * 4 + k];
                    n++;
                }
                if (n < 12) break;
                at = sum.map(v => v / n); count = n;
            }
            disc.centre = at; disc.stars = count;
            // how flat and whole the galaxy still is: the smooth glow fades as it is torn apart
            const n = [disc.e1[1] * disc.e2[2] - disc.e1[2] * disc.e2[1], disc.e1[2] * disc.e2[0] - disc.e1[0] * disc.e2[2], disc.e1[0] * disc.e2[1] - disc.e1[1] * disc.e2[0]];
            let sumH = 0, sumR = 0, kept = 0;
            for (let i = slot * each; i < (slot + 1) * each; i++) {
                if (p[i * 4 + 3] <= 0) continue;
                const d = [p[i * 4] - at[0], p[i * 4 + 1] - at[1], p[i * 4 + 2] - at[2]];
                const x = d[0] * disc.e1[0] + d[1] * disc.e1[1] + d[2] * disc.e1[2], y = d[0] * disc.e2[0] + d[1] * disc.e2[1] + d[2] * disc.e2[2];
                const r = Math.hypot(x, y);
                if (r > 9 * disc.size) continue;
                sumH += Math.abs(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]); sumR += r; kept++;
            }
            if (!disc.kept0) disc.kept0 = Math.max(kept, 1);
            const flat = Math.max(0, Math.min(1, 1 - (sumH / Math.max(sumR, 1e-6) - 0.07) / 0.2));
            disc.order = flat * Math.min(1, 1.25 * kept / disc.kept0);
        });
    }

    // Average momentum of the heavy particles nearest a point, so new objects move with their surroundings
    drift(point) {
        const rows = this.M / TEX_W;
        const p = this.read(this.pos[0], 0, 0, TEX_W, rows), v = this.read(this.vel[0], 0, 0, TEX_W, rows);
        const near = [];
        for (let i = 0; i < this.holeStart; i++) {
            if (p[i * 4 + 3] < -1000) continue;
            const d = Math.hypot(p[i * 4] - point[0], p[i * 4 + 1] - point[1], p[i * 4 + 2] - point[2]);
            if (d < 4 && p[i * 4 + 3] > 0) near.push([d, i]);
        }
        near.sort((a, b) => a[0] - b[0]);
        const some = near.slice(0, 24), out = [0, 0, 0];
        for (const [, i] of some) for (let c = 0; c < 3; c++) out[c] += v[i * 4 + c] / some.length;
        return out;
    }

    addHole(point) {
        const slot = this.holeStart + this.holes % HOLES, v = this.drift(point);
        this.holes++;
        // 0.65 = 6.5 billion Suns, the size of the black hole in the galaxy M87
        this.write(slot, new Float32Array([...point, 0.65]), new Float32Array([...v, 0]),
            new Float32Array(4), new Float32Array([3, 0, 0, 0]));
    }

    addGiant(point) {
        const slot = this.giantStart + this.giants.length % GIANTS, v = this.drift(point);
        const giant = { slot, born: this.steps };
        if (this.giants.length >= GIANTS) this.giants.shift();
        this.giants.push(giant);
        this.write(slot, new Float32Array([...point, 0]), new Float32Array([...v, 0]),
            new Float32Array([0.55, 0.7, 1.0, 1.1]), new Float32Array(4));
    }

    // Remove one particle and say where it was
    remove(slot) {
        const at = this.read(this.pos[0], slot % TEX_W, (slot / TEX_W) | 0, 1, 1);
        const star = this.star[slot];
        this.write(slot, new Float32Array([0, 0, 0, GONE]), new Float32Array(4), new Float32Array(4), new Float32Array(4));
        this.star[slot] = star;
        return at[3] > -1000 ? [at[0], at[1], at[2]] : null;
    }

    // Antimatter cloud thrown through a point
    throwAnti(point, from) {
        const d = [point[0] - from[0], point[1] - from[1], point[2] - from[2]], len = Math.hypot(...d) || 1;
        const dir = d.map(v => v / len);
        this.anti = { pos: point.map((v, c) => v - dir[c] * 16), dir, travelled: 0, radius: 2.6 };
    }

    get c() { return this.laws.light / UNIT_KMS; }

    pass(prog, target) {
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.viewport(0, 0, target.w, target.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    bind(prog, pos, vel) {
        const gl = this.gl;
        gl.useProgram(prog.program);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vel.tex);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pos.tex);
        gl.uniform1i(prog.u.uPos, 0); gl.uniform1i(prog.u.uVel, 1);
    }

    // One step of time. With light stopped, nothing can happen at all.
    step() {
        if (this.laws.light <= 0) return;
        const gl = this.gl, laws = this.laws, c = this.c;
        if (this.anti) {
            const a = this.anti, speed = 1.2 / Math.sqrt(1 + 1.44 / (c * c)) * DT;
            for (let k = 0; k < 3; k++) a.pos[k] += a.dir[k] * speed;
            a.travelled += speed;
            a.radius = 2.6 - a.travelled * 0.04;
            if (a.travelled > 40) this.anti = null;
        }
        gl.disable(gl.BLEND);
        this.bind(this.kickProgram, this.pos[0], this.vel[0]);
        const k = this.kickProgram.u;
        gl.uniform1i(k.uMassive, this.M);
        gl.uniform1f(k.uDt, DT);
        gl.uniform1f(k.uG, laws.gravity);
        gl.uniform1f(k.uDark, laws.dark);
        gl.uniform1f(k.uLambda, LAMBDA * laws.lambda);
        this.pass(this.kickProgram, this.vel[1]);
        this.bind(this.driftProgram, this.pos[0], this.vel[1]);
        const d = this.driftProgram.u;
        gl.uniform1f(d.uDt, DT);
        gl.uniform1f(d.uC, c);
        gl.uniform1f(d.uG, laws.gravity);
        gl.uniform1i(d.uHoleStart, this.holeStart);
        gl.uniform4f(d.uAnti, ...(this.anti ? [...this.anti.pos, this.anti.radius] : [0, 0, 0, 0]));
        this.pass(this.driftProgram, this.pos[1]);
        this.pos.reverse(); this.vel.reverse();
        this.steps++;
    }

    holePositions() {
        if (!this.holes) return [];
        if (!this.busyHoles) {
            this.busyHoles = true;
            this.asyncRead(this.pos[0], this.holeStart % TEX_W, (this.holeStart / TEX_W) | 0, HOLES, 1, p => { this.busyHoles = false; this.holeCache = this.readHoles(p); });
        }
        return this.holeCache;
    }
    readHoles(p) {
        const out = [];
        for (let k = 0; k < HOLES; k++) {
            if (p[k * 4 + 3] <= 0) continue;
            const c = this.c;
            const horizon = c > 0 ? Math.min(60, Math.max(CAPTURE, 2 * this.laws.gravity * p[k * 4 + 3] / (c * c))) : CAPTURE;
            out.push({ pos: [p[k * 4], p[k * 4 + 1], p[k * 4 + 2]], horizon });
        }
        return out;
    }

    // What is happening to the stars
    survey() { return this.computeSurvey(this.read(this.pos[0], 0, 0, TEX_W, this.H), this.read(this.vel[0], 0, 0, TEX_W, this.M / TEX_W)); }
    askSurvey() {
        if (this.busySurvey) return;
        this.busySurvey = true;
        let p = null, v = null;
        const finish = () => { if (p && v) { this.busySurvey = false; this.last = this.computeSurvey(p, v); } };
        this.asyncRead(this.pos[0], 0, 0, TEX_W, this.H, a => { p = a; finish(); });
        this.asyncRead(this.vel[0], 0, 0, TEX_W, this.M / TEX_W, a => { v = a; finish(); });
    }
    computeSurvey(p, v) {
        const xs = [], ys = [], zs = [];
        let made = 0, alive = 0, deepest = 0;
        for (let i = 0; i < this.N; i++) {
            if (!this.star[i]) continue;
            made++;
            if (p[i * 4 + 3] < -1000) continue;
            alive++;
            if (alive % 7 === 0) { xs.push(p[i * 4]); ys.push(p[i * 4 + 1]); zs.push(p[i * 4 + 2]); }
        }
        for (let i = 0; i < this.holeStart; i++) if (p[i * 4 + 3] > -1000) deepest = Math.min(deepest, v[i * 4 + 3]);
        const mid = a => a.slice().sort((m, n) => m - n)[a.length >> 1] || 0;
        const cx = mid(xs), cy = mid(ys), cz = mid(zs);
        const radius = mid(xs.map((x, i) => Math.hypot(x - cx, ys[i] - cy, zs[i] - cz)));
        return { made, alive, destroyed: made - alive, radius, escape: Math.sqrt(-2 * deepest) * UNIT_KMS };
    }
}
