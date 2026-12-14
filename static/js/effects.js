// What a crash looks like: a flash, a shockwave and glowing debris that keeps orbiting the star.
function createEffects() {
    let blasts = [], debris = [];
    const spread = (x, y, vx, vy, count, kick) => {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * 2 * Math.PI, k = kick * (0.15 + Math.random() ** 2);
            debris.push({ x, y, vx: vx + Math.cos(a) * k, vy: vy + Math.sin(a) * k, age: 0,
                life: 2 + Math.random() * 4, size: 0.8 + Math.random() ** 3 * 3.2, trail: [] });
        }
    };
    return {
        // rock boiling off a planet and being blown away from the source of the radiation
        boil(x, y, vx, vy, count) {
            const r = Math.hypot(x, y) || 1;
            for (let i = 0; i < count; i++) {
                const out = 1.2 + Math.random() * 2.2;
                debris.push({ x: x + (Math.random() - 0.5) * 0.06, y: y + (Math.random() - 0.5) * 0.06,
                    vx: vx * 0.85 + x / r * out, vy: vy * 0.85 + y / r * out, age: 0, life: 0.5 + Math.random() * 1.4,
                    size: 0.6 + Math.random() * 1.5, trail: [] });
            }
            debris = debris.slice(-600);
        },
        // kind: 'merge', 'shatter', 'star' or 'tidal'
        add(kind, x, y, vx, vy) {
            if (kind === 'tidal') {
                // the near side is pulled harder than the far side: the pieces shear into a stream
                for (let i = 0; i < 130; i++) {
                    const a = Math.random() * 2 * Math.PI, far = 0.045 * Math.sqrt(Math.random()), k = 0.86 + 0.28 * Math.random();
                    debris.push({ x: x + Math.cos(a) * far, y: y + Math.sin(a) * far, vx: vx * k, vy: vy * k, age: 0,
                        life: 6 + Math.random() * 12, size: 0.6 + Math.random() ** 3 * 1.6, trail: [] });
                }
                debris = debris.slice(-600);
                return;
            }
            blasts.push({ kind, x, y, age: 0, life: kind === 'shatter' ? 2.6 : 2 });
            if (kind === 'merge') spread(x, y, vx, vy, 80, 3.6);
            if (kind === 'shatter') spread(x, y, vx, vy, 220, 6);
            if (kind === 'star') spread(x * 1.5, y * 1.5, x / Math.hypot(x, y) * 19, y / Math.hypot(x, y) * 19, 90, 4);
            debris = debris.slice(-420);
        },
        // dt is real seconds, years is how far the orbits moved
        update(dt, years) {
            const n = Math.ceil(years / 0.002), h = n ? years / n : 0;
            for (const d of debris) {
                d.age += dt;
                for (let i = 0; i < n; i++) {
                    const r3 = Math.max(0.002, Math.pow(d.x * d.x + d.y * d.y, 1.5));
                    d.vx -= starGM() * d.x / r3 * h; d.vy -= starGM() * d.y / r3 * h; d.x += d.vx * h; d.y += d.vy * h;
                }
                if (n) { d.trail.push([d.x, d.y]); if (d.trail.length > 6) d.trail.shift(); }
                if (Math.hypot(d.x, d.y) < 0.085) d.age = d.life;
            }
            for (const b of blasts) b.age += dt;
            debris = debris.filter(d => d.age < d.life);
            blasts = blasts.filter(b => b.age < b.life);
        },
        clear() { blasts = []; debris = []; },
        draw(pen, toScreen, unit, tilt) {
            pen.save();
            pen.globalCompositeOperation = 'lighter';
            pen.lineCap = 'round';
            for (const d of debris) {
                const t = d.age / d.life, s = toScreen(d.x, d.y);
                // white hot, then orange, then dull red as it cools
                const colour = `rgba(255, ${Math.round(200 - 160 * t)}, ${Math.round(170 * Math.max(0, 1 - t * 3))}, ${Math.min(1, 2 * (1 - t))})`;
                if (d.trail.length > 1) {
                    const tail = toScreen(...d.trail[0]);
                    pen.strokeStyle = colour; pen.lineWidth = d.size * 0.6; pen.globalAlpha = 0.45;
                    pen.beginPath(); pen.moveTo(tail.x, tail.y); pen.lineTo(s.x, s.y); pen.stroke();
                    pen.globalAlpha = 1;
                }
                pen.fillStyle = colour; pen.beginPath(); pen.arc(s.x, s.y, d.size, 0, 2 * Math.PI); pen.fill();
            }
            for (const b of blasts) {
                const t = b.age / b.life, s = toScreen(b.x, b.y);
                const big = unit * (b.kind === 'shatter' ? 1.5 : b.kind === 'star' ? 1.9 : 1);
                const glow = (radius, inner, alpha) => {
                    if (alpha <= 0.01) return;
                    const g = pen.createRadialGradient(s.x, s.y, 0, s.x, s.y, radius);
                    g.addColorStop(0, `rgba(${inner}, ${alpha})`);
                    g.addColorStop(0.35, `rgba(255, 140, 45, ${alpha * 0.6})`);
                    g.addColorStop(1, 'rgba(255, 70, 20, 0)');
                    pen.fillStyle = g; pen.beginPath(); pen.arc(s.x, s.y, radius, 0, 2 * Math.PI); pen.fill();
                };
                glow(big * (1.6 + 4 * t), '255, 255, 240', Math.max(0, 1 - t * 4));      // flash
                glow(big * (1.3 + 1.6 * t), '255, 220, 140', (1 - t) * 0.9);              // fireball
                const wave = big * (1 + 9 * (1 - (1 - t) ** 3));                           // shockwave
                pen.strokeStyle = `rgba(255, 205, 150, ${(1 - t) ** 2})`;
                pen.lineWidth = 1 + 3 * (1 - t);
                pen.beginPath(); pen.ellipse(s.x, s.y, wave, wave * tilt, 0, 0, 2 * Math.PI); pen.stroke();
            }
            pen.restore();
        },
    };
}
