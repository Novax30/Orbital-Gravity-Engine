requestAnimationFrame(() => setTimeout(() => {
    const $ = id => document.getElementById(id);
    const canvas = $('world');
    let view;
    try { view = createPlanetView(canvas); } catch (e) { console.error(e); }
    $('loading').hidden = true;
    if (!view) { $('unsupported').hidden = false; return; }

    const start = { distance: 1.3, air: 0.5, water: 0.45 };
    const PRESETS = { frozen: start, earth: { distance: 1, air: 1, water: 0.68 }, desert: { distance: 0.95, air: 0.7, water: 0.06 }, lava: { distance: 0.11, air: 1.6, water: 0.3 } };
    const want = { ...start };          // what the sliders ask for
    const now = { ...start };           // what is on screen, easing towards it
    let life = 0, years = 0, speed = 1, last = 0, yaw = 0.6, pitch = 0.25, drift = 0, zoom = 1, drag = null;
    let shown = climate(now), temp = shown.temp, cloud = shown.cloud;

    const sliders = ['distance', 'air', 'water'];
    function syncSliders() {
        for (const k of sliders) $(k).value = want[k];
        $('distance-out').textContent = want.distance.toFixed(2) + ' AU';
        $('air-out').textContent = want.air.toFixed(2) + ' × Earth';
        $('water-out').textContent = Math.round(want.water * 100) + '%';
    }
    for (const k of sliders) $(k).oninput = e => { want[k] = +e.target.value; syncSliders(); };
    document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { Object.assign(want, PRESETS[b.dataset.preset]); if (b.dataset.preset === 'frozen') { life = 0; years = 0; } syncSliders(); });
    document.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => {
        speed = +b.dataset.speed;
        document.querySelectorAll('[data-speed]').forEach(o => o.setAttribute('aria-pressed', o === b));
    });

    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointermove', e => {
        if (!drag) return;
        yaw -= (e.clientX - drag.x) * 0.006; pitch = Math.max(-1.2, Math.min(1.2, pitch - (e.clientY - drag.y) * 0.006));
        drag = { x: e.clientX, y: e.clientY };
    });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => drag = null);
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(0.5, Math.min(1.9, zoom * Math.exp(-Math.sign(e.deltaY) * 0.08))); }, { passive: false });

    const spin = (a, b) => {   // rotation: tilt by b, then turn by a
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        return [ca, 0, -sa, sa * sb, cb, ca * sb, sa * cb, -sb, ca * cb];
    };

    function readout() {
        const c = climate(want);
        $('temp').textContent = Math.round(temp - 273.15) + ' °C';
        $('year').textContent = Math.round(c.days) + ' days';
        const stage = [...STAGES].reverse().find(s => life >= s.at);
        $('stage').textContent = stage.name;
        $('bar').style.width = life + '%';
        $('advice').textContent = c.problem || (life >= 100 ? 'Your world is alive. Well done.' : speed ? 'Conditions are good. Life is growing.' : 'Conditions are good. Start time to let life grow.');
        $('age').textContent = Math.round(years).toLocaleString('en-US') + ' million years';
        $('advice').className = c.problem ? 'bad' : 'good';
    }

    function frame(time) {
        const dt = Math.min(0.1, (time - last) / 1000 || 0.016); last = time;
        const ease = 1 - Math.exp(-dt * 3);
        for (const k of sliders) now[k] += (want[k] - now[k]) * ease;
        shown = climate(now);
        temp += (shown.temp - temp) * ease; cloud += (shown.cloud - cloud) * ease;
        // one second is 4 million years at 1×
        const passed = dt * 4 * speed;
        years += passed;
        life = Math.max(0, Math.min(shown.cap, life + (shown.habitable ? passed * 0.8 : -passed * (temp > 420 ? 12 : 1.2))));
        if (!drag && !matchMedia('(prefers-reduced-motion: reduce)').matches) { yaw += dt * 0.045; drift += dt * 0.008; }

        const dpr = Math.min(devicePixelRatio || 1, 1.5);
        const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const wide = canvas.clientWidth > 800;
        const room = wide ? w - 356 * dpr : w;
        view.draw({
            cx: room / 2, cy: wide ? h * 0.5 : h * 0.68,
            uRadius: Math.min(room * 0.4, h * (wide ? 0.34 : 0.22)) * zoom,
            uSea: view.seaLevel(shown.boiled ? 0 : now.water), uWater: shown.boiled ? 0 : now.water,
            uTemp: temp, uAir: now.air, uCloud: cloud, uLife: Math.max(0, (life - 40) / 60), uTime: time / 1000,
            uSpin: spin(yaw, pitch), uCloudSpin: spin(yaw + drift, pitch),
        });
        readout();
        if (!window.PLANET_MANUAL) requestAnimationFrame(frame);
    }
    window.planet = { want, now, frame, set: v => { Object.assign(want, v); Object.assign(now, v); temp = climate(now).temp; cloud = climate(now).cloud; syncSliders(); }, setLife: v => life = v };
    syncSliders();
    frame(0);
}, 30));
