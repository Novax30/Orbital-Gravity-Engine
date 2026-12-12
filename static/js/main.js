// Camera, controls and the main loop
(() => {
    const $ = id => document.getElementById(id);
    const canvas = $('space');
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) { $('unsupported').hidden = false; return; }

    const sim = new Simulation(gl), view = new Renderer(gl);
    const touch = matchMedia('(pointer: coarse)').matches;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const state = { playing: true, speed: 1, science: false, scenario: 'flyby', quality: window.GALAXY_QUALITY || (touch ? 'low' : 'medium') };
    const cam = { yaw: 0.35, pitch: 0.82, dist: 74, tan: Math.tan(0.42), rotation: new Float32Array(9), viewProj: new Float32Array(16), dpr: 1 };
    let lastTouch = 0;

    function load() {
        const scene = makeScenario(state.scenario, QUALITY[state.quality]);
        sim.load(scene); view.load(scene);
        readout();
    }

    function resize() {
        cam.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
        const w = Math.round(canvas.clientWidth * cam.dpr), h = Math.round(canvas.clientHeight * cam.dpr);
        if (w === canvas.width && h === canvas.height && view.hdr) return;
        canvas.width = w; canvas.height = h; view.resize(w, h);
    }

    function updateCamera() {
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        const x = [cy, 0, -sy], y = [-sy * sp, cp, -cy * sp], z = [sy * cp, sp, cy * cp];
        cam.rotation.set([...x, ...y, ...z]);
        const aspect = canvas.width / canvas.height;
        const dist = cam.dist * Math.max(1, 0.85 / aspect);   // step back on tall phone screens
        const f = 1 / cam.tan, near = 0.5, far = 2000, A = (far + near) / (near - far), B = 2 * far * near / (near - far);
        const m = cam.viewProj;
        for (let c = 0; c < 3; c++) {
            m[c * 4] = x[c] * f / aspect; m[c * 4 + 1] = y[c] * f; m[c * 4 + 2] = z[c] * A; m[c * 4 + 3] = -z[c];
        }
        m[12] = 0; m[13] = 0; m[14] = -dist * A + B; m[15] = dist;
    }

    // Drag to rotate, wheel or pinch to zoom
    const fingers = new Map();
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const zoom = factor => cam.dist = Math.min(260, Math.max(12, cam.dist * factor));
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    canvas.addEventListener('pointermove', e => {
        const f = fingers.get(e.pointerId);
        if (!f) return;
        lastTouch = performance.now();
        const before = fingers.size > 1 ? spread() : 0, dx = e.clientX - f.x, dy = e.clientY - f.y;
        f.x = e.clientX; f.y = e.clientY;
        if (fingers.size > 1) { const after = spread(); if (after > 0) zoom(before / after); return; }
        cam.yaw -= dx * 0.006;
        cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy * 0.006));
    });
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => fingers.delete(e.pointerId));
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(Math.sign(e.deltaY) * 0.09)); }, { passive: false });

    function setPlaying(on) { state.playing = on; $('play').textContent = on ? 'Pause' : 'Play'; }
    $('play').onclick = () => setPlaying(!state.playing);
    $('restart').onclick = () => { load(); setPlaying(true); };
    $('scenario').onchange = e => { state.scenario = e.target.value; load(); setPlaying(true); };
    $('quality').value = state.quality;
    $('quality').onchange = e => { state.quality = e.target.value; load(); };
    $('speed').oninput = e => { state.speed = +e.target.value; $('speed-out').textContent = state.speed + '×'; };
    $('science').onclick = () => {
        state.science = !state.science;
        $('panel').hidden = !state.science;
        $('science').setAttribute('aria-pressed', state.science);
        readout(); curve();
    };
    addEventListener('keydown', e => {
        if (e.code === 'Space' && !['BUTTON', 'SELECT', 'INPUT'].includes(e.target.tagName)) { e.preventDefault(); $('play').click(); }
    });

    function readout() {
        const myr = sim.steps * DT * UNIT_MYR;
        $('clock').textContent = Math.round(myr).toLocaleString('en-US') + ' million years';
        if (!state.science) return;
        const m = sim.measure();
        $('stars').textContent = sim.scene.N.toLocaleString('en-US');
        $('sep').textContent = m.separation === null ? '–' : Math.round(m.separation * KPC_LY / 100) * 100 >= 1000
            ? Math.round(m.separation * KPC_LY / 1000) + ',000 light-years' : 'under 1,000 light-years';
        $('error').textContent = (Math.abs(m.error) * 100).toFixed(2) + '%';
    }

    // Orbital speed against distance, with and without dark matter (first galaxy at the start)
    function curve() {
        const c = $('curve'), g = c.getContext('2d'), W = c.width, H = c.height;
        g.clearRect(0, 0, W, H);
        const speed = (r, halo) => 207.4 * Math.sqrt(r * r * (halo * 20 / Math.pow(r * r + 64, 1.5) +
            4 * (1 - (1 + r / 3) * Math.exp(-r / 3)) / Math.pow(r * r + SOFT * SOFT, 1.5)));
        const X = r => 34 + r / 25 * (W - 42), Y = v => H - 26 - v / 300 * (H - 36);
        g.font = '18px system-ui'; g.lineWidth = 1; g.fillStyle = '#8b93ad'; g.strokeStyle = '#2a3150';
        for (const v of [100, 200]) { g.beginPath(); g.moveTo(34, Y(v)); g.lineTo(W - 8, Y(v)); g.stroke(); g.fillText(v, 0, Y(v) + 6); }
        g.fillText('km/s', 0, 16); g.fillText('distance from centre →', 34, H - 4);
        g.lineWidth = 4;
        for (const [halo, colour] of [[1, '#b69cff'], [0, '#ffb45c']]) {
            g.strokeStyle = colour; g.beginPath();
            for (let r = 0.2; r <= 25; r += 0.4) g[r === 0.2 ? 'moveTo' : 'lineTo'](X(r), Y(speed(r, halo)));
            g.stroke();
        }
    }

    let frames = 0, budget = 0;
    function loop() {
        resize();
        if (state.playing) {
            budget += state.speed;
            while (budget >= 1) { sim.step(); budget -= 1; }
        }
        if (!still && !fingers.size && performance.now() - lastTouch > 4000) cam.yaw += 0.0007;
        updateCamera();
        view.draw(sim, cam, state.science);
        if (++frames % (state.science ? 40 : 10) === 0 || frames === 1) readout();
        if (!window.GALAXY_MANUAL) requestAnimationFrame(loop);
    }

    window.galaxy = { sim, view, cam, state, load, frame: loop, readout };
    load();
    loop();
})();
