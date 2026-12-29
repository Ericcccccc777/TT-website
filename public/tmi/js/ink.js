// 显影引擎：一张黑白漫画，颜色从落点往外洇。
// 网点、墨线、水痕都在显卡上现算，放多大都清楚。没有 WebGL2 时返回 null，页面继续用普通图片。
//
//   const ink = await mountInk(canvas, "/tmi/img/scene/desk/");
//   ink.fit({ x, y, w, h })                    图片放在画布的哪一块（CSS 像素）
//   ink.splash(u, v, r, { keep: true })        在图上 (u,v) 洇开半径 r（按图高算）。keep=false 会干掉
//   ink.stroke(u, v, u2, v2, r, opt)           同上，从一点拖到另一点的一笔
//   ink.wave(u, v, amp)                        一圈波纹，网点跟着鼓一下
//   ink.dusk(true, [u, v])                     天黑 / 天亮，从某处开始
//   ink.wash([u, v])                           墨水泼过去，回到黑白

const VERT = `#version 300 es
in vec2 p; out vec2 v;
void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.7; a *= .5; } return s; }`;

// 颜料图：红 = 留下的，绿 = 会干的。每一笔的边由纸纹决定，所以不会是个圆。
const PAINT = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uPrev; uniform float uAspect, uFade; uniform int uN; uniform vec4 uS[40]; uniform vec2 uE[40]; uniform vec4 uWash;
${NOISE}
void main(){
  vec4 c = texture(uPrev, v);
  float keep = c.r, dry = max(0., c.g - uFade);
  vec2 q = vec2(v.x * uAspect, 1. - v.y);
  float big = fbm(q * 6.) - .47, small = fbm(q * 21. + 9.) - .47;
  float vein = 1. - abs(2. * fbm(q * 10. + 31.) - .94);
  float rough = big * 1.05 + small * .5 - vein * vein * .3 + .14;
  for (int i = 0; i < uN; i++) {
    vec4 s = uS[i];
    vec2 A = vec2(s.x * uAspect, s.y), D = vec2(uE[i].x * uAspect, uE[i].y) - A;       // 一笔是一小段，不是一个点
    float R = s.z, L = length(q - A - D * clamp(dot(q - A, D) / max(dot(D, D), 1e-7), 0., 1.));
    float a = 1. - smoothstep(R - min(.05, R * .5), R + .004, L + R * rough);
    if (s.w > .5) keep = max(keep, a); else dry = max(dry, a);
  }
  if (uWash.w > 0.) {
    float L = length(q - vec2(uWash.x * uAspect, uWash.y));
    keep = min(keep, smoothstep(uWash.z - .05, uWash.z + .004, L + uWash.z * rough * .8));
    dry = min(dry, keep);
  }
  o = vec4(keep, dry, 0., 1.);
}`;

const SHOW = `#version 300 es
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D uDay, uNight, uLine, uManga, uTone, uPaint;
uniform vec2 uRes; uniform vec4 uFit; uniform float uAspect, uCell, uDpr, uSeed;
uniform vec3 uHer, uPaper, uInk; uniform vec4 uWave[4]; uniform vec4 uDusk; uniform vec3 uRush; uniform float uAll;
uniform vec4 uDeep; uniform float uOpen;                       // 显示器那一块：里面就是这张桌子
${NOISE}
float dots(vec2 px, float tone){
  vec2 g = mat2(.70711, -.70711, .70711, .70711) * px / uCell;
  float d = length(fract(g) - .5), r = sqrt(clamp(tone, 0., .86) / 3.14159) * step(.02, tone), aa = .8 / uCell;
  return tone > .84 ? 1. : 1. - smoothstep(r - aa, r + aa, d);
}
void main(){
  vec2 px = vec2(v.x, 1. - v.y) * uRes, off = vec2(0.);
  float ring = 0.;
  for (int i = 0; i < 4; i++) {
    vec4 w = uWave[i]; if (w.w <= 0.) continue;
    vec2 d = px - w.xy; float L = length(d) + .001, R = w.z * 1300. * uDpr;
    float b = exp(-pow((L - R) / (54. * uDpr), 2.)) * w.w * exp(-w.z * 3.);
    off += d / L * b * 13. * uDpr; ring += b;
  }
  vec2 uv = (px - off - uFit.xy) / uFit.zw, gx = dFdx(uv), gy = dFdy(uv); float inner = 0.;
  for (int i = 0; i < 3; i++) {
    vec2 s = (uv - uDeep.xy) / uDeep.zw, m = (abs(s - .5) - .5) * uDeep.zw * vec2(uAspect, 1.) + .024;
    if (uOpen <= 0. || length(max(m, 0.)) > .024 || max(m.x, m.y) > .024 || abs(s.y - .5) > .5 * uOpen) break;
    float ra = uDeep.z / uDeep.w; uv = vec2(.5 + .03 + (s.x - .5) * ra * .9, .045 + s.y * .9); gx *= 5.; gy *= 5.; inner += 1.;
  }
  vec2 tex = clamp(uv, .0005, .9995);
  float fine = noise(px / (2.6 * uDpr)), rag = fbm(uv * vec2(uAspect, 1.) * 18.);

  float dusk = uDusk.w;
  if (uDusk.z > 0.) { float L = length((uv - uDusk.xy) * vec2(uAspect, 1.)) + (rag - .47) * .34; float f = 1. - smoothstep(uDusk.z - .05, uDusk.z, L); dusk = mix(1. - uDusk.w, uDusk.w, f); }

  vec3 col = mix(textureGrad(uDay, tex, gx, gy).rgb, textureGrad(uNight, tex, gx, gy).rgb, dusk);
  col = mix(col, uInk, textureGrad(uLine, tex, gx, gy).r * .97);

  vec3 t3 = textureGrad(uTone, tex, gx, gy).rgb;
  float tone = mix(t3.r, t3.g, dusk), man = textureGrad(uManga, tex, gx, gy).r;
  float lit = max(man, dots(px - off * .6, tone + ring * .42));
  float deep = smoothstep(.52, .56, tone) * dusk;                  // 夜里最暗的地方反过来：黑底白线
  float bw = mix(lit, 1. - man * (1. - t3.b) * .94, deep);
  bw = max(bw, deep * step(.5, t3.b));
  vec3 page = mix(uPaper, uInk, clamp(bw, 0., 1.));

  vec4 p = texture(uPaint, vec2(tex.x, 1. - tex.y));
  float keep = max(p.r, uAll), wet = smoothstep(.0, 1., p.g);
  float a = smoothstep(.40, .56, keep + (fine - .5) * .22), b = smoothstep(.34, .52, wet + (fine - .5) * .3);
  float k = max(a, b);
  float edge = smoothstep(.40, .52, keep) * (1. - smoothstep(.54, .92, keep));
  col = mix(col, col * mix(vec3(1.), uHer, .6), edge * .7 * (1. - step(.999, uAll)));
  float halo = smoothstep(.03, .38, max(p.r, p.g * .9)) * (1. - k);
  page = mix(page, page * mix(vec3(1.), uHer, .55), halo * .6);
  vec3 c = mix(page, col, k);

  c = mix(c, c * 1.02 + .02, min(inner, 1.) * (.5 + .5 * sin(px.y / uDpr * 2.1)) * .35);     // 里面那层隔着一块玻璃
  if (uRush.z > .001) {                                            // 集中线：落地那一下
    vec2 d = px - uRush.xy; float L = length(d) / uDpr; d /= length(d) + .001;
    float n = noise(d * 24. + uSeed) * .56 + noise(d * 61. + uSeed + 7.) * .44;
    float from = mix(1500., 190. + 420. * noise(d * 40. + uSeed + 3.), smoothstep(0., .8, uRush.z));      // 一头扎向她，收的时候往外退
    float th = .76 - .25 * clamp((L - from) / 700., 0., 1.);
    c = mix(c, mix(uInk, uPaper, dusk), smoothstep(th, th + .025, n) * step(from, L) * .95);
  }
  c *= 1. - (noise(px / (1.4 * uDpr)) - .5) * .035;                // 纸
  o = vec4(c, 1.);
}`;

const loadTex = async (gl, unit, url, { mono = false, near = false } = {}) => {
  const im = new Image(); im.decoding = "async"; im.src = url; await im.decode();
  let bmp = im;
  try { bmp = await createImageBitmap(im, { premultiplyAlpha: "none", colorSpaceConversion: "none" }); } catch { /* 旧 Safari 直接用 Image */ }
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, mono ? gl.R8 : gl.RGBA8, mono ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  bmp.close?.();
  return [im.naturalWidth, im.naturalHeight];
};
const program = (gl, fs) => {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
};
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export async function mountInk(canvas, base, { v = "", cell = 5, her = "#D97757", dusk = false, night = true, manga = true, maxPixels = 4.6e6 } = {}) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
  if (!gl || gl.isContextLost()) return null;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const q = v ? `?v=${v}` : "";
  const [[iw, ih]] = await Promise.all([
    loadTex(gl, 0, `${base}day.webp${q}`), loadTex(gl, 1, `${base}${night ? "night" : "day"}.webp${q}`),
    loadTex(gl, 2, `${base}line.webp${q}`, { mono: true }), loadTex(gl, 3, `${base}${manga ? "manga" : "line"}.webp${q}`, { mono: true }),
    loadTex(gl, 4, `${base}tone.webp${q}`, { near: true }),
  ]);
  const paint = program(gl, PAINT), show = program(gl, SHOW), aspect = iw / ih;
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const PH = 320, PW = Math.round(PH * aspect);
  const fb = [0, 1].map(() => {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PW, PH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f };
  });

  // 颜色铺到哪了，另外记一份粗的（48 格宽），用来判断「她睡着的地方上色了没」「整张桌子亮了没」。
  const GW = 48, GH = Math.round(GW / aspect), grid = new Uint8Array(GW * GH);
  const S = { css: [0, 0], fit: [0, 0, 1, 1], dpr: 1, strokes: [], waves: [], her: rgb(her), seed: 1, rush: [0, 0, 0],
    dusk: dusk ? 1 : 0, duskAt: null, wash: null, all: 0, wetUntil: 0, dirty: true, deep: [0, 0, 1, 1], open: 0, openTo: 0, raf: 0, last: 0, on: false, cur: 0, fade: 0, gone: false };
  const now = () => performance.now();
  const ease = (x) => 1 - (1 - x) ** 3;
  const wake = () => { S.dirty = true; if (S.on && !S.raf && !S.gone) { S.last = now(); S.raf = requestAnimationFrame(frame); } };

  function paintStep(t, dt) {
    const live = [], ends = [];
    S.strokes = S.strokes.filter((s) => {
      const k = Math.min(1, (t - s.t0) / s.ms); if (k < 0) return true;
      live.push(s.u, s.v, s.r * (.18 + .82 * ease(k)), s.keep ? 1 : 0); ends.push(s.u2, s.v2);
      return k < 1;
    });
    S.fade += dt / 2.6 * 255; const step = Math.floor(S.fade); S.fade -= step;
    let wash = [0, 0, 0, 0];
    if (S.wash) { const k = Math.min(1, (t - S.wash.t0) / S.wash.ms); wash = [S.wash.u, S.wash.v, 2.6 * k * k * (3 - 2 * k), 1]; if (k >= 1) { S.wash.done?.(); S.wash = null; } }
    if (!live.length && !wash[3] && t > S.wetUntil) return false;
    const src = fb[S.cur], dst = fb[1 - S.cur]; S.cur = 1 - S.cur;
    gl.useProgram(paint.p); gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, PW, PH);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, src.t);
    gl.uniform1i(paint.u.uPrev, 5); gl.uniform1f(paint.u.uAspect, aspect); gl.uniform1f(paint.u.uFade, step / 255);
    const n = Math.min(40, live.length / 4), a = new Float32Array(160), e = new Float32Array(80); a.set(live.slice(-160)); e.set(ends.slice(-80));
    gl.uniform1i(paint.u.uN, n); gl.uniform4fv(paint.u.uS, a); gl.uniform2fv(paint.u.uE, e); gl.uniform4fv(paint.u.uWash, wash);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  function frame(t) {
    S.raf = 0; if (!S.on || S.gone) return;
    const dt = Math.min(.05, (t - S.last) / 1000); S.last = t;
    let busy = paintStep(t, dt);
    S.waves = S.waves.filter((w) => (t - w.t0) / 1000 < 1.5); if (S.waves.length) busy = true;
    if (S.rush[2] > 0) { S.rush[2] = Math.max(0, S.rush[2] - dt * 2.5); busy = true; }
    if (S.open !== S.openTo) { S.open += Math.sign(S.openTo - S.open) * Math.min(Math.abs(S.openTo - S.open), dt * 3.2); busy = true; }
    let dz = 0;
    if (S.duskAt) { const k = Math.min(1, (t - S.duskAt.t0) / 1500); dz = 2.5 * k * k * (3 - 2 * k) + .001; busy = true; if (k >= 1) { S.duskAt = null; dz = 0; } }
    if (busy || S.dirty) {
      S.dirty = false;
      const { u } = show, d = S.dpr;
      gl.useProgram(show.p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, fb[S.cur].t);
      ["uDay", "uNight", "uLine", "uManga", "uTone", "uPaint"].forEach((n, i) => gl.uniform1i(u[n], i));
      gl.uniform2f(u.uRes, canvas.width, canvas.height); gl.uniform4f(u.uFit, ...S.fit.map((x) => x * d));
      gl.uniform1f(u.uAspect, aspect); gl.uniform1f(u.uCell, cell * d); gl.uniform1f(u.uDpr, d); gl.uniform1f(u.uSeed, S.seed); gl.uniform1f(u.uAll, S.all);
      gl.uniform3fv(u.uHer, S.her); gl.uniform3fv(u.uPaper, rgb("#F4EFE6")); gl.uniform3fv(u.uInk, rgb("#1F1E1D"));
      const w = new Float32Array(16);
      S.waves.slice(-4).forEach((x, i) => { const [cx, cy] = api.toCss(x.u, x.v); w.set([cx * d, cy * d, (t - x.t0) / 1000, x.amp], i * 4); });
      gl.uniform4fv(u.uWave, w); gl.uniform4f(u.uDusk, S.duskAt?.u ?? 0, S.duskAt?.v ?? 0, dz, S.dusk);
      gl.uniform4f(u.uDeep, ...S.deep); gl.uniform1f(u.uOpen, S.open * S.open * (3 - 2 * S.open));
      gl.uniform3f(u.uRush, S.rush[0] * d, S.rush[1] * d, S.rush[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (busy) S.raf = requestAnimationFrame(frame);
  }

  const api = {
    aspect, width: iw, height: ih,
    get isDusk() { return S.dusk > .5; },
    toCss: (u, v) => [S.fit[0] + u * S.fit[2], S.fit[1] + v * S.fit[3]],
    toUv: (x, y) => [(x - S.fit[0]) / S.fit[2], (y - S.fit[1]) / S.fit[3]],
    resize(w, h) {
      S.css = [w, h];
      S.dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(maxPixels / Math.max(1, w * h)));
      canvas.width = Math.round(w * S.dpr); canvas.height = Math.round(h * S.dpr); wake();
    },
    fit({ x, y, w, h }) { S.fit = [x, y, w, h]; wake(); },
    splash(u, v, r, opt) { api.stroke(u, v, u, v, r, opt); },
    stroke(u, v, u2, v2, r, { keep = true, ms = 1500, delay = 0 } = {}) {
      S.strokes.push({ u, v, u2, v2, r, keep, ms, t0: now() + delay }); if (S.strokes.length > 64) S.strokes.shift();
      S.wetUntil = Math.max(S.wetUntil, now() + delay + ms + (keep ? 200 : 3200));
      if (keep) for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
        const dx = ((i + .5) / GW - u2) * aspect, dy = (j + .5) / GH - v2; if (dx * dx + dy * dy < (r * .86) ** 2) grid[j * GW + i] = 1;
      }
      wake();
    },
    wave(u, v, amp = 1) { S.waves.push({ u, v, amp, t0: now() }); wake(); },
    rush(u, v, amp = 1) { const [x, y] = api.toCss(u, v); S.rush = [x, y, amp]; S.seed = Math.random() * 90; wake(); },
    dusk(on, [u, v] = [.5, .5]) { if (on === api.isDusk) return; S.dusk = on ? 1 : 0; S.duskAt = { u, v, t0: now() }; wake(); },
    wash([u, v] = [.5, .5], done) { S.strokes = []; S.wash = { u, v, t0: now(), ms: 1500, done }; grid.fill(0); wake(); },
    all(k) { S.all = k; wake(); },
    /** 显示器里接着画这张桌子。rect 用图上的 0–1 坐标；k 0 关 1 开。inner() 给出里面那层的坐标换算。 */
    deep(rect, k = 1) { if (rect) S.deep = rect; S.openTo = k; wake(); },
    get open() { return S.open; },
    inner(u, v) { const [x, y, w, h] = S.deep, ra = w / h; return [x + w * (.5 + (u - .53) / (ra * .9)), y + h * (v - .045) / .9]; },
    color(hex) { S.her = rgb(hex); wake(); },
    at: (u, v) => grid[Math.min(GH - 1, Math.max(0, Math.floor(v * GH))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(u * GW)))] === 1,
    coverage: () => grid.reduce((a, b) => a + b, 0) / grid.length,
    start() { S.on = true; wake(); }, stop() { S.on = false; cancelAnimationFrame(S.raf); S.raf = 0; },
    destroy() { api.stop(); S.gone = true; gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); S.gone = true; canvas.dispatchEvent(new CustomEvent("inklost")); });
  return api;
}
