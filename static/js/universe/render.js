// Drawing. The simulation gives positions; this turns them into something like a telescope photograph:
// soft unresolved starlight, dust lanes, pink star-forming clouds, sharp stars and a bright core.
// Spiral arms are drawn as a density wave: a slowly turning pattern that stars move through.
const SKY_FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform mat3 uRot; uniform float uTan, uLit;
out vec4 o;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
    vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
    vec3 d = normalize(uRot * vec3(uv * uTan, -1.0));
    float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.9, -0.25))) * 2.6, 2.0));
    float cloud = fbm(d * 3.0), fine = fbm(d * 9.0 + cloud * 2.0);
    vec3 c = vec3(0.00012, 0.00018, 0.0007);
    c += vec3(0.0022, 0.0034, 0.011) * pow(cloud, 4.0) * 4.0;
    c += vec3(0.011, 0.0025, 0.012) * pow(max(fbm(d * 2.0 + 7.0) - 0.45, 0.0) * 2.2, 2.0);
    c += vec3(0.0048, 0.0038, 0.0058) * band * smoothstep(0.3, 0.75, fine);
    o = vec4(c * uLit, 1.0);
}`;

// Distant stars. The few brightest get the cross-shaped glints a telescope makes.
const FAR_VS = `#version 300 es
layout(location = 0) in vec3 aDir; layout(location = 1) in vec4 aLook;
uniform mat4 uViewProj; uniform float uDpr, uLit;
out vec3 vColour; out float vGlint;
void main() {
    vec4 p = uViewProj * vec4(aDir, 0.0);
    gl_Position = p.xyww * vec4(1, 1, 0.999, 1);
    vGlint = step(0.75, aLook.g);
    gl_PointSize = aLook.w * uDpr * (1.0 + vGlint * 5.0);
    vColour = aLook.rgb * uLit;
}`;
const FAR_FS = `#version 300 es
precision highp float;
in vec3 vColour; in float vGlint; out vec4 o;
void main() {
    vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d);
    if (r > 1.0) discard;
    float light = exp(-r * mix(5.0, 90.0, vGlint));
    light += vGlint * 0.35 * (exp(-abs(d.x) * 45.0) * exp(-abs(d.y) * 4.0) + exp(-abs(d.y) * 45.0) * exp(-abs(d.x) * 4.0));
    o = vec4(vColour * light * (1.0 - r), 1.0);
}`;

// One vertex program for every layer of a galaxy. uLayer: 0 starlight haze, 1 dust,
// 2 dark matter, 3 sharp stars, 4 star-forming clouds, 5 bright cores.
const BODY_VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel, uLook, uKind;
uniform mat4 uViewProj;
uniform float uScale, uDark, uDim, uC, uGod, uTime, uDpr, uMaxSize;
uniform int uLayer, uMassive, uEach, uEachTracer;
uniform vec4 uCentre[3];
uniform vec3 uE1[3], uE2[3];
uniform float uSize[3], uCore[3], uOrder[3];
out vec3 vColour; out float vGlint;

float hash(float n) { return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }
const vec4 HIDE = vec4(2, 2, 2, 1);
float noise2(vec2 x) {
    vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    float a = hash(i.x + i.y * 57.0), b = hash(i.x + 1.0 + i.y * 57.0), c = hash(i.x + (i.y + 1.0) * 57.0), d = hash(i.x + 1.0 + (i.y + 1.0) * 57.0);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void place(vec3 at, float world, float least) {
    gl_Position = uViewProj * vec4(at, 1.0);
    gl_PointSize = clamp(world * uScale / max(gl_Position.w, 0.1), least, uMaxSize);
}

void main() {
    vColour = vec3(0.0); gl_PointSize = 1.0; vGlint = 0.0;
    if (uLayer == 5) {
        int g = gl_VertexID / 2;
        if (uCentre[g].w < 0.5) { gl_Position = HIDE; return; }
        bool wide = gl_VertexID % 2 == 1;
        place(uCentre[g].xyz, (wide ? 10.0 : 2.5) * uSize[g], 1.0);
        vColour = (wide ? vec3(0.075, 0.050, 0.034) : vec3(0.8, 0.55, 0.32)) * uCore[g];
        return;
    }
    int id = gl_VertexID;
    ivec2 me = ivec2(id % ${TEX_W}, id / ${TEX_W});
    vec4 p = texelFetch(uPos, me, 0);
    float kind = texelFetch(uKind, me, 0).r;
    if (p.w < -1000.0 || kind > 2.5) { gl_Position = HIDE; return; }
    vec4 look = texelFetch(uLook, me, 0);
    bool giant = kind < 0.5 && look.w > 1.05 && look.w < 1.15;
    float seed = float(id) + float(gl_InstanceID) * 7919.0;
    float h1 = hash(seed), h2 = hash(seed + 17.0), h3 = hash(seed + 31.0), h4 = hash(seed + 57.0);

    // Which galaxy is this particle part of, and where is it inside that disc?
    int slot = -1;
    if (id < uEach * 3) slot = id / uEach;
    else if (id >= uMassive && id < uMassive + uEachTracer * 3) slot = (id - uMassive) / uEachTracer;
    vec3 e1 = vec3(1, 0, 0), e2 = vec3(0, 0, 1);
    float r = 0.0, arm = 0.35, lane = 0.0, inDisc = 0.0, clump = 1.0;
    if (slot >= 0 && uCentre[slot].w > 0.5) {
        e1 = uE1[slot]; e2 = uE2[slot];
        vec3 d = p.xyz - uCentre[slot].xyz;
        vec2 q = vec2(dot(d, e1), dot(d, e2)) / uSize[slot];
        r = length(q);
        inDisc = smoothstep(19.0, 11.0, r) * smoothstep(3.5, 1.0, abs(dot(d, cross(e1, e2))));
        // trailing two-armed logarithmic spiral, with some ragged edges
        float ragged = 0.55 * sin(q.x * 1.3 + 2.0 * float(slot)) * sin(q.y * 1.1) + 0.3 * sin(q.x * 2.9 - q.y * 2.3);
        float phase = 2.0 * (atan(q.y, q.x) + 2.7 * log(max(r, 0.4)) - uTime * 0.035) + ragged;
        arm = mix(0.35, pow(0.5 + 0.5 * cos(phase), 4.0), inDisc * smoothstep(0.8, 3.0, r));
        lane = pow(0.5 + 0.5 * cos(phase + 1.35), 3.5) * inDisc * smoothstep(1.0, 2.6, r) * smoothstep(13.0, 8.0, r);
        // knots and gaps that turn with the pattern
        float turn = uTime * 0.035, ct = cos(turn), st = sin(turn);
        vec2 w = mat2(ct, -st, st, ct) * q;
        float knots = noise2(w * 0.9 + 11.0 * float(slot)) * 0.65 + noise2(w * 2.3) * 0.35;
        clump = mix(1.0, smoothstep(0.18, 0.82, knots) * 2.0, inDisc * smoothstep(1.5, 3.5, r));
        lane *= 0.3 + 0.7 * clump;
    }
    bool member = slot >= 0 && r > 0.0;

    // Light climbing out of gravity loses energy. With slow light that shows: stars redden, then vanish.
    vec3 reddening = vec3(1.0);
    if (uGod < 0.5) {
        float x = uC > 0.0 ? 1.0 + 2.0 * texelFetch(uVel, me, 0).w / (uC * uC) : 0.0;
        float g = sqrt(max(x, 0.0));
        reddening = g * vec3(1.0, g, g * g);
    }

    vec3 warm = vec3(1.0, 0.72, 0.45), blue = vec3(0.30, 0.50, 1.0);
    float young = smoothstep(1.2, 5.0, r);
    vec3 tone = member ? mix(warm, blue, young * (0.35 + 0.65 * arm)) : look.rgb;
    vec3 jitter = vec3(0.0);
    if (member) {
        vec3 n = cross(e1, e2);
        jitter = (e1 * (h1 - 0.5) + e2 * (h2 - 0.5)) * 1.5 + n * (h3 - 0.5) * 0.3;
    } else jitter = (vec3(h1, h2, h3) - 0.5) * 0.9;

    if (uLayer == 2) {              // dark matter, shown only on request: a faint violet mist
        if (kind < 1.5 || id % 2 == 1) { gl_Position = HIDE; return; }
        place(p.xyz, 3.4, 1.0);
        vColour = vec3(0.020, 0.008, 0.055) * uDark * uDim;
        return;
    }
    if (kind > 1.5) { gl_Position = HIDE; return; }

    if (uLayer == 0) {              // starlight too fine to see star by star
        if (giant) { gl_Position = HIDE; return; }
        place(p.xyz + jitter * 0.5, member ? mix(1.1, 2.3, h4) * (1.0 + 0.5 * smoothstep(9.0, 15.0, r)) : 1.5, 1.0);
        float fade = mix(1.0, 0.18, smoothstep(6.0, 15.0, r));
        float power = member ? (0.0042 + 0.042 * arm * young) * clump * fade * (r < 2.0 ? 1.1 : 1.0) * mix(1.0, 0.35, uOrder[slot]) : 0.0055;
        if (!member) tone = mix(vec3(0.30, 0.45, 1.0), vec3(0.95, 0.45, 0.85), h3 * h3);
        vColour = tone * power * uDim * reddening;
    } else if (uLayer == 1) {       // dust: absorbs blue light most, so the lanes look brown
        if (!member || id % 2 != 0 || lane < 0.08) { gl_Position = HIDE; return; }
        place(p.xyz + jitter * 0.6, mix(0.45, 1.25, h4), 1.0);
        vColour = vec3(0.55, 0.72, 0.9) * min(1.0, lane * (0.5 + h2)) * reddening.r * mix(1.0, 0.35, uOrder[slot]);
    } else if (uLayer == 4) {       // clouds where stars are being born, along the arms
        if (!member || h4 > 0.04 || arm < 0.5 || r < 2.2 || r > 12.0) { gl_Position = HIDE; return; }
        place(p.xyz + jitter * 0.5, mix(0.4, 1.15, h2), 1.5);
        vColour = mix(vec3(1.0, 0.16, 0.36), vec3(0.25, 0.55, 1.0), step(0.65, h3)) * 0.4 * arm * reddening;
    } else {                        // sharp stars: many faint ones, a few bright ones
        if (giant) {
            if (gl_InstanceID > 0) { gl_Position = HIDE; return; }
            place(p.xyz, 1.6, 26.0 * uDpr);
            vColour = vec3(0.7, 0.85, 1.6) * 3.0 * reddening;
            return;
        }
        vec3 at = gl_InstanceID == 0 ? p.xyz : p.xyz + jitter;
        gl_Position = uViewProj * vec4(at, 1.0);
        float bright = pow(h4, 14.0);
        gl_PointSize = (1.2 + bright * 3.4) * uDpr;
        if (bright > 0.93 && member && gl_InstanceID == 0) { gl_PointSize = 26.0 * uDpr; vGlint = bright; }
        vec3 colour = h2 < 0.5 ? mix(warm, vec3(1.0, 0.93, 0.85), h3) : mix(vec3(0.95, 0.96, 1.0), blue, h3);
        if (member) colour = mix(mix(warm, vec3(1.0, 0.9, 0.75), h3), colour, young);
        float power = member ? 0.10 + bright * 1.5 : 0.035 + bright * 1.1;
        if (vGlint > 0.0) power = 0.35 + 0.5 * vGlint;
        if (member) power *= mix(1.0, (0.3 + 2.0 * arm) * (0.4 + 0.6 * clump), young) * (1.0 - 0.65 * min(1.0, lane)) * mix(1.0, 0.45, smoothstep(9.0, 16.0, r));
        vColour = colour * power * uDim * reddening;
    }
}`;

const SOFT_FS = `#version 300 es
precision highp float;
in vec3 vColour; in float vGlint; out vec4 o;
void main() {
    vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d);
    if (r > 1.0) discard;
    o = vec4(vColour * (exp(-r * 3.5) - exp(-3.5)), 1.0);
}`;
const SHARP_FS = `#version 300 es
precision highp float;
in vec3 vColour; in float vGlint; out vec4 o;
void main() {
    vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d);
    if (vGlint > 0.0) {      // a bright star: a hot centre and the four spikes a telescope makes
        float core = exp(-r * 60.0);
        float spikes = exp(-abs(d.x) * 38.0) * exp(-abs(d.y) * 2.6) + exp(-abs(d.y) * 38.0) * exp(-abs(d.x) * 2.6);
        o = vec4(vColour * (core * 1.4 + spikes * 0.45) * (1.0 - min(1.0, r)), 1.0);
        return;
    }
    if (r > 1.0) discard;
    o = vec4(vColour * (exp(-r * 4.0) - exp(-4.0)), 1.0);
}`;


// A smooth, continuous model of a spiral galaxy seen on a flat disc: this is what gives it the soft glow of a photograph.
// It is drawn where the simulated stars say the galaxy is, and fades out when the galaxy is torn apart.
const DISC_FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform mat3 uRot; uniform float uTan, uDist, uTime, uLit;
uniform int uMode;
uniform vec4 uCentre[3]; uniform vec3 uE1[3], uE2[3];
uniform float uSize[3], uCore[3], uOrder[3];
out vec4 o;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 x) {
    vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
float fb(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void main() {
    vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
    vec3 dir = normalize(uRot * vec3(uv * uTan, -1.0)), eye = uRot[2] * uDist;
    vec3 glow = vec3(0.0), dust = vec3(0.0);
    for (int g = 0; g < 3; g++) {
        float live = uCentre[g].w * uOrder[g] * uCore[g] * uLit;
        if (live < 0.01) continue;
        vec3 c = uCentre[g].xyz, e1 = uE1[g], e2 = uE2[g], n = cross(e1, e2);
        float denom = dot(dir, n);
        if (abs(denom) < 1e-4) continue;
        float t = dot(c - eye, n) / denom;
        if (t <= 0.0) continue;
        vec3 p = eye + dir * t - c;
        vec2 q = vec2(dot(p, e1), dot(p, e2)) / uSize[g];
        float r = length(q);
        if (r > 16.0) continue;
        float rag = 0.55 * sin(q.x * 1.3 + 2.0 * float(g)) * sin(q.y * 1.1) + 0.3 * sin(q.x * 2.9 - q.y * 2.3);
        float turn = uTime * 0.035, th = atan(q.y, q.x) + 2.7 * log(max(r, 0.4)) - turn;
        float spiral = pow(0.5 + 0.5 * cos(2.0 * th + rag), 3.0);
        float ct = cos(turn), st = sin(turn);
        vec2 w = mat2(ct, -st, st, ct) * q;
        float knots = fb(w * 1.1 + 11.0 * float(g));
        float armw = smoothstep(0.8, 3.0, r), young = smoothstep(1.2, 5.0, r);
        float edge = smoothstep(15.0, 9.0, r), view = 1.0 / max(abs(denom), 0.3);
        float dens = exp(-r / 4.6) * mix(1.0, 0.2 + 1.6 * spiral, armw) * (0.5 + 0.95 * knots) * edge;
        vec3 col = mix(vec3(1.0, 0.72, 0.45), vec3(0.32, 0.52, 1.0), young * (0.3 + 0.7 * spiral));
        vec3 add = col * dens * 0.42;
        add += vec3(1.0, 0.78, 0.5) * exp(-r * r / 0.9) * 0.3;                       // the bulge
        if (uMode == 0) {
        float hii = pow(fb(w * 3.4 + 7.0 + float(g)), 5.0) * spiral * smoothstep(2.5, 4.0, r) * smoothstep(13.0, 9.0, r);
        add += mix(vec3(1.0, 0.14, 0.34), vec3(0.3, 0.6, 1.0), step(0.72, knots)) * hii * 0.8;   // star-forming clouds
        glow += add * live * min(view, 3.0);
        } else {
        float lane = pow(0.5 + 0.5 * cos(2.0 * th + rag + 1.35), 3.5) * smoothstep(1.0, 2.6, r) * smoothstep(13.0, 8.0, r);
        lane *= 0.25 + 0.75 * smoothstep(0.3, 0.75, fb(w * 1.8 + 3.0));
        dust += vec3(0.5, 0.68, 0.9) * lane * 0.85 * live;
        }
    }
    o = vec4(uMode == 0 ? glow : min(dust, vec3(0.92)), 1.0);
}`;

const COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uRes;
out vec4 o;
void main() { o = vec4(texture(uTex, gl_FragCoord.xy / uRes).rgb, 1.0); }`;

const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uGain;
out vec4 o;
void main() {
    vec2 uv = gl_FragCoord.xy * uTexel.xy;
    vec2 h = uTexel * 0.75;
    vec3 c = texture(uTex, uv).rgb * 4.0;
    c += texture(uTex, uv + vec2(h.x, h.y)).rgb + texture(uTex, uv + vec2(-h.x, h.y)).rgb
       + texture(uTex, uv + vec2(h.x, -h.y)).rgb + texture(uTex, uv + vec2(-h.x, -h.y)).rgb;
    o = vec4(c / 8.0 * uGain, 1.0);
}`;

const FINAL_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloom, uWide; uniform vec2 uRes; uniform float uTime;
out vec4 o;
void main() {
    vec2 uv = gl_FragCoord.xy / uRes, off = uv - 0.5;
    float edge = dot(off, off);
    // lens fringing toward the corners
    vec2 shift = off * (0.0035 * edge * 4.0);
    vec3 c = vec3(texture(uScene, uv + shift).r, texture(uScene, uv).g, texture(uScene, uv - shift).b);
    c += texture(uBloom, uv).rgb * 0.3;
    // horizontal anamorphic streaks, like a cinema lens pulls out of bright lights
    vec3 streak = vec3(0.0);
    for (int i = -7; i <= 7; i++) streak += texture(uWide, uv + vec2(float(i) * 0.014, 0.0)).rgb * exp(-float(i * i) * 0.045);
    c += streak * vec3(0.35, 0.55, 1.0) * 0.045;
    c *= 1.0 - 0.75 * pow(length(off) * 1.2, 2.4);                  // heavy vignette
    float lum = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
    vec3 kept = c * ((1.0 - exp(-lum * 0.8)) / lum);
    c = mix(kept, 1.0 - exp(-c * 0.8), 0.3);
    c = pow(c, vec3(1.0 / 2.2));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);                       // film contrast
    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(grey), c, 1.25);
    c *= mix(vec3(0.9, 0.98, 1.08), vec3(1.1, 1.0, 0.86), smoothstep(0.08, 0.65, grey));   // teal shadows, orange lights
    c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 120.0;   // film grain
    o = vec4(c, 1.0);
}`;

class Renderer {
    constructor(gl) {
        this.gl = gl;
        this.sky = compile(gl, QUAD_VS, SKY_FS);
        this.far = compile(gl, FAR_VS, FAR_FS);
        this.soft = compile(gl, BODY_VS, SOFT_FS);
        this.sharp = compile(gl, BODY_VS, SHARP_FS);
        this.copy = compile(gl, QUAD_VS, COPY_FS);
        this.disc = compile(gl, QUAD_VS, DISC_FS);
        this.blur = compile(gl, QUAD_VS, BLUR_FS);
        this.final = compile(gl, QUAD_VS, FINAL_FS);
        this.maxSize = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];
        this.empty = gl.createVertexArray();
        const rnd = seeded(99), n = 5500, data = new Float32Array(n * 7);
        for (let i = 0; i < n; i++) {
            const z = 2 * rnd() - 1, a = 6.2831853 * rnd(), s = Math.sqrt(1 - z * z);
            const b = 0.025 + Math.pow(rnd(), 9) * 1.3, warm = rnd();
            data.set([s * Math.cos(a), z, s * Math.sin(a),
                b * (0.75 + 0.35 * warm), b * 0.85, b * (1.15 - 0.45 * warm), 1.2 + Math.pow(rnd(), 6) * 3.0], i * 7);
        }
        this.farCount = n;
        this.farVao = gl.createVertexArray();
        gl.bindVertexArray(this.farVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
        gl.bindVertexArray(this.empty);
    }

    resize(w, h) {
        const gl = this.gl;
        for (const t of [this.hdr, this.haze, ...(this.mips || [])]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
        const make = (a, b) => makeTarget(gl, a, b, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR);
        this.hdr = make(w, h);
        this.haze = make(Math.max(1, w >> 1), Math.max(1, h >> 1));     // soft layers need less detail
        this.mips = [];
        for (let i = 1; i <= 6; i++) this.mips.push(make(Math.max(1, w >> i), Math.max(1, h >> i)));
    }

    bind(unit, tex) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }

    // Draw one galaxy layer into the current target
    layer(prog, id, sim, cam, o, targetHeight) {
        const gl = this.gl, u = prog.u;
        gl.useProgram(prog.program);
        const set = (name, fn, ...v) => { if (u[name] !== undefined) gl[fn](u[name], ...v); };
        set('uPos', 'uniform1i', 0); set('uLook', 'uniform1i', 1); set('uKind', 'uniform1i', 2); set('uVel', 'uniform1i', 3);
        set('uViewProj', 'uniformMatrix4fv', false, cam.viewProj);
        set('uScale', 'uniform1f', targetHeight / (2 * cam.tan));
        set('uDpr', 'uniform1f', cam.dpr);
        set('uMaxSize', 'uniform1f', this.maxSize);
        set('uDark', 'uniform1f', Math.min(1.8, sim.laws.dark));
        set('uDim', 'uniform1f', Math.pow(32768 / sim.N, 0.6));
        set('uC', 'uniform1f', sim.c);
        set('uGod', 'uniform1f', o.god ? 1 : 0);
        set('uTime', 'uniform1f', sim.steps);
        set('uLayer', 'uniform1i', id);
        set('uMassive', 'uniform1i', sim.M);
        set('uEach', 'uniform1i', Math.floor((sim.M - HOLES) / 3));
        set('uEachTracer', 'uniform1i', Math.floor((sim.N - sim.M - GIANTS) / 3));
        set('uCentre[0]', 'uniform4fv', o.centre);
        set('uE1[0]', 'uniform3fv', o.e1);
        set('uE2[0]', 'uniform3fv', o.e2);
        set('uSize[0]', 'uniform1fv', o.size);
        set('uCore[0]', 'uniform1fv', o.core);
        set('uOrder[0]', 'uniform1fv', o.order);
        if (id === 5) gl.drawArrays(gl.POINTS, 0, 6);
        else if (id === 3) gl.drawArraysInstanced(gl.POINTS, 0, sim.N, o.copies);
        else gl.drawArrays(gl.POINTS, 0, sim.N);
    }

    // The smooth glow of each galaxy, as a full-screen pass
    smooth(mode, sim, cam, o, lit) {
        const gl = this.gl, u = this.disc.u;
        gl.bindVertexArray(this.empty);
        gl.useProgram(this.disc.program);
        gl.uniform2f(u.uRes, this.haze.w, this.haze.h);
        gl.uniformMatrix3fv(u.uRot, false, cam.rotation);
        gl.uniform1f(u.uTan, cam.tan); gl.uniform1f(u.uDist, cam.eyeDist);
        gl.uniform1f(u.uTime, sim.steps); gl.uniform1f(u.uLit, lit); gl.uniform1i(u.uMode, mode);
        gl.uniform4fv(u['uCentre[0]'], o.centre);
        gl.uniform3fv(u['uE1[0]'], o.e1); gl.uniform3fv(u['uE2[0]'], o.e2);
        gl.uniform1fv(u['uSize[0]'], o.size); gl.uniform1fv(u['uCore[0]'], o.core); gl.uniform1fv(u['uOrder[0]'], o.order);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    galaxyUniforms(sim, god) {
        const o = { god, centre: new Float32Array(12), e1: new Float32Array(9), e2: new Float32Array(9), size: new Float32Array(3), core: new Float32Array(3), order: new Float32Array(3) };
        const each = Math.floor((sim.M - HOLES) / 3) / 2;
        sim.discs.forEach((d, i) => {
            if (!d) return;
            o.centre.set([...d.centre, d.stars > 25 ? 1 : 0], i * 4);
            o.e1.set(d.e1, i * 3); o.e2.set(d.e2, i * 3);
            o.size[i] = d.size;
            o.order[i] = d.order === undefined ? 1 : d.order;
            // the core glows as brightly as there are stars gathered in it
            let core = Math.min(1, d.stars / (each * 0.12));
            if (!god) {
                const escape = d.escape || 600, x = sim.laws.light > 0 ? 1 - (escape / sim.laws.light) ** 2 : 0;
                core *= Math.max(0, x) ** 2;
            }
            o.core[i] = core;
        });
        return o;
    }

    draw(sim, cam, { showDark, god, copies }) {
        const gl = this.gl, { w, h } = this.hdr;
        const lit = god || sim.laws.light > 0 ? 1 : 0;
        const o = this.galaxyUniforms(sim, god);
        o.copies = copies;
        gl.bindVertexArray(this.empty);
        this.bind(3, sim.vel[0].tex); this.bind(2, sim.kind.tex); this.bind(1, sim.look.tex); this.bind(0, sim.pos[0].tex);

        // Soft light first, at half size, then dust takes some of it away
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.haze.fbo);
        gl.viewport(0, 0, this.haze.w, this.haze.h);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.smooth(0, sim, cam, o, lit);
        this.layer(this.soft, 0, sim, cam, o, this.haze.h);
        this.layer(this.soft, 5, sim, cam, o, this.haze.h);
        gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);
        this.smooth(1, sim, cam, o, lit);
        this.layer(this.soft, 1, sim, cam, o, this.haze.h);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.layer(this.soft, 4, sim, cam, o, this.haze.h);
        if (showDark && sim.laws.dark > 0 && lit) this.layer(this.soft, 2, sim, cam, o, this.haze.h);

        // Sky, soft light, then sharp stars
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fbo);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.useProgram(this.sky.program);
        gl.uniform2f(this.sky.u.uRes, w, h);
        gl.uniformMatrix3fv(this.sky.u.uRot, false, cam.rotation);
        gl.uniform1f(this.sky.u.uTan, cam.tan);
        gl.uniform1f(this.sky.u.uLit, lit);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.enable(gl.BLEND);
        gl.bindVertexArray(this.farVao);
        gl.useProgram(this.far.program);
        gl.uniformMatrix4fv(this.far.u.uViewProj, false, cam.viewProj);
        gl.uniform1f(this.far.u.uDpr, cam.dpr);
        gl.uniform1f(this.far.u.uLit, lit);
        gl.drawArrays(gl.POINTS, 0, this.farCount);

        gl.bindVertexArray(this.empty);
        this.bind(0, this.haze.tex);
        gl.useProgram(this.copy.program);
        gl.uniform1i(this.copy.u.uTex, 0);
        gl.uniform2f(this.copy.u.uRes, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.bind(0, sim.pos[0].tex);
        this.layer(this.sharp, 3, sim, cam, o, h);
        this.bind(3, null);

        gl.useProgram(this.blur.program);
        gl.uniform1i(this.blur.u.uTex, 0);
        const blur = (src, dst, gain) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
            gl.viewport(0, 0, dst.w, dst.h);
            this.bind(0, src.tex);
            gl.uniform2f(this.blur.u.uTexel, 1 / dst.w, 1 / dst.h);
            gl.uniform1f(this.blur.u.uGain, gain);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        gl.disable(gl.BLEND);
        let src = this.hdr;
        for (const m of this.mips) { blur(src, m, 1); src = m; }
        gl.enable(gl.BLEND);
        for (let i = this.mips.length - 1; i > 0; i--) blur(this.mips[i], this.mips[i - 1], 0.75);
        gl.disable(gl.BLEND);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(this.final.program);
        this.bind(2, this.mips[2].tex); this.bind(1, this.mips[0].tex); this.bind(0, this.hdr.tex);
        gl.uniform1i(this.final.u.uScene, 0); gl.uniform1i(this.final.u.uBloom, 1); gl.uniform1i(this.final.u.uWide, 2);
        gl.uniform1f(this.final.u.uTime, (sim.steps % 97) * 1.0);
        gl.uniform2f(this.final.u.uRes, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.bind(2, null); this.bind(1, null);
    }
}
