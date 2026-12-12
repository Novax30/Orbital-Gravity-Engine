// Drawing: deep-space background, glowing particles, bloom and film-style tone mapping.
const SKY_FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform mat3 uRot; uniform float uTan;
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
    o = vec4(c, 1.0);
}`;

const STAR_FS = `#version 300 es
precision highp float;
in vec3 vColour; out vec4 o;
void main() {
    vec2 d = gl_PointCoord * 2.0 - 1.0; float r = dot(d, d);
    if (r > 1.0) discard;
    o = vec4(vColour * (exp(-r * 5.0) - exp(-5.0)), 1.0);
}`;

const FAR_VS = `#version 300 es
layout(location = 0) in vec3 aDir; layout(location = 1) in vec4 aLook;
uniform mat4 uViewProj; uniform float uDpr;
out vec3 vColour;
void main() {
    vec4 p = uViewProj * vec4(aDir, 0.0);
    gl_Position = p.xyww * vec4(1, 1, 0.999, 1);
    gl_PointSize = aLook.w * uDpr;
    vColour = aLook.rgb;
}`;

const BODY_VS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uPos, uLook, uKind;
uniform mat4 uViewProj;
uniform float uScale, uDark, uDim;
out vec3 vColour;
void main() {
    ivec2 me = ivec2(gl_VertexID % ${TEX_W}, gl_VertexID / ${TEX_W});
    vec4 look = texelFetch(uLook, me, 0);
    float kind = texelFetch(uKind, me, 0).r;
    gl_Position = uViewProj * vec4(texelFetch(uPos, me, 0).xyz, 1.0);
    float px = look.w * uScale / max(gl_Position.w, 0.1);
    float size = clamp(px, 1.6, 180.0);
    gl_PointSize = size;
    float fade = min(1.0, px * px / (size * size) + 0.25);   // keep tiny stars from flickering
    float power = kind < 0.5 ? 1.15 * fade : (kind < 1.5 ? 0.03 : 0.55 * uDark);
    vColour = look.rgb * power * uDim;
    if (kind > 1.5 && uDark < 0.5) gl_Position = vec4(2, 2, 2, 1);
}`;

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
uniform sampler2D uScene, uBloom; uniform vec2 uRes;
out vec4 o;
void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec3 c = texture(uScene, uv).rgb + texture(uBloom, uv).rgb * 0.55;
    c *= 1.0 - 0.45 * pow(length(uv - 0.5) * 1.25, 2.5);
    float lum = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
    vec3 kept = c * ((1.0 - exp(-lum * 1.1)) / lum);          // compress brightness but keep colour
    c = mix(kept, 1.0 - exp(-c * 1.1), 0.25);
    c = pow(c, vec3(1.0 / 2.2));
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    o = vec4(c, 1.0);
}`;

class Renderer {
    constructor(gl) {
        this.gl = gl;
        this.sky = compile(gl, QUAD_VS, SKY_FS);
        this.far = compile(gl, FAR_VS, STAR_FS);
        this.body = compile(gl, BODY_VS, STAR_FS);
        this.blur = compile(gl, QUAD_VS, BLUR_FS);
        this.final = compile(gl, QUAD_VS, FINAL_FS);
        this.empty = gl.createVertexArray();

        // Distant background stars
        const rnd = seeded(99), n = 4500, data = new Float32Array(n * 7);
        for (let i = 0; i < n; i++) {
            const z = 2 * rnd() - 1, a = 6.2831853 * rnd(), s = Math.sqrt(1 - z * z);
            const b = 0.025 + Math.pow(rnd(), 8) * 1.3, warm = rnd();
            data.set([s * Math.cos(a), z, s * Math.sin(a),
                b * (0.75 + 0.35 * warm), b * 0.85, b * (1.15 - 0.45 * warm), 1.2 + Math.pow(rnd(), 6) * 3.2], i * 7);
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

    load(scene) {
        const gl = this.gl, h = scene.N / TEX_W;
        if (this.look) { gl.deleteTexture(this.look.tex); gl.deleteTexture(this.kind.tex);
            gl.deleteFramebuffer(this.look.fbo); gl.deleteFramebuffer(this.kind.fbo); }
        const kind = new Float32Array(scene.N * 4);
        scene.kind.forEach((k, i) => kind[i * 4] = k);
        this.look = makeTarget(gl, TEX_W, h, gl.RGBA32F, gl.FLOAT, gl.NEAREST, scene.look);
        this.kind = makeTarget(gl, TEX_W, h, gl.RGBA32F, gl.FLOAT, gl.NEAREST, kind);
        // Fewer particles are each drawn a bit brighter
        this.dim = Math.pow(32768 / scene.N, 0.6);
    }

    resize(w, h) {
        const gl = this.gl;
        for (const t of [this.hdr, ...(this.mips || [])]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
        const make = (a, b) => makeTarget(gl, a, b, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR);
        this.hdr = make(w, h);
        this.mips = [];
        for (let i = 1; i <= 6; i++) this.mips.push(make(Math.max(1, w >> i), Math.max(1, h >> i)));
    }

    bind(unit, tex) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }

    draw(sim, cam, showDark) {
        const gl = this.gl, { w, h } = this.hdr;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdr.fbo);
        gl.viewport(0, 0, w, h);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(this.empty);
        gl.useProgram(this.sky.program);
        gl.uniform2f(this.sky.u.uRes, w, h);
        gl.uniformMatrix3fv(this.sky.u.uRot, false, cam.rotation);
        gl.uniform1f(this.sky.u.uTan, cam.tan);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(this.farVao);
        gl.useProgram(this.far.program);
        gl.uniformMatrix4fv(this.far.u.uViewProj, false, cam.viewProj);
        gl.uniform1f(this.far.u.uDpr, cam.dpr);
        gl.drawArrays(gl.POINTS, 0, this.farCount);

        gl.bindVertexArray(this.empty);
        gl.useProgram(this.body.program);
        this.bind(2, this.kind.tex); this.bind(1, this.look.tex); this.bind(0, sim.pos[0].tex);
        gl.uniform1i(this.body.u.uPos, 0); gl.uniform1i(this.body.u.uLook, 1); gl.uniform1i(this.body.u.uKind, 2);
        gl.uniformMatrix4fv(this.body.u.uViewProj, false, cam.viewProj);
        gl.uniform1f(this.body.u.uScale, h / (2 * cam.tan));
        gl.uniform1f(this.body.u.uDark, showDark ? 1 : 0);
        gl.uniform1f(this.body.u.uDim, this.dim);
        gl.drawArrays(gl.POINTS, 0, sim.scene.N);

        // Bloom: shrink step by step, then add the blurred levels back together
        gl.useProgram(this.blur.program);
        gl.uniform1i(this.blur.u.uTex, 0);
        const blur = (src, dst, gain) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
            gl.viewport(0, 0, dst.w, dst.h);
            this.bind(0, src.tex);
            // uv = pixel / destination size; the tap offset follows the same scale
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
        this.bind(1, this.mips[0].tex); this.bind(0, this.hdr.tex);
        gl.uniform1i(this.final.u.uScene, 0); gl.uniform1i(this.final.u.uBloom, 1);
        gl.uniform2f(this.final.u.uRes, w, h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
}
