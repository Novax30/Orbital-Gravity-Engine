from flask import Flask, render_template_string

app = Flask(__name__)

# --- TITAN VIII: FINAL + VELOCITY ---
HTML_PAGE = """
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Titan VIII | Velocity Edition</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
    <style>
        /* --- UI THEME --- */
        :root { --bg: #000000; --panel: rgba(10, 12, 16, 0.95); --accent: #00f2ff; --danger: #ff2e63; --gold: #ffd700; --void: #b12eff; }
        body { margin: 0; background: var(--bg); overflow: hidden; font-family: 'Inter', sans-serif; color: #ccc; user-select: none; }
        canvas { display: block; width: 100vw; height: 100vh; touch-action: none; }

        /* LAYOUT */
        .ui-layer { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; display: flex; justify-content: space-between; padding: 20px; box-sizing: border-box; }
        
        /* PANELS */
        .panel { 
            background: var(--panel); 
            border: 1px solid rgba(255,255,255,0.1); 
            border-radius: 8px; 
            padding: 15px; 
            pointer-events: auto; 
            width: 280px;
            display: flex; flex-direction: column; gap: 10px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.8);
        }

        h2 { margin: 0 0 5px 0; font-size: 12px; text-transform: uppercase; letter-spacing: 2px; color: #666; border-bottom: 1px solid #333; padding-bottom: 5px; }
        .active-mode { color: var(--accent); border-color: var(--accent); }

        /* TAB SELECTOR */
        .mode-switch { display: flex; gap: 5px; margin-bottom: 10px; background: #111; padding: 4px; border-radius: 6px; }
        .mode-btn { 
            flex: 1; border: none; background: transparent; color: #666; padding: 8px; 
            font-size: 10px; font-weight: 800; cursor: pointer; text-transform: uppercase; border-radius: 4px;
        }
        .mode-btn.selected { background: #222; color: #fff; box-shadow: 0 0 10px rgba(0,0,0,0.5); }

        /* CONTROLS */
        button.action-btn {
            width: 100%; background: rgba(255,255,255,0.05); border: 1px solid #333; color: #fff;
            padding: 10px; border-radius: 4px; cursor: pointer; font-weight: 600; font-size: 11px; transition: 0.2s;
        }
        button.action-btn:hover { border-color: var(--accent); color: var(--accent); }
        
        /* ENTITY SELECTOR (GOD MODE) */
        .entity-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .entity-card {
            border: 1px solid #333; background: #080808; padding: 10px; text-align: center; cursor: pointer; border-radius: 4px; transition: 0.2s;
        }
        .entity-card:hover { border-color: var(--gold); }
        .entity-card.selected { border-color: var(--gold); background: rgba(255, 215, 0, 0.1); }
        .entity-card.bh { border-color: #444; }
        .entity-card.bh:hover { border-color: var(--danger); }
        .entity-card.bh.selected { border-color: var(--danger); background: rgba(255, 46, 99, 0.1); }
        
        /* TELEMETRY */
        .stat-row { display: flex; justify-content: space-between; font-size: 11px; font-family: 'JetBrains Mono', monospace; }
        .val { color: #fff; font-weight: 700; }

        /* HINT */
        .hud-hint { position: absolute; bottom: 30px; width: 100%; text-align: center; font-size: 11px; letter-spacing: 2px; opacity: 0.5; text-transform: uppercase; }
        .control-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .control-grid .action-btn { height: 36px; }
        input[type="range"] { width: 100%; accent-color: var(--accent); }
        .panel-toggles { display: none; }
        @media (max-width: 760px), (max-height: 500px) {
            .ui-layer { display: block; padding: 0; }
            .panel-toggles { display: flex; gap: 8px; position: absolute; top: 8px; left: 8px; right: 8px; pointer-events: auto; }
            .panel-toggles button { flex: 1; min-height: 44px; background: var(--panel); }
            .panel { display: none; position: absolute; top: 60px; left: 8px; right: 8px; width: auto; max-height: calc(100dvh - 100px); overflow-y: auto; padding: 12px; }
            .panel.open { display: flex; }
            .panel > * { flex-shrink: 0; }
            .hud-hint { bottom: 8px; font-size: 9px; pointer-events: none; }
        }
    </style>
</head>
<body>

<div class="ui-layer">
    <div class="panel-toggles">
        <button class="action-btn" onclick="togglePanel('controls')">Controls</button>
        <button class="action-btn" onclick="togglePanel('system')">Simulation</button>
    </div>
    
    <!-- LEFT: INTERACTION MODE -->
    <div class="panel" id="controls">
        <h2>Control System</h2>
        
        <!-- MODE SWITCHER -->
        <div class="mode-switch">
            <button class="mode-btn selected" onclick="setMode('launch')" id="btn-launch">Launch Mode</button>
            <button class="mode-btn" onclick="setMode('god')" id="btn-god">God Mode</button>
        </div>

        <!-- DYNAMIC CONTENT: LAUNCHER -->
        <div id="panel-launch">
            <div class="stat-row" style="color: var(--accent); margin-bottom: 5px;">> PROJECTILE CONFIG</div>
            <div class="stat-row"><span>Mass</span> <span class="val" id="mass-val">20</span></div>
            <input type="range" min="5" max="200" value="20" oninput="sim.launchMass=parseInt(this.value); document.getElementById('mass-val').innerText=this.value" style="width:100%; accent-color: var(--accent);">
            <div style="font-size: 10px; color: #555; margin-top: 5px;">Drag on screen to slingshot planets.</div>
            <div style="font-size: 9px; color: #444; margin-top: 8px;">Shortcuts: 1 launch · 2 god · Space pause · L trails · R reset · Esc clear</div>
        </div>

        <!-- DYNAMIC CONTENT: GOD MODE -->
        <div id="panel-god" style="display: none;">
            <div class="stat-row" style="color: var(--gold); margin-bottom: 5px;">> CELESTIAL PLACEMENT</div>
            <div class="entity-grid">
                <div class="entity-card selected" onclick="selectEntity('star_yellow', this)">
                    <div style="color: var(--gold); font-weight:800;">SUN</div>
                    <div style="font-size:9px; color:#666;">Mass: 50k</div>
                </div>
                <div class="entity-card" onclick="selectEntity('star_neutron', this)">
                    <div style="color: var(--accent); font-weight:800;">NEUTRON</div>
                    <div style="font-size:9px; color:#666;">Mass: 80k</div>
                </div>
                <div class="entity-card bh" onclick="selectEntity('black_hole', this)" style="grid-column: span 2;">
                    <div style="color: var(--danger); font-weight:800;">>> BLACK HOLE <<</div>
                    <div style="font-size:9px; color:#666;">Mass: 5,000,000 (INFINITE)</div>
                </div>
            </div>
            <div style="font-size: 10px; color: #555; margin-top: 10px;">Click anywhere to SPAWN INSTANTLY.</div>
        </div>
    </div>

    <!-- RIGHT: SYSTEM -->
    <div class="panel" id="system">
        <h2>Simulation State</h2>
        <div class="control-grid">
            <button class="action-btn" id="pause-btn" onclick="togglePause()">Pause</button>
            <button class="action-btn" onclick="sim.reset()" style="border-color: #552222; color: #ff5555;">Clear</button>
        </div>
        <div class="stat-row"><span>Time Scale</span> <span class="val" id="time-val">1x</span></div>
        <input type="range" min="0.25" max="4" step="0.25" value="1" oninput="sim.timeScale=parseFloat(this.value); document.getElementById('time-val').innerText=this.value+'x'">
        <div class="stat-row"><span>Gravity</span> <span class="val" id="gravity-val">1.0 G</span></div>
        <input type="range" min="0.2" max="3" step="0.1" value="1" oninput="sim.params.G=parseFloat(this.value); document.getElementById('gravity-val').innerText=parseFloat(this.value).toFixed(1)+' G'">

        <div style="border-top: 1px solid #333; margin: 4px 0;"></div>
        <h2>Presets</h2>
        <div class="control-grid">
            <button class="action-btn" onclick="sim.loadSolar()">Solar System</button>
            <button class="action-btn" onclick="sim.loadBinary()">Binary Stars</button>
            <button class="action-btn" onclick="sim.loadAsteroids()" style="grid-column: span 2;">Asteroid Belt</button>
        </div>
        <div class="control-grid">
            <button class="action-btn" id="trails-btn" onclick="toggleTrails()">Trails: On</button>
            <button class="action-btn" onclick="resetCamera()">Center View</button>
        </div>
        
        <div style="border-top: 1px solid #333; margin: 10px 0;"></div>
        
        <div class="stat-row"><span>Entities:</span> <span class="val" id="count">0</span></div>
        <div class="stat-row"><span>Total Mass:</span> <span class="val" id="mass-total">0</span></div>
        <div class="stat-row"><span>Physics Load:</span> <span class="val" id="fps">60 FPS</span></div>
        <div class="stat-row"><span>Event Horizon:</span> <span class="val" id="bh-status" style="color: #444;">NONE</span></div>
    </div>

</div>

<div class="hud-hint" id="hint-text">MODE: LAUNCHER (DRAG TO SHOOT)</div>
<canvas id="canvas"></canvas>

<script>
/**
 * TITAN VIII ENGINE
 * Features: Dual-Mode UI, Realistic N-Body, Black Hole Physics
 */

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d', { alpha: false });

// --- CONFIGURATION ---
const COLORS = {
    bg: '#000000',
    planet: '#00f2ff',
    sun: '#ffaa00',
    neutron: '#ffffff',
    bh: '#000000',
    bh_glow: '#ff2e63'
};

// --- ENGINE STATE ---
const sim = {
    width: 0, height: 0,
    bodies: [],
    mode: 'launch', // 'launch' or 'god'
    godSelection: 'star_yellow',
    launchMass: 20,
    running: true,
    timeScale: 1,
    lastFrame: performance.now(),
    accumulator: 0,
    frameSamples: [],
    showTrails: true,
    showLabels: true,
    stars: [],
    camera: { x: 0, y: 0, zoom: 0.4 }, // Start zoomed out further
    input: { dragStart: null, current: null, panning: false, panStart: {x:0, y:0} },
    params: { G: 1.0 }, // Tuned Gravity
    cache: { trajectory: [] }
};

// --- PHYSICS CORE ---
class Body {
    constructor(x, y, mass, vx, vy, type) {
        this.x = x; this.y = y;
        this.mass = mass;
        this.vx = vx; this.vy = vy;
        this.type = type;
        this.trail = [];
        this.dead = false;
        
        // Visual Properties
        if (type === 'planet') { this.radius = Math.max(2, Math.sqrt(mass)); this.color = COLORS.planet; }
        if (type === 'star_yellow') { this.radius = Math.sqrt(mass)*0.5; this.color = COLORS.sun; }
        if (type === 'star_neutron') { this.radius = Math.sqrt(mass)*0.3; this.color = COLORS.neutron; }
        if (type === 'black_hole') { this.radius = Math.sqrt(mass)*0.05; this.color = COLORS.bh; } // Ultra dense
    }

    update(dt) {
        // PHYSICS: Symplectic Euler Integration
        let fx = 0, fy = 0;

        for (let other of sim.bodies) {
            if (other === this || other.dead || this.dead) continue;

            let dx = other.x - this.x;
            let dy = other.y - this.y;
            let distSq = dx*dx + dy*dy;
            let dist = Math.sqrt(distSq);

            // COLLISION LOGIC
            // If Black Hole: Eats everything.
            // If Star: Eats planets.
            if (dist < this.radius + other.radius) {
                this.resolveCollision(other);
                continue;
            }

            // GRAVITY: F = G * M * m / r^2
            // Optimization: Softening parameter to prevent infinity
            let f = (sim.params.G * other.mass) / (distSq + 100); 
            fx += f * (dx / dist);
            fy += f * (dy / dist);
        }

        // Apply Forces
        this.vx += fx * dt;
        this.vy += fy * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;

        // Trail Buffer
        if (sim.showTrails && Math.random() > 0.5) {
            this.trail.push({x: this.x, y: this.y});
            if (this.trail.length > 50) this.trail.shift();
        }
    }

    resolveCollision(other) {
        // HIERARCHY: Black Hole > Neutron > Star > Planet
        const rank = { 'black_hole': 4, 'star_neutron': 3, 'star_yellow': 2, 'planet': 1 };
        
        if (rank[this.type] >= rank[other.type]) {
            // "This" eats "Other"
            // Conservation of Momentum (Optional, but let's keep BH static-ish for stability unless huge)
            if (this.type !== 'black_hole') {
                this.vx = (this.mass*this.vx + other.mass*other.vx)/(this.mass+other.mass);
                this.vy = (this.mass*this.vy + other.mass*other.vy)/(this.mass+other.mass);
            }
            this.mass += other.mass * 0.5; // Gain mass
            if (this.type === 'planet') this.radius = Math.max(2, Math.sqrt(this.mass));
            if (this.type === 'star_yellow') this.radius = Math.sqrt(this.mass)*0.5;
            if (this.type === 'star_neutron') this.radius = Math.sqrt(this.mass)*0.3;
            if (this.type === 'black_hole') this.radius = Math.sqrt(this.mass)*0.05;
            other.dead = true;
        }
    }

    draw() {
        let sx = w2s_x(this.x);
        let sy = w2s_y(this.y);
        let sr = this.radius * sim.camera.zoom;
        if (sr < 0.5 && this.type === 'planet') return;

        // Trail
        if (this.trail.length > 2) {
            ctx.beginPath();
            ctx.strokeStyle = this.color;
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.4;
            ctx.moveTo(w2s_x(this.trail[0].x), w2s_y(this.trail[0].y));
            for(let i=2; i<this.trail.length; i+=2) ctx.lineTo(w2s_x(this.trail[i].x), w2s_y(this.trail[i].y));
            ctx.stroke();
            ctx.globalAlpha = 1.0;
        }

        // Draw Body
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI*2);
        ctx.fillStyle = this.color;
        
        // EFFECTS
        if (this.type === 'black_hole') {
            // Event Horizon Glow
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
            ctx.shadowBlur = 30; ctx.shadowColor = COLORS.bh_glow;
        } else if (this.type.includes('star')) {
            ctx.shadowBlur = 40; ctx.shadowColor = this.color;
        }
        
        ctx.fill();
        ctx.shadowBlur = 0;

        // --- VELOCITY LABEL (NEW) ---
        // Only show if moving faster than a crawl
        let speed = Math.sqrt(this.vx*this.vx + this.vy*this.vy);
        if (sim.showLabels && speed > 0.1) {
            ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
            ctx.font = "10px JetBrains Mono";
            // Offset text to right of object
            ctx.fillText(speed.toFixed(1) + " u/s", sx + sr + 5, sy + 4);
        }
    }
}

// --- UI LOGIC ---
function setMode(m) {
    sim.mode = m;
    // Toggle Panels
    document.getElementById('panel-launch').style.display = m==='launch'?'block':'none';
    document.getElementById('panel-god').style.display = m==='god'?'block':'none';
    // Toggle Buttons
    document.getElementById('btn-launch').className = m==='launch'?'mode-btn selected':'mode-btn';
    document.getElementById('btn-god').className = m==='god'?'mode-btn selected':'mode-btn';
    // Hint
    const hint = m==='launch' ? "MODE: LAUNCHER (DRAG TO SHOOT PLANETS)" : "MODE: GOD (CLICK TO PLACE STARS)";
    document.getElementById('hint-text').innerText = hint;
    
    // Reset Interaction
    sim.input.dragStart = null;
    sim.cache.trajectory = [];
}

function selectEntity(type, el) {
    sim.godSelection = type;
    // Update UI visual selection
    document.querySelectorAll('.entity-card').forEach(c => c.classList.remove('selected'));
    el.classList.add('selected');
}

function togglePause() {
    sim.running = !sim.running;
    document.getElementById('pause-btn').innerText = sim.running ? 'Pause' : 'Resume';
}

function toggleTrails() {
    sim.showTrails = !sim.showTrails;
    document.getElementById('trails-btn').innerText = 'Trails: ' + (sim.showTrails ? 'On' : 'Off');
    if (!sim.showTrails) {
        sim.bodies.forEach(body => body.trail = []);
    }
}

function resetCamera() {
    sim.camera.x = 0;
    sim.camera.y = 0;
    sim.camera.zoom = 0.4;
}

function togglePanel(id) {
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('open', p.id === id && !p.classList.contains('open')));
}

// --- INPUT HANDLING ---
function getMouseWorld(e) { return { x: s2w_x(e.clientX), y: s2w_y(e.clientY) }; }

// Pointer events cover mouse, touch and pen
const pointers = new Map();
let gesture = false; // true while two fingers are panning/zooming
let press = null;    // id of the pointer that is aiming or placing

function cancelAim() {
    press = null;
    sim.input.dragStart = null;
    sim.cache.trajectory = [];
}

function twoFingers() {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
}

canvas.addEventListener('pointerdown', e => {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('open'));
    if (e.pointerType === 'mouse' && e.button === 1) return;
    canvas.setPointerCapture(e.pointerId);
    if (e.button === 2) { // Right Click Pan
        sim.input.panning = true; sim.input.panStart = { x: e.clientX, y: e.clientY };
        return;
    }

    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) { gesture = true; cancelAim(); return; }

    press = e.pointerId;
    if (sim.mode === 'launch') {
        sim.input.dragStart = getMouseWorld(e);
        sim.input.current = sim.input.dragStart;
        calculateTrajectory();
    }
});

canvas.addEventListener('pointermove', e => {
    if (sim.input.panning) {
        sim.camera.x -= (e.clientX - sim.input.panStart.x) / sim.camera.zoom;
        sim.camera.y -= (e.clientY - sim.input.panStart.y) / sim.camera.zoom;
        sim.input.panStart = { x: e.clientX, y: e.clientY };
        return;
    }
    if (!pointers.has(e.pointerId)) return;

    if (pointers.size > 1) { // Pinch to zoom, drag two fingers to pan
        const before = twoFingers();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const after = twoFingers();
        const wx = s2w_x(before.x), wy = s2w_y(before.y);
        if (before.d > 0) sim.camera.zoom = Math.max(0.05, sim.camera.zoom * after.d / before.d);
        sim.camera.x += wx - s2w_x(after.x);
        sim.camera.y += wy - s2w_y(after.y);
        return;
    }

    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerId === press && sim.input.dragStart) {
        sim.input.current = getMouseWorld(e);
        calculateTrajectory();
    }
});

function endPointer(e) {
    sim.input.panning = false;
    pointers.delete(e.pointerId);
    if (e.pointerId === press && !gesture && e.type === 'pointerup') {
        if (sim.mode === 'god') {
            spawnEntity(e); // placed on release, so a pinch never spawns a star
        } else if (sim.input.dragStart) {
            // FIRE PLANET
            const vx = (sim.input.dragStart.x - sim.input.current.x) * 0.03;
            const vy = (sim.input.dragStart.y - sim.input.current.y) * 0.03;
            sim.bodies.push(new Body(sim.input.dragStart.x, sim.input.dragStart.y, sim.launchMass, vx, vy, 'planet'));
        }
    }
    if (e.pointerId === press) cancelAim();
    if (pointers.size === 0) gesture = false;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('contextmenu', e => e.preventDefault());

// --- SPAWNER ---
function spawnEntity(e) {
    let pos = getMouseWorld(e);
    let type = sim.godSelection;
    let mass = 0;
    
    if (type === 'star_yellow') mass = 50000;
    if (type === 'star_neutron') mass = 80000;
    if (type === 'black_hole') mass = 5000000; // INSANE MASS

    sim.bodies.push(new Body(pos.x, pos.y, mass, 0, 0, type));
    
    // Check for BH presence to update UI
    if (type === 'black_hole') document.getElementById('bh-status').innerText = "ACTIVE (DANGER)";
}

// --- TRAJECTORY ---
function calculateTrajectory() {
    if (!sim.input.dragStart) return;
    let points = [];
    let ghost = { 
        x: sim.input.dragStart.x, y: sim.input.dragStart.y, 
        vx: (sim.input.dragStart.x - sim.input.current.x) * 0.03, 
        vy: (sim.input.dragStart.y - sim.input.current.y) * 0.03 
    };

    for(let i=0; i<100; i++) {
        let fx = 0, fy = 0;
        for(let b of sim.bodies) {
            if (b.type === 'planet') continue; // Planets don't affect prediction much
            let dx = b.x - ghost.x;
            let dy = b.y - ghost.y;
            let dSq = dx*dx + dy*dy;
            let d = Math.sqrt(dSq);
            if (d < 50) break;
            let f = (sim.params.G * b.mass) / dSq;
            fx += f * (dx/d); fy += f * (dy/d);
        }
        ghost.vx += fx; ghost.vy += fy;
        ghost.x += ghost.vx; ghost.y += ghost.vy;
        points.push({x: ghost.x, y: ghost.y});
    }
    sim.cache.trajectory = points;
}

// --- UTILS ---
function w2s_x(wx) { return (wx - sim.camera.x) * sim.camera.zoom + sim.width/2; }
function w2s_y(wy) { return (wy - sim.camera.y) * sim.camera.zoom + sim.height/2; }
function s2w_x(sx) { return (sx - sim.width/2) / sim.camera.zoom + sim.camera.x; }
function s2w_y(sy) { return (sy - sim.height/2) / sim.camera.zoom + sim.camera.y; }
canvas.addEventListener('wheel', e => { e.preventDefault(); sim.camera.zoom = Math.max(0.05, sim.camera.zoom - Math.sign(e.deltaY)*0.05); }, {passive:false});
window.addEventListener('resize', () => {
    sim.width = window.innerWidth;
    sim.height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(sim.width * dpr);
    canvas.height = Math.round(sim.height * dpr);
    canvas.style.width = sim.width + 'px';
    canvas.style.height = sim.height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sim.stars = [];
    const starCount = Math.max(100, Math.round((sim.width * sim.height) / 7000));
    for (let i = 0; i < starCount; i++) {
        sim.stars.push({
            x: (i * 7919 + 101) % sim.width,
            y: (i * 3571 + 307) % sim.height,
            alpha: 0.18 + ((i * 13) % 60) / 100,
            size: 0.4 + ((i * 7) % 12) / 10
        });
    }
});
window.dispatchEvent(new Event('resize'));

// --- SCENES ---
sim.loadSolar = () => {
    sim.bodies = [];
    // Sun is just a body now. It can move!
    sim.bodies.push(new Body(0, 0, 50000, 0, 0, 'star_yellow'));
    
    // Earth
    const planets = [
        { r: 350, mass: 12, angle: 0.2 },
        { r: 600, mass: 20, angle: 2.4 },
        { r: 850, mass: 35, angle: 4.1 }
    ];
    for (const planet of planets) {
        const v = Math.sqrt((sim.params.G * 50000) / planet.r);
        const x = Math.cos(planet.angle) * planet.r;
        const y = Math.sin(planet.angle) * planet.r;
        sim.bodies.push(new Body(x, y, planet.mass, -Math.sin(planet.angle) * v, Math.cos(planet.angle) * v, 'planet'));
    }
    
    sim.camera = {x:0, y:0, zoom:0.4};
    document.getElementById('bh-status').innerText = "NONE";
};
sim.loadBinary = () => {
    sim.bodies = [];
    const mass = 30000;
    const separation = 320;
    const orbitalSpeed = Math.sqrt((sim.params.G * mass) / (2 * separation));
    sim.bodies.push(new Body(-separation/2, 0, mass, 0, -orbitalSpeed, 'star_yellow'));
    sim.bodies.push(new Body(separation/2, 0, mass, 0, orbitalSpeed, 'star_neutron'));

    const planetRadius = 620;
    const planetSpeed = Math.sqrt((sim.params.G * mass * 2) / planetRadius);
    sim.bodies.push(new Body(0, planetRadius, 25, planetSpeed, 0, 'planet'));
    sim.camera = {x:0, y:0, zoom:0.38};
    document.getElementById('bh-status').innerText = "NONE";
};
sim.loadAsteroids = () => {
    sim.bodies = [];
    sim.bodies.push(new Body(0, 0, 50000, 0, 0, 'star_yellow'));
    for (let i = 0; i < 36; i++) {
        const angle = (i / 36) * Math.PI * 2;
        const radius = 420 + ((i * 73) % 220);
        const baseSpeed = Math.sqrt((sim.params.G * 50000) / radius);
        const speed = baseSpeed * (0.92 + ((i * 17) % 16) / 100);
        sim.bodies.push(new Body(
            Math.cos(angle) * radius,
            Math.sin(angle) * radius,
            4 + (i % 5),
            -Math.sin(angle) * speed,
            Math.cos(angle) * speed,
            'planet'
        ));
    }
    sim.camera = {x:0, y:0, zoom:0.46};
    document.getElementById('bh-status').innerText = "NONE";
};
sim.reset = () => { sim.bodies = []; document.getElementById('bh-status').innerText = "NONE"; };

window.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
    } else if (e.key.toLowerCase() === 'l') {
        toggleTrails();
    } else if (e.key === '1') {
        setMode('launch');
    } else if (e.key === '2') {
        setMode('god');
    } else if (e.key === 'r') {
        sim.loadSolar();
    } else if (e.key === 'Escape') {
        sim.reset();
    }
});

// --- LOOP ---
function loop(now) {
    const frameTime = Math.min(100, now - sim.lastFrame);
    sim.lastFrame = now;
    sim.frameSamples.push(frameTime);
    if (sim.frameSamples.length > 30) sim.frameSamples.shift();

    // Clear
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, sim.width, sim.height);
    ctx.fillStyle = '#ffffff';
    for (const star of sim.stars) {
        ctx.globalAlpha = star.alpha;
        ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.globalAlpha = 1;

    if (sim.running) {
        sim.accumulator += (frameTime / (1000 / 60)) * sim.timeScale;
        let steps = 0;
        while (sim.accumulator >= 1 && steps < 12) {
            for (let i = sim.bodies.length - 1; i >= 0; i--) {
                if (sim.bodies[i].dead) {
                    sim.bodies.splice(i, 1);
                    continue;
                }
                sim.bodies[i].update(1.0);
            }
            sim.accumulator -= 1;
            steps++;
        }
    }

    // Render Bodies
    for (let i = sim.bodies.length - 1; i >= 0; i--) {
        if (sim.bodies[i].dead) { sim.bodies.splice(i, 1); continue; }
        sim.bodies[i].draw();
    }

    // Render Trajectory
    if (sim.mode === 'launch' && sim.input.dragStart && sim.cache.trajectory.length) {
        ctx.beginPath();
        let t = sim.cache.trajectory;
        ctx.moveTo(w2s_x(t[0].x), w2s_y(t[0].y));
        for(let p of t) ctx.lineTo(w2s_x(p.x), w2s_y(p.y));
        ctx.strokeStyle = '#fff'; ctx.setLineDash([5,5]); ctx.stroke(); ctx.setLineDash([]);
        
        // Pull Line
        ctx.beginPath();
        ctx.moveTo(w2s_x(sim.input.dragStart.x), w2s_y(sim.input.dragStart.y));
        ctx.lineTo(w2s_x(sim.input.current.x), w2s_y(sim.input.current.y));
        ctx.strokeStyle = sim.mode === 'launch' ? '#00f2ff' : '#ffd700'; ctx.stroke();
    }

    document.getElementById('count').innerText = sim.bodies.length;
    const totalMass = sim.bodies.reduce((sum, body) => sum + body.mass, 0);
    document.getElementById('mass-total').innerText = Math.round(totalMass).toLocaleString();
    if (sim.frameSamples.length) {
        const average = sim.frameSamples.reduce((sum, value) => sum + value, 0) / sim.frameSamples.length;
        const fps = Math.round(1000 / Math.max(average, 1));
        document.getElementById('fps').innerText = fps + ' FPS';
    }
    requestAnimationFrame(loop);
}

sim.loadSolar();
requestAnimationFrame(loop);
</script>
</body>
</html>
"""

@app.route('/')
def index():
    return render_template_string(HTML_PAGE)

@app.route('/galaxy')
def galaxy():
    return app.send_static_file('galaxy.html')

@app.route('/universe')
def universe():
    return app.send_static_file('universe.html')

@app.route('/planet')
def planet():
    return app.send_static_file('planet.html')

@app.route('/story')
def story():
    return app.send_static_file('story.html')

@app.route('/colony')
def colony():
    return app.send_static_file('colony.html')

if __name__ == '__main__':
    app.run(debug=True, port=8080)

