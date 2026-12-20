// Camera, controls and the main loop
(() => {
    const $ = id => document.getElementById(id);
    const canvas = $('space'), top2d = $('effects'), pen = top2d.getContext('2d');
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) { $('unsupported').hidden = false; return; }

    const touch = matchMedia('(pointer: coarse)').matches;
    const state = { playing: true, speed: 1, tool: null, god: false, showDark: false, scene: 'one',
        quality: window.UNIVERSE_QUALITY || (touch ? 'low' : 'medium') };
    let sim, view;
    const fail = e => {
        $('unsupported').textContent = 'The graphics could not start on this computer: ' + String(e && e.message || e).slice(0, 400);
        $('unsupported').hidden = false; $('intro').hidden = true; document.body.classList.remove('intro');
    };
    try { sim = new Universe(gl, state.quality); view = new Renderer(gl); } catch (e) { fail(e); return; }
    const cam = { yaw: 0.35, pitch: 0.78, dist: 46, tan: Math.tan(0.42), rotation: new Float32Array(9), viewProj: new Float32Array(16), dpr: 1 };
    let flashes = [], holes = [], stats = null, frames = 0, budget = 0, lastFrame = performance.now(), slow = 16, lastDrop = 0;
    state.thin = 1;

    const SCENES = {
        one: () => sim.addGalaxy([0, 0, 0], [0, 0, 0], { tilt: 0.1 }),
        two: () => {
            sim.addGalaxy([-20, 0, -5], [0.55, 0, 0.14], { tilt: 0.45 });
            sim.addGalaxy([20, 0, 5], [-0.62, 0, -0.16], { mass: 0.85, size: 0.9, tilt: -0.85, node: 1.2, blue: true });
        },
        young: () => sim.youngUniverse(),
        empty: () => {},
    };
    function load() {
        sim.clear();
        SCENES[state.scene]();
        flashes = []; holes = []; stats = null;
        frames = 0;
    }

    // ---------- Laws ----------
    const LAMBDAS = [0, 1, 1000, 10000, 100000, 1000000];
    const lightFrom = s => s <= 0 ? 0 : s >= 100 ? C_REAL : 30 * Math.pow(C_REAL / 30, (s - 1) / 99);
    const lightTo = v => v <= 0 ? 0 : v >= C_REAL ? 100 : Math.round(1 + 99 * Math.log(v / 30) / Math.log(C_REAL / 30));
    const number = v => Math.round(v).toLocaleString('en-US');
    const times = v => v === 1 ? 'as ours' : v === 0 ? 'off' : number(v * 10) / 10 + '×';

    function labels() {
        const l = sim.laws;
        $('gravity-out').textContent = l.gravity === 1 ? 'As ours' : l.gravity === 0 ? 'Off' : l.gravity.toFixed(1) + '×';
        $('dark-out').textContent = l.dark === 1 ? 'As ours' : l.dark === 0 ? 'None' : l.dark.toFixed(1) + '×';
        $('lambda-out').textContent = l.lambda === 1 ? 'As ours' : l.lambda === 0 ? 'Off' : number(l.lambda) + '×';
        $('light-out').textContent = l.light >= C_REAL ? 'As ours' : l.light === 0 ? 'Frozen' : number(l.light) + ' km/s';
        $('frozen').hidden = !(l.light === 0 && !state.god);
        const changed = l.gravity !== 1 || l.dark !== 1 || l.lambda !== 1 || l.light < C_REAL;
        $('bent').textContent = changed ? 'You have bent the laws' : 'The laws are as we know them';
        $('bent').classList.toggle('on', changed);
    }
    function sync() {
        $('gravity').value = sim.laws.gravity;
        $('dark').value = sim.laws.dark;
        $('lambda').value = LAMBDAS.indexOf(sim.laws.lambda);
        $('light').value = lightTo(sim.laws.light);
        labels(); fact();
    }
    const showDark = on => { state.showDark = on; $('show-dark').checked = on; };
    for (const key of ['gravity', 'dark']) $(key).oninput = e => { sim.laws[key] = +e.target.value; if (key === 'dark') showDark(true); labels(); fact(key); };
    $('lambda').oninput = e => { sim.laws.lambda = LAMBDAS[+e.target.value]; labels(); fact('lambda'); };
    $('light').oninput = e => { sim.laws.light = lightFrom(+e.target.value); labels(); fact('light'); };
    for (const key of ['gravity', 'dark', 'lambda', 'light']) $(key).onfocus = () => fact(key);

    for (const key of ['gravity', 'dark', 'lambda', 'light']) $(key).addEventListener('change', () => sound.tick());
    const WHATIF = {
        freeze: [{ light: 0 }, 'light'], slow: [{ light: 700 }, 'light'], nodark: [{ dark: 0 }, 'dark'],
        heavy: [{ gravity: 3 }, 'gravity'], rip: [{ lambda: 1000000 }, 'lambda'], reset: [{}, 'welcome'],
    };
    for (const b of document.querySelectorAll('[data-whatif]')) {
        b.onclick = () => {
            const [change, topic] = WHATIF[b.dataset.whatif];
            Object.assign(sim.laws, { gravity: 1, dark: 1, lambda: 1, light: C_REAL }, change);
            sync(); fact(topic);
            if (topic === 'dark') showDark(true);
            setPlaying(true);
        };
    }

    // ---------- Matter of fact ----------
    let topic = 'welcome';
    function fact(next) {
        if (next) topic = next;
        $('facts').classList.toggle('shown', topic !== 'welcome');
        const f = FACTS[topic];
        $('fact-title').textContent = f.title;
        $('fact-real').replaceChildren(...f.real.map(t => Object.assign(document.createElement('p'), { textContent: t })));
        $('fact-here').textContent = f.here;
        live();
    }
    function live() {
        const l = sim.laws;
        let text = '';
        if (topic === 'gravity' && l.gravity !== 1) {
            text = l.gravity === 0 ? 'Nothing holds anything. Every star now flies in a straight line.'
                : `To stay in orbit, stars would now need ${Math.sqrt(l.gravity).toFixed(2)} times their speed.`;
        } else if (topic === 'light') {
            if (l.light === 0) text = 'No light, no signal, no motion. Nothing can happen.';
            else if (stats && stats.escape > l.light) text = `Escaping the deepest part needs ${number(stats.escape)} km/s, more than light has. It is a black hole now.`;
            else if (stats && stats.escape) text = `Escaping the deepest part needs ${number(stats.escape)} km/s. Light does ${number(l.light)} km/s.`;
        } else if (topic === 'dark' && l.dark === 0) text = 'Only the stars’ own gravity is left.';
        else if (topic === 'lambda' && l.lambda >= 100000) text = 'Space now pushes outward harder than the outer stars are pulled in.';
        $('fact-live').textContent = text;
    }

    function readout() {
        $('clock').textContent = number(sim.steps * DT * UNIT_MYR) + ' million years';
        if (frames % 30 !== 1) return;
        sim.askSurvey();
        stats = sim.last;
        if (!stats) return;
        $('alive').textContent = stats.made ? number(stats.alive) : '0';
        $('spread').textContent = stats.alive ? number(Math.round(stats.radius * 3262 / 100) * 100) + ' ly' : '–';
        $('lost').textContent = stats.made ? (100 * stats.destroyed / stats.made).toFixed(1) + '%' : '–';
        live();
    }

    // ---------- Sound: all made live in the browser, nothing to download ----------
    const sound = {
        on: true, ctx: null, master: null,
        start() {
            if (this.ctx || !window.AudioContext && !window.webkitAudioContext) return;
            try {
                this.ctx = new (window.AudioContext || window.webkitAudioContext)();
                this.master = this.ctx.createGain(); this.master.gain.value = this.on ? 0.7 : 0;
                const room = this.ctx.createConvolver(), len = this.ctx.sampleRate * 2.4, buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
                for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
                room.buffer = buf; this.room = room;
                const wet = this.ctx.createGain(); wet.gain.value = 0.45;
                room.connect(wet); wet.connect(this.master); this.master.connect(this.ctx.destination);
                this.drone();
            } catch (e) { this.ctx = null; }
            $('sound-hint').classList.add('gone');
        },
        set(on) { this.on = on; if (this.master) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.05); },
        out(node) { node.connect(this.master); node.connect(this.room); },
        // a low pad that swells, always playing underneath
        drone() {
            const c = this.ctx, t = c.currentTime, gain = c.createGain(), lp = c.createBiquadFilter();
            lp.type = 'lowpass'; lp.frequency.value = 260;
            gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.16, t + 6);
            for (const [f, d] of [[55, -6], [55.4, 5], [82.4, 0], [110, 8]]) {
                const o = c.createOscillator(); o.type = f > 100 ? 'sine' : 'sawtooth'; o.frequency.value = f; o.detune.value = d;
                o.connect(lp);
                o.start(t);
            }
            const lfo = c.createOscillator(), depth = c.createGain(); lfo.frequency.value = 0.07; depth.gain.value = 110;
            lfo.connect(depth); depth.connect(lp.frequency); lfo.start(t);
            lp.connect(gain); this.out(gain); this.pad = { gain, lp };
        },
        noise(seconds) {
            const c = this.ctx, b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate), d = b.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            const s = c.createBufferSource(); s.buffer = b; return s;
        },
        // a sine that falls in pitch, like a hit
        boom(vol = 0.9, from = 110, to = 28, dur = 2.2) {
            if (!this.ctx) return;
            const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
            o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
            g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
            o.connect(g); this.out(g); o.start(t); o.stop(t + dur);
            this.sweep(0.35 * vol, 400, 60, 0.9);
        },
        // filtered noise that moves up or down: wind, whoosh, blast
        sweep(vol, from, to, dur, q = 1.5) {
            if (!this.ctx) return;
            const c = this.ctx, t = c.currentTime, n = this.noise(dur + 0.2), f = c.createBiquadFilter(), g = c.createGain();
            f.type = 'bandpass'; f.Q.value = q;
            f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
            g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            n.connect(f); f.connect(g); this.out(g); n.start(t);
        },
        // a bright chord that rises, for the title
        shimmer() {
            if (!this.ctx) return;
            const c = this.ctx, t = c.currentTime;
            [220, 330, 440, 660, 880].forEach((f, i) => {
                const o = c.createOscillator(), g = c.createGain();
                o.type = 'sine'; o.frequency.value = f; o.detune.value = i * 3;
                g.gain.setValueAtTime(0.0001, t + i * 0.18); g.gain.exponentialRampToValueAtTime(0.07, t + i * 0.18 + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
                o.connect(g); this.out(g); o.start(t + i * 0.18); o.stop(t + 6.2);
            });
        },
        tone(freq, to, vol, dur, type = 'sine') {
            if (!this.ctx) return;
            const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
            o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
            g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g); this.out(g); o.start(t); o.stop(t + dur);
        },
        tick() { this.tone(660, 520, 0.05, 0.12); },
        galaxy() { this.sweep(0.35, 120, 900, 1.8, 0.8); this.tone(110, 165, 0.12, 2.0); },
        hole() { this.boom(0.55, 70, 24, 3.2); },
        anti() { this.tone(1400, 90, 0.12, 1.4, 'sawtooth'); this.sweep(0.3, 3000, 300, 1.2, 3); },
        giant() { this.tone(330, 660, 0.08, 1.2); this.sweep(0.12, 500, 2400, 1.0, 2); },
        nova() { this.boom(0.8, 140, 30, 2.6); this.sweep(0.5, 1800, 120, 1.8, 0.7); },
    };
    $('sound').onclick = () => { sound.start(); sound.set(!sound.on); $('sound').textContent = sound.on ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', sound.on); };
    // Browsers only allow sound after a click or key press
    for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, e => { if (e.target.id !== 'sound') sound.start(); }, { once: true });

    // ---------- Opening sequence ----------
    // Darkness and rising embers, a flash, the camera falling toward a galaxy, then the title in gold.
    const intro = { on: !window.UNIVERSE_NOINTRO, start: performance.now(), lit: false, ready: false, leaving: 0, embers: [] };
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const letters = [...'FREE UNIVERSE'].map((ch, i) => {
        const s = document.createElement('span');
        s.textContent = ch === ' ' ? '\u00a0' : ch; s.style.setProperty('--i', i);
        return s;
    });
    $('title-text').replaceChildren(...letters);
    const emberPen = $('embers').getContext('2d');
    function leave() {
        if (!intro.on || intro.leaving) return;
        intro.leaving = performance.now();
        sound.sweep(0.5, 200, 2600, 2.4, 0.9); sound.boom(0.6, 90, 30, 2.2);
        $('intro').classList.add('lit', 'done');
        document.body.classList.remove('intro');
        setTimeout(() => { $('intro').hidden = true; }, 1600);
    }
    $('enter').onclick = leave; $('skip').onclick = leave;
    document.body.classList.toggle('intro', intro.on);
    if (!intro.on) $('intro').hidden = true;
    const clock = () => performance.now() - intro.start;
    function embers(w, h) {
        emberPen.clearRect(0, 0, w, h);
        const t = clock(), warmth = Math.min(1, t / 3000);
        while (intro.embers.length < 110 * warmth) intro.embers.push({ x: Math.random() * w, y: h + 10, v: 20 + Math.random() * 60, s: 0.6 + Math.random() * 2.2, ph: Math.random() * 6.3, life: 0 });
        intro.embers = intro.embers.filter(e => e.y > -20);
        emberPen.globalCompositeOperation = 'lighter';
        for (const e of intro.embers) {
            e.y -= e.v / 60; e.x += Math.sin(t / 700 + e.ph) * 0.45; e.life++;
            const flick = 0.55 + 0.45 * Math.sin(t / 90 + e.ph * 5), a = Math.min(1, e.life / 40) * flick * Math.min(1, e.y / (h * 0.3));
            const g = emberPen.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.s * 5);
            g.addColorStop(0, `rgba(255,236,190,${a})`); g.addColorStop(0.3, `rgba(255,140,40,${a * 0.6})`); g.addColorStop(1, 'rgba(255,60,0,0)');
            emberPen.fillStyle = g; emberPen.beginPath(); emberPen.arc(e.x, e.y, e.s * 5, 0, 6.2831853); emberPen.fill();
        }
    }
    function introFrame() {
        if (!intro.on || !$('intro') || $('intro').hidden) return;
        const t = clock(), box = $('embers');
        if (box.width !== box.clientWidth || box.height !== box.clientHeight) { box.width = box.clientWidth; box.height = box.clientHeight; }
        if (intro.leaving) emberPen.clearRect(0, 0, box.width, box.height); else embers(box.width, box.height);
        const at = calm ? 0 : 2300;
        if (!intro.lit && t > at) {
            intro.lit = true;
            $('flash').classList.add('go'); $('intro').classList.add('lit'); sound.boom(1, 120, 26, 3.4);
            setTimeout(() => { $('title-text').classList.add('show'); sound.shimmer(); }, calm ? 0 : 500);
            setTimeout(() => $('title').classList.add('show'), calm ? 0 : 1500);
            setTimeout(() => { $('title').classList.add('ready'); intro.ready = true; }, calm ? 0 : 4800);
        }
    }
    // Camera: far away and slowly falling in; once the person enters, it settles to its working distance
    function introCamera() {
        if (!intro.on) return false;
        const t = clock(), home = window.UNIVERSE_HOME || cam.dist;
        if (!intro.home) intro.home = home;
        if (intro.leaving) {
            const k = Math.min(1, (performance.now() - intro.leaving) / 2600), e = 1 - Math.pow(1 - k, 3);
            cam.dist = intro.settle + (intro.home - intro.settle) * e;
            if (k >= 1) intro.on = false;
            return true;
        }
        const e = calm ? 1 : Math.min(1, t / 9000), ease = 1 - Math.pow(1 - e, 3);
        cam.dist = 330 + (intro.home * 1.7 - 330) * ease;
        cam.yaw = 0.35 - 0.9 * (1 - ease);
        cam.pitch = 0.78 - 0.35 * (1 - ease);
        intro.settle = cam.dist;
        return true;
    }

    // ---------- Camera ----------
    function resize() {
        cam.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
        const w = Math.round(canvas.clientWidth * cam.dpr), h = Math.round(canvas.clientHeight * cam.dpr);
        if (w === canvas.width && h === canvas.height && view.hdr) return;
        canvas.width = top2d.width = w; canvas.height = top2d.height = h; view.resize(w, h);
    }
    function axes() {
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        return { x: [cy, 0, -sy], y: [-sy * sp, cp, -cy * sp], z: [sy * cp, sp, cy * cp] };
    }
    const distance = () => cam.dist * Math.max(1, 0.85 / (canvas.width / canvas.height));
    function updateCamera() {
        const { x, y, z } = axes();
        cam.rotation.set([...x, ...y, ...z]);
        const aspect = canvas.width / canvas.height, dist = distance();
        cam.eyeDist = dist;
        const f = 1 / cam.tan, near = 0.5, far = 2000, A = (far + near) / (near - far), B = 2 * far * near / (near - far);
        const m = cam.viewProj;
        for (let c = 0; c < 3; c++) {
            m[c * 4] = x[c] * f / aspect; m[c * 4 + 1] = y[c] * f; m[c * 4 + 2] = z[c] * A; m[c * 4 + 3] = -z[c];
        }
        m[12] = 0; m[13] = 0; m[14] = -dist * A + B; m[15] = dist;
    }
    function project(p) {
        const m = cam.viewProj, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
        if (w < 0.5) return null;
        const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
        return { x: (x + 1) / 2 * canvas.width, y: (1 - y) / 2 * canvas.height, scale: canvas.height / (2 * cam.tan * w) };
    }
    // Where a click lands: on the flat plane of the galaxy, or facing the viewer if that plane is edge-on
    function spot(px, py) {
        const box = canvas.getBoundingClientRect(), { x, y, z } = axes(), dist = distance();
        const u = ((px - box.left) / box.width * 2 - 1) * cam.tan * box.width / box.height;
        const v = (1 - (py - box.top) / box.height * 2) * cam.tan;
        const eye = z.map(c => c * dist), dir = [0, 1, 2].map(c => x[c] * u + y[c] * v - z[c]);
        let t = Math.abs(dir[1]) > 0.15 ? -eye[1] / dir[1] : -1;
        if (t <= 0 || t > dist * 3) t = dist;
        const at = eye.map((c, i) => c + dir[i] * t);
        return { at, eye };
    }

    // ---------- Adding things ----------
    function place(px, py) {
        const { at, eye } = spot(px, py);
        sound[state.tool] && sound[state.tool]();
        if (state.tool === 'hole') sim.addHole(at);
        else if (state.tool === 'giant') sim.addGiant(at);
        else if (state.tool === 'galaxy') {
            const n = sim.galaxies;
            sim.addGalaxy(at, sim.drift(at), { mass: 0.7, size: 0.75, tilt: [0.5, -0.7, 1.1][n % 3], node: n * 2.1, blue: true });
        } else if (state.tool === 'anti') {
            const { x } = axes();
            sim.throwAnti(at, at.map((c, i) => c - x[i]));   // comes in from the left of the screen
        } else return;
        setPlaying(true);
    }
    const HINTS = { hole: 'Click in space to drop a black hole', giant: 'Click in space to light a giant star',
        galaxy: 'Click in space to place a galaxy', anti: 'Click where the antimatter should fly through' };
    for (const b of document.querySelectorAll('[data-tool]')) {
        b.onclick = () => {
            state.tool = state.tool === b.dataset.tool ? null : b.dataset.tool;
            for (const o of document.querySelectorAll('[data-tool]')) o.setAttribute('aria-pressed', o.dataset.tool === state.tool);
            $('hint').textContent = state.tool ? HINTS[state.tool] : 'Drag to turn, scroll to zoom';
            canvas.classList.toggle('placing', !!state.tool);
            if (state.tool) fact(state.tool);
        };
    }

    const fingers = new Map();
    let moved = 0, touched = 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const zoom = factor => cam.dist = Math.min(260, Math.max(12, cam.dist * factor));
    canvas.addEventListener('pointerdown', e => {
        canvas.setPointerCapture(e.pointerId);
        touched = performance.now();
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        moved = fingers.size > 1 ? 100 : 0;
    });
    canvas.addEventListener('pointermove', e => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        const before = fingers.size > 1 ? spread() : 0, dx = e.clientX - f.x, dy = e.clientY - f.y;
        f.x = e.clientX; f.y = e.clientY;
        moved += Math.abs(dx) + Math.abs(dy);
        if (fingers.size > 1) { const after = spread(); if (after > 0) zoom(before / after); return; }
        cam.yaw -= dx * 0.006;
        cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy * 0.006));
    });
    canvas.addEventListener('pointerup', e => {
        if (fingers.delete(e.pointerId) && moved < 6 && state.tool) place(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointercancel', e => fingers.delete(e.pointerId));
    canvas.addEventListener('wheel', e => { e.preventDefault(); touched = performance.now(); zoom(Math.exp(Math.sign(e.deltaY) * 0.09)); }, { passive: false });

    // ---------- Bottom bar ----------
    function setPlaying(on) { state.playing = on; $('play').textContent = on ? 'Pause' : 'Play'; }
    $('play').onclick = () => setPlaying(!state.playing);
    $('restart').onclick = () => { load(); setPlaying(true); };
    $('scene').onchange = e => {
        state.scene = e.target.value;
        cam.dist = state.scene === 'two' ? 84 : state.scene === 'young' ? 70 : state.scene === 'empty' ? 66 : 46;
        load(); setPlaying(true);
        fact(state.scene === 'young' ? 'young' : state.scene === 'two' ? 'galaxy' : 'welcome');
    };
    $('quality').value = state.quality;
    $('quality').onchange = e => { state.quality = e.target.value; sim.setQuality(state.quality); load(); };
    $('speed').oninput = e => { state.speed = +e.target.value; $('speed-out').textContent = state.speed + '×'; };
    $('show-dark').onchange = e => state.showDark = e.target.checked;
    const god = on => { state.god = on; $('god').checked = on; labels(); };
    $('god').onchange = e => god(e.target.checked);
    $('look').onclick = () => god(true);
    $('close-facts').onclick = () => $('facts').classList.remove('shown', 'open');
    // Photo view: nothing on screen but the universe
    const photo = on => { document.body.classList.toggle('photo', on); $('photo').setAttribute('aria-pressed', on); };
    $('photo').onclick = () => photo(true);
    $('unphoto').onclick = () => photo(false);
    addEventListener('keydown', e => { if (e.key === 'Escape') photo(false); });
    for (const id of ['laws', 'facts']) {
        $('open-' + id).onclick = () => {
            const open = !$(id).classList.contains('open');
            for (const other of ['laws', 'facts']) {
                $(other).classList.toggle('open', open && other === id);
                $('open-' + other).setAttribute('aria-expanded', open && other === id);
            }
        };
    }
    addEventListener('keydown', e => {
        if (e.code === 'Space' && !['BUTTON', 'SELECT', 'INPUT'].includes(e.target.tagName)) { e.preventDefault(); $('play').click(); }
    });

    // ---------- Things drawn on top: black holes, antimatter, explosions ----------
    const glow = (x, y, r, stops) => {
        const g = pen.createRadialGradient(x, y, 0, x, y, r);
        stops.forEach(([at, colour]) => g.addColorStop(at, colour));
        pen.fillStyle = g; pen.beginPath(); pen.arc(x, y, r, 0, 6.2831853); pen.fill();
    };
    // A shadow, a bright ring of bent light, and a tilted disc of hot gas passing behind and in front
    function blackHole(x, y, r) {
        const disc = (from, to) => {
            pen.save();
            pen.translate(x, y); pen.rotate(-0.22); pen.scale(1, 0.24);
            const g = pen.createRadialGradient(0, 0, r * 1.05, 0, 0, r * 3.4);
            [[0, 'rgba(255,250,235,0.95)'], [0.18, 'rgba(255,196,110,0.85)'], [0.55, 'rgba(230,100,40,0.35)'], [1, 'rgba(150,40,20,0)']]
                .forEach(([at, colour]) => g.addColorStop(at, colour));
            pen.fillStyle = g;
            pen.beginPath(); pen.arc(0, 0, r * 3.4, from, to); pen.arc(0, 0, r * 1.05, to, from, true); pen.fill();
            pen.restore();
        };
        glow(x, y, r * 4, [[0, 'rgba(255,150,70,0.35)'], [1, 'rgba(255,90,30,0)']]);
        disc(Math.PI, 2 * Math.PI);
        glow(x, y, r * 1.7, [[0.55, 'rgba(255,200,130,0)'], [0.64, 'rgba(255,214,150,0.95)'], [1, 'rgba(255,120,50,0)']]);
        pen.fillStyle = '#000'; pen.beginPath(); pen.arc(x, y, r, 0, 6.2831853); pen.fill();
        pen.strokeStyle = 'rgba(255,240,210,0.95)'; pen.lineWidth = 1.2 * cam.dpr; pen.stroke();
        disc(0, Math.PI);
    }
    function effects() {
        pen.clearRect(0, 0, top2d.width, top2d.height);
        for (const h of holes) {
            const s = project(h.pos);
            if (!s) continue;
            const r = Math.max(9 * cam.dpr, h.horizon * s.scale * 1.4);
            blackHole(s.x, s.y, r);
        }
        if (sim.anti) {
            const s = project(sim.anti.pos);
            if (s && (sim.laws.light > 0 || state.god)) glow(s.x, s.y, Math.max(6, sim.anti.radius * s.scale * 1.5),
                [[0, 'rgba(255,245,255,0.9)'], [0.3, 'rgba(200,130,255,0.55)'], [1, 'rgba(120,60,255,0)']]);
        }
        flashes = flashes.filter(f => f.age < 90);
        for (const f of flashes) {
            const s = project(f.pos), k = f.age / 90;
            if (s) glow(s.x, s.y, (0.6 + 5 * Math.sqrt(k)) * s.scale,
                [[0, `rgba(255,250,235,${1 - k})`], [0.25, `rgba(255,190,120,${0.7 * (1 - k)})`], [1, 'rgba(255,90,60,0)']]);
            if (state.playing) f.age++;
        }
    }

    function supernovae() {
        const life = 30 / (DT * UNIT_MYR);
        for (const g of sim.giants.filter(g => sim.steps - g.born >= life)) {
            const at = sim.remove(g.slot);
            sim.star[g.slot] = 0;           // it exploded, it was not swallowed
            if (at) { flashes.push({ pos: at, age: 0 }); sound.nova(); }
        }
        sim.giants = sim.giants.filter(g => sim.steps - g.born < life);
    }

    // The graphics chip can drop the simulation (for example after sleep); start again cleanly
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); $('unsupported').textContent = 'The graphics chip stopped. Reload the page to start a new universe.'; $('unsupported').hidden = false; });

    // Keep it smooth: if frames take too long, use fewer particles, and if that is not enough, take fewer steps
    function adapt() {
        const now = performance.now(), dt = now - lastFrame;
        lastFrame = now;
        if (dt > 400 || document.hidden) return;
        slow = slow * 0.94 + dt * 0.06;
        if (frames < 90 || now - lastDrop < 5000 || slow < 45) { if (slow < 30) state.thin = Math.min(1, state.thin + 0.01); return; }
        lastDrop = now;
        const order = ['high', 'medium', 'low'], at = order.indexOf(state.quality);
        if (at < 2) {
            state.quality = order[at + 1]; $('quality').value = state.quality;
            sim.setQuality(state.quality); load();
            $('hint').textContent = 'Switched to ' + state.quality + ' detail to keep it smooth';
        } else state.thin = Math.max(0.35, state.thin * 0.8);
        slow = 20;
    }

    function loop() {
        if (gl.isContextLost()) return;
        resize();
        if (state.playing) {
            budget += state.speed * state.thin;
            while (budget >= 1) { sim.step(); budget -= 1; }
            supernovae();
        }
        introFrame();
        const flying = introCamera();
        // drift slowly round the scene while nobody is touching it
        if (!flying && !still && !fingers.size && !state.tool && performance.now() - touched > 5000) cam.yaw += 0.0006;
        updateCamera();
        frames++;
        if (frames % 2 === 1) holes = sim.holePositions();
        if (frames % 4 === 1) sim.findCentres();
        state.copies = state.quality === 'low' ? 4 : state.quality === 'medium' ? 6 : 7;
        sim.pump();
        try { view.draw(sim, cam, state); } catch (e) { fail(e); return; }
        adapt();
        effects();
        readout();
        if (!window.UNIVERSE_MANUAL) requestAnimationFrame(loop);
    }

    window.universe = { sim, cam, state, load, frame: loop, place, project, stats: () => sim.survey() };
    load();
    sync();
    sim.findCentres();
    loop();
})();
