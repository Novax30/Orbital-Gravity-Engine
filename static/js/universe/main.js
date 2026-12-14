// Camera, controls and the main loop
(() => {
    const $ = id => document.getElementById(id);
    const canvas = $('space'), top2d = $('effects'), pen = top2d.getContext('2d');
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) { $('unsupported').hidden = false; return; }

    const touch = matchMedia('(pointer: coarse)').matches;
    const state = { playing: true, speed: 1, tool: null, god: false, showDark: true, scene: 'one',
        quality: window.UNIVERSE_QUALITY || (touch ? 'low' : 'medium') };
    const sim = new Universe(gl, state.quality), view = new Renderer(gl);
    const cam = { yaw: 0.35, pitch: 0.72, dist: 66, tan: Math.tan(0.42), rotation: new Float32Array(9), viewProj: new Float32Array(16), dpr: 1 };
    let flashes = [], holes = [], stats = null, frames = 0, budget = 0;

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
    for (const key of ['gravity', 'dark']) $(key).oninput = e => { sim.laws[key] = +e.target.value; labels(); fact(key); };
    $('lambda').oninput = e => { sim.laws.lambda = LAMBDAS[+e.target.value]; labels(); fact('lambda'); };
    $('light').oninput = e => { sim.laws.light = lightFrom(+e.target.value); labels(); fact('light'); };
    for (const key of ['gravity', 'dark', 'lambda', 'light']) $(key).onfocus = () => fact(key);

    const WHATIF = {
        freeze: [{ light: 0 }, 'light'], slow: [{ light: 700 }, 'light'], nodark: [{ dark: 0 }, 'dark'],
        heavy: [{ gravity: 3 }, 'gravity'], rip: [{ lambda: 1000000 }, 'lambda'], reset: [{}, 'welcome'],
    };
    for (const b of document.querySelectorAll('[data-whatif]')) {
        b.onclick = () => {
            const [change, topic] = WHATIF[b.dataset.whatif];
            Object.assign(sim.laws, { gravity: 1, dark: 1, lambda: 1, light: C_REAL }, change);
            sync(); fact(topic);
            setPlaying(true);
        };
    }

    // ---------- Matter of fact ----------
    let topic = 'welcome';
    function fact(next) {
        if (next) topic = next;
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
        stats = sim.survey();
        $('alive').textContent = stats.made ? number(stats.alive) : '0';
        $('spread').textContent = stats.alive ? number(Math.round(stats.radius * 3262 / 100) * 100) + ' ly' : '–';
        $('lost').textContent = stats.made ? (100 * stats.destroyed / stats.made).toFixed(1) + '%' : '–';
        live();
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
    let moved = 0;
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const zoom = factor => cam.dist = Math.min(260, Math.max(12, cam.dist * factor));
    canvas.addEventListener('pointerdown', e => {
        canvas.setPointerCapture(e.pointerId);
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
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(Math.sign(e.deltaY) * 0.09)); }, { passive: false });

    // ---------- Bottom bar ----------
    function setPlaying(on) { state.playing = on; $('play').textContent = on ? 'Pause' : 'Play'; }
    $('play').onclick = () => setPlaying(!state.playing);
    $('restart').onclick = () => { load(); setPlaying(true); };
    $('scene').onchange = e => {
        state.scene = e.target.value;
        cam.dist = state.scene === 'two' ? 90 : 66;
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
    function effects() {
        pen.clearRect(0, 0, top2d.width, top2d.height);
        for (const h of holes) {
            const s = project(h.pos);
            if (!s) continue;
            const r = Math.max(9 * cam.dpr, h.horizon * s.scale * 1.4);
            glow(s.x, s.y, r * 3.0, [[0.34, 'rgba(255,190,110,0)'], [0.4, 'rgba(255,190,110,0.85)'], [0.55, 'rgba(255,120,50,0.28)'], [1, 'rgba(255,90,30,0)']]);
            pen.fillStyle = '#000'; pen.beginPath(); pen.arc(s.x, s.y, r, 0, 6.2831853); pen.fill();
            pen.strokeStyle = 'rgba(255,226,180,0.9)'; pen.lineWidth = cam.dpr; pen.stroke();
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
            if (at) flashes.push({ pos: at, age: 0 });
        }
        sim.giants = sim.giants.filter(g => sim.steps - g.born < life);
    }

    // The graphics chip can drop the simulation (for example after sleep); start again cleanly
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); $('unsupported').textContent = 'The graphics chip stopped. Reload the page to start a new universe.'; $('unsupported').hidden = false; });

    function loop() {
        if (gl.isContextLost()) return;
        resize();
        if (state.playing) {
            budget += state.speed;
            while (budget >= 1) { sim.step(); budget -= 1; }
            supernovae();
        }
        updateCamera();
        frames++;
        if (frames % 2 === 1) holes = sim.holePositions();
        view.draw(sim, cam, state);
        effects();
        readout();
        if (!window.UNIVERSE_MANUAL) requestAnimationFrame(loop);
    }

    window.universe = { sim, cam, state, load, frame: loop, place, project, stats: () => sim.survey() };
    load();
    sync();
    loop();
})();
