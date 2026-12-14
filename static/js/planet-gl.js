// Draws the planet. Terrain, clouds and sky are generated once into cube maps,
// so each frame only has to light them and stays fast.
const VS = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0, 1); }`;

const NOISE = `
float hash(vec3 p) { uvec3 q = uvec3(ivec3(floor(p)) + 1024); q *= uvec3(1597334673u, 3812015801u, 2798796415u);
    uint n = (q.x ^ q.y ^ q.z) * 1597334673u; return float(n >> 8) / 16777215.0; }
float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int n) { float a = 0.5, s = 0.0, t = 0.0; for (int i = 0; i < n; i++) { s += a * noise(p); t += a; p = p * 2.03 + 11.7; a *= 0.55; } return s / t; }
vec3 faceDir(int face, vec2 st) {
    float s = st.x, t = st.y;
    vec3 d = face == 0 ? vec3(1,-t,-s) : face == 1 ? vec3(-1,-t,s) : face == 2 ? vec3(s,1,t)
           : face == 3 ? vec3(s,-1,-t) : face == 4 ? vec3(s,-t,1) : vec3(-s,-t,-1);
    return normalize(d);
}`;

// r: height, g: dryness, b: clouds, a: fine detail
const SURFACE_FS = `#version 300 es
precision highp float; precision highp int;
uniform int uFace; uniform float uSize, uSeed;
out vec4 o;
${NOISE}
void main() {
    vec3 p = faceDir(uFace, gl_FragCoord.xy / uSize * 2.0 - 1.0);
    vec3 q = p + uSeed;
    vec3 w = vec3(fbm(q * 2.2, 5), fbm(q * 2.2 + 5.2, 5), fbm(q * 2.2 + 9.1, 5)) - 0.5;
    float height = fbm(q * 1.7 + w * 1.6, 9);
    float ridge = 1.0 - abs(fbm(q * 5.0 + w, 7) * 2.0 - 1.0);
    height += (pow(ridge, 3.0) - 0.4) * 0.09 * smoothstep(0.45, 0.62, height);
    float dry = fbm(q * 3.1 + 21.0, 6);
    float swirl = (fbm(q * 2.0 + 33.0, 4) - 0.5) * 5.0;
    vec3 c = vec3(p.x * cos(swirl) - p.z * sin(swirl) * 0.35, p.y * 2.6, p.z * cos(swirl) + p.x * sin(swirl) * 0.35) + p * vec3(1.0, 0.0, 1.0);
    float big = fbm(c * 2.3 + 41.0, 8);
    float wisp = fbm(vec3(p.x * 2.0, p.y * 4.0 + swirl * 0.6, p.z * 2.0) * 5.0 + 51.0, 6);
    float cloud = clamp(smoothstep(0.47, 0.70, big) * (0.45 + 0.9 * wisp) + 0.3 * smoothstep(0.55, 0.75, wisp), 0.0, 1.0);
    o = vec4(height, dry, cloud, fbm(q * 24.0, 5));
}`;

const SKY_FS = `#version 300 es
precision highp float; precision highp int;
uniform int uFace; uniform float uSize;
out vec4 o;
${NOISE}
void main() {
    vec3 d = faceDir(uFace, gl_FragCoord.xy / uSize * 2.0 - 1.0);
    float warp = fbm(d * 3.0, 5);
    float band = exp(-pow((dot(d, normalize(vec3(0.35, 0.9, -0.2))) + (warp - 0.5) * 0.7) * 3.0, 2.0));
    float cloud = fbm(d * 4.5 + warp * 2.0, 7), dust = smoothstep(0.48, 0.66, fbm(d * 7.0 + cloud, 6));
    vec3 tint = mix(vec3(0.012, 0.03, 0.11), vec3(0.09, 0.03, 0.12), smoothstep(0.38, 0.56, fbm(d * 1.7 + 4.0, 4)));
    tint = mix(tint, vec3(0.16, 0.055, 0.04), smoothstep(0.56, 0.68, fbm(d * 1.7 + 4.0, 4)));
    vec3 c = vec3(0.0012, 0.0018, 0.005) + tint * band * smoothstep(0.4, 0.75, cloud) * 1.3;
    c += vec3(0.035, 0.03, 0.045) * band * smoothstep(0.45, 0.72, fbm(d * 16.0, 5));
    c *= 1.0 - 0.8 * band * dust;
    o = vec4(c, 1.0);
}`;

const STARFIELD = `
// stars are drawn per screen pixel so they stay sharp
float starHash(vec3 p) { uvec3 q = uvec3(ivec3(p) + 1024) * uvec3(1597334673u, 3812015801u, 2798796415u);
    return float(((q.x ^ q.y ^ q.z) * 1597334673u) >> 8) / 16777215.0; }
vec3 stars(vec3 d) {
    vec3 c = vec3(0.0);
    for (int i = 0; i < 2; i++) {
        float scale = i == 0 ? 260.0 : 90.0;
        vec3 cell = floor(d * scale), f = fract(d * scale) - 0.5;
        float h = starHash(cell + float(i) * 37.0);
        float bright = pow(max(h - (i == 0 ? 0.965 : 0.985), 0.0) * (i == 0 ? 28.0 : 66.0), 4.0);
        vec3 tint = mix(vec3(1.0, 0.75, 0.55), vec3(0.65, 0.78, 1.0), starHash(cell + 7.0));
        c += tint * bright * exp(-dot(f, f) * (i == 0 ? 22.0 : 60.0)) * (i == 0 ? 0.6 : 1.4);
    }
    return c;
}`;

const PLANET_FS = `#version 300 es
precision highp float;
uniform samplerCube uSurf, uSkyMap;
uniform vec2 uRes, uCentre;
uniform float uRadius, uSea, uTemp, uAir, uCloud, uLife, uTime, uWater;
uniform mat3 uSpin, uCloudSpin;
uniform vec3 uSun, uLight;
uniform float uPan;
uniform float uSprite;     // 1: draw only the planet, over what is already there
out vec4 o;
#define SUN uSun


${STARFIELD}
vec3 ramp3(vec3 a, vec3 b, vec3 c, float t) { return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0); }

void main() {
    vec2 p = (gl_FragCoord.xy - uCentre) / uRadius;
    float r = length(p), px = 1.0 / uRadius;
    vec3 view = normalize(vec3((gl_FragCoord.xy - uRes * 0.5) / uRes.y * 0.9, -1.0));
    view.xz = mat2(cos(uPan), sin(uPan), -sin(uPan), cos(uPan)) * view.xz;
    vec3 colour = uSprite > 0.5 ? vec3(0.0) : texture(uSkyMap, view).rgb + stars(view);
    float alpha = 0.0;
    float air = clamp(uAir, 0.0, 3.0);
    vec3 airColour = mix(vec3(0.22, 0.52, 1.1), vec3(1.0, 0.5, 0.18), smoothstep(330.0, 480.0, uTemp));

    if (r < 1.0 + px) {
        vec3 n = vec3(p, sqrt(max(1.0 - r * r, 0.0)));
        vec3 s = uSpin * n;
        vec4 t = texture(uSurf, s);
        float height = t.r;
        // slope of the ground, for shading mountains
        float e = max(px * 1.3, 0.0016);
        float hx = texture(uSurf, uSpin * normalize(n + vec3(e, 0, 0))).r - height;
        float hy = texture(uSurf, uSpin * normalize(n + vec3(0, e, 0))).r - height;
        float land = smoothstep(uSea - 0.002, uSea + 0.003, height);
        vec3 bumped = normalize(n - vec3(hx, hy, 0.0) * (0.11 / e) * mix(0.08, 1.0, land));

        // local temperature: warm at the equator, cold at the poles and on mountains
        float lat = s.y * s.y;
        float local = uTemp + (0.33 - lat) * 42.0 / (1.0 + air * 0.35) - max(height - uSea, 0.0) * 75.0 + (t.a - 0.5) * 9.0;

        float high = clamp((height - uSea) * 5.0, 0.0, 1.0);
        vec3 rock = ramp3(vec3(0.16, 0.085, 0.045), vec3(0.23, 0.15, 0.09), vec3(0.34, 0.30, 0.27), high);
        vec3 sand = mix(vec3(0.34, 0.17, 0.07), vec3(0.52, 0.36, 0.18), smoothstep(0.35, 0.65, t.a));
        vec3 ground = mix(rock, sand, smoothstep(0.47, 0.6, t.g));
        ground *= 0.65 + 0.7 * t.a;
        float grows = uLife * smoothstep(268.0, 283.0, local) * (1.0 - smoothstep(308.0, 325.0, local))
                    * (1.0 - smoothstep(0.52, 0.66, t.g)) * (1.0 - smoothstep(0.35, 0.75, high));
        ground = mix(ground, mix(vec3(0.018, 0.065, 0.015), vec3(0.075, 0.14, 0.035), t.a), clamp(grows, 0.0, 1.0));

        float depth = clamp((uSea - height) * 8.0, 0.0, 1.0);
        vec3 water = ramp3(vec3(0.02, 0.2, 0.25), vec3(0.006, 0.05, 0.14), vec3(0.002, 0.013, 0.055), sqrt(depth));
        float wet = (1.0 - land) * step(0.005, uWater);
        vec3 surface = mix(ground, water, wet);

        float ice = (1.0 - smoothstep(262.0, 274.0, local)) * clamp(uWater * 6.0, 0.0, 1.0);
        vec3 snow = mix(vec3(0.62, 0.72, 0.84), vec3(0.86, 0.89, 0.93), land) * (0.8 + 0.4 * t.a);
        surface = mix(surface, snow, ice);

        float ndl = dot(n, SUN);
        float day = smoothstep(-0.09, 0.24, ndl);
        float diffuse = max(dot(bumped, SUN), 0.0) * day;

        float cover = uCloud;
        vec3 cs = uCloudSpin * n;
        float cloud = clamp(texture(uSurf, cs).b * cover, 0.0, 1.0);
        float shadow = clamp(texture(uSurf, uCloudSpin * normalize(n + SUN * 0.02)).b * cover, 0.0, 1.0);
        vec3 lit = surface * (diffuse * (1.0 - 0.6 * shadow) * 2.4 * uLight + 0.004 + 0.022 * (1.0 - min(uLight.g, 1.0)) * n.z);

        vec3 h = normalize(SUN + vec3(0, 0, 1));
        float spec = max(dot(n, h), 0.0);
        lit += uLight * vec3(1.0, 0.8, 0.55) * (pow(spec, 220.0) * 0.7 + pow(spec, 30.0) * 0.07) * wet * (1.0 - ice) * (1.0 - cloud) * day;

        // molten surface on very hot worlds
        float molten = smoothstep(560.0, 850.0, uTemp);
        float crack = pow(max(1.0 - abs(t.a - 0.5) * 22.0, 0.0), 2.0) + 0.8 * smoothstep(0.015, -0.03, height - 0.47);   // fissures and lava seas
        lit = mix(lit, lit * 0.12, molten);
        lit += vec3(1.7, 0.3, 0.03) * molten * crack * (0.75 + 0.25 * sin(uTime * 1.5 + t.a * 40.0));

        float dusk = exp(-pow((ndl - 0.04) / 0.13, 2.0));
        vec3 cloudColour = mix(vec3(0.93, 0.95, 1.0), vec3(0.9, 0.68, 0.45), smoothstep(340.0, 460.0, uTemp));
        cloudColour = mix(cloudColour, vec3(1.0, 0.55, 0.28), dusk * 0.75);
        lit = mix(lit, cloudColour * (pow(max(ndl, 0.0), 0.8) * 1.25 * uLight + 0.003), cloud * 0.96 * (1.0 - molten));

        float thick = clamp(air, 0.0, 1.6);
        float rim = pow(1.0 - n.z, 2.4);
        lit *= 1.0 - 0.5 * rim * day * min(thick, 1.0);
        lit += uLight * airColour * (rim * 0.95 + 0.035) * smoothstep(-0.15, 0.5, ndl) * thick;
        alpha = clamp((1.0 - r) * uRadius + 0.5, 0.0, 1.0);
        colour = mix(colour, lit, alpha);
    }
    // glow of the atmosphere around the edge
    float outside = max(r - 1.0, 0.0);
    float lit = smoothstep(-0.45, 0.75, dot(p / max(r, 1e-4), SUN.xy) + SUN.z * 0.25);
    float width = 0.014 + 0.014 * min(air, 2.5);
    if (r >= 1.0) colour += uLight * airColour * (exp(-outside / width) + 0.2 * exp(-outside / (width * 3.0))) * lit * min(air, 1.4) * mix(0.8, 0.4, smoothstep(560.0, 850.0, uTemp));

    float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    colour = clamp((colour * (a * colour + b)) / (colour * (c * colour + d) + e), 0.0, 1.0);
    colour = pow(colour, vec3(1.0 / 2.2));
    if (uSprite < 0.5) { colour += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; alpha = 1.0; }
    o = vec4(colour, alpha);
}`;

// Light bending near a black hole, followed ray by ray (Schwarzschild, lengths in horizon radii)
const HOLE_FS = `#version 300 es
precision highp float; precision highp int;
uniform samplerCube uSkyMap;
uniform vec2 uRes, uCentre; uniform float uRadius, uTime, uFeed, uTilt, uPan;
out vec4 o;
${NOISE}
${STARFIELD}
const float EDGE = 12.0;
void main() {
    vec2 p = (gl_FragCoord.xy - uCentre) / uRadius;
    float far = length(p);
    if (far > EDGE) discard;
    float SE = uTilt, CE = sqrt(1.0 - uTilt * uTilt);   // the same viewing angle as the orbits
    vec3 fwd = vec3(0.0, -SE, -CE), up = vec3(0.0, CE, -SE), right = vec3(1.0, 0.0, 0.0);
    vec3 x = right * p.x + up * p.y - fwd * 30.0, v = fwd;
    vec3 L = cross(x, v); float h2 = dot(L, L);
    vec3 glow = vec3(0.0); float clear = 1.0, closest = 100.0; bool caught = false;
    for (int i = 0; i < 300; i++) {
        float r = length(x);
        closest = min(closest, r);
        if (r < 1.0) { caught = true; break; }
        if (r > 34.0 && dot(x, v) > 0.0) break;
        float step_ = clamp(0.06 * (r - 0.6), 0.02, 2.0);
        vec3 before = x;
        v -= 1.5 * h2 * x / pow(r, 5.0) * step_;
        x += v * step_;
        if (before.y * x.y < 0.0) {                    // the ray crosses the disc
            vec3 q = mix(before, x, before.y / (before.y - x.y));
            float d = length(q.xz);
            if (d > 3.0 && d < 9.5 && uFeed > 0.001) {   // no stable orbit inside 3 radii
                float speed = sqrt(0.5 / (d - 1.0));
                vec3 gas = normalize(vec3(q.z, 0.0, -q.x)) * speed;
                float doppler = sqrt(1.0 - speed * speed) / (1.0 - dot(gas, -normalize(v)));
                // Doppler and gravitational shift. The left-right difference is softened so the disc reads evenly
                float g = mix(1.0, doppler, 0.3) * sqrt(1.0 - 1.0 / d);
                float turn = uTime * 9.0 * pow(d, -1.5), c = cos(turn), s_ = sin(turn);
                vec2 w = mat2(c, s_, -s_, c) * q.xz / d;
                float streak = fbm(vec3(w * 1.6, d * 1.7), 3);          // soft lanes drawn out by shearing gas
                float heat = pow(3.0 / d, 0.75) * g;
                vec3 colour = mix(vec3(0.85, 0.2, 0.03), vec3(1.0, 0.62, 0.22), smoothstep(0.3, 0.65, heat));
                colour = mix(colour, vec3(1.0, 0.95, 0.88), smoothstep(0.65, 1.0, heat));
                float fade = smoothstep(3.0, 3.4, d) * smoothstep(9.5, 5.0, d);
                float power = pow(g, 3.0) * pow(3.0 / d, 1.9) * (0.55 + 0.9 * streak * streak) * 1.9 * uFeed;
                glow += clear * colour * power * fade;
                clear *= 1.0 - fade * clamp(uFeed, 0.0, 0.93);
            }
        }
    }
    // the shadow's true edge is where light passes at 2.6 radii; fade across one pixel to keep it smooth
    float open_ = smoothstep(-1.2, 1.2, (sqrt(h2) - 2.598) * uRadius);
    vec3 back = vec3(0.0);
    if (!caught) {
        vec3 bend = normalize(v);
        // bend the background by an amount that matches the size of the hole on screen
        vec2 shift = vec2(dot(bend, right), dot(bend, up)) * (5.0 * uRadius * 0.9 / uRes.y) * smoothstep(EDGE, EDGE * 0.4, far);
        vec3 view = normalize(vec3((gl_FragCoord.xy - uRes * 0.5) / uRes.y * 0.9 + shift, -1.0));
        view.xz = mat2(cos(uPan), sin(uPan), -sin(uPan), cos(uPan)) * view.xz;
        back = texture(uSkyMap, view).rgb + stars(view);
    }
    // starlight that grazes the hole piles up into a thin ring around the shadow
    if (!caught) glow += vec3(1.0, 0.86, 0.66) * exp(-pow((closest - 1.55) * 4.5, 2.0)) * (0.07 + 0.3 * uFeed);
    if (!caught) glow += vec3(0.7, 0.82, 1.0) * (1.0 - min(uFeed, 1.0)) * 0.22 * exp(-pow((closest - 1.57) * 6.0, 2.0));
    glow += vec3(1.0, 0.55, 0.24) * uFeed * 0.05 / (1.0 + dot(p, p) * 0.05) * smoothstep(EDGE, 4.0, far) * (caught ? 0.0 : 1.0);
    // gravity focuses the starlight behind the hole, brightening it in a ring
    back *= 1.0 + 2.2 * exp(-pow((closest - 3.2) / 1.3, 2.0)) * (1.0 - min(uFeed, 1.0));
    vec3 colour = glow + back * clear * open_;
    colour = clamp((colour * (2.51 * colour + 0.03)) / (colour * (2.43 * colour + 0.59) + 0.14), 0.0, 1.0);
    float alpha = smoothstep(EDGE, EDGE * 0.8, far);
    o = vec4(pow(colour, vec3(1.0 / 2.2)) * alpha, alpha);
}`;

const STAR_FS = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uCentre; uniform float uRadius, uTime;
uniform vec3 uLow, uMid, uHigh, uGlow;
uniform float uGrain, uSpots;
out vec4 o;
${NOISE}
void main() {
    vec2 p = (gl_FragCoord.xy - uCentre) / uRadius;
    float r = length(p), a = atan(p.y, p.x);
    float rays = fbm(vec3(cos(a) * 4.0, sin(a) * 4.0, r * 0.4 - uTime * 0.08), 5);
    float out_ = max(r - 1.0, 0.0);
    vec3 glow = uGlow * (exp(-out_ / 0.12) * 0.9 + exp(-out_ / 0.6) * 0.5 * rays * rays + 0.04 / (1.0 + out_ * out_)) * clamp((6.0 - r) / 3.0, 0.0, 1.0);
    float cover = clamp((1.0 - r) * uRadius + 0.5, 0.0, 1.0);
    vec3 n = vec3(p, sqrt(max(1.0 - r * r, 0.0)));
    float turn = uTime * 0.04, c = cos(turn), sn = sin(turn);
    vec3 m = vec3(n.x * c - n.z * sn, n.y, n.x * sn + n.z * c);        // the star rotates
    float grain = fbm(m * uGrain + uTime * 0.12, 5);
    float fine = fbm(m * uGrain * 3.1 - uTime * 0.2, 4);
    float t = clamp(0.5 + (grain - 0.5) * 2.0 + (fine - 0.5) * 1.1, 0.0, 1.0);
    vec3 face = mix(uLow, uMid, smoothstep(0.05, 0.5, t));
    face = mix(face, uHigh, smoothstep(0.5, 0.95, t));
    float spot = smoothstep(0.66, 0.74, fbm(m * 3.4 + 7.0, 5)) * (1.0 - smoothstep(0.35, 0.7, abs(n.y))) * uSpots;
    face *= 1.0 - 0.75 * spot;
    face *= (1.0 - 0.6 * (1.0 - n.z)) * mix(vec3(1.0, 0.8, 0.64), vec3(1.0), sqrt(n.z));     // limb darkening
    o = vec4(face * cover + glow * (1.0 - cover), cover);
}`;

function createPlanetView(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;

    const program = (fs) => {
        const prog = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
            const s = gl.createShader(type);
            gl.shaderSource(s, src); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
            gl.attachShader(prog, s);
        }
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        const u = {};
        for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) {
            const n = gl.getActiveUniform(prog, i).name; u[n] = gl.getUniformLocation(prog, n);
        }
        return { prog, u };
    };

    const heights = [];
    function bake(fs, size, seed) {
        const { prog, u } = program(fs);
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
        for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.HALF_FLOAT, null);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.useProgram(prog);
        gl.viewport(0, 0, size, size);
        gl.uniform1f(u.uSize, size);
        if (u.uSeed) gl.uniform1f(u.uSeed, seed);
        for (let f = 0; f < 6; f++) {
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, tex, 0);
            gl.uniform1i(u.uFace, f);
            // in strips, so a slow graphics chip is never held for too long
            gl.enable(gl.SCISSOR_TEST);
            for (let y = 0; y < size; y += 128) { gl.scissor(0, y, size, 128); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.flush(); }
            gl.disable(gl.SCISSOR_TEST);
            if (seed !== undefined) {   // sample heights so the water slider matches the area covered
                const row = new Float32Array(size * 4);
                for (let y = 4; y < size; y += 16) {
                    gl.readPixels(0, y, size, 1, gl.RGBA, gl.FLOAT, row);
                    for (let x = 4; x < size; x += 16) heights.push(row[x * 4]);
                }
            }
        }
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        gl.deleteFramebuffer(fbo);
        return tex;
    }

    const size = window.PLANET_DETAIL || (matchMedia('(pointer: coarse)').matches ? 512 : 1024);
    const surface = bake(SURFACE_FS, size, 3.7);
    const sky = bake(SKY_FS, size);
    heights.sort((a, b) => a - b);
    const main = program(PLANET_FS), star = program(STAR_FS), hole = program(HOLE_FS);
    const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    function scissor(cx, cy, half) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(cx - half), Math.floor(cy - half), Math.ceil(half * 2), Math.ceil(half * 2));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    return {
        // height below which `fraction` of the planet lies
        seaLevel(fraction) {
            if (fraction <= 0.005) return 0;
            const i = fraction * (heights.length - 1), a = Math.floor(i);
            return heights[a] + (heights[Math.min(a + 1, heights.length - 1)] - heights[a]) * (i - a);
        },
        // The starry background for the whole screen
        sky(pan) { this.planet({ cx: -9999, cy: -9999, uRadius: 1, uSea: 0, uTemp: 288, uAir: 0, uCloud: 0, uLife: 0, uTime: 0, uWater: 0, uSpin: IDENTITY, uCloudSpin: IDENTITY, pan }, false); },
        star(cx, cy, radius, time, colours) {
            const { prog, u } = star;
            scissor(cx, cy, radius * 6);
            gl.useProgram(prog);
            gl.uniform2f(u.uCentre, cx, cy); gl.uniform1f(u.uRadius, radius); gl.uniform1f(u.uTime, time);
            gl.uniform3fv(u.uLow, colours.low); gl.uniform3fv(u.uMid, colours.mid); gl.uniform3fv(u.uHigh, colours.high); gl.uniform3fv(u.uGlow, colours.glow);
            gl.uniform1f(u.uGrain, colours.grain); gl.uniform1f(u.uSpots, colours.spots);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
        },
        blackHole(cx, cy, radius, time, feed, tilt, pan) {
            const { prog, u } = hole;
            scissor(cx, cy, radius * 12);
            gl.useProgram(prog);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_CUBE_MAP, sky); gl.uniform1i(u.uSkyMap, 1);
            gl.uniform2f(u.uRes, canvas.width, canvas.height); gl.uniform2f(u.uCentre, cx, cy);
            gl.uniform1f(u.uRadius, radius); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uFeed, feed); gl.uniform1f(u.uTilt, tilt); gl.uniform1f(u.uPan, pan);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
        },
        // sprite: paint one small planet on top; otherwise planet and sky together
        planet(v, sprite) {
            const { prog, u } = main;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, canvas.width, canvas.height);
            if (sprite) scissor(v.cx, v.cy, v.uRadius * 1.4 + 3);
            gl.useProgram(prog);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, surface); gl.uniform1i(u.uSurf, 0);
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_CUBE_MAP, sky); gl.uniform1i(u.uSkyMap, 1);
            gl.uniform2f(u.uRes, canvas.width, canvas.height);
            gl.uniform2f(u.uCentre, v.cx, v.cy);
            gl.uniform1f(u.uSprite, sprite ? 1 : 0); gl.uniform1f(u.uPan, v.pan || 0);
            gl.uniform3fv(u.uSun, v.sun || [-0.69, 0.364, 0.627]);
            gl.uniform3fv(u.uLight, v.light || [1, 1, 1]);
            for (const k of ['uRadius', 'uSea', 'uTemp', 'uAir', 'uCloud', 'uLife', 'uTime', 'uWater']) gl.uniform1f(u[k], v[k]);
            gl.uniformMatrix3fv(u.uSpin, false, v.uSpin);
            gl.uniformMatrix3fv(u.uCloudSpin, false, v.uCloudSpin);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
        },
    };
}
