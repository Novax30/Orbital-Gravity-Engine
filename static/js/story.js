// Story mode: a guided journey, one idea per chapter, played on the First Light planet game.
// Chapters 1 to 3 are built. Chapters 4 to 7 are listed but not built yet.
(() => {
    const $ = id => document.getElementById(id);
    const KEY = 'orbital.story';
    const store = {
        read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } },
        write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* private mode: progress just isn't kept */ } },
    };

    const orbits = new WeakMap();           // how far each planet has travelled round the star
    const memory = {};                      // things that only need to happen once in a chapter
    const sees = (p, name) => speciesFor(p).some(s => s.name === name && s.state === 'living');

    const CHAPTERS = [
        {
            title: 'A new world',
            text: 'A young star shines alone. Press on empty space near it and drag sideways, then let go. Aim sideways, not at the star.',
            fact: 'Matter of fact: a planet needs no engine to stay up. It is always falling towards its star, but it moves sideways fast enough to keep missing. Earth moves at about 30 km/s.',
            setup(game) { game.fresh('sun'); },
            objectives: [
                { text: 'Launch a planet that stays in orbit', check: ctx => ctx.planets.some(p => elements(p).bound && ctx.running) },
                { text: 'Watch it go once round the star', check: ctx => ctx.planets.some(p => (orbits.get(p) || 0) >= 2 * Math.PI) },
                { text: 'Launch one on a stretched, oval orbit', check: ctx => ctx.planets.some(p => { const o = elements(p); return o.bound && o.e >= 0.3; }) },
            ],
            done: 'You have a working solar system. Notice that the planet speeds up as it swings close to the star.',
        },
        {
            title: 'First life',
            text: 'Nova is cold and bare. Click it to open it. Slide it into the green warm zone, add air and water, then let time run. Try 5\u00D7 to speed things up.',
            fact: 'Matter of fact: liquid water needs a narrow range of heat. Too near the star it boils, too far it freezes. Earth sits in the Sun\u2019s warm zone.',
            setup(game) { game.fresh('sun'); game.spawn({ name: 'Nova', distance: 1.9, air: 0.1, water: 0.05, life: 0 }); },
            objectives: [
                { text: 'Move a planet into the warm zone', check: ctx => ctx.game.done.warm },
                { text: 'Make simple cells appear', check: ctx => ctx.planets.some(p => p.life >= 15) },
                { text: 'Grow ocean plants', check: ctx => ctx.planets.some(p => p.life >= 40) },
            ],
            done: 'Life has taken hold. On Earth this took roughly a billion years. Here it took seconds, because time is sped up.',
        },
        {
            title: 'Giants',
            text: 'Nova is alive and covered in plants. Open it and change the Oxygen slider. Watch the Species list: which creatures grow, and which are wiped out?',
            fact: 'Matter of fact: about 300 million years ago, Earth\u2019s air held an estimated 30 to 35% oxygen. Dragonfly-like insects had wingspans near 70 cm. Here this is a simplified model.',
            setup(game) { game.fresh('sun'); game.spawn({ name: 'Nova', distance: 1, air: 1, water: 0.68, life: 75, o2: 0.21 }); },
            objectives: [
                { text: 'Raise oxygen until giant dragonflies appear', check: ctx => (memory.giants = memory.giants || ctx.planets.some(p => sees(p, 'Giant dragonflies'))) },
                { text: 'Push oxygen past the fire limit and watch forests burn', check: ctx => (memory.fire = memory.fire || ctx.planets.some(p => p.life >= 70 && oxygenPressure(p) > FIRE_AT)) },
                { text: 'Grow a forest world where insects are still giant', check: ctx => (memory.both = memory.both || ctx.planets.some(p => sees(p, 'Forests') && sees(p, 'Giant dragonflies'))) },
            ],
            done: 'Oxygen shapes what can live. Earth\u2019s coal forests managed to be rich in oxygen and still grow, because they sat near the edge of the fire limit.',
        },
        { title: 'Civilisation', soon: true },
        { title: 'The crossing', soon: true },
        { title: 'Three suns', soon: true },
        { title: 'The dying star', soon: true },
    ];
    const BUILT = CHAPTERS.filter(c => !c.soon).length;

    let game = null, current = -1, finished = false, shownKey = '', speciesKey = '';
    let progress = store.read();
    progress.done = progress.done || [];

    function start(i) {
        current = i; finished = false;
        for (const k in memory) delete memory[k];
        const c = CHAPTERS[i];
        c.setup(game);
        document.querySelector('[data-speed="1"]').click();
        $('chapter-num').textContent = 'Chapter ' + (i + 1) + ' of ' + CHAPTERS.length;
        $('chapter-title').textContent = c.title;
        $('chapter-text').textContent = c.text;
        $('chapter-fact').textContent = c.fact;
        $('objectives').textContent = '';
        for (const o of c.objectives) { const li = document.createElement('li'); li.textContent = o.text; $('objectives').append(li); }
        $('chapter-done').hidden = true; $('next').hidden = true;
        $('menu').hidden = true; $('chapters-btn').setAttribute('aria-expanded', 'false');
        progress.current = i; store.write(progress);
    }

    function finish() {
        finished = true;
        const c = CHAPTERS[current];
        if (!progress.done.includes(current)) progress.done.push(current);
        store.write(progress);
        $('chapter-done').textContent = c.done + (current + 1 >= BUILT ? ' That is every chapter built so far. More are coming.' : '');
        $('chapter-done').hidden = false;
        $('next').hidden = current + 1 >= BUILT;
        game.say('Chapter complete: ' + c.title);
    }

    function menu() {
        const box = $('menu');
        box.textContent = '';
        CHAPTERS.forEach((c, i) => {
            const b = document.createElement('button');
            b.innerHTML = '<span></span><small></small>';
            b.firstChild.textContent = (i + 1) + '. ' + c.title;
            b.lastChild.textContent = c.soon ? 'Not built yet' : progress.done.includes(i) ? 'Done' : '';
            if (c.soon) b.disabled = true; else b.onclick = () => start(i);
            if (i === current) b.classList.add('current');
            box.append(b);
        });
    }

    // runs every frame, after the planet game has updated
    window.storyTick = () => {
        if (!game || current < 0) return;
        const planets = game.list();
        const speed = document.querySelector('[data-speed][aria-pressed="true"]');
        const ctx = { game, planets, running: !!speed && speed.dataset.speed !== '0' };
        for (const p of planets) {                      // add up the angle each planet has swept round the star
            const a = Math.atan2(p.y, p.x), seen = orbits.get(p);
            if (seen === undefined) { orbits.set(p, 0); p.lastAngle = a; continue; }
            let d = a - p.lastAngle; d = Math.atan2(Math.sin(d), Math.cos(d));
            p.lastAngle = a;
            if (elements(p).bound) orbits.set(p, seen + Math.abs(d));
        }
        const c = CHAPTERS[current], items = $('objectives').children;
        let all = true;
        c.objectives.forEach((o, i) => {
            const ok = !!o.check(ctx);
            items[i].classList.toggle('done', ok);
            all = all && ok;
        });
        if (all && !finished) finish();

        const open = game.isOpen();
        document.body.classList.toggle('opened', !!open);
        if (open) {                                       // the species list and oxygen advice for the planet being studied
            const list = speciesFor(open), key = list.map(s => s.state).join() + oxygenNote(open);
            $('o2-note').textContent = oxygenNote(open);
            if (key !== speciesKey) {
                speciesKey = key;
                $('species-list').textContent = '';
                for (const s of list) {
                    const li = document.createElement('li');
                    li.className = s.state;
                    li.innerHTML = '<span></span><small></small>';
                    li.firstChild.textContent = s.name; li.lastChild.textContent = s.why;
                    $('species-list').append(li);
                }
            }
        } else speciesKey = '';
    };

    $('chapters-btn').onclick = () => {
        const show = $('menu').hidden;
        if (show) menu();
        $('menu').hidden = !show;
        $('chapters-btn').setAttribute('aria-expanded', String(show));
    };
    $('restart-chapter').onclick = () => start(current);
    $('next').onclick = () => start(Math.min(current + 1, BUILT - 1));
    addEventListener('keydown', e => { if (e.key === 'Escape' && !$('menu').hidden) $('chapters-btn').click(); });

    // the planet game builds itself a moment after the page loads
    (function wait() {
        if (!window.planet) return requestAnimationFrame(wait);
        game = window.planet;
        const asked = +new URLSearchParams(location.search).get('chapter');
        const from = asked >= 1 && asked <= BUILT ? asked - 1 : Math.min(progress.current || 0, BUILT - 1);
        start(from);
    })();
})();
