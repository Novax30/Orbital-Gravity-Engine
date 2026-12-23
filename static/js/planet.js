requestAnimationFrame(() => setTimeout(() => {
    const $ = id => document.getElementById(id);
    const canvas = $('world'), lines = $('lines'), pen = lines.getContext('2d');
    let view;
    try { view = createPlanetView(canvas); } catch (e) { console.error(e); }
    $('loading').hidden = true;
    if (!view) { $('unsupported').hidden = false; return; }

    const MAX = 6, NAMES = ['Nova', 'Vela', 'Lyra', 'Orin', 'Mira', 'Kepi', 'Talo', 'Ira'];
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let planets = [], open = null, speed = 1, years = 0, zoom = 1, closeZoom = 1, made = 0;
    let aim = null, drag = null, note = '', noteTime = 0, last = 0, W = 0, H = 0, dpr = 1;
    const done = { orbit: false, warm: false, forest: false, death: false };
    let star = createStar('sun');
    let TILT = 0.56;                       // how steeply we look down on the orbits
    const tiltFor = () => star.phase === 'blackhole' ? 0.22 : 0.56;   // nearly edge-on shows light bending
    let turn = 0, camera = null, swing = null;       // camera: the tilt you chose, once you touch it
    const turned = (x, y) => ({ x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) });
    const setTilt = v => { camera = TILT = Math.max(0.06, Math.min(1, v)); };
    const effects = createEffects();
    let slow = 0, shake = 0;

    // Where an Earth-like planet stays between freezing and too hot
    const warm = [];
    for (let d = 0.6; d < 1.8; d += 0.005) { const c = climate({ distance: d, air: 1, water: 0.6 }); if (c.habitable) warm.push(d); }
    const WARM = [warm[0], warm[warm.length - 1]];

    function makePlanet(x, y, vx, vy) {
        const i = made++;
        const p = { x, y, vx, vy, name: NAMES[i % NAMES.length], air: 0.8, water: 0.5, life: 0, age: 0, mass: 1, heat: 0,
            yaw: 0.6 + i * 2.1, pitch: 0.25 - (i % 3) * 0.3, drift: i, temp: 0, cloud: 0, shownAir: 0.8, shownWater: 0.5, o2: 0.21 };
        const c = weather(p);
        p.temp = c.temp; p.cloud = c.cloud; p.climate = c;
        return p;
    }
    const say = text => { note = text; noteTime = 6; };
    const unit = () => Math.sqrt(star.kind.light);                 // AU in one screen unit
    const seen = p => lightDistance(p) / Math.sqrt(star.light());   // same starlight around the steady star
    const weather = p => climate({ distance: seen(p), air: p.air, water: p.water });
    const yearDays = p => { const o = elements(p); return o.bound ? 365.25 * Math.sqrt(Math.pow(o.a * unit(), 3) / (star.kind.mass * star.pull())) : NaN; };
    const nice = v => v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(1) : v.toFixed(2);

    // ---- screen positions (CSS pixels) ----
    const wide = () => W > 800;
    const room = () => wide() ? W - 356 : W;
    const centre = () => ({ x: room() / 2, y: wide() ? H * 0.5 : H * 0.66 });
    const scale = () => Math.min(room() / 4.2, H / (wide() ? 2.5 : 4.4)) * zoom;
    const toScreen = (x, y) => { const v = turned(x, y); return { x: centre().x + v.x * scale(), y: centre().y - v.y * scale() * TILT }; };
    const toWorld = (sx, sy) => {
        const x = (sx - centre().x) / scale(), y = -(sy - centre().y) / (scale() * TILT);
        return { x: x * Math.cos(turn) + y * Math.sin(turn), y: y * Math.cos(turn) - x * Math.sin(turn) };
    };
    const size = () => Math.max(11, Math.min(30, scale() * 0.085));
    const starSize = () => Math.max(star.phase === 'neutron' ? 5 : 8, star.radius() * scale() * 1.36);
    const openRadius = () => Math.min(room() * 0.4, H * (wide() ? 0.34 : 0.22)) * closeZoom;
    const bulk = p => size() * Math.min(1.5, Math.cbrt(Math.max(0.08, p.mass)));    // merged planets are bigger

    // ---- launching ----
    function launchVelocity() {
        const { from, to } = aim, r = Math.hypot(from.x, from.y), pull = { x: to.x - from.x, y: to.y - from.y };
        const circle = Math.sqrt(starGM() / r), side = Math.sign(from.x * pull.y - from.y * pull.x) || 1;
        const tx = -from.y / r * side, ty = from.x / r * side;       // direction of a circular orbit
        let vx = pull.x * 9, vy = pull.y * 9;
        const v = Math.hypot(vx, vy);
        // help the player: snap to a perfect circle when close to one
        const snap = !aim.moved || (Math.abs(v - circle) / circle < 0.14 && (vx * tx + vy * ty) / v > 0.96);
        if (snap) { vx = tx * circle; vy = ty * circle; }
        return { vx, vy, snap };
    }

    // ---- input ----
    const planetAt = (sx, sy) => planets.find(p => { const s = toScreen(p.x, p.y); return Math.hypot(sx - s.x, sy - s.y) < bulk(p) + 12; });
    canvas.style.touchAction = lines.style.touchAction = 'none';
    lines.addEventListener('pointerdown', e => {
        if (e.button === 2 && !open) { lines.setPointerCapture(e.pointerId); swing = { x: e.clientX, y: e.clientY }; aim = null; return; }
        if (e.button) return;
        lines.setPointerCapture(e.pointerId);
        if (open) { drag = { x: e.clientX, y: e.clientY }; return; }
        const hit = planetAt(e.clientX, e.clientY);
        if (hit) return openPlanet(hit);
        const from = toWorld(e.clientX, e.clientY), r = Math.hypot(from.x, from.y);
        if (r < (star.phase === 'blackhole' ? 0.15 : star.radius() + 0.11)) return say('Too close to the star. Start further out.');
        if (r > 3) return say('Too far out. Start closer to the star.');
        if (planets.length >= MAX) return say('This system is full. Remove a planet first.');
        aim = { from, to: from, sx: e.clientX, sy: e.clientY, moved: false };
    });
    lines.addEventListener('contextmenu', e => e.preventDefault());
    lines.addEventListener('pointermove', e => {
        if (swing) {                               // right-drag moves the camera
            turn += (e.clientX - swing.x) * 0.006; setTilt(TILT + (e.clientY - swing.y) * 0.004);
            swing = { x: e.clientX, y: e.clientY };
        } else if (drag) {
            open.yaw -= (e.clientX - drag.x) * 0.006; open.pitch = Math.max(-1.2, Math.min(1.2, open.pitch - (e.clientY - drag.y) * 0.006));
            drag = { x: e.clientX, y: e.clientY };
        } else if (aim) {
            aim.to = toWorld(e.clientX, e.clientY);
            if (Math.hypot(e.clientX - aim.sx, e.clientY - aim.sy) > 8) aim.moved = true;
        } else lines.style.cursor = !open && planetAt(e.clientX, e.clientY) ? 'pointer' : open ? 'grab' : 'crosshair';
    });
    lines.addEventListener('pointerup', () => {
        drag = swing = null;
        if (!aim) return;
        const { vx, vy, snap } = launchVelocity();
        const p = makePlanet(aim.from.x, aim.from.y, vx, vy);
        planets.push(p);
        if (!snap && !elements(p).bound) say(p.name + ' is too fast and will escape.');
        aim = null; list();
    });
    lines.addEventListener('pointercancel', () => { drag = aim = swing = null; });
    $('tilt').oninput = e => setTilt(+e.target.value);
    $('turn').oninput = e => { turn = +e.target.value; };
    lines.addEventListener('wheel', e => {
        e.preventDefault();
        const f = Math.exp(-Math.sign(e.deltaY) * 0.08);
        if (open) closeZoom = Math.max(0.5, Math.min(1.9, closeZoom * f)); else zoom = Math.max(0.55, Math.min(2.4, zoom * f));
    }, { passive: false });
    addEventListener('keydown', e => { if (e.key === 'Escape' && open) closePlanet(); });

    // ---- panels ----
    function openPlanet(p) { open = p; aim = null; closeZoom = 1; $('system-panel').hidden = true; $('planet-panel').hidden = false; $('back').hidden = false; syncSliders(); }
    function closePlanet() { open = null; $('system-panel').hidden = false; $('planet-panel').hidden = true; $('back').hidden = true; list(); }
    $('back').onclick = closePlanet;
    $('remove').onclick = () => { planets = planets.filter(p => p !== open); closePlanet(); };
    function restart(type) {
        star = createStar(type); setStarPull(1); TILT = camera ?? tiltFor();
        effects.clear(); planets = []; years = 0; made = 0; noteTime = 0; list(); starCard();
    }
    $('clear').onclick = () => { done.orbit = done.warm = done.forest = done.death = false; restart(star.type); };
    document.querySelectorAll('[data-star]').forEach(b => b.onclick = () => restart(b.dataset.star));
    $('skip').onclick = () => { if (star.skip()) say(star.fact()); };
    function starCard() {
        document.querySelectorAll('[data-star]').forEach(b => b.setAttribute('aria-pressed', b.dataset.star === star.type));
        const k = star.kind;
        $('star-name').textContent = star.name();
        $('star-mass').textContent = star.phase !== 'main' ? '' : k.mass + (k.mass === 1 ? ' Sun' : ' Suns') + ' of mass · ' + (k.light >= 1 ? k.light.toLocaleString('en-US') : k.light) + '× light';
        $('star-fact').textContent = star.fact();
        const span = v => v >= 1000 ? (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' billion' : v.toFixed(v < 100 ? 1 : 0) + ' million';
        $('star-age').textContent = star.dead() ? '' : 'Age ' + span(star.age) + (k.old && star.phase === 'main' ? ' of ' + span(k.life) + ' years' : ' years');
        $('star-bar').style.width = Math.min(100, star.age / k.life * 100) + '%';
        $('skip').hidden = !star.canAge();
    }
    document.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => {
        speed = +b.dataset.speed;
        document.querySelectorAll('[data-speed]').forEach(o => o.setAttribute('aria-pressed', o === b));
    });

    function syncSliders() {
        const d = lightDistance(open);
        $('name').textContent = open.name;
        $('distance').value = Math.min(2.2, d); $('air').value = open.air; $('water').value = open.water;
        outputs();
    }
    function outputs() {
        $('distance-out').textContent = nice(lightDistance(open) * unit()) + ' AU';
        $('air-out').textContent = open.air.toFixed(2) + ' × Earth';
        $('water-out').textContent = Math.round(open.water * 100) + '%';
        if ($('o2')) { $('o2').value = open.o2; $('o2-out').textContent = Math.round(open.o2 * 100) + '% of the air · ' + (open.air * open.o2).toFixed(2) + ' atm'; }
    }
    // moving the distance slider puts the planet on a circular orbit of that size
    $('distance').oninput = e => {
        const d = +e.target.value, a = Math.atan2(open.y, open.x), v = Math.sqrt(starGM() / d);
        const side = Math.sign(open.x * open.vy - open.y * open.vx) || 1;
        Object.assign(open, { x: d * Math.cos(a), y: d * Math.sin(a), vx: -Math.sin(a) * v * side, vy: Math.cos(a) * v * side });
        outputs();
    };
    $('air').oninput = e => { open.air = +e.target.value; outputs(); };
    $('water').oninput = e => { open.water = +e.target.value; outputs(); };
    if ($('o2')) $('o2').oninput = e => { open.o2 = +e.target.value; outputs(); };
    document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
        const v = { earth: [1, 1, 0.68], desert: [0.95, 0.7, 0.06], lava: [Math.max(0.11, star.radius() + 0.02), 1.6, 0.3] }[b.dataset.preset];
        $('distance').value = v[0]; $('distance').oninput({ target: $('distance') });
        [open.air, open.water] = [v[1], v[2]]; syncSliders();
    });

    const stageOf = life => [...STAGES].reverse().find(s => life >= s.at).name;
    function list() {
        const box = $('planets');
        box.textContent = '';
        for (const p of planets) {
            const b = document.createElement('button');
            b.innerHTML = '<span></span><small></small>';
            b.onclick = () => openPlanet(p);
            p.row = b; box.append(b);
        }
        $('empty').hidden = planets.length > 0;
        rows();
    }
    function rows() {
        for (const p of planets) if (p.row) {
            p.row.firstChild.textContent = p.name;
            p.row.lastChild.textContent = Math.round(p.temp - 273.15) + ' °C · ' + (star.kind.feeding ? Math.max(0, Math.round((p.mass - 0.25) / 0.75 * 100)) + '% left' : stageOf(p.life));
        }
        for (const k in done) $('goal-' + k).classList.toggle('done', done[k]);
    }
    function readout() {
        $('age').textContent = years >= 1000 ? (years / 1000).toFixed(2) + ' billion years' : Math.round(years) + ' million years';
        $('note').textContent = noteTime > 0 ? note : open ? '' : aim ? (launchVelocity().snap ? 'Release for a circular orbit' : 'Release to launch') : '';
        $('hint').hidden = !!open;
        $('camera').hidden = !!open;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        $('tilt').value = TILT; $('turn').value = turn;
        starCard();
        if (!open) return rows();
        const c = open.climate, days = yearDays(open);
        $('temp').textContent = Math.round(open.temp - 273.15) + ' °C';
        $('year').textContent = isNaN(days) ? 'Drifting' : days > 730 ? nice(days / 365.25) + ' years' : Math.round(days) + ' days';
        $('stage').textContent = stageOf(open.life);
        $('bar').style.width = open.life + '%';
        const dark = star.dead() && star.phase !== 'whitedwarf';
        $('advice').textContent = (star.kind.feeding ? 'Radiation from the black hole is boiling this planet away.' : dark ? 'No starlight reaches this planet, so it is frozen. Life cannot grow here.' : c.problem) || (open.life >= 100 ? 'This world is alive. Well done.' : speed ? 'Conditions are good. Life is growing.' : 'Conditions are good. Start time to let life grow.');
        $('advice').className = c.problem || dark || star.kind.feeding ? 'bad' : 'good';
    }

    // ---- crashes ----
    function crash(kind, x, y, vx, vy) {
        effects.add(kind, x, y, vx, vy);
        slow = 1.6;
        shake = calm ? 0 : kind === 'shatter' ? 1 : 0.6;
    }
    function remove(gone) {
        planets = planets.filter(p => !gone.includes(p));
        if (gone.includes(open)) closePlanet(); else list();
    }
    function collisions() {
        for (const p of planets) if (Math.hypot(p.x, p.y) < star.radius()) {
            if (star.phase === 'blackhole') {
                crash('tidal', p.x, p.y, p.vx, p.vy);
                star.swallow();
                say(p.name + ' crossed the red circle and was torn apart. The hole flares as it feeds.');
                return remove([p]);
            }
            crash('star', p.x, p.y, p.vx, p.vy);
            say(star.phase === 'old' ? p.name + ' was swallowed by the swelling star.' : p.name + ' fell into the star.');
            return remove([p]);
        }
        for (let i = 0; i < planets.length; i++) for (let j = i + 1; j < planets.length; j++) {
            const a = planets[i], b = planets[j];
            if (Math.hypot(a.x - b.x, a.y - b.y) >= 0.1) continue;
            const impact = Math.hypot(a.vx - b.vx, a.vy - b.vy) * 4.74;       // km/s
            const mass = a.mass + b.mass;
            const x = (a.x * a.mass + b.x * b.mass) / mass, y = (a.y * a.mass + b.y * b.mass) / mass;
            const vx = (a.vx * a.mass + b.vx * b.mass) / mass, vy = (a.vy * a.mass + b.vy * b.mass) / mass;
            if (impact > 25) {                    // far faster than gravity can hold them together
                crash('shatter', x, y, vx, vy);
                say(a.name + ' and ' + b.name + ' smashed apart at ' + Math.round(impact) + ' km/s.');
                return remove([a, b]);
            }
            const keep = a.life >= b.life ? a : b, gone = keep === a ? b : a;
            crash('merge', x, y, vx, vy);
            Object.assign(keep, { x, y, vx, vy, mass, heat: 1600, life: keep.life * 0.3 });
            keep.temp = keep.climate.temp + keep.heat;
            say(gone.name + ' crashed into ' + keep.name + '. The surface has melted.');
            if (open === keep) closePlanet();     // step back so the crash can be seen
            return remove([gone]);
        }
    }

    function starEvent(event) {
        if (event === 'old') say(star.fact());
        if (event === 'nebula') say('The star is shedding its outer layers.');
        if (event === 'whitedwarf') { done.death = true; say('Only a white dwarf is left.'); }
        if (event === 'collapse') {
            done.death = true;
            say('No explosion. The core collapses into a black hole.');
            if (open) closePlanet();
        }
        if (event === 'supernova') {
            done.death = true;
            say('Supernova! The blast strips the air from every planet.');
            if (open) closePlanet();               // step back so the explosion can be seen
            for (const p of planets) Object.assign(p, { air: p.air * 0.05, shownAir: p.air * 0.05, life: 0, heat: 1400 });
            slow = 2.5; shake = calm ? 0 : 1.3;
        }
    }

    // ---- simulation ----
    function update(dt) {
        const ease = 1 - Math.exp(-dt * 3);
        noteTime -= dt;
        // the star ages first; its death changes everything around it
        const { passed, event } = star.update(dt, speed, planets.length > 0 && !window.slowClock);   // millions of years
        years += planets.length ? passed : 0;
        setStarPull(star.pull());
        if (event) starEvent(event);
        slow -= dt; shake = Math.max(0, shake - dt * 2.5);
        TILT += ((camera ?? tiltFor()) - TILT) * (1 - Math.exp(-dt * 1.2));
        const moved = dt * 0.12 * speed * (slow > 0 ? 0.5 : 1);   // slow motion just after a crash
        const steps = Math.ceil(moved / 0.002);                   // orbits run on a slower clock so you can watch them
        for (let i = 0; i < steps; i++) { advance(planets, moved / steps); collisions(); }
        effects.update(dt, moved);
        for (const p of [...planets]) {
            const r = Math.hypot(p.x, p.y);
            if (r > 6) {
                say(p.name + ' escaped into deep space.');
                planets = planets.filter(q => q !== p);
                if (open === p) closePlanet(); else list();
                continue;
            }
            const c = p.climate = weather(p);
            if (star.kind.feeding && speed) {                 // the radiation boils the planet away, faster close in
                const d = Math.max(0.2, Math.hypot(p.x, p.y)), lost = dt * speed * 0.11 / (d * d);
                p.mass -= lost;
                p.air = Math.max(0, p.air - lost * 6); p.water = Math.max(0, p.water - lost * 3);
                effects.boil(p.x, p.y, p.vx, p.vy, Math.min(5, Math.ceil(lost * 90)));
                if (p.mass <= 0.25) {
                    effects.add('tidal', p.x, p.y, p.vx, p.vy);
                    star.swallow();
                    say(p.name + ' crumbled and boiled away in the radiation.');
                    planets = planets.filter(q => q !== p);
                    if (open === p) closePlanet(); else list();
                    continue;
                }
            }
            p.heat *= Math.exp(-dt / 5);                      // impact heat slowly radiates away
            p.temp += (c.temp + p.heat - p.temp) * ease; p.cloud += (c.cloud - p.cloud) * ease;
            p.shownAir += (p.air - p.shownAir) * ease; p.shownWater += (p.water - p.shownWater) * ease;
            const lived = Math.min(passed, dt * speed * 50);   // millions of years; Earth needed about 4,000 to grow forests
            const cap = typeof oxygenCap === 'function' ? Math.min(c.cap, oxygenCap(p)) : c.cap;   // too little or too much oxygen limits life (story mode)
            p.life = Math.max(0, Math.min(cap, p.life +(c.habitable ? lived * 0.025 : -dt * speed * (p.temp > 420 ? 48 : 5))));
            if (!calm) { p.drift += dt * 0.008; if (!(drag && open === p)) p.yaw += dt * 0.045; }
            const o = elements(p);
            if (o.bound && speed) done.orbit = true;
            const zone = Math.sqrt(star.light());
            if (o.bound && !star.dead() && o.a >= WARM[0] * zone && o.a <= WARM[1] * zone && o.e < 0.2) done.warm = true;
            if (p.life >= 100) done.forest = true;
        }
    }

    // ---- drawing ----
    const spin = (a, b) => {
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        return [ca, 0, -sa, sa * sb, cb, ca * sb, sa * cb, -sb, ca * cb];
    };
    const dry = p => p.climate.boiled || p.temp > 450;
    const look = (p, cx, cy, radius, sun) => ({
        cx: cx * dpr, cy: (H - cy) * dpr, uRadius: radius * dpr, sun, light: star.shine(),
        uSea: view.seaLevel(dry(p) ? 0 : p.shownWater), uWater: dry(p) ? 0 : p.shownWater,
        uTemp: p.temp, uAir: p.shownAir, uCloud: p.temp > 450 ? 0 : p.cloud, uLife: Math.max(0, (p.life - 40) / 60), uTime: last / 1000,
        uSpin: spin(p.yaw, p.pitch), uCloudSpin: spin(p.yaw + p.drift, p.pitch),
    });

    function orbitPath(o) {
        const b = o.a * Math.sqrt(1 - o.e * o.e);
        pen.beginPath();
        for (let i = 0; i <= 120; i++) {
            const t = i / 120 * 2 * Math.PI, u = o.a * (Math.cos(t) - o.e), v = b * Math.sin(t);
            const s = toScreen(u * Math.cos(o.angle) - v * Math.sin(o.angle), u * Math.sin(o.angle) + v * Math.cos(o.angle));
            pen[i ? 'lineTo' : 'moveTo'](s.x, s.y);
        }
        pen.stroke();
    }

    function draw() {
        pen.setTransform(dpr, 0, 0, dpr, 0, 0);
        pen.clearRect(0, 0, W, H);
        if (open) {
            const radius = openRadius();
            lines.style.transform = canvas.style.transform = '';
            view.planet(look(open, centre().x, centre().y, radius), false);
            return;
        }
        view.sky(turn);
        const c = centre(), k = scale();
        const jolt = () => (Math.random() - 0.5) * shake * shake * 12;
        lines.style.transform = canvas.style.transform = shake ? `translate(${jolt()}px, ${jolt()}px) scale(1.02)` : '';
        const order = [...planets].sort((a, b) => turned(b.x, b.y).y - turned(a.x, a.y).y);        // far ones first
        const paint = p => {
            const s = toScreen(p.x, p.y), d = Math.hypot(p.x, p.y), v = turned(p.x, p.y);
            view.planet(look(p, s.x, s.y, bulk(p), [-v.x / d * 0.92, -v.y / d * 0.92, 0.39]), true);
        };
        if (star.phase === 'blackhole') {
            const rs = k * 0.032;                       // horizon size on screen
            view.blackHole(c.x * dpr, (H - c.y) * dpr, rs * dpr, calm ? 0 : last / 1000, star.feed, TILT, turn);
            order.filter(p => { const s = toScreen(p.x, p.y); return turned(p.x, p.y).y <= 0 || Math.hypot(s.x - c.x, s.y - c.y) > rs * 2.6; }).forEach(paint);
        } else {
            order.filter(p => turned(p.x, p.y).y > 0).forEach(paint);
            view.star(c.x * dpr, (H - c.y) * dpr, starSize() * dpr, calm ? 0 : last / 1000, star.look());
            order.filter(p => turned(p.x, p.y).y <= 0).forEach(paint);
        }

        // guides go on a second canvas, with holes where the bodies are
        pen.save();
        pen.beginPath(); pen.rect(0, 0, W, H);
        const hole = (x, y, rad) => { pen.moveTo(x + rad, y); pen.arc(x, y, rad, 0, 2 * Math.PI); };
        hole(c.x, c.y, star.phase === 'blackhole' ? k * 0.08 : starSize() * 1.1);
        for (const p of planets) { const s = toScreen(p.x, p.y); hole(s.x, s.y, bulk(p) * 1.15); }
        pen.clip('evenodd');
        const zone = Math.sqrt(star.light()), near = WARM[0] * zone * k, far = WARM[1] * zone * k;
        if (!star.dead() && zone > 0.2) {
            pen.beginPath();
            pen.ellipse(c.x, c.y, far, far * TILT, 0, 0, 2 * Math.PI);
            pen.ellipse(c.x, c.y, near, near * TILT, 0, 0, 2 * Math.PI);
            pen.fillStyle = 'rgba(79,214,160,0.15)'; pen.fill('evenodd');
        }
        pen.strokeStyle = 'rgba(150,170,235,0.45)'; pen.lineWidth = 1.2;
        for (const p of planets) { const o = elements(p); if (o.bound) orbitPath(o); }
        pen.restore();

        if (star.phase === 'blackhole' && aim) {           // shown while launching: inside this line, tides beat a planet's own gravity
            const edge = star.radius() * k;
            pen.save();
            pen.setLineDash([6, 6]); pen.strokeStyle = 'rgba(255, 110, 100, 0.85)'; pen.lineWidth = 1.5;
            pen.beginPath(); pen.ellipse(c.x, c.y, edge, edge * TILT, 0, 0, 2 * Math.PI); pen.stroke();
            pen.font = '12px Inter, system-ui, sans-serif'; pen.textAlign = 'center'; pen.fillStyle = '#ff9a90';
            pen.fillText('Torn apart inside', c.x, c.y + Math.max(edge * TILT, k * 0.12) + 16);
            pen.restore();
        }
        drawStar(pen, star, c.x, c.y, { radius: starSize(), unit: k, hole: k * 0.032 * 2.6, calm }, TILT, calm ? 0 : last / 1000, W, H);
        effects.draw(pen, toScreen, size(), TILT);

        pen.textAlign = 'center'; pen.font = '13px Inter, system-ui, sans-serif';
        pen.fillStyle = '#9af0cc'; if (!star.dead() && zone > 0.2) pen.fillText('Warm zone', c.x, c.y + far * TILT + 17);
        pen.fillStyle = '#fff';
        for (const p of planets) { const s = toScreen(p.x, p.y); pen.fillText(p.name, s.x, s.y + bulk(p) + 18); }

        if (aim) {                                  // predicted path
            const { vx, vy, snap } = launchVelocity();
            const ghost = { x: aim.from.x, y: aim.from.y, vx, vy };
            pen.fillStyle = snap ? '#9af0cc' : '#ffc277';
            for (let i = 0; i < 110; i++) {
                advance([ghost], 0.014);
                if (Math.hypot(ghost.x, ghost.y) < 0.1) break;
                const s = toScreen(ghost.x, ghost.y);
                pen.beginPath(); pen.arc(s.x, s.y, 2, 0, 2 * Math.PI); pen.fill();
            }
            const s = toScreen(aim.from.x, aim.from.y);
            pen.strokeStyle = '#fff'; pen.beginPath(); pen.arc(s.x, s.y, size(), 0, 2 * Math.PI); pen.stroke();
        }
    }

    function frame(time) {
        const dt = Math.min(0.1, (time - last) / 1000 || 0.016); last = time;
        dpr = Math.min(devicePixelRatio || 1, 1.5);
        W = canvas.clientWidth; H = canvas.clientHeight;
        for (const c of [canvas, lines]) {
            const w = Math.round(W * dpr), h = Math.round(H * dpr);
            if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        }
        update(dt);
        draw();
        readout();
        if (window.storyTick) window.storyTick();
        if (!window.PLANET_MANUAL) requestAnimationFrame(frame);
    }

    // Put a planet on a circular orbit with chosen conditions (story chapters start from prepared worlds)
    function spawn({ distance = 1, angle = 0, air = 1, water = 0.68, life = 0, o2 = 0.21, name } = {}) {
        const v = Math.sqrt(starGM() / distance);
        const p = makePlanet(distance * Math.cos(angle), distance * Math.sin(angle), -Math.sin(angle) * v, Math.cos(angle) * v);
        Object.assign(p, { air, water, life, o2, shownAir: air, shownWater: water });
        if (name) p.name = name;
        const c = weather(p); p.temp = c.temp; p.cloud = c.cloud; p.climate = c;
        planets.push(p); list();
        return p;
    }
    const fresh = type => { done.orbit = done.warm = done.forest = done.death = false; restart(type); };

    window.planet = { camera: (t, r) => { setTilt(t); turn = r; }, frame, star: () => star, list: () => planets, open: openPlanet, close: closePlanet, screen: toScreen, done,
        spawn, fresh, say,
        body: p => { if (open === p) return { x: centre().x, y: centre().y, r: openRadius() }; if (open) return null; const s = toScreen(p.x, p.y); return { x: s.x, y: s.y, r: bulk(p), behind: turned(p.x, p.y).y > 0 }; }, years: () => years, isOpen: () => open, warm: () => WARM.map(v => v * Math.sqrt(star.light())) };
    list();
    starCard();
    frame(0);
}, 30));
