/*
  ring3.js — 「成长」窗口核心页的 ∞ 数据流(2026-11-22,docs/design/growth/README.md「B2」)。
  App 里由 growthwin.page() 原样塞进 resources/growth/growth.html 的 <script>;样张 docs/design/growth/b2/ 链接的是同一个文件。
  这个文件原样放进 <script> 里:不许有结束 script 的标签和 HTML 注释的开头(连注释里都不行),也不许出网、碰本机存储、eval
  (窗口的 CSP 是 default-src 'none';tests/test_growthdata.py 查着)。

  形状、流道、取字的办法照 resources/memring/ring.html 定稿的那个 ∞。Eric 看过三版以后要的:「设计的重点放在数据流里……随着对话、
  思考的增加有不一样的特效,分的特别多……不要进度条来限制,是可以一直思考进步的 AI 伙伴」「新的数据进去的时候有汇入的动画,效果多元
  一些,不要固定一个角度」「平时也有一些变化」「鼠标悬浮上去局部放大,或者局部数据被拉出,显示某一段的对话、主题或者图片」。

  1. 七样一直在长(axes,原样的数;App 里由 growthcount.py 记,只增不减):说过的话 talk、记得你的事 mem(记牢的 firm)、想过的 think、
     读过的 read、画过的 draw、在一起的天数 days。每一样各管一种东西,按「翻倍」长(对数),没有满的那一天(STEP、CAP):
       mem   中间那条河:一股股流道、河变宽、0101 变成字;记牢的每一件是河里一颗亮珠子(firm)
       talk  河外面一圈圈的外环(说过的话本身在上面流);上万句以后整个 ∞ 长出倾斜的影子(回声环),慢慢转
       think 星的光芒变长;跨过两个圈的弧(她想过的话在弧上走);再多,星外面一圈圈光环
       read  四周的光尘(她读到的东西的字),带着不一样的颜色
       draw  每画一张,外面开一朵花,用那张图自己的颜色
       days  最淡的几道年轮(整个 ∞ 放大的轮廓,静止),头两年一个月一道,之后一季一道
     长出新的一道时 onLevel 告诉页面(页面只说「长出来了」,不说还差多少)。
  2. 汇入(inflow):一件事是一滴光。外面先看得见,进到云带里就渐渐和字粒一样小。落点的细纹画在原来那层云面上。
  3. 平时:隔一会儿她想起一件事(那一条亮起来,onAmbient 告诉页面)、一道光沿着一股字跑过、读得多了偶尔有彗星掠过、回声环慢慢转。
  4. 悬停:鼠标处一个放大镜,只亮鼠标下那一股字、别的压暗(不压暗几十股叠成一团白);停一会儿,那一句被从河里挑起来拱成一道弧
     (叠在上面的 2D 层写,横的从左往右读、竖的从上往下读),onHover 告诉页面是哪一条。

  用法:
    const ring = RING3.mount(canvas, { onHover, onRead, onAmbient, onLevel, ambient: true, hover: true });   // 没有 WebGL2 -> null
    ring.show({ who: "codex", streams: { long, mid, short, style, talk, think, read }, axes: { talk, mem, firm, think, read, draw, days },
                drawings: [{ id, day, src, colors }] });
    ring.inflow({ kind: "talkU" | "talkA" | "mem" | "think" | "read" | "draw" | "firm" | "mend" | "forget" | "consolidate", text, id, image, from: [x, y] });
    ring.fx("new" | "mend" | "forget" | "firm" | "surface", { id });  ring.splash(u, amp, color);  ring.focus("talk" | … | null);
  模型写的字只画在画布上(字模图集、2D 画布的 fillText),不进 DOM。
*/
(function () {
  "use strict";
  const TIERS = ["long", "mid", "short", "style", "talk", "think", "read"];
  const MARKS = { long: "●", mid: "◆", short: "○", style: "✦", talk: "“", think: "?", read: "◎" }, MARK_SET = Object.values(MARKS);
  const A = 216, B = 146, K = 0.22, WMAX = 17, SAMPLES = 2048, TEXT_W = 2048, FIELDS = 23;
  const AX = { talk: 0, mem: 1, think: 2, read: 3, draw: 4, days: 5, firm: 6 };
  const GROUP = { talk: 0, mem: 1, think: 2, read: 3, draw: 4, days: 5 };
  const KIND = { lane: 0, star: 1, dust: 2, arc: 3, orbit: 4, pearl: 5, crown: 6, fossil: 7, bloom: 8, echo: 9 };
  const FX = { new: 1, mend: 2, forget: 3, firm: 4, surface: 5 };
  const FX_MS = { new: 2600, mend: 3200, forget: 2400, firm: 2200, surface: 4600, wave: 3600 };
  const BLOB = "\u0001blob", DOT = "·";
  const CAP = { orbit: 14, arc: 24, crown: 10, fossil: 60, bloom: 48, pearl: 160, echo: 6 };
  const QS = new URLSearchParams(location.search), WARP = Number(QS.get("warp") || 0), FXWARP = Number(QS.get("fxwarp") || .5);

  // 各层用同一组色阶。ink 是能读的一行字,accent 只用在迎光的一侧。
  const appearances = {
    claude: {
      mode: 0, ground: "#140e11", shade: "#692b38", body: "#de7052", accent: "#f5ae58", rim: "#ffcf9a", ink: "#fff0d9",
      font: 'Georgia, "Songti SC", "Songti TC", "Hiragino Mincho ProN", "AppleMyungjo", "Noto Serif CJK SC", serif',
    },
    codex: {
      mode: 1, ground: "#0b0e1b", shade: "#373f78", body: "#799ae9", accent: "#da8fbf", rim: "#c4d9ff", ink: "#eef3ff",
      font: 'Menlo, Consolas, "PingFang SC", "Hiragino Sans", "Apple SD Gothic Neo", monospace',
    },
    deepseek: {
      mode: 2, ground: "#07151c", shade: "#164575", body: "#32ada5", accent: "#69e1bb", rim: "#9df1de", ink: "#e3fff5",
      font: 'ui-rounded, "Hiragino Maru Gothic ProN", "Yuanti SC", "Apple SD Gothic Neo", "PingFang SC", sans-serif',
    }
  };
  const appearance = who => Object.hasOwn(appearances, who) ? appearances[who] : appearances.codex;
  function styleStage(element, who) {
    const p = appearance(who);
    element.dataset.nebula = Object.hasOwn(appearances, who) ? who : "codex";
    for (const name of ["ground", "body", "shade", "accent", "rim", "ink", "font"]) {
      element.style.setProperty("--nebula-" + name, p[name]);
    }
  }
  const MATERIAL = `
    uniform highp int u_role;
    uniform highp vec3 u_dye[5];  // shade, body, accent, rim, ink
    const int SCRIBE=0, PRISM=1, TIDE=2;
  `;
  const READING_FIELD = `
    uniform vec4 u_readBox;
    uniform float u_readMix;
    float readingShade(vec2 pixel) {
      if (u_readMix < .001) return 0.0;
      vec2 q=(pixel-u_readBox.xy)/max(u_readBox.zw,vec2(1.0)); q*=q;
      return u_readMix*(1.0-smoothstep(.16,3.5,dot(q,q)));
    }
  `;
  const L2 = x => Math.log2(1 + Math.max(0, x || 0));
  function hex(c) { return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255); }
  function mix3(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
  function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  const clusters = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  function excerptLines(ctx, text, width, limit) {
    const units = [], source = text.trim().replace(/\s+/gu, " ");
    for (const value of clusters ? clusters.segment(source) : source) {
      units.push(clusters ? value.segment : value);
      if (units.length >= 384) break;
    }
    const lines = [], latin = /[\p{Script=Latin}\p{Number}]/u, closing = /^[、。，．！？：；）〉》」』】…,.!?;:)]/u, opening = /^[（《〈「『【(]$/u;
    const measure = (a,b) => ctx.measureText(units.slice(a,b).join("").trimEnd()).width;
    const full = measure(0,units.length);
    const target = full > width && full < width*1.42 ? Math.ceil(full*.58) : width;
    let at = 0;
    while (at < units.length && lines.length < limit) {
      let end = at+1, high = units.length;
      while (end < high) {
        const m = Math.ceil((end+high)/2);
        if (measure(at,m) <= target) end=m; else high=m-1;
      }
      if (end < units.length) {
        let cut = end;
        while (cut>at+1 && (closing.test(units[cut]) || opening.test(units[cut-1]) || (latin.test(units[cut-1]) && latin.test(units[cut])))) cut--;
        if (cut>at+1 || end===at+1) end=cut;
      }
      let line = units.slice(at,end).join("").trim();
      if (lines.length === limit-1 && end < units.length) {
        while (end>at+1 && ctx.measureText(line+"…").width>width) line=units.slice(at,--end).join("").trimEnd();
        line+="…";
      }
      lines.push(line); at=end;
      while (units[at]===" ") at++;
    }
    return lines;
  }
  class Rand { constructor(s) { this.s = s >>> 0 || 1; } next() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x >>> 0; return this.s / 4294967296; } }
  function curve(t) { const d = 1 + K * Math.sin(t) ** 2; return [A * Math.cos(t) / d, B * Math.sin(t) * Math.cos(t) / d]; }
  function bandWidth(r) { return 3.0 + (WMAX - 3.0) * smooth(4, 150, r) ** 0.75; }
  function buildPath() {
    const fine = SAMPLES * 3, pts = [], cum = [0];
    for (let i = 0; i <= fine; i++) { pts.push(curve(i / fine * 2 * Math.PI)); if (i) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
    const L = cum[fine], data = new Float32Array(SAMPLES * 2 * 4);
    let j = 0;
    const at = s => { while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j]); return (j + f) / fine * 2 * Math.PI; };
    for (let i = 0; i < SAMPLES; i++) {
      const t = at(L * i / SAMPLES), p = curve(t), q = curve(t + 1e-3), m = curve(t - 1e-3);
      let tx = q[0] - m[0], ty = q[1] - m[1]; const n = Math.hypot(tx, ty); tx /= n; ty /= n;
      data.set([p[0], p[1], -ty, tx], i * 4);
      data.set([bandWidth(Math.hypot(p[0], p[1])), t, 0, 0], (SAMPLES + i) * 4);
    }
    return { L, data };
  }

  // ---------------------------------------------------------------- 每一样长到第几:哪个数到了哪儿才长出第 k 个(都按对数,没有尽头)
  const STEP = {
    orbit: k => 4 + 0.9 * k,              // log2(说过的话):第 0 圈在 15 句,之后每多 1.87 倍一圈
    arc: k => 1.2 + 0.85 * k,             // log2(想过的)
    crown: k => 5 + 0.9 * k,
    pearl: k => k + 1,                    // 记牢的第 k+1 件(线性)
    bloom: k => k + 1,                    // 画的第 k+1 张(线性)
    fossil: k => (k < 24 ? 30 * (k + 1) : 720 + 90 * (k - 23)),   // 天数:头两年一个月一道,之后一季一道
    echo: k => 13 + 1.1 * k,              // log2(说过的话):上万句(8192)以后,整个 ∞ 长出一道倾斜的影子;之后每多 2.1 倍再长一道
  };
  function countsOf(ax) {
    const n = (cap, f) => { let k = 0; while (k < cap && f(k)) k++; return Math.min(cap, k + 1); };   // 多建一个:长出来时有东西可以长
    return {
      orbit: n(CAP.orbit, k => STEP.orbit(k) <= L2(ax.talk)), arc: n(CAP.arc, k => STEP.arc(k) <= L2(ax.think)),
      crown: n(CAP.crown, k => STEP.crown(k) <= L2(ax.think)), pearl: Math.min(CAP.pearl, (ax.firm | 0) + 1),
      bloom: Math.min(CAP.bloom, (ax.draw | 0) + 1), fossil: n(CAP.fossil, k => STEP.fossil(k) <= (ax.days || 0)),
      echo: n(CAP.echo, k => STEP.echo(k) <= L2(ax.talk)),
    };
  }
  function grownOf(ax) {                  // 已经长出来的(给「长出来了」用)
    const c = (cap, f) => { let k = 0; while (k < cap && f(k)) k++; return k; };
    return { orbit: c(CAP.orbit, k => STEP.orbit(k) <= L2(ax.talk)), arc: c(CAP.arc, k => STEP.arc(k) <= L2(ax.think)),
             crown: c(CAP.crown, k => STEP.crown(k) <= L2(ax.think)), pearl: Math.min(CAP.pearl, ax.firm | 0),
             bloom: Math.min(CAP.bloom, ax.draw | 0), fossil: c(CAP.fossil, k => STEP.fossil(k) <= (ax.days || 0)),
             echo: c(CAP.echo, k => STEP.echo(k) <= L2(ax.talk)) };
  }

  // 云层的密度只在打开窗口时烘一次。横向首尾相接,纵向从冷的云边穿过暖的云脊。
  // 两层薄带共用这张图和字流的三维路径。缩近时雾退开,同一批可拾取的光尘显出笔画。
  const BAKE_VS = `#version 300 es
  out vec2 uv;
  void main() {
    uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  }`;
  const BAKE_FS = `#version 300 es
  precision highp float;
  in vec2 uv; out vec4 ink;
  float hash(vec2 i) {
    vec3 p = fract(i.xyx * vec3(.1031,.1030,.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise(vec2 p, float period) {
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    float x = mod(i.x, period), x1 = mod(i.x+1.0,period);
    return mix(mix(hash(vec2(x,i.y)),hash(vec2(x1,i.y)),f.x),
               mix(hash(vec2(x,i.y+1.0)),hash(vec2(x1,i.y+1.0)),f.x),f.y)*2.0-1.0;
  }
  float fbm(vec2 p, float period) {
    float v=0.0, amp=.55;
    for (int j=0;j<5;j++) { v+=amp*noise(p,period); p=p*2.0+vec2(7.0,13.8); period*=2.0; amp*=.49; }
    return v;
  }
  void main() {
    float x=uv.x, y=2.0*uv.y-1.0, phase=6.2831853*x;
    float eddy=fbm(vec2(11.0*x,2.0*y+15.7),11.0);
    float shear=fbm(vec2(22.0*x+1.4*eddy,3.7*y+5.4),22.0);
    float s=y+.19*eddy+.12*shear+.115*sin(3.0*phase+.7)+.065*sin(8.0*phase+1.8*y);
    float billow=fbm(vec2(26.0*x+1.65*eddy,5.4*s+2.1*shear),26.0);
    float grain=fbm(vec2(82.0*x+2.7*billow,14.0*s+1.1*eddy),82.0);
    float folds=s+.33*billow+.09*grain;
    float w=.60+.16*sin(phase*2.0-.8)+.15*eddy;
    float veil=exp(-2.9*folds*folds/(w*w))*(1.0-smoothstep(.68,1.0,abs(y)));
    float broken=smoothstep(-.54,.59,.52*eddy+.75*billow+.42*grain);
    float ridges=pow(.5+.5*cos(37.0*folds+3.8*grain+5.4*billow),3.0);
    float dust=1.0-.83*exp(-80.0*abs(folds+.13+.06*grain));
    float mass=veil*dust*(.10+.90*broken)*(.50+.75*ridges);
    float hot=exp(-16.0*abs(folds-.09))*broken+max(0.0,grain-.15)*.58;
    float warm=smoothstep(-.28,.44,folds+.31*sin(2.0*phase+.9)+.37*billow);
    ink=vec4(clamp(mass,0.0,1.0),warm,clamp(hot,0.0,1.0),1.0);
  }`;
  // 一小块朝向相机的光尘。头和尾都用 CSS 像素量,相机推近时远处的流星也保持细小。
  const GRAIN_VS = `#version 300 es
  precision highp float;
  uniform vec4 u_ray;       // 头部的画布坐标,单位方向
  uniform vec2 u_canvas, u_size;    // 半径、尾长
  out vec2 grainAt;
  void main() {
    vec2 corner=vec2(gl_VertexID & 1,gl_VertexID >> 1);
    float halo=3.1*u_size.x;
    grainAt=vec2(mix(-u_size.y-halo,halo,corner.x),mix(-halo,halo,corner.y));
    vec2 pos=u_ray.xy+grainAt.x*u_ray.zw+grainAt.y*vec2(-u_ray.w,u_ray.z);
    gl_Position=vec4((2.0*pos/u_canvas-1.0)*vec2(1.0,-1.0),0.0,1.0);
  }`;
  const GRAIN_FS = `#version 300 es
  precision highp float;
  uniform vec2 u_size; uniform vec4 u_light;
  in vec2 grainAt; out vec4 ink;
  void main() {
    vec2 p=grainAt/u_size.x;
    float r=dot(p,p), along=clamp(1.0+grainAt.x/max(.01,u_size.y),0.0,1.0);
    float tail=along*along*exp2(-6.0*p.y*p.y)*smoothstep(0.0,.85,-p.x);
    float core=exp2(-2.8*r);
    vec3 light=u_light.rgb*(.17*exp2(-.57*r)+.68*tail)+mix(u_light.rgb,vec3(1.0),.26)*core;
    ink=vec4(light*u_light.a,0.0);
  }`;
  const CLOUD_VS = `#version 300 es
  precision highp float;
  ${MATERIAL}
  uniform highp sampler2D u_path; uniform mat4 u_vp; uniform vec3 u_shape; uniform vec2 u_core;
  uniform vec4 u_impact; uniform vec2 u_span;
  uniform float u_journey, u_flow;
  out vec2 uv, patchAt; out float rear;
  void main() {
    patchAt=vec2(0.0);
    // Stars live on the ribbon in world space, so they follow the camera.
    if (u_core.x < 0.0) {
      float side=float(gl_InstanceID), phase=6.2831853*u_flow;
      float arch=u_journey<7.5 ? .067+phase*2.2 : .100+.020*sin(phase*39.0+.36);
      float walk=u_journey<7.5 ? arch : .5*side+(1.-2.*side)*arch;
      if(u_journey>8.5) walk=.5*side+(side-.5)*.28+.021*sin(phase*27.);
      float ix=fract(walk)*${SAMPLES.toFixed(1)};
      int i=int(ix), j=(i+1)%${SAMPLES};
      vec2 p=mix(texelFetch(u_path,ivec2(i,0),0).xy,texelFetch(u_path,ivec2(j,0),0).xy,fract(ix));
      vec4 a=texelFetch(u_path,ivec2(i,1),0), b=texelFetch(u_path,ivec2(j,1),0);
      float th=mix(a.y,b.y+(j==0?6.2831853:0.),fract(ix));
      float z=(78.*sin(2.*th)+15.*sin(th))*u_shape.y;
      gl_Position=u_vp*vec4(p,z,1.);
      uv=vec2(gl_VertexID & 1,gl_VertexID >> 1); rear=side;
      gl_Position.xy+=(uv*2.-1.)*abs(u_core)*gl_Position.w;
      return;
    }
    if (u_core.x > 0.0) {
      uv=vec2(gl_VertexID & 1, gl_VertexID >> 1); rear=0.0;
      gl_Position=u_vp*vec4(0.0,0.0,0.0,1.0);
      gl_Position.xy+=(uv*2.0-1.0)*u_core.xy*gl_Position.w;
      return;
    }
    float u=float(gl_VertexID / 2)/256.0;
    rear=1.0-float(gl_InstanceID / 8); // -1 is a broad, translucent dust layer behind the surface.
    float v=(float(gl_InstanceID % 8)+float(gl_VertexID & 1))/8.0;
    if (u_impact.w>0.0) {
      patchAt=vec2(float(gl_VertexID / 2)/4.0-1.0,(float(gl_InstanceID)+float(gl_VertexID & 1))*.5-1.0);
      u=u_impact.x+patchAt.x*u_span.x; rear=0.0;
      float width=u_role==SCRIBE ? 3.10*.86 : u_role==TIDE ? 3.10*1.08 : 3.10;
      v=.5+.5*(u_impact.y+patchAt.y*u_span.y)/width;
    }
    float ix=fract(u)*${SAMPLES.toFixed(1)}; int i=int(ix);
    vec4 p=texelFetch(u_path,ivec2(i,0),0), q=texelFetch(u_path,ivec2(i,1),0);
    if (u_impact.w>0.0) {
      int j=(i+1)%${SAMPLES};
      vec4 next=texelFetch(u_path,ivec2(j,1),0);
      if (j==0) next.y+=6.2831853;
      p=mix(p,texelFetch(u_path,ivec2(j,0),0),fract(ix)); q=mix(q,next,fract(ix));
    }
    float th=q.y, k=q.x/${WMAX.toFixed(1)}, t=u_shape.z;
    float s=(v*2.0-1.0)*mix(3.10,4.15,rear)+rear*.44*sin(3.0*th+.4);
    if (u_role==SCRIBE) s=s*mix(.86,.63,rear)+rear*(.42+1.15*sin(3.0*th+.72));
    else if (u_role==TIDE) s=s*mix(1.08,.88,rear)+rear*(1.65*sin(2.0*th+.88)+.46*cos(5.0*th));
    if (rear<-.5) {
      float swell=u_journey<6.5 ? 4.1 : u_journey<7.5 ? 5.55 : u_journey<8.5 ? 4.60 : 6.3;
      float drift=sin(5.*th+21.*u_flow)+.43*sin(13.*th-51.*u_flow);
      s=(2.*v-1.)*swell*(.92+.11*sin(6.*th))+.48*drift;
      // Keep the inside of a tight bend below its radius of curvature.
      float inside=max(0.,-sign(dot(p.xy,p.zw))*s);
      patchAt.x=inside;
      s/=1.+.20*inside;
    }
    float w=q.x*u_shape.x, sw=s*(1.0+.07*sin(2.0*th));
    vec2 xy=p.xy+p.zw*sw*w;
    float z=(78.0*sin(2.0*th)+15.0*sin(th)+6.0*k*sin(3.0*th-t*.5+sw*3.5)
            -rear*(15.0+10.0*k)+7.0*(1.0-s*s)*k)*u_shape.y + sw*3.2*w*sin(th+.7);
    if (rear<-.5) z=(78.*sin(2.*th)+15.*sin(th)-29.+4.*s*cos(th))*u_shape.y;
    gl_Position=u_vp*vec4(xy,z,1.0);
    uv=vec2(u+max(0.,rear)*.367,v);
  }`;
  const CLOUD_FS = `#version 300 es
  precision highp float;
  ${MATERIAL}
  ${READING_FIELD}
  uniform float u_macro, u_journey;
  uniform sampler2D u_cloud; uniform vec2 u_core; uniform float u_flow, u_strength;
  uniform vec4 u_lens, u_impact;
  in vec2 uv, patchAt; in float rear; out vec4 ink;
  // Two disjoint palettes, shared by the wisps, the body and the central bloom.
  // VII stays in the cool aurora. IX goes from deep solar dust to pale gold.
  vec3 aurora(float l) {
    if (u_role==SCRIBE) return mix(vec3(.32,.025,.53),vec3(1.,.18,.70),l);
    if (u_role==TIDE) return mix(vec3(.16,.055,.62),vec3(.08,.93,.72),l);
    return mix(vec3(.095,.025,.63),vec3(.66,.31,1.),l);
  }
  vec3 solar(float l) {
    if (u_role==SCRIBE) return mix(vec3(.80,.055,.018),vec3(1.,.68,.22),l);
    if (u_role==TIDE) return mix(vec3(.38,.29,.035),vec3(.96,.94,.31),l);
    return mix(vec3(.85,.23,.016),vec3(1.,.83,.29),l);
  }
  void main() {
    if (u_core.x<0.) {
      vec2 p=uv*2.-1.;
      float d=length(p), glow=1.-smoothstep(.62,1.,d);
      float pulse=.88+.12*cos(178.*u_flow+3.14159*rear);
      vec3 hue=u_journey<7.5 ? mix(u_dye[3],vec3(.32,.91,1.),.64)
                : u_journey<8.5 ? mix(vec3(.17,.94,1.),vec3(1.,.40,.67),rear)
                : solar(.40+.52*rear);
      // A warm photosphere and two scales of diffuse bloom, no diffraction spikes.
      vec3 light=hue*(.13*exp(-5.*d*d)+.69*exp(-56.*d*d))+vec3(1.,.99,.94)*1.85*exp(-420.*d*d);
      ink=vec4(light*pulse*glow*u_strength*(1.-u_macro)*(1.-readingShade(gl_FragCoord.xy)),0.);
      return;
    }
    if (u_core.x > 0.0) {
      vec2 p=uv*2.0-1.0;
      if(u_journey>5.5) {
        float r2=dot(p,p);
        vec3 heart=u_journey>8.5 ? solar(.95) : u_journey>6.5 && u_journey<7.5 ?
                   aurora(.90) : mix(u_dye[3],vec3(1.,.80,.46),.08);
        float energy=u_journey>8.5?1.35:u_journey>7.5?.53:.85;
        ink=vec4(energy*(.10*heart*exp(-6.*r2)+.52*heart*exp(-107.*r2)+
                        u_dye[4]*exp(-3400.*r2))*u_strength*(1.-u_macro)*(1.-readingShade(gl_FragCoord.xy)),0.);
        return;
      }
      float r=length(p);
      vec3 light=u_dye[1]*.24*exp(-8.5*r);
      if (u_role==SCRIBE) {
        float h=dot(p,vec2(.38,.925)), s=dot(p,vec2(.925,-.38));
        float stem=exp(-abs(s-.13*h*h)/(.008+.014*abs(h)));
        float feather=.14*sin(4.8*max(0.0,h));
        float vane=exp(-abs(s-.13*h*h-feather)/.015)*smoothstep(.02,.14,h)*(1.0-smoothstep(.47,.66,h));
        light+=u_dye[2]*(stem+vane)*exp(-abs(h)*3.8)*.83;
      } else if (u_role==PRISM) {
        vec2 q=abs(mat2(.966,-.259,.259,.966)*p);
        float spike=exp(-q.x/.007-q.y*5.8)+.72*exp(-q.y/.006-q.x*8.0);
        float facet=abs(q.x+.52*q.y-.115);
        light+=u_dye[3]*spike*.82+u_dye[2]*exp(-facet/.009)*.60;
      } else {
        vec2 q=mat2(.966,-.259,.259,.966)*p;
        float water=length(vec2(q.x,q.y*2.3));
        float rim=exp(-abs(water-.23)/.015)+.62*exp(-abs(water-.41)/.013);
        light+=u_dye[2]*rim*.66*(.56+.44*smoothstep(-.18,.18,q.x));
      }
      light+=u_dye[4]*exp(-66.0*r);
      light*=1.0-smoothstep(.83,1.0,r);
      ink=vec4(light*u_strength,0.0); return;
    }
    float x=uv.x-u_flow, y=mix(uv.y,1.0-uv.y,max(0.,rear)), turn=6.2831853*x;
    if (rear<-.5) {
      // The same seamless turbulence as the ink. Warp it before sampling,
      // allowing loose luminous veils to diffuse away from the dense ridges.
      float z=2.*y-1., t=u_flow*135.;
      vec3 n=texture(u_cloud,vec2(x*2.+.032*sin(t+8.*turn),.5+.31*z)).rgb;
      float spread=.24*sin(3.*turn-.36*t)+.14*cos(7.*turn+z*4.+.4*t);
      float lift=.12*(n.g-.5)+.024*sin(17.*turn+t+8.*n.r);
      float v=.5+.46*z+lift+.29*spread;
      vec3 m=texture(u_cloud,vec2(x+.047*n.g+.012*cos(5.*turn-t),clamp(v,0.,1.))).rgb;
      float w=(1.-smoothstep(.55,.99,abs(z)))*(1.-smoothstep(1.15,3.70,patchAt.x));
      float cloud=.53*sqrt(max(0.,m.r))+.17*m.b+.12*n.r;
      float crown=pow(max(0.,.5+.5*sin(7.*turn+.85*sin(11.*turn)+.36*t)),2.);
      vec3 tint; float gain;
      if (u_journey<6.5) {
        tint=mix(u_dye[1],vec3(.12,.80,1.),.67); gain=.38+.15*cos(turn*3.+t);
      } else if (u_journey<7.5) {
        tint=aurora(smoothstep(.27,.84,n.g+.21*crown));
        gain=.36+.88*crown;
      } else if (u_journey<8.5) {
        tint=mix(vec3(.1,.78,.91),vec3(1.,.20,.46),smoothstep(-.12,.12,-cos(6.2831853*uv.x)));
        gain=.55+.16*sin(4.*turn+t);
      } else {
        tint=solar(smoothstep(.17,.81,n.g+.18*z+.16*m.b));
        // Broad, slowly breathing penumbra instead of repeating VII's seven folds.
        gain=.63+.18*cos(2.*turn-.28*t)+.14*m.g;
      }
      float accent=(u_journey>8.5 || (u_journey>6.5 && u_journey<7.5)) ? .025 : .14;
      ink=vec4(mix(tint,u_dye[2],accent)*gain*w*cloud*u_strength*(1.-u_macro)*(1.-readingShade(gl_FragCoord.xy)),0.);
      return;
    }
    vec3 gas=texture(u_cloud,vec2(x,y),u_macro*1.4).rgb;
    if (u_impact.w>0.0) {
      float t=u_impact.z, r=length(patchAt), crest=(r-(.09+.78*t)) / (.09+.05*t);
      float wake=exp2(-1.6*crest*crest)*(.48+.52*gas.g)+.30*exp2(-28.0*r*r-8.0*t);
      float light=wake*u_impact.w*(1.0-t)*(1.0-t)*(.30+gas.r)*(1.0-readingShade(gl_FragCoord.xy));
      ink=vec4(mix(u_dye[1],u_dye[3],.45)*light,0.0); return;
    }
    vec3 light; float grain, contour;
    if (u_role==SCRIBE) {
      float fibre=.5+.5*cos(89.0*y+3.1*sin(3.0*turn)+1.1*sin(13.0*turn)+5.0*gas.r);
      float gilt=pow(fibre,7.0)*smoothstep(.35,.78,gas.g);
      light=mix(u_dye[0],u_dye[1],.48+.52*gas.g);
      light=mix(light,u_dye[2],gilt*.83+gas.b*.14);
      grain=.69+.44*fibre+.65*gilt;
      float stroke=y-(.52+.17*sin(3.0*turn+.8)+.025*sin(11.0*turn));
      contour=.55*exp(-abs(stroke)/.007)*smoothstep(.22,.80,gas.g+.25*gas.r);
    } else if (u_role==PRISM) {
      float bevel=abs(fract(y*5.0+abs(fract(x*8.0)-.5)*.84+gas.r*.30)-.5);
      float edge=1.0-smoothstep(.026,.095,bevel);
      float rose=smoothstep(.48,.88,gas.g)*(.45+.50*edge)*(1.0-.70*rear);
      light=mix(u_dye[0],u_dye[1],.54+.44*gas.b);
      light=mix(light,u_dye[2],rose);
      grain=.88+.22*edge+.32*gas.b;
      float plane=y-(.50+.27*abs(fract(x*4.0+.27)-.5)+.06*cos(3.0*turn));
      contour=(exp(-abs(plane)/.007)+.38*exp(-abs(plane+.042)/.005))*smoothstep(.32,.72,gas.g)*.48;
    } else {
      float a=sin(48.0*y+2.2*sin(5.0*turn+u_flow*55.0)+4.0*gas.r);
      float b=sin(33.0*y-1.6*sin(8.0*turn-u_flow*34.0)-2.0*gas.g);
      float caustic=pow(max(0.0,1.0-.68*abs(a+b)),4.0);
      light=mix(u_dye[0],u_dye[1],.12+.74*gas.g);
      light=mix(light,u_dye[2],caustic*(.33+.52*gas.g));
      grain=.66+.28*(a*.5+.5)+.87*caustic;
      float crest=y-(.43+.17*sin(4.0*turn+u_flow*28.0)+.05*sin(11.0*turn));
      contour=.64*exp(-abs(crest)/.012)*(.36+.64*caustic);
    }
    light=mix(light,u_dye[3],smoothstep(.12,.72,gas.b)*.72);
    float local=(1.0-.89*readingShade(gl_FragCoord.xy))*(1.0-.38*u_lens.z*(1.0-smoothstep(0.0,u_lens.w,distance(gl_FragCoord.xy,u_lens.xy))));
    // The stage changes the form of the gas ribbon in path coordinates.
    // At reading distance bring back the character's original ink and contrast.
    float level=u_journey, fade=(1.0-u_macro)*(1.0-rear*.86);
    float z=y-.5, a=abs(z), strength=1.0, weave=0.0;
    vec3 dye=u_dye[3];
    if (level<1.5) {
      strength=.10+.68*exp(-116.*z*z);
    } else if (level<2.5) {
      dye=vec3(.24,.64,1.);
      strength=.52+.60*smoothstep(.02,.12,a);
      weave=1.15*exp(-580.*pow(abs(a-.19),2.));
    } else if (level<3.5) {
      dye=vec3(.48,.96,.83);
      weave=.62*exp(-420.*pow(abs(z-.16*sin(turn*4.)),2.));
    } else if (level<4.5) {
      dye=vec3(1.,.55,.30);
      weave=.67*exp(-330.*pow(abs(a-.22),2.));
    } else if (level<5.5) {
      dye=vec3(1.,.26,.57);
      weave=.65*exp(-520.*pow(abs(a-.20*abs(sin(turn*5.))),2.));
    } else {
      float phase=u_flow*142., u=6.2831853*uv.x;
      float ripple=sin(turn*7.+3.5*gas.r+1.6*gas.g-phase)+.5*cos(13.*turn+phase);
      float gauze=smoothstep(.08,.93,gas.g+.20*ripple);
      float lit=smoothstep(.18,.84,.52*gas.b+.72*gas.g+.14*ripple);
      if (level<6.5) {
        float wake=pow(.5+.5*cos(u-phase*.61-.42*gas.g),12.);
        dye=mix(vec3(.08,.32,.84),vec3(.32,1.,.91),gauze);
        weave=.45*lit+.87*wake;
      } else if (level<7.5) {
        float ember=smoothstep(.41,.85,lit*.55+gas.b*.80+.22*sin(turn*7.-phase*.3));
        dye=aurora(.27+.64*ember+.09*gauze);
        weave=.56*ember+.29*gauze;
      } else if (level<8.5) {
        float lobe=smoothstep(-.14,.14,-cos(u));
        dye=mix(vec3(.08,.95,.90),vec3(1.,.30,.57),lobe);
        weave=.4*lit+.36*pow(.5+.5*cos(2.*u-phase*.61),6.);
      } else {
        dye=solar(smoothstep(.12,.78,gas.g+.23*lit+.12*ripple));
        dye=mix(dye,vec3(1.,.96,.78),smoothstep(.80,1.27,lit+gas.b*.61)*.79);
        weave=.14+.42*lit+.15*sqrt(gas.r);
      }
      if (level>8.5 || (level>6.5 && level<7.5)) {
        // Only the brightest filaments pick up the companion's original ink.
        light=mix(light,dye*(.28+.67*gas.g),.74*fade);
        dye=mix(dye,u_dye[3],.04*lit);
      } else dye=mix(dye,u_dye[3],.12);
      contour*=.18;
    }
    light=mix(light,dye*(.32+gas.g*.76),fade*(level>=5.5?.72:level>=2.5?.44:level>=1.5?.60:.12));
    float density=gas.r*grain*mix(1.0,.53,rear)*u_strength*local*mix(1.,strength,fade);
    light+=dye*weave*(.34+gas.g)*fade*.7;
    ink=vec4(light*density+u_dye[2]*contour*smoothstep(.03,.26,gas.r)*u_strength*local*mix(1.0,.41,rear),density*.58);
  }`;

  const VS = `#version 300 es
  precision highp float; precision highp int; precision highp usampler2D;
  ${MATERIAL}
  ${READING_FIELD}
  layout(location=0) in vec2 a_corner;
  layout(location=1) in vec4 a_path;
  layout(location=2) in vec4 a_look;   // 速度, 字号, 不透明度, 第几层
  layout(location=3) in vec3 a_color;
  layout(location=4) in vec4 a_text;   // 这一期的字从第几个起, 共几个(0 = 固定的字;-1 = 这一股还没有字), 序号, 每流完一趟序号跳多少
  layout(location=5) in vec2 a_bit;    // 0101 的字模号, 哪一期(-1 = 不属于哪一期)
  layout(location=6) in vec3 a_more;   // 长到多少才出现, 看哪一样(-1 = 一直在), 0 对数 / 1 原样
  layout(location=7) in vec3 a_kind;   // 哪一种, 是谁的(条目号 + 1), 随机数
  uniform highp sampler2D u_path; uniform usampler2D u_text;
  uniform mat4 u_vp; uniform vec2 u_view; uniform float u_journey;
  uniform float u_time, u_now, u_focal, u_intro, u_bits, u_dist, u_cols, u_tier, u_wide, u_deep, u_star, u_dim, u_coarse, u_wave, u_focus, u_entryDim;
  uniform vec2 u_detail;
  uniform float u_ax[8];
  uniform int u_entry;
  uniform vec3 u_fx; uniform vec2 u_fxSite;
  uniform vec4 u_spl[8];
  uniform vec3 u_splC[8];
  uniform vec4 u_lens;      // 鼠标 x, y(设备像素,y 朝上), 强度, 半径
  uniform vec4 u_pull;      // 条目号 + 1, u, 强度, 挑起来的那一段有多长(u)
  uniform vec4 u_lane;      // 放大镜对着的那一股:种类, 认它的两个数, 有没有
  uniform vec4 u_zoomLane;  // 推近时盯着的那股字,抬起鼠标后也能继续读
  uniform vec4 u_pullAt;    // 挑起来往哪边(设备像素里的单位向量,y 朝上), 从哪儿挑(设备像素)
  uniform vec3 u_gold, u_hot;
  out vec2 v_uv, v_corner; out vec3 v_color; out float v_alpha, v_letter, v_mark; flat out int v_id, v_pickableLane;
  const int S = ${SAMPLES};
  vec4 pathAt(int row, float u) {
    float x = fract(u) * float(S); int i = int(x); float f = x - float(i);
    vec4 a = texelFetch(u_path, ivec2(i, row), 0), b = texelFetch(u_path, ivec2((i + 1) % S, row), 0);
    if (i == S - 1) b.y += 6.2831853 * float(row);
    return mix(a, b, f);
  }
  vec3 place(float u, float s, float layer, float drift, float wide) {
    vec4 p = pathAt(0, u); vec4 q = pathAt(1, u);
    float w = q.x * wide, th = q.y, k = q.x / ${WMAX.toFixed(1)};
    float sw = s * (1.0 + 0.07 * sin(2.0 * th + layer * 1.7)) + drift;
    vec2 xy = p.xy + p.zw * sw * w;
    float z = (78.0 * sin(2.0 * th) + 15.0*sin(th) + layer * 15.0 * k * (0.65 + 0.35 * cos(2.0 * th))
            + 7.0 * k * sin(3.0 * th - u_time * 0.5 + sw * 3.5 + layer * 0.9)) * u_deep + sw * 3.2 * w * sin(th + 0.7);
    return vec3(xy, z);
  }
  vec3 bez(vec3 a, vec3 b, vec3 c, float t) { return mix(mix(a, b, t), mix(b, c, t), t); }
  float L2(float x) { return log2(1.0 + max(x, 0.0)); }
  float bornOf(vec3 m) {
    if (m.y < -0.5) return 1.0;
    int i = int(m.y + 0.5); float v = u_ax[i];
    if (m.z < 0.5) return smoothstep(m.x - 0.35, m.x, L2(v));
    return smoothstep(m.x - 0.9, m.x, v);
  }
  // 落进河里的一道波:从落点往两边走,落点那里河鼓起来一点
  float splash(float u, float across, out vec3 col, out float swell) {
    float b = 0.0; swell = 0.0; col = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      vec4 s = u_spl[i];
      if (s.z <= 0.0) continue;
      float dt = u_now - s.y;
      if (dt < 0.0 || dt > 4.5) continue;
      float du = fract(u - s.x + 0.5) - 0.5;
      if (s.w<10.0) {
        if (dt>.95) continue;
        vec2 offset=vec2(du/.006,(across-s.w)/.45)*max(1.0,u_detail.x);
        float k=s.z*.45*exp2(-4.0*dot(offset,offset)-6.0*dt);
        b+=k; col+=u_splC[i]*k; continue;
      }
      float ring = exp(-((abs(du) - 0.12 * dt) * (abs(du) - 0.12 * dt)) / 0.0010) * exp(-dt / 1.5);
      float org = exp(-du * du / 0.0006) * exp(-dt / 0.8);
      float k = s.z * (ring + 1.4 * org);
      b += k; swell += s.z * org; col += u_splC[i] * k;
    }
    if (b > 1e-4) col /= b;
    return b;
  }
  void main() {
    int kind = int(a_kind.x + 0.5);
    float seed = a_kind.z, born = bornOf(a_more);
    if (born < .002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float run = a_path.x + a_look.x * u_time, f = fract(run);
    float edge = 1.0, pulse = 1.0, big = 1.0, lift = 1.0, tint = 0.0, gold = 0.0, drift = 0.0, amul = 1.0;
    float glyph = a_text.x; int owner = int(a_kind.y + 0.5);
    if (a_text.y > 0.5) {
      int at = int(a_text.x + mod(a_text.z + a_text.w * floor(run), a_text.y));
      uvec4 cell = texelFetch(u_text, ivec2(at % ${TEXT_W}, at / ${TEXT_W}), 0);
      glyph = float(cell.r); owner = int(cell.g & 0x7FFFu); gold = (cell.g & 0x8000u) != 0u ? 1.0 : 0.0;
    }
    float hot = (owner > 0 && owner == u_entry) ? 1.0 : 0.0;
    float order = fract(a_path.x * 7.31 + a_look.y * 3.7 + a_path.y * 11.3 + seed * 5.1);
    float mine = (owner > 0 && owner == int(u_fx.x + 0.5)) ? 1.0 : 0.0, t = clamp(u_fx.y, 0.0, 1.0), env = sin(3.14159 * t);
    int fk = int(u_fx.z + 0.5); bool forceBit = false;
    if (mine>.5 && u_fxSite.x>=0.0) {
      if (kind==0 || kind==2 || kind==4 || kind==5) {
        float along=a_path.w>0.0 ? a_path.z+f*a_path.w : f;
        vec2 delta=vec2((fract(along-u_fxSite.x+.5)-.5)/.006,(a_path.y-u_fxSite.y)/.45)*max(1.0,u_detail.x);
        float glow=env*exp2(-4.0*dot(delta,delta));
        lift+=.22*glow; tint=.13*glow;
        if (fk==2) gold=max(gold,.36*glow);
      }
    } else if (mine > 0.5) {
      if (fk == 1) { big = 1.0 + .56 * env; lift = 1.0 + 1.65 * env; tint = .8 * env; }
      else if (fk == 2) { big = 1.0 + 1.2 * env; lift = 1.0 + 4.0 * env; gold = max(gold, smoothstep(0.0, 0.25, t)); }
      else if (fk == 3) { float o2 = fract(order * 13.7 + a_path.y * 3.1); forceBit = o2 < t * 1.6; lift = (1.0 + 2.0 * smoothstep(0.0, 0.2, t)) * (1.0 - smoothstep(0.45, 1.0, t)); drift = (o2 - 0.5) * 1.6 * t * t; }
      else if (fk == 4) { big = 1.0 + 0.9 * env; lift = 1.0 + 6.0 * smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.5, 1.0, t)); tint = env; }
      else if (fk == 5) { big = 1.0 + 0.55 * env; lift = 1.0 + 2.6 * env; tint = 0.55 * env; }
    }
    vec3 P, P2, sc = vec3(0.0); float u = -1.0, sb = 0.0, sw = 0.0;
    if (kind == 0 || kind == 2 || kind == 4 || kind == 5) {          // 在河上流的:流道、光尘、外环、珠子
      u = a_path.w > 0.0 ? a_path.z + f * a_path.w : f;
      if (a_path.w > 0.0) edge = smoothstep(0.0, 0.03, f) * (1.0 - smoothstep(0.97, 1.0, f));
      sb = splash(u, a_path.y, sc, sw);
      float wide = kind == 4 ? max(u_wide, 0.85) : u_wide;
      float s = a_path.y * (1.0 + 0.45 * sw);
      if (kind != 5) s += (seed-.5)*(.22+.075*abs(s))*(1.0-smoothstep(1.1,3.6,u_detail.x));
      P = place(u, s, a_look.w, drift, wide); P2 = place(u + 0.002, s, a_look.w, drift, wide);
      if (kind == 0 || kind == 4) {
        float wave = sin(6.2832 * (u * 7.0 - u_time * 0.1 * (1.0 + abs(a_look.w) * 0.4)) + a_look.w * 2.0 + a_path.y * 1.4);
        pulse = 0.5 + 0.5 * smoothstep(-0.2, 0.9, wave);
      } else if (kind == 5) pulse = 0.85 + 0.35 * sin(u_now * 1.7 + seed * 40.0);
      else pulse = 0.8 + 0.25 * sin(u_now * (0.6 + seed) + seed * 50.0);
      if (u_wave >= 0.0) { float d = fract(u - u_wave + 0.5) - 0.5; float wv = exp(-d * d / 0.0030); pulse += 3.6 * wv; big *= 1.0 + 0.5 * wv; }
      float ripple = 1.0-exp(-sb);
      pulse += 1.2*ripple; big *= 1.0 + .28*ripple;
    } else if (kind == 1) {                                         // 星的光芒
      float r0 = mix(a_path.z, a_path.w * u_star, f), a = a_path.y;
      vec3 dir = vec3(cos(a), sin(a), sin(a * 5.0 + 1.3) * 0.9 * u_deep);
      P = dir * r0; P2 = dir * (r0 + 1.0);
      edge = smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.35, 1.0, f));
      pulse = 0.8 + 0.35 * sin(u_now * (1.1 + seed) + seed * 20.0);
    } else if (kind == 3) {                                         // 跨过两个圈的弧:她想过的话在上面走,隔一会儿亮一次
      vec3 Pa = place(a_path.y, 0.0, 0.0, 0.0, u_wide), Pb = place(a_path.z, 0.0, 0.0, 0.0, u_wide);
      vec2 dd = Pb.xy - Pa.xy; vec2 nn = normalize(vec2(-dd.y, dd.x) + 1e-6);
      vec3 C = (Pa + Pb) * 0.5 + vec3(nn * a_path.w, (seed - 0.5) * 170.0 * u_deep);
      P = bez(Pa, C, Pb, f); P2 = bez(Pa, C, Pb, min(f + 0.01, 1.0));
      if (f > 0.985) P2 = P + (P - bez(Pa, C, Pb, f - 0.01));
      edge = smoothstep(0.0, 0.07, f) * (1.0 - smoothstep(0.93, 1.0, f));
      float fire = fract(u_now * 0.11 + seed);
      pulse = 0.62 + 1.9 * exp(-((f - fire) * (f - fire)) / 0.003);
    } else if (kind == 6) {                                         // 星外面一圈圈的光环
      float R = a_path.w * (1.0 + 0.04 * sin(u_now * 0.6 + a_path.y)), ang = f * 6.2831853, tl = a_path.z, zk = 0.4 + 1.6 * u_deep;
      P = vec3(R * cos(ang), R * sin(ang) * cos(tl), R * sin(ang) * sin(tl) * zk);
      float a2 = ang + 0.02; P2 = vec3(R * cos(a2), R * sin(a2) * cos(tl), R * sin(a2) * sin(tl) * zk);
      pulse = 0.7 + 0.3 * sin(ang * 3.0 - u_now * 0.8 + a_path.y);
    } else if (kind == 7) {                                         // 年轮:整个 ∞ 放大的轮廓,静止
      vec4 p = pathAt(0, a_path.x);
      P = vec3(p.xy * a_path.z + p.zw * a_path.w, -40.0 - 6.0 * a_path.y);
      P2 = vec3(pathAt(0, a_path.x + 0.002).xy * a_path.z, P.z);
      pulse = 0.85 + 0.15 * sin(u_now * 0.3 + a_path.x * 40.0);
    } else if (kind == 9) {                                         // 回声:说过的话上万句以后,整个 ∞ 长出一道倾斜的影子,慢慢转
      float ax = a_path.y, ay = a_path.z + u_now * 0.016 * (seed < 0.5 ? -1.0 : 1.0), ca = cos(ax), sa = sin(ax), cb = cos(ay), sb2 = sin(ay);
      vec2 e1 = pathAt(0, f).xy * a_path.w, e2 = pathAt(0, f + 0.002).xy * a_path.w;
      vec3 q1 = vec3(e1.x, e1.y * ca, e1.y * sa), q2 = vec3(e2.x, e2.y * ca, e2.y * sa);
      P = vec3(q1.x * cb + q1.z * sb2, q1.y, -q1.x * sb2 + q1.z * cb) * vec3(1.0, 1.0, u_deep * 0.8 + 0.2);
      P2 = vec3(q2.x * cb + q2.z * sb2, q2.y, -q2.x * sb2 + q2.z * cb) * vec3(1.0, 1.0, u_deep * 0.8 + 0.2);
      pulse = 0.7 + 0.3 * sin(f * 37.0 - u_now * 1.1 + seed * 9.0);
    } else {                                                        // 8 花:她画的一张
      vec3 Cc = vec3(pathAt(0, a_path.x).xy * a_path.y, -18.0 + seed * 12.0);
      float ang = u_now * a_look.x + seed * 6.2831853;
      vec2 off = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * a_path.zw;
      P = Cc + vec3(off, 0.0); P2 = P + vec3(1.0, 0.0, 0.0);
      pulse = 0.8 + 0.2 * sin(u_now * 0.9 + seed * 30.0 + length(a_path.zw));
    }
    vec4 c = u_vp * vec4(P, 1.0), c2 = u_vp * vec4(P2, 1.0);
    vec2 d = (c2.xy / c2.w - c.xy / c.w) * u_view;
    float len = length(d); d = len > 1e-5 ? d / len : vec2(1.0, 0.0);
    if (d.x < 0.0) d = -d;
    if (kind == 8 || kind == 7) d = vec2(1.0, 0.0);
    float px = a_look.y * u_focal / c.w * big;
    if (kind == 0) { px *= 1.0 + 1.25 * u_coarse; amul *= mix(1.0, mod(floor(a_text.z), 2.0) < 0.5 ? 1.35 : 0.0, u_coarse); }
    vec2 sp = (c.xy / c.w * 0.5 + 0.5) * u_view;
    float lensK = 0.0, pullK = 0.0, lensIn = 0.0, keep = 1.0, same = 0.0;
    vec2 key = kind == 3 ? a_path.yz : kind == 6 ? a_path.yw : vec2(a_path.y, a_look.w);
    if (u_lane.w > 0.5 && kind == int(u_lane.x + 0.5)) {
      same = (abs(key.x - u_lane.y) < 1e-3 && abs(key.y - u_lane.z) < 1e-3) ? 1.0 : 0.0;
    }
    bool zoomStrand = u_zoomLane.w > .5 && kind == int(u_zoomLane.x+.5) && all(lessThan(abs(key-u_zoomLane.yz),vec2(.001)));
    if (u_lens.z > 0.001) {                                         // 光标附近轻轻拨开一股字,保留云气
      vec2 dl = sp - u_lens.xy; float r = length(dl), R = u_lens.w;
      if (r < R) {
        float tt = r / R, m = u_lens.z, ff = tt+.46*tt*(1.0-tt)*(1.0-tt);
        sp = u_lens.xy + (r > 0.01 ? dl / r : vec2(0.0)) * mix(r, ff * R, m);
        lensIn = m * (1.0 - smoothstep(0.78, 1.0, tt)); lensK = m * (1.0 - tt);
        if (same > 0.5) px *= 1.0+.68*(1.0-tt)*(1.0-tt)*m;
        else if (u_lane.w > 0.5) { px *= 1.0+.12*lensK; keep=1.0-.48*lensIn; }
        else { px *= 1.0+.24*lensK; keep=1.0-.18*lensIn; }
      }
    }
    if (u_pull.z > 0.001) {                                         // 挑出来:那一句由叠在上面的一层写成一道弧;河里那几个字淡下去,四周暗一点
      vec2 rel = sp - u_pullAt.zw; float near = exp(-dot(rel, rel) / (u_lens.w * u_lens.w * 2.2));
      if (owner > 0 && owner == int(u_pull.x + 0.5) && u >= 0.0) {
        float du = abs(fract(u - u_pull.y + 0.5) - 0.5);
        pullK = (1.0 - smoothstep(u_pull.w * 0.55, u_pull.w * 1.1, du)) * u_pull.z;
        sp += u_pullAt.xy * u_lens.w * 0.14 * pullK; keep *= 1.0 - 0.85 * pullK;
      } else keep *= 1.0 - 0.62 * u_pull.z * near;
    }
    float closeup = smoothstep(1.6,4.6,u_detail.x);
    float emphasis = max(zoomStrand ? 1.0 : 0.0, max(same*lensIn,hot*(1.0-u_readMix)));
    if (kind==0 || kind==4) {
      if (u_role==PRISM) d=normalize(mix(d,vec2(1.0,0.0),.68*emphasis*closeup));
      if (u_role==TIDE) sp+=vec2(-d.y,d.x)*sin(6.2831853*(4.0*u+a_path.y))*(2.6*closeup*u_detail.y);
    }
    c.xy = (sp / u_view * 2.0 - 1.0) * c.w;
    vec2 n = vec2(-d.y, d.x);
    float depthInk = kind == 0 && a_look.y > 3.4 ? .68 : kind == 0 && a_look.y >= 2.3 ? .43 : .26;
    if (u_zoomLane.w > .5) depthInk *= .58;
    if (kind == 5 || kind == 8) depthInk = .68;
    amul *= mix(1.0,mix(depthInk,1.12,emphasis),closeup);
    px *= mix(1.0,mix(.76,1.03,emphasis),closeup);
    px = min(px,mix(32.0,41.0,emphasis)*u_detail.y);
    float quiet=readingShade(sp);
    float resolution=mix(.70+seed*.30,1.22,emphasis);
    v_letter = smoothstep(2.8,10.5,px/u_detail.y*resolution)*smoothstep(1.22,3.65,u_detail.x*resolution);
    v_letter = max(v_letter,same*lensK);
    // 后面那几股先看见光粒,再能辨字。给读到的这一句留下景深和空隙。
    float defocus=(1.0-emphasis)*closeup*max(quiet,smoothstep(.20,.80,abs(a_look.w)*.24+seed*.34));
    v_letter*=1.0-.84*defocus;
    if ((kind == 5 && owner == 0) || kind == 7 || kind == 8) v_letter = 1.0;
    float spread=mix(.78+1.1*seed,1.0,v_letter)+.34*defocus;
    vec2 offc = (d * a_corner.x + n * a_corner.y) * px * spread * 0.5;
    gl_Position = c; gl_Position.xy += offc * 2.0 / u_view * c.w;
    bool asBit = forceBit || a_text.y < -0.5 || (order < max(u_intro, u_bits)*(1.0-v_letter) && lensK < 0.12 && pullK < 0.2);
    if (kind == 5 || kind == 7 || kind == 8) asBit = false;
    float cellId = asBit ? a_bit.x : glyph;
    vec2 cell2 = vec2(mod(cellId, u_cols), floor(cellId / u_cols));
    v_uv = (cell2 + (a_corner * vec2(0.5, -0.5) + 0.5)) / u_cols;
    float depth = clamp((u_dist - c.w) / 150.0, -1.0, 1.0);
    float shown = (u_tier < -0.5 || abs(a_bit.y - u_tier) < 0.5) ? 1.0 : 0.12;
    if (u_entry > 0) shown *= mix(hot > 0.5 ? 1.6 : u_entryDim,.76,u_readMix);
    int grp = (kind == 0 || kind == 5) ? 1 : (kind == 4 || kind == 9) ? 0 : (kind == 1 || kind == 3 || kind == 6) ? 2 : kind == 2 ? 3 : kind == 8 ? 4 : 5;
    float fm = u_focus < -0.5 ? 1.0 : (grp == int(u_focus + 0.5) ? 1.9 : 0.16);
    v_color = mix(mix(mix(a_color, u_gold, gold), u_hot, tint), sc, min(1.0, sb * 0.8));
    float warmth=.5+.5*sin(6.2831853*(u*2.0+.13)+a_path.y*.92);
    float glint=u_role==PRISM ? .58*smoothstep(.62,1.0,warmth) : warmth;
    vec3 starlight=mix(u_dye[1],u_dye[2],glint);
    if (kind != 5 && kind != 7 && kind != 8) {
      v_color=mix(v_color,starlight,(1.0-v_letter)*.82*(1.0-tint)*(1.0-gold));
      v_color=mix(v_color,mix(u_dye[1],u_dye[3],warmth*.54),closeup*.74*(1.0-emphasis)*(1.0-gold));
      v_color=mix(v_color,u_dye[4],.88*closeup*emphasis*(1.0-gold));
    }
    float marked = u_role==SCRIBE ? .39 : 0.0;
    if (mod(abs(a_text.z),8.0)<.5) marked=.84;
    v_mark = closeup * emphasis * v_letter * (owner>0 && (kind==0 || kind==4) ? marked : 0.0);
    v_corner = a_corner;
    v_id = gl_InstanceID + 1;
    bool lane = kind==0 || kind==3 || kind==4 || kind==6 || kind==9;
    v_pickableLane = owner>0 && born>=.5 && kind!=7 && kind!=8 ? (lane ? 2 : 1) : 0;
    v_alpha = a_look.z * edge * pulse * (0.72 + 0.28 * depth) * smoothstep(0.7, 2.2, px) * shown * born * (asBit ? 0.62 : 1.0)
            * u_dim * lift * (1.0 + 0.5 * gold) * fm * amul * keep * (1.0 + 0.5 * same * lensIn);
    float grain = .10+.92*pow(seed,3.5);
    if (kind == 1 || kind == 3 || kind == 6 || kind == 9) grain *= .55;
    v_alpha *= mix(grain,1.0,v_letter);
    // 选中的一股仍有水流/笔触的亮度起伏,淡处也要读得清。
    if (zoomStrand && !asBit) v_alpha=max(v_alpha,.71*closeup*edge*born*keep*shown*min(fm,1.0));
    if (a_more.z>1.5) {
      v_pickableLane=0;
      v_color=a_color;
      v_alpha=max(v_alpha,a_look.z*.72*pulse*edge*shown*keep*min(1.,fm))*(1.-.94*closeup);
    }
    if (u_journey>5.5 && (kind==1 || kind==3 || kind==6 || kind==7 || kind==9)) {
      v_alpha*=mix(.12,1.,max(closeup,max(emphasis,step(0.,u_focus))));
    }
    v_alpha*=1.0-.94*quiet;
  }`;
  const FS = `#version 300 es
  precision highp float;
  ${MATERIAL}
  in vec2 v_uv, v_corner; in vec3 v_color; in float v_alpha, v_letter, v_mark;
  uniform sampler2D u_atlas; uniform float u_cols; out vec4 o;
  void main() {
    float r=dot(v_corner,v_corner);
    vec2 p=v_corner, q=abs(p);
    float grain, mark=0.0;
    if (u_role==SCRIBE) grain=exp2(-8.0*(p.x*p.x+3.0*p.y*p.y))+.11*exp2(-3.0*r);
    else if (u_role==PRISM) grain=exp2(-5.2*(q.x+q.y))+.14*exp2(-4.0*r);
    else grain=exp2(-12.0*r)+.21*exp2(-42.0*abs(r-.23));
    if (v_mark>.001) {
      if (u_role==SCRIBE) mark=(1.0-smoothstep(.025,.105,abs(p.y+.87)))*(1.0-smoothstep(.63,.90,q.x));
      else if (u_role==PRISM) mark=(1.0-smoothstep(.024,.10,abs(max(q.x,q.y)-.87)))*smoothstep(.47,.71,min(q.x,q.y));
      else mark=1.0-smoothstep(.035,.14,abs(length((p-vec2(.74,.73))*vec2(.85,1.0))-.13));
    }
    float letter=texture(u_atlas,v_uv).r, unfold=v_letter;
    vec3 fringe=vec3(0.0);
    if (v_letter>.025 && v_letter<.975) {
      float crossing=4.0*v_letter*(1.0-v_letter);
      if (u_role==SCRIBE) {
        float edge=v_letter*2.8-1.4;
        unfold*=.26+.74*(1.0-smoothstep(edge-.26,edge+.26,p.x));
        fringe=u_dye[2]*letter*crossing*exp(-8.0*abs(p.x-edge))*.64;
      } else if (u_role==PRISM) {
        float offset=min(.075*crossing,.48*(1.0-q.x))/u_cols;
        float split=texture(u_atlas,v_uv+vec2(offset,0)).r;
        float twin=texture(u_atlas,v_uv-vec2(offset,0)).r;
        fringe=(u_dye[2]*split+u_dye[1]*twin)*(.24*crossing);
      } else {
        float surface=v_letter*2.8-1.4+.12*sin(4.0*p.x);
        unfold*=.30+.70*(1.0-smoothstep(surface-.25,surface+.25,p.y));
        fringe=u_dye[3]*crossing*exp(-8.0*abs(p.y-surface))*(letter+.14)*.46;
      }
    }
    float a=mix(grain,letter,unfold)*v_alpha;
    float trim=mark*v_mark*min(1.0,v_alpha);
    a+=trim;
    vec3 light=v_color*(a-trim)+u_dye[2]*trim+fringe*v_alpha;
    if (max(max(light.r,light.g),light.b)<.003) discard;
    o=vec4(light,0.0);
  }`;
  const FS_PICK = `#version 300 es
  precision highp float; precision highp int;
  flat in int v_id, v_pickableLane; in float v_alpha; in vec2 v_corner;
  uniform int u_pickLane; uniform vec2 u_detail; out vec4 o;
  void main() {
    if (v_pickableLane == 0 || v_pickableLane < u_pickLane) discard;
    if (v_alpha<.012 || max(abs(v_corner.x),abs(v_corner.y))>.92) discard;
    float rank=.86-.64*clamp(v_alpha,0.0,1.0)+.025*dot(v_corner,v_corner)+.025*gl_FragCoord.z;
    gl_FragDepth=mix(gl_FragCoord.z,rank,smoothstep(1.7,3.4,u_detail.x));
    o = vec4(float(v_id & 255), float((v_id >> 8) & 255), float((v_id >> 16) & 255), 255.0) / 255.0;
  }`;
  const NAMES = ["u_journey", "u_vp", "u_view", "u_time", "u_now", "u_focal", "u_intro", "u_bits", "u_dist", "u_cols", "u_tier", "u_wide", "u_deep", "u_star", "u_dim", "u_coarse",
                 "u_wave", "u_focus", "u_entryDim", "u_ax", "u_entry", "u_fx", "u_fxSite", "u_spl", "u_splC", "u_lens", "u_pull", "u_lane", "u_zoomLane", "u_pullAt", "u_gold", "u_hot", "u_path", "u_text", "u_atlas", "u_detail", "u_readBox", "u_readMix", "u_pickLane"];

  const BUNDLES = [
    { n: 3, lo: -1.00, hi: -0.82, size: 2.1, step: 2.5, a: .62, v: 11, tier: "style", z: 1.6, at: 3.6, span: 2.0 },
    { n: 4, lo: -0.70, hi: -0.42, size: 2.2, step: 2.7, a: .80, v: 23, tier: "short", z: 0.8, at: 1.0, span: 2.6 },
    { n: 7, lo: -0.30, hi: 0.20, size: 2.4, step: 2.9, a: .92, v: 36, tier: "long", z: 0.0, at: 0.0, span: 3.6 },
    { n: 4, lo: 0.32, hi: 0.60, size: 2.2, step: 2.7, a: .80, v: 17, tier: "mid", z: -0.8, at: 1.6, span: 2.6 },
    { n: 3, lo: 0.72, hi: 1.02, size: 2.1, step: 2.5, a: .62, v: 9, tier: "short", z: -1.6, at: 4.0, span: 2.0 },
  ];
  const HEADS = [[-.36, .4, "long", 2.4], [.26, -.4, "mid", 3.2], [-.77, 1.2, "short", 4.2], [.66, -1.2, "long", 5.0]];
  const HALVES = [[-0.03, 0.56], [0.47, 0.56]];

  function mount(canvas, opts) {
    opts = opts || {};
    const gl = canvas.getContext("webgl2", { antialias: false, depth: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return null;
    const path = buildPath(), L = path.L;
    const pathTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, pathTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SAMPLES, 2, 0, gl.RGBA, gl.FLOAT, path.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    function shader(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    function link(vs, fs) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = shader(type, src); gl.attachShader(p, s); gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }
    function program(fs) {
      const p = link(VS, fs);
      const u = {}; for (const n of NAMES) u[n] = gl.getUniformLocation(p, n);
      gl.useProgram(p); gl.uniform1i(u.u_path, 0); gl.uniform1i(u.u_atlas, 1); gl.uniform1i(u.u_text, 2);
      return { p, u };
    }
    const drawProg = program(FS), pickProg = program(FS_PICK);
    const grain = link(GRAIN_VS,GRAIN_FS), grainU = {};
    for (const n of ["u_ray","u_canvas","u_size","u_light"]) grainU[n]=gl.getUniformLocation(grain,n);
    const cloud = link(CLOUD_VS, CLOUD_FS), cloudU = {};
    for (const n of ["u_path", "u_cloud", "u_shape", "u_vp", "u_flow", "u_strength", "u_lens", "u_core", "u_macro", "u_readBox", "u_readMix","u_impact","u_span","u_journey"]) cloudU[n] = gl.getUniformLocation(cloud, n);
    gl.useProgram(cloud); gl.uniform1i(cloudU.u_path, 0); gl.uniform1i(cloudU.u_cloud, 3);
    const materials = [drawProg.p, pickProg.p, cloud].map(p => ({
      p, role: gl.getUniformLocation(p, "u_role"), dye: gl.getUniformLocation(p, "u_dye[0]")
    }));
    const cloudTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, cloudTexture);
    gl.texStorage2D(gl.TEXTURE_2D, 12, gl.RGBA8, 2048, 256);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const bakeTarget = gl.createFramebuffer(), bake = link(BAKE_VS, BAKE_FS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bakeTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cloudTexture, 0);
    gl.viewport(0, 0, 2048, 256); gl.useProgram(bake); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteFramebuffer(bakeTarget); gl.deleteProgram(bake);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    [[1, 4, 0], [2, 4, 16], [3, 3, 32], [4, 4, 44], [5, 2, 60], [6, 3, 68], [7, 3, 80]].forEach(([loc, n, at]) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, FIELDS * 4, at); gl.vertexAttribDivisor(loc, 1);
    });
    // A continuous centreline also renders on devices that quantize sampled float textures.
    // Use positions directly from the same path as picking, so orbiting and zooming stay aligned.
    const spine = link(`#version 300 es
      layout(location=0) in vec3 point;
      uniform mat4 vp; uniform float deep;
      void main() { gl_Position = vp * vec4(point.xy, point.z * deep, 1.0); }`,
      `#version 300 es
      precision highp float; uniform vec3 tint; uniform float light; out vec4 color;
      void main() { color = vec4(tint * light, 0.0); }`);
    const spineVp = gl.getUniformLocation(spine, "vp"), spineDeep = gl.getUniformLocation(spine, "deep");
    const spineTint = gl.getUniformLocation(spine, "tint"), spineLight = gl.getUniformLocation(spine, "light");
    const spineVao = gl.createVertexArray(), spinePoints = [];
    for (let i = 0; i <= 256; i++) {
      const t = i * Math.PI / 128, p = curve(t);
      spinePoints.push(p[0], p[1], 78 * Math.sin(2*t) + 15 * Math.sin(t));
    }
    gl.bindVertexArray(spineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spinePoints), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(vao);
    const textTex = gl.createTexture(), atlases = new Map();
    const atlasRoom = Math.min(3072, gl.getParameter(gl.MAX_TEXTURE_SIZE)), atlasBudget = 24 * 1024 * 1024;
    let atlas;

    // 不同字体的同一个汉字也要分别画。只在看过时留 R8 字模,满 24 MiB 从最久没看的开始还给显卡。
    function useAtlas(font) {
      atlas = atlases.get(font) || { texture: gl.createTexture(), chars: [], cols: 0, bytes: 0 };
      atlases.delete(font); atlases.set(font, atlas);
    }
    function reserveAtlas(side) {
      let bytes = 0;
      for (let n = side; n > 0; n = Math.floor(n / 2)) bytes += n*n;
      atlas.bytes = bytes;
      let totalBytes = 0;
      for (const a of atlases.values()) totalBytes += a.bytes;
      for (const [font, a] of atlases) {
        if (totalBytes <= atlasBudget || a === atlas) break;
        gl.deleteTexture(a.texture); atlases.delete(font); totalBytes -= a.bytes;
      }
    }

    // ---------------------------------------------------------- 这一位的东西:记忆、说过的话、想过的、读到的(进字链),画、年轮(不进字链)
    const book = { entries: [], colors: null, len: {}, start: {}, owner: [], chain: [], cols: 1, glyph: {}, drawings: [], extraAt: 0 };
    const gold = hex(opts.gold || "#F2C14E");
    let profile = appearances.codex;
    function applyMaterial() {
      const dyes = new Float32Array([profile.shade, profile.body, profile.accent, profile.rim, profile.ink].flatMap(hex));
      for (const m of materials) {
        gl.useProgram(m.p); gl.uniform1i(m.role, profile.mode); gl.uniform3fv(m.dye, dyes);
      }
    }
    function buildAtlas(glyphs, previous) {
      const cols = 4 * Math.ceil(Math.sqrt(glyphs.length) / 4), cell = Math.min(64, Math.floor(atlasRoom / cols));
      book.cols = cols; atlas.chars = glyphs;
      const changed = [];
      if (cols === atlas.cols) {
        glyphs.forEach((g, i) => { if (g !== previous[i]) changed.push(i); });
        if (!changed.length) return;
      }
      // 新来一句话时通常只要补几个字。字位沿用,只传这几格到显卡。
      const patch = changed.length > 0 && changed.length <= 32;
      const side = cols*cell, rows = side > 1536 ? 4 : cols;
      const cv = document.createElement("canvas"); cv.width = patch ? cell : side; cv.height = patch ? cell : rows*cell;
      const c = cv.getContext("2d"); c.textAlign = "center"; c.textBaseline = "middle";
      function clearCells() {
        c.fillStyle = "#000"; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = "#fff";
      }
      const latin = `600 ${cell * .86}px ${profile.font}`;
      const mark = `500 ${cell * .42}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
      const body = `500 ${cell * .8}px ${profile.font}`;
      function paint(g, x, y) {
        if (g === BLOB) {                         // 软的一团:画的颜色云用
          const gr = c.createRadialGradient(x, y, 0, x, y, cell * .5);
          gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.45, "rgba(255,255,255,.42)"); gr.addColorStop(1, "rgba(255,255,255,0)");
          c.fillStyle = gr; c.fillRect(x - cell / 2, y - cell / 2, cell, cell); c.fillStyle = "#fff"; return;
        }
        c.font = /[\x21-\x7E·]/.test(g) ? latin : MARK_SET.includes(g) ? mark : body;
        c.fillText(g, x, y + cell * .03, cell);
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (patch) {
        for (const i of changed) {
          clearCells();
          paint(glyphs[i], cell / 2, cell / 2);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % cols)*cell, Math.floor(i/cols)*cell, gl.RED, gl.UNSIGNED_BYTE, cv);
        }
      } else {
        reserveAtlas(side);
        // 大字库每次只栅格化四行,避免同时保留整张 RGBA 画布和显卡上的单通道字图。
        if (rows < cols) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, side, side, 0, gl.RED, gl.UNSIGNED_BYTE, null);
        for (let row = 0; row < cols; row += rows) {
          clearCells();
          const end = Math.min(glyphs.length, (row+rows)*cols);
          for (let i = row*cols; i < end; i++) paint(glyphs[i], (i%cols+.5)*cell, (Math.floor(i/cols)-row+.5)*cell);
          if (rows < cols) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row*cell, gl.RED, gl.UNSIGNED_BYTE, cv);
          else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cv);
        }
      }
      cv.width = cv.height = 1;
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const ext = gl.getExtension("EXT_texture_filter_anisotropic");
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      atlas.cols = cols;
    }
    function loadBook(msg) {
      book.colors = msg.who ? null : (msg.colors || book.colors);
      palette = null;
      book.entries = [];
      for (const tier of TIERS) for (const row of ((msg.streams || {})[tier] || [])) {
        book.entries.push({ tier, title: row[0] || "", text: String(row[1] || ""), id: row[2] === undefined ? null : row[2], mended: !!row[3] });
      }
      const needed = new Set(["0","1",DOT," ",BLOB,"●","✦"]), chain = [], owner = [];
      book.entries.forEach((e, i) => {
        const body = e.text.replace(/\s+/g, " ").replace(/[\p{Cf}\p{Cc}\p{Mn}]/gu, "").trim();
        const line = `${MARKS[e.tier]} ${e.tier === "mid" && e.title ? e.title + " " : ""}${body} ·· `;
        for (const ch of line) { chain.push(ch); needed.add(ch); owner.push(i); }
      });
      const previous = atlas.chars, glyphs = Array(needed.size);
      for (let i = 0; i < Math.min(previous.length, glyphs.length); i++) {
        if (needed.delete(previous[i])) glyphs[i] = previous[i];
      }
      const fresh = needed.values();
      for (let i = 0; i < glyphs.length; i++) if (glyphs[i] === undefined) glyphs[i] = fresh.next().value;
      const ids = new Map(glyphs.map((ch, i) => [ch, i]));
      for (let i = 0; i < chain.length; i++) chain[i] = ids.get(chain[i]);
      book.glyph = { blob: ids.get(BLOB), dot: ids.get(DOT), pearl: ids.get("●"), star: ids.get("✦") };
      book.start = {}; book.len = {};
      let at = 0;
      for (const tier of TIERS) {
        const first = book.entries.findIndex(e => e.tier === tier);
        if (first < 0) { book.len[tier] = 0; book.start[tier] = 0; continue; }
        book.start[tier] = at;
        while (at < owner.length && book.entries[owner[at]].tier === tier) at++;
        book.len[tier] = at - book.start[tier];
      }
      book.owner = owner; book.chain = chain; book.chars = glyphs;
      // 不进字链的:画(颜色云)、年轮。条目号接在后面
      book.extraAt = book.entries.length;
      book.drawings = (msg.drawings || []).slice();
      for (const d of book.drawings) book.entries.push({ tier: "draw", title: d.day || "", text: "", id: "draw:" + d.id, draw: d });
      book.monthAt = book.entries.length;
      for (let k = 0; k < CAP.fossil; k++) book.entries.push({ tier: "month", title: "", text: "", id: "month:" + k, k, days: STEP.fossil(k) });
      buildAtlas(glyphs, previous);
      const h = Math.max(1, Math.ceil(chain.length / TEXT_W)), cells = new Uint16Array(TEXT_W * h * 2);
      chain.forEach((g, i) => { cells[i * 2] = g; cells[i * 2 + 1] = (owner[i] + 1) | (book.entries[owner[i]].mended ? 0x8000 : 0); });
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16UI, TEXT_W, h, 0, gl.RG_INTEGER, gl.UNSIGNED_SHORT, cells);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }

    // ---------------------------------------------------------- 字位
    let palette = null;
    function theme() {
      if (palette) return palette;
      const BG = hex(opts.ground || profile.ground), PAPER = hex(opts.paper || profile.ink);
      const body = hex(profile.body), accent = hex(profile.accent), rim = hex(profile.rim);
      let line = book.colors ? hex(book.colors[0]) : body;
      while (.3 * line[0] + .59 * line[1] + .11 * line[2] < .42) line = mix3(line, PAPER, .14);
      palette = { long: PAPER, mid: mix3(rim, line, .30), short: mix3(line, rim, .18), style: mix3(line, BG, .15), dust: mix3(rim, line, .48),
               talkA: mix3(PAPER, line, .34), talkB: mix3(accent, rim, .30), think: accent, pearl: mix3(rim, PAPER, .38),
               fossil: mix3(rim, BG, .44), readHues: [body, accent, rim, mix3(body, accent, .5)], rim, accent, line, PAPER, BG };
      return palette;
    }
    let field = new Float32Array(0), total = 0, built = null, shown = 0;
    function buildField(counts) {
      const T = theme(), rnd = new Rand(12345), main = [], thin = [];
      const put = (sink, kind, p, lk, col, tx, bit, more, owner, seed) =>
        sink.push(p[0], p[1], p[2], p[3], lk[0], lk[1], lk[2], lk[3], col[0], col[1], col[2], tx[0], tx[1], tx[2], tx[3], bit[0], bit[1], more[0], more[1], more[2], kind, owner, seed);
      const bits = (n, r) => { const out = []; let b = r.next() < .5 ? 0 : 1; while (out.length < n) { const run = 1 + Math.floor(r.next() * 4); for (let k = 0; k < run; k++) out.push(b); b = 1 - b; } return out; };
      const seats = {};
      const lane = (sink, kind, s, size, step, alpha, speed, tier, layer, half, rank, axis, color) => {
        const no = TIERS.indexOf(tier), len = book.len[tier] || 0;
        const [start, frac] = HALVES[half], count = Math.floor(L * frac / step), bit = bits(count, rnd);
        const seat = seats[tier] = (seats[tier] || 0) + 1;
        const from = len ? Math.floor((seat * .618034 % 1) * len) : 0, phase = rnd.next(), v = speed / (L * frac);
        for (let i = 0; i < count; i++) {
          const raw = i / count + phase, u0 = raw % 1, done = raw >= 1 ? 1 : 0;
          const span = half === 0 ? count : -count, base = (half === 0 ? count - 1 - i : i) + from + span * done;
          put(sink, kind, [u0, s, start, frac], [v, size, alpha, layer], color, [len ? book.start[tier] : 0, len || -1, base, span], [bit[i], no], [rank, axis, 0], 0, rnd.next());
        }
      };
      // 中间那条河:她记得的事。正中那一股一直在(再浅也有一根 0101 的线),别的一股股按 log2(记得的事) 长出来
      for (const b of BUNDLES) {
        const mid = (b.n - 1) / 2, order = [...Array(b.n).keys()].sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid));
        const rankOf = {}; order.forEach((i, j) => { rankOf[i] = b.at + b.span * j / b.n; });
        for (let i = 0; i < b.n; i++) {
          const s = b.lo + (b.hi - b.lo) * (b.n > 1 ? i / (b.n - 1) : .5), v = b.v * (1 + .2 * Math.sin(i * 2.4));
          const axis = rankOf[i] <= 0 ? -1 : AX.mem;
          for (const half of [0, 1]) lane(main, KIND.lane, s, b.size, b.step, b.a, v, b.tier, b.z, half, rankOf[i], axis, T[b.tier]);
          if (i % 2 === 0 && i < b.n - 1) {
            const m = b.lo + (b.hi - b.lo) * (i + .5) / (b.n - 1), r = Math.max(rankOf[i], rankOf[i + 1]) + .7;
            for (const half of [0, 1]) lane(thin, KIND.lane, m, 1.2, 2.1, b.a * .42, v * 1.5, b.tier, b.z + .25, half, r, AX.mem, T[b.tier]);
          }
        }
      }
      for (const [s, layer, tier, rank] of HEADS) for (const half of [0, 1]) lane(main, KIND.lane, s, 4.4, 4.2, 1, 15, tier, layer, half, rank, AX.mem, T[tier]);
      // 外环:说过的话。第 k 圈在 log2(说过的话) 到 4 + 0.9k 时长出来;越外越细越密,永远放得下(往 3.1 倍带宽收拢)
      for (let k = 0; k < counts.orbit; k++) {
        const s = 1.22 + 1.9 * (1 - Math.pow(.8, k + 1)), col = k % 2 ? T.talkB : T.talkA;
        for (const sign of [-1, 1]) for (const half of [0, 1])
          lane(main, KIND.orbit, sign * s, Math.max(1.25, 1.75 - .03 * k), 2.3 + .15 * k, .85 * Math.pow(.95, k), 9 + 7 * rnd.next(), "talk", sign * (2.2 + .45 * k), half, STEP.orbit(k), AX.talk, col);
      }
      // 珠子:记牢的事,一件一颗,在河里慢慢走
      const longs = book.entries.map((e, i) => [e, i]).filter(([e]) => e.tier === "long").map(([, i]) => i);
      for (let j = 0; j < counts.pearl; j++) {
        const owner = longs.length ? longs[j % longs.length] + 1 : 0, s = (rnd.next() - .55) * .55;
        const first = owner ? Array.from(book.entries[owner - 1].text.trim())[0] : "";
        const letter = book.chars.indexOf(first);
        put(main, KIND.pearl, [rnd.next(), s, 0, 0], [(7 + 5 * rnd.next()) / L, 8.5, .95, .2], T.pearl, [letter >= 0 ? letter : book.glyph.blob, 0, 0, 0], [book.glyph.blob, 0], [STEP.pearl(j), AX.firm, 1], owner, rnd.next());
      }
      // 光尘:她读到的东西。每一粒是读到的那一篇里的一个字,带着自己的颜色
      const rs = book.start.read, rl = book.len.read || 0;
      for (let i = 0; i < 3900; i++) {
        const s = (rnd.next() < .5 ? -1 : 1) * (.64 + Math.pow(rnd.next(), 2.8) * (i % 9 ? 2.2 : 6.8));
        let g, owner = 0, col;
        if (rl) { const at = rs + Math.floor(rnd.next() * rl); g = book.chain[at]; owner = book.owner[at] + 1; }
        else g = book.chain.length ? book.chain[Math.floor(rnd.next() * book.chain.length)] : (rnd.next() < .5 ? 0 : 1);
        const r = rnd.next(); col = r < .55 ? T.dust : mix3(T.readHues[Math.floor(rnd.next() * T.readHues.length)], T.PAPER, .25);
        put(main, KIND.dust, [rnd.next(), s, 0, 0], [5 / L * (rnd.next() + .3), 1.6 + rnd.next() * 1.3, .8 / (1 + .30*Math.abs(s)), (rnd.next() - .5) * 5], col,
            [g, 0, 0, 0], [rnd.next() < .5 ? 0 : 1, TIERS.indexOf("read")], [.4 + 8.6 * Math.pow(rnd.next(), .65), AX.read, 0], owner, rnd.next());
      }
      // 星:四根长的一直在;别的光芒按 log2(想过的) 长出来,长短跟着想过的走
      const glyphOf = () => book.chain.length ? book.chain[Math.floor(rnd.next() * book.chain.length)] : (rnd.next() < .5 ? 0 : 1);
      const ray = (ang, r0, r1, size, n, alpha, speed, col, rank, axis) => {
        const sd = rnd.next();
        for (let i = 0; i < n; i++) put(main, KIND.star, [i / n, ang, r0, r1], [speed, size * (1 - .5 * i / n), alpha, 0], col, [glyphOf(), 0, 0, 0], [rnd.next() < .5 ? 0 : 1, -1], [rank, axis, 0], 0, sd);
      };
      [[1.14, 102], [1.14 + Math.PI, 87], [-.38, 31], [Math.PI - .38, 36]].forEach(([ang, len]) => ray(ang, 2, len, 2.0, 80, .85, .16, T.long, 0, -1));
      for (let i = 0; i < 26; i++) { const ang = i / 26 * 2 * Math.PI + (rnd.next() - .5) * .12; ray(ang, 2, 28 + rnd.next() * 46, 1.6, 44, .85, .2, i % 3 ? T.long : T.short, .2 + .3 * i, AX.think); }
      for (let i = 0; i < 26; i++) { const ang = rnd.next() * 2 * Math.PI, r0 = 44 + rnd.next() * 80; ray(ang, r0, r0 + 16 + rnd.next() * 44, 1.3, 26, .6, .1, i % 2 ? T.long : T.short, 2.5 + .25 * i, AX.think); }
      for (let i = 0; i < 780; i++) { const ang = rnd.next() * 2 * Math.PI, r = 16 * Math.pow(rnd.next(), 1.6); put(main, KIND.star, [rnd.next(), ang, r * .2, r + 2], [.12, 1.5, .55, 0], T.long, [glyphOf(), 0, 0, 0], [0, -1], [0, -1, 0], 0, rnd.next()); }
      // 弧:她想过的事,从右边的圈跨到左边的圈
      const ts = book.start.think, tl = book.len.think || 0, tno = TIERS.indexOf("think");
      for (let k = 0; k < counts.arc; k++) {
        const uA = (rnd.next() < .5 ? .80 + .17 * rnd.next() : .03 + .17 * rnd.next()) % 1, uB = .30 + .40 * rnd.next();
        const h = (rnd.next() < .5 ? -1 : 1) * (40 + 90 * rnd.next()), n = 150, sd = rnd.next(), v = .02 + .02 * rnd.next(), from = tl ? Math.floor(rnd.next() * tl) : 0, b = bits(n, rnd);
        for (let i = 0; i < n; i++) put(main, KIND.arc, [i / n, uA, uB, h], [v, 1.6, .95, 0], T.think, [tl ? ts : 0, tl || -1, n - 1 - i + from, n], [b[i], tno], [STEP.arc(k), AX.think, 0], 0, sd);
      }
      // 光环:想得更多以后,星外面一圈圈
      for (let k = 0; k < counts.crown; k++) {
        const R = 26 + 10 * k, n = Math.round(2 * Math.PI * R / 2.6), tilt = (k % 2 ? 1 : -1) * (.35 + .07 * k), v = (k % 2 ? 1 : -1) * (.008 + .004 * rnd.next());
        const from = tl ? Math.floor(rnd.next() * tl) : 0, b = bits(n, rnd);
        for (let i = 0; i < n; i++) put(main, KIND.crown, [i / n, k, tilt, R], [v, 1.4, .75 * Math.pow(.93, k), 0], T.think, [tl ? ts : 0, tl || -1, n - 1 - i + from, n], [b[i], tno], [STEP.crown(k), AX.think, 0], 0, rnd.next());
      }
      // 回声:说过的话上万句以后,整个 ∞ 长出倾斜的影子(一道一个面,带着说过的话,慢慢转);说得越多面越多
      const cs = book.start.talk, cl = book.len.talk || 0, cno = TIERS.indexOf("talk");
      for (let k = 0; k < counts.echo; k++) {
        const scale = 1.0 + .035 * k, n = Math.round(L * scale / 2.5), tiltX = (k % 2 ? 1 : -1) * (.95 + .16 * k), spinY = .35 + 1.05 * k;
        const v = 5 / L * (k % 2 ? -1 : 1), from = cl ? Math.floor(rnd.next() * cl) : 0, b = bits(n, rnd), sd = k % 2 ? .75 : .25, col = k % 2 ? T.talkA : T.talkB;
        for (let i = 0; i < n; i++) put(main, KIND.echo, [i / n, tiltX, spinY, scale], [v, 1.6, .62 * Math.pow(.88, k), 0], col, [cl ? cs : 0, cl || -1, n - 1 - i + from, n], [b[i], cno], [STEP.echo(k), AX.talk, 0], 0, sd);
      }
      // 年轮:一道是一个月(两年以后一季),整个 ∞ 放大的轮廓,最淡,静止
      for (let k = 0; k < counts.fossil; k++) {
        const scale = 1.06 + .3 * (1 - Math.pow(.9, k + 1)), n = 240, owner = book.monthAt + k + 1;
        for (let i = 0; i < n; i++) put(main, KIND.fossil, [(i + rnd.next() * .6) / n, k, scale, (rnd.next() - .5) * 1.4], [0, 1.5, .26 * Math.pow(.97, k), 0], T.fossil, [book.glyph.dot, 0, 0, 0], [book.glyph.dot, -1], [STEP.fossil(k), AX.days, 1], owner, rnd.next());
      }
      // 花:她画的每一张是一朵小花(按向日葵籽排),用那张画自己的几个颜色,一朵朵绕在 ∞ 外面;画满 48 张以后,旧的花越开越大
      const nd = book.drawings.length;
      for (let j = 0; j < counts.bloom && nd; j++) {
        const d = book.drawings[j % nd], cols = d.colors && d.colors.length ? d.colors.map(hex) : [T.line], owner = book.extraAt + (j % nd) + 1;
        let uc = (j * .618034 + .11) % 1; if (Math.abs(uc - .25) < .07) uc += .1; if (Math.abs(uc - .75) < .07) uc += .1;
        const scn = 1.17 + .15 * ((j * .381966) % 1), grow = 1 + .3 * Math.log2(1 + Math.max(0, (lastAx.draw || 0) - CAP.bloom) / CAP.bloom), n = 13, sd = rnd.next();
        for (let i = 0; i < n; i++) {
          const a = i * 2.39996, r = 2.7 * Math.sqrt(i + .5) * grow;
          put(main, KIND.bloom, [uc % 1, scn, Math.cos(a) * r, Math.sin(a) * r], [.05 + .05 * sd, (i ? 3.4 - i * .1 : 4.4) * grow, i ? .85 - i * .035 : 1, 0], mix3(cols[i % cols.length], T.PAPER, i ? .08 : .3),
              [book.glyph.blob, 0, 0, 0], [book.glyph.blob, -1], [STEP.bloom(j), AX.draw, 1], owner, sd);
        }
      }
      // One extra structural feature per stage. These use the same 3D path,
      // camera and depth as the reading strands. No additional text or hit targets.
      const motifStart = main.length;
      const stage = Math.max(1, Math.min(9, lastAx.stage | 0));
      const edge = (scale, color, n, size, intensity) => {
        for (let i = 0; i < n; i++) put(main, KIND.fossil, [i / n, 0, scale, 0],
          [0, size, intensity, 0], color, [book.glyph.dot, 0, 0, 0], [book.glyph.dot, -1], [0, -1, 1], 0, .5);
      };
      if (stage < 6) {
        if (stage >= 2) edge(1.09, T.rim, 156, 3.2, .68);
        if (stage === 2) {
          edge(.80, [.48,.80,1], 340, 4.2, .90);
          edge(.76, T.PAPER, 62, 5.0, .85);
        }
        if (stage >= 3) for (const half of [0, 1]) lane(main,KIND.orbit, -1.95, 3.6, 4.6, .95, -13, "talk", 9, half, 0, -1, T.accent);
        if (stage >= 4) {
          edge(.83, T.accent, 290, 2.8, .76);
          edge(.86, T.rim, 92, 4.5, .8);
        }
        if (stage === 5) for(let i=0;i<8;i++) ray(i*Math.PI/4,12,i%2?78:132,3.2,64,.95,.18,T.rim,0,-1);
      } else {
        // Fine suspended grains, intentionally uneven. Never create a second orbit.
        const n=[420,780,630,1350][stage-6], spread=[2.4,4.1,3.1,5.1][stage-6];
        for (let i=0; i<n; i++) {
          const u=rnd.next(), sd=rnd.next(), side=rnd.next()<.5?-1:1;
          const w=side*(.52+spread*Math.pow(rnd.next(),1.8)*(.74+.26*Math.sin(13*u+sd)));
          const gleam=rnd.next()**5, tint=stage===9?gold:stage===7?[.56,.49,1.]:T.rim;
          const col=mix3(T.accent,tint,.26+.74*rnd.next());
          put(main,KIND.dust,[u,w,0,0],[(.7+sd*1.6)/L,1.05+gleam*3,.17+gleam*.59,sd*3.-1.5],col,
              [book.glyph.dot,0,0,0],[0,-1],[0,-1,0],0,sd);
        }
      }
      // Field 19 marks purely decorative instances, outside the hit map.
      for (let offset=motifStart; offset<main.length; offset+=FIELDS) {
        main[offset+19]=2;
        main[offset+5]*=1.42;
      }
      const length = main.length + thin.length;
      if (field.length !== length) field = new Float32Array(length);
      field.set(main); field.set(thin, main.length); total = length / FIELDS; shown = total;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, field, gl.STATIC_DRAW);
      built = Object.assign({}, counts);
    }

    // ---------------------------------------------------------- 相机
    function perspective(fov, aspect, near, far) { const f = 1 / Math.tan(fov / 2), d = 1 / (near - far); return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * d, -1, 0, 0, 2 * far * near * d, 0]; }
    function mul(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; }
    const FOV = 16 * Math.PI / 180, MIN_ZOOM = .7, MAX_ZOOM = 9, PAN_AT = 2.2;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const view = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0, cyaw: 0, cpitch: 0, czoom: 1, cpanX: 0, cpanY: 0, sway: !calm && opts.sway !== false, swayAmp: opts.swayAmp === undefined ? .22 : opts.swayAmp, swayT: 0, touched: false, fit: opts.fit || 1 };
    let flight = null;
    function easeToPreset() {
      if (calm) return;
      const octaves = Math.abs(Math.log2(view.zoom / view.czoom));
      flight = { zoom: view.czoom, x: view.cpanX, y: view.cpanY, start: nowMs, duration: Math.min(640, 300 + octaves * 115) };
      fastUntil = performance.now() + flight.duration + 40;
    }
    view.ext = 1.08;
    function extOf(g, wide) {             // 外环、年轮长到哪儿,整幅要放多大
      const so = g.orbit ? 1.22 + 1.9 * (1 - Math.pow(.8, g.orbit)) : 0, eo = 1 + so * WMAX * Math.max(wide, .85) / A * .9;
      const ef = g.fossil ? 1.06 + .3 * (1 - Math.pow(.9, g.fossil)) : 1;
      return Math.min(1.24, Math.max(1.08, eo, ef + .02));      // 退得不多:外面的圈可以出画,∞ 本身要大
    }
    function fitDist(aspect) { const w = A * 2.2 * view.ext, h = 190 * view.ext; return Math.max(w / aspect, h) / 2 / Math.tan(FOV / 2) * 1.04 / view.fit; }
    let vpNow = null;
    function viewProj(aspect, dist) {
      const cy = Math.cos(view.cyaw), sy = Math.sin(view.cyaw), cp = Math.cos(view.cpitch), sp = Math.sin(view.cpitch);
      const ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
      const rx = [1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1];
      const roll = -.105, cr = Math.cos(roll), sr = Math.sin(roll);
      const rz = [cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const tr = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -dist, 1];
      const lens = [view.czoom, 0, 0, 0, 0, view.czoom, 0, 0, 0, 0, 1, 0, view.cpanX, view.cpanY, 0, 1];
      return mul(lens, mul(perspective(FOV, aspect, 10, dist * 4), mul(tr, mul(rz, mul(rx, ry)))));
    }
    function clampPan() { const x = view.zoom * .92, y = view.zoom * .6; view.panX = Math.max(-x, Math.min(x, view.panX)); view.panY = Math.max(-y, Math.min(y, view.panY)); }
    function resize() {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (!cw || !ch) return false;
      const dpr = rasterScale * Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2750000 / (cw * ch)));
      const w = Math.max(1, Math.round(cw * dpr)), h = Math.max(1, Math.round(ch * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      return true;
    }

    // ---------------------------------------------------------- 六样:慢慢长到新的数(按对数插值,一下多十倍也是顺的)
    let lastAx = { stage: 1, talk: 0, mem: 0, firm: 0, think: 0, read: 0, draw: 0, days: 0 };
    const axNow = Object.assign({}, lastAx), axFrom = Object.assign({}, lastAx);
    let axT0 = 0, axMs = 1, nowMs = 0;
    function setAxes(target, ms) {
      for (const k of Object.keys(lastAx)) axFrom[k] = axNow[k];
      // The stage checklist is a nested object. Only numeric axes interpolate.
      for (const k of Object.keys(lastAx)) if (Number.isFinite(target[k])) lastAx[k]=target[k];
      axT0 = nowMs; axMs = Math.max(1, ms);
    }
    function stepAxes() {
      const p = Math.min(1, (nowMs - axT0) / axMs), e = 1 - Math.pow(1 - p, 3);
      for (const k of Object.keys(lastAx)) { const a = Math.log2(1 + axFrom[k]), b = Math.log2(1 + lastAx[k]); axNow[k] = Math.pow(2, a + (b - a) * e) - 1; }
    }
    function derived() {
      const m = L2(axNow.mem), th = L2(axNow.think), tk = L2(axNow.talk), has = book.chain.length > 0;
      return { wide: (.15 + .85 * (1 - Math.exp(-m / 3.4))) * (1 + .022 * Math.sin(nowMs / 1000 * .35)),
               deep: 1 - Math.exp(-(m * .6 + th * .5 + tk * .3) / 4.5), star: .15 + .85 * (1 - Math.exp(-th / 4)),
               dim: .72 + .28 * (1 - Math.exp(-m / 3)), bits: has ? .88 * Math.exp(-m / 2.2) : 1, coarse: Math.exp(-m / 1.4),
               flow: .55 + .45 * (1 - Math.exp(-tk / 5)) };
    }

    // ---------------------------------------------------------- 演出:条目亮一下、波、落点的波纹
    const fx = { owner: 0, kind: 0, t0: 0, ms: 1, site: null }, wave = { t0: -1, ms: FX_MS.wave };
    let impactUntil = -1;
    const spl = new Float32Array(32), splC = new Float32Array(24); let splAt = 0;
    function entryIndex(q) {
      if (!q) return -1;
      if (typeof q.index === "number") return q.index;
      if (q.id !== undefined && q.id !== null) { const i = book.entries.findIndex(e => e.id === q.id); if (i >= 0) return i; }
      if (q.text) { const t = String(q.text).slice(0, 24); return book.entries.findIndex(e => e.text.startsWith(t)); }
      return -1;
    }
    function playFx(kind, q) {
      if (kind === "wave") { wave.t0 = nowMs; return true; }
      const i = entryIndex(q);
      if (i < 0 || !FX[kind]) return false;
      fx.site = q && q.site || null;
      if (calm && fx.site) { fx.owner=0; return true; }
      fx.owner = i + 1; fx.kind = FX[kind]; fx.t0 = nowMs; fx.ms = (q && q.ms) || (fx.site ? 740 : FX_MS[kind]);
      return true;
    }
    function splash(u, amp, color, across=12) {
      const c = color ? (typeof color === "string" ? hex(color) : color) : theme().PAPER;
      spl.set([((u % 1) + 1) % 1, nowMs / 1000, amp === undefined ? 1 : amp, across], splAt * 4); splC.set(c, splAt * 3); splAt = (splAt + 1) % 8;
      if (across<10) impactUntil=nowMs+950;
    }

    // ---------------------------------------------------------- 画
    let clock = 0, intro = calm ? 0 : 1, focusTier = -1, focusGrp = -1, reading = -1, started = false, age = 0, last = 0, rate = 1, rateMul = 1, running = true;
    function uniforms(u) {
      const aspect = canvas.width / canvas.height, dist = fitDist(aspect), D = derived(), T = theme();
      vpNow = viewProj(aspect, dist);
      gl.uniformMatrix4fv(u.u_vp, false, new Float32Array(vpNow));
      gl.uniform2f(u.u_view, canvas.width, canvas.height);
      gl.uniform1f(u.u_journey, lastAx.stage);
      gl.uniform1f(u.u_time, clock); gl.uniform1f(u.u_now, nowMs / 1000); gl.uniform1f(u.u_intro, intro); gl.uniform1f(u.u_bits, D.bits); gl.uniform1f(u.u_dist, dist);
      gl.uniform1f(u.u_focal, canvas.height / 2 / Math.tan(FOV / 2) * view.czoom);
      gl.uniform1f(u.u_cols, book.cols); gl.uniform1f(u.u_tier, focusTier); gl.uniform1i(u.u_entry, reading + 1);
      gl.uniform1f(u.u_wide, D.wide); gl.uniform1f(u.u_deep, D.deep); gl.uniform1f(u.u_star, D.star); gl.uniform1f(u.u_dim, D.dim); gl.uniform1f(u.u_coarse, D.coarse);
      const wt = wave.t0 < 0 ? -1 : (nowMs - wave.t0) / wave.ms; gl.uniform1f(u.u_wave, wt < 0 || wt > 1 ? -1 : wt);
      gl.uniform1f(u.u_focus, focusGrp); gl.uniform1f(u.u_entryDim, pull.k > .05 ? .42 : .3);
      gl.uniform1fv(u.u_ax, new Float32Array([axNow.talk, axNow.mem, axNow.think, axNow.read, axNow.draw, axNow.days, axNow.firm, 0]));
      const ft = fx.owner ? (nowMs - fx.t0) / fx.ms : 0; gl.uniform3f(u.u_fx, ft > 1 ? 0 : fx.owner, ft, fx.kind);
      gl.uniform2f(u.u_fxSite,fx.site ? fx.site.u : -1,fx.site ? fx.site.s : 0);
      gl.uniform4fv(u.u_spl, spl); gl.uniform3fv(u.u_splC, splC);
      const dpr = canvas.width / Math.max(1, canvas.clientWidth);
      gl.uniform2f(u.u_detail, view.czoom, dpr);
      gl.uniform4f(u.u_lens, lens.x * dpr, (canvas.clientHeight - lens.y) * dpr, lens.k, lens.R * dpr);
      gl.uniform4f(u.u_pull, pull.owner, pull.u, pull.k, pull.du);
      gl.uniform4f(u.u_lane, laneSel.kind, laneSel.a, laneSel.b, laneSel.on && lens.k > .01 ? 1 : 0);
      gl.uniform4fv(u.u_zoomLane, zoomLane);
      gl.uniform4fv(u.u_readBox, passage.box); gl.uniform1f(u.u_readMix, passage.opacity);
      gl.uniform4f(u.u_pullAt, pull.dir[0], -pull.dir[1], pull.at[0] * dpr, (canvas.clientHeight - pull.at[1]) * dpr);
      gl.uniform3fv(u.u_gold, gold); gl.uniform3fv(u.u_hot, T.PAPER);
    }
    function bindTextures() {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pathTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlas.texture);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, textTex);
    }
    function drawCloud() {
      const D = derived(), macro=smooth(1.75,5.8,view.czoom), fog = (1-.87*macro)*(.14+.86*D.deep);
      if (fog < .005) return;
      gl.bindVertexArray(null); gl.useProgram(cloud);
      gl.uniformMatrix4fv(cloudU.u_vp, false, vpNow);
      gl.uniform3f(cloudU.u_shape, D.wide * (1 - (1-macro)*Math.max(0,4-lastAx.stage)*.14), D.deep, clock);
      gl.uniform1f(cloudU.u_flow, calm ? 0 : clock * .0012);
      gl.uniform1f(cloudU.u_macro, macro); gl.uniform4fv(cloudU.u_readBox, passage.box); gl.uniform1f(cloudU.u_readMix, passage.opacity);
      gl.uniform1f(cloudU.u_journey, lastAx.stage);
      gl.uniform1f(cloudU.u_strength, fog * (focusGrp < 0 && reading < 0 ? 1.55 : .48));
      const dpr = canvas.width / canvas.clientWidth;
      gl.uniform4f(cloudU.u_lens, lens.x*dpr, (canvas.clientHeight-lens.y)*dpr, lens.k, lens.R*dpr);
      gl.uniform2f(cloudU.u_core,0,0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 514, lastAx.stage>=6 && macro<.98 ? 24 : 16);
      if (nowMs<impactUntil) {
        // 只重画落点那一小块云面。纹路和河共用坐标、云纹理、颜料和镜头。
        const zoom=Math.max(1,view.czoom);
        gl.uniform2f(cloudU.u_span,.006/zoom,.45/zoom);
        for (let i=0; i<spl.length; i+=4) {
          const t=(nowMs/1000-spl[i+1])/.95;
          if (!spl[i+2] || spl[i+3]>=10 || t<0 || t>=1) continue;
          gl.uniform4f(cloudU.u_impact,spl[i],spl[i+3],t,spl[i+2]);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,18,4);
        }
        gl.uniform4f(cloudU.u_impact,0,0,0,0);
      }
      if (macro>.99) return;
      const radius = Math.min(canvas.width, canvas.height)*(.10+.015*lastAx.stage);
      gl.uniform2f(cloudU.u_core,2*radius/canvas.width,2*radius/canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (lastAx.stage===6 || lastAx.stage>=8) {
        const glow=radius*(lastAx.stage===6?.37:lastAx.stage===8?.78:.46);
        gl.uniform2f(cloudU.u_core,-2*glow/canvas.width,2*glow/canvas.height);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,lastAx.stage===6?1:2);
      }
    }
    let draws = 0, fps = 30, rasterScale = 1, meterTime = 0, meterFrames = 0, budgetTime = 0;
    function keepUp(dt, hz) {
      meterFrames++; meterTime += dt; budgetTime += 1 / hz;
      if (meterTime < 2) return;
      fps = meterFrames / meterTime;
      if (meterTime > budgetTime * 1.30) rasterScale = Math.max(.65, rasterScale - .12);
      meterFrames = meterTime = budgetTime = 0;
    }
    function draw(dt) {
      if (!resize()) return;
      draws++;
      age += dt; nowMs += dt * 1000;
      stepAxes();
      if (view.sway) {
        view.swayT += dt;
        const ramp = smooth(1.5, 5, view.swayT) * derived().deep;
        view.yaw = ramp * view.swayAmp * Math.sin(view.swayT * .32); view.pitch = ramp * view.swayAmp * .34 * Math.sin(view.swayT * .21 + .6);
      }
      const ease = calm ? 1 : 1 - Math.pow(.82, dt * 60);
      view.cyaw += (view.yaw - view.cyaw) * ease;
      view.cpitch += (view.pitch - view.cpitch) * ease;
      if (flight) {
        const t = smooth(0, flight.duration, nowMs - flight.start);
        view.czoom = flight.zoom * Math.pow(view.zoom / flight.zoom, t);
        // 同一粒子的投影随倍率线性移动。沿这条路推镜头,选中的字不会先冲出屏幕再滑回来。
        const span = view.zoom - flight.zoom, along = Math.abs(span) > .001 ? (view.czoom - flight.zoom) / span : t;
        view.cpanX = flight.x + (view.panX - flight.x) * along;
        view.cpanY = flight.y + (view.panY - flight.y) * along;
        if (t === 1) flight = null;
      } else {
        for (const k of ["zoom", "panX", "panY"]) view["c" + k] += (view[k] - view["c" + k]) * ease;
      }
      intro = calm ? 0 : 1 - smooth(.35, 1.6, age);
      view.ext += (extOf(grownOf(axNow), derived().wide) - view.ext) * (1 - Math.pow(.97, dt * 60));
      lens.k += (lens.target - lens.k) * (1 - Math.pow(.8, dt * 60));
      pull.k += (pull.target - pull.k) * (1 - Math.pow(.86, dt * 60));
      const want = (pull.target > 0 ? .68 : (reading >= 0 ? .22 : 1)*rateMul) / Math.pow(Math.max(1, view.czoom), 1.15) * derived().flow;
      rate += (want - rate) * ease;
      clock += dt * rate * (calm ? .35*(1-smooth(2.0,4.0,view.czoom)) : 1);
      if (view.zoom<1.6 && view.czoom<1.65 && (zoomLane[3] || passage.site)) { zoomLane[3]=0; clearPassage(); }
      if (passage.repick && passage.site && view.czoom>=2.0) {
        passage.repick=false;
        focusStrand(...siteOnScreen());
      }
      hoverTick();
      layoutPassage();
      ambientTick();
      gl.viewport(0, 0, canvas.width, canvas.height);
      const ground = theme().BG;
      gl.clearColor(ground[0], ground[1], ground[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(drawProg.p); uniforms(drawProg.u); bindTextures();
      drawMovingGrains();
      drawCloud();
      if (view.czoom < 2.2) {
        gl.useProgram(spine); gl.bindVertexArray(spineVao);
        gl.uniformMatrix4fv(spineVp, false, vpNow); gl.uniform1f(spineDeep, derived().deep);
        gl.uniform3fv(spineTint, theme().rim);
        gl.uniform1f(spineLight, .38 * (1 - smooth(1.1, 2.2, view.czoom)));
        gl.drawArrays(gl.LINE_STRIP, 0, 257);
      }
      gl.bindVertexArray(vao); gl.useProgram(drawProg.p);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shown);
      if (fx.owner && nowMs - fx.t0 > fx.ms) fx.owner = 0;
      paintHoverStrand();
      if (opts.onFrame) opts.onFrame(api);
    }
    let pageActive = true, frameId = 0, nextFrame = 0, fastUntil = 0;
    function interacting() { fastUntil = performance.now() + 550; }
    function canAnimate() { return running && started && pageActive && !document.hidden && document.hasFocus(); }
    function syncFrames() {
      if (!canAnimate()) {
        cancelAnimationFrame(frameId); frameId = 0;
      } else if (!frameId) {
        last = performance.now(); nextFrame = last;
        meterFrames = meterTime = budgetTime = 0;
        frameId = requestAnimationFrame(frame);
      }
    }
    function frame(now) {
      frameId = 0;
      if (!canAnimate()) return;
      const hz = calm ? 20 : (now < fastUntil || drag ? 60 : 30), period = 1000 / hz;
      if (now + 2.5 >= nextFrame) {
        const dt = (now - last) / 1000; last = now;
        nextFrame = Math.max(nextFrame + period, now + period * .35);
        draw(Math.max(0, Math.min(.1, dt)));
        if (dt > 0) keepUp(dt, hz);
      }
      if (canAnimate()) frameId = requestAnimationFrame(frame);
    }
    function detachFrames() {
      document.removeEventListener("visibilitychange", syncFrames);
      window.removeEventListener("blur", syncFrames);
      window.removeEventListener("focus", syncFrames);
    }
    document.addEventListener("visibilitychange", syncFrames);
    window.addEventListener("blur", syncFrames);
    window.addEventListener("focus", syncFrames);

    // ---------------------------------------------------------- 点到哪一条、∞ 上一点在屏幕的哪
    const pickBuf = { fb: null, color: null, depth: null, side: 0 };
    function pickAt(px, py, any, reach, minKind = 0) {   // 设备像素,y 朝上;返回条目、字位和命中的像素
      const w = canvas.width, h = canvas.height, R = reach || 5, size = R * 2 + 1;
      if (!pickBuf.fb) { pickBuf.fb = gl.createFramebuffer(); pickBuf.color = gl.createRenderbuffer(); pickBuf.depth = gl.createRenderbuffer(); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, pickBuf.fb);
      if (pickBuf.side < size) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, pickBuf.color); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, size, size);
        gl.bindRenderbuffer(gl.RENDERBUFFER, pickBuf.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, pickBuf.color);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pickBuf.depth);
        pickBuf.side = size;
      }
      const x = Math.round(px), y = Math.round(py), out = new Uint8Array(size * size * 4);
      gl.viewport(R - x, R - y, w, h);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      gl.bindVertexArray(vao);
      gl.useProgram(pickProg.p); uniforms(pickProg.u); gl.uniform1i(pickProg.u.u_pickLane, minKind);
      gl.uniform1f(pickProg.u.u_readMix,0); bindTextures();
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shown);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, out);
      gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      let best = [-1, -1], bestD = 1e9;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const o = (j * size + i) * 4, id = out[o] | out[o + 1] << 8 | out[o + 2] << 16;
        const d = (i-R)**2+(j-R)**2;
        if (!id || d>=bestD) continue;
        const e = entryOf(id - 1);
        if (e >= 0 || (any && bornJS((id - 1) * FIELDS) >= .5)) { best = [e, id - 1, x+i-R, y+j-R]; bestD = d; }
      }
      return best;
    }
    function bornJS(i) {
      const rank = field[i + 17], axis = field[i + 18], mode = field[i + 19];
      if (axis < -.5) return 1;
      const v = [axNow.talk, axNow.mem, axNow.think, axNow.read, axNow.draw, axNow.days, axNow.firm][Math.round(axis)] || 0;
      return mode < .5 ? smooth(rank - .35, rank, L2(v)) : smooth(rank - .9, rank, v);
    }
    function entryOf(id) {
      const i = id * FIELDS;
      if (bornJS(i) < .5) return -1;
      const fixed = field[i + 21];
      if (fixed > .5) return fixed - 1;
      const len = field[i + 12];
      if (!(len > 0)) return -1;
      const wraps = Math.floor(field[i] + field[i + 4] * clock);
      let k = (field[i + 13] + field[i + 14] * wraps) % len; if (k < 0) k += len;
      return book.owner[field[i + 11] + Math.floor(k)];
    }
    function uOfInst(id) {              // 这个字位此刻在 ∞ 上的哪儿(只有在河上流的才有)
      const i = id * FIELDS, kind = field[i + 20];
      if (![KIND.lane, KIND.dust, KIND.orbit, KIND.pearl].includes(Math.round(kind))) return -1;
      const f = ((field[i] + field[i + 4] * clock) % 1 + 1) % 1;
      return field[i + 3] > 0 ? field[i + 2] + f * field[i + 3] : f;
    }
    function fetchCpu(row, u) {
      const x = (u - Math.floor(u)) * SAMPLES, i = Math.floor(x), f = x - i, a = (row * SAMPLES + i) * 4, b = (row * SAMPLES + (i + 1) % SAMPLES) * 4, o = [];
      for (let k = 0; k < 4; k++) o.push(path.data[a + k] + (path.data[b + k] + (k === 1 && row === 1 && i === SAMPLES - 1 ? 2 * Math.PI : 0) - path.data[a + k]) * f);
      return o;
    }
    function toScreen(X, Y, Z) {
      const m = vpNow; if (!m) return null;
      const cx = m[0] * X + m[4] * Y + m[8] * Z + m[12], cy = m[1] * X + m[5] * Y + m[9] * Z + m[13], cw = m[3] * X + m[7] * Y + m[11] * Z + m[15];
      return [(cx / cw * .5 + .5) * canvas.clientWidth, (1 - (cy / cw * .5 + .5)) * canvas.clientHeight];
    }
    function project(u, s, layer, wmin, cloudFace=false) {   // 与字流和前层云面的顶点着色器共用同一套空间坐标
      if (!vpNow) return null;
      const D = derived(), p = fetchCpu(0, u), q = fetchCpu(1, u), w = q[0] * Math.max(D.wide, wmin || 0), th = q[1], k = q[0] / WMAX, ly = layer || 0;
      s=s || 0;
      const sw=s*(1+.07*Math.sin(2*th+ly*1.7)), drift=Math.sin(3*th-clock*.5+sw*3.5+ly*.9);
      const X = p[0] + p[2] * sw * w, Y = p[1] + p[3] * sw * w;
      const depth=cloudFace ? k*(6*drift+7*(1-s*s)) : k*(ly*15*(.65+.35*Math.cos(2*th))+7*drift);
      const Z = (78*Math.sin(2*th)+15*Math.sin(th)+depth)*D.deep + sw*3.2*w*Math.sin(th+.7);
      return toScreen(X, Y, Z);
    }
    function nearestU(x, y) {
      let best = 0, bd = 1e12;
      for (let i = 0; i < 400; i++) { const u = i / 400, p = project(u, 0); if (!p) break; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = u; } }
      return best;
    }
    const starXY = () => toScreen(0, 0, 0);
    const randU = () => { let u; do { u = Math.random(); } while (Math.abs(u - .25) < .05 || Math.abs(u - .75) < .05); return u; };   // 别落在正中交叉那里
    const mid = () => [canvas.clientWidth / 2, canvas.clientHeight / 2];

    // ---------------------------------------------------------- 悬停的局部画布
    const hoverLayer = { cv: null, ctx: null };
    (function mountOverlay() {
      const cv = document.createElement("canvas");
      cv.width=cv.height=1; cv.hidden=true;
      cv.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;z-index:" + (opts.overlayZ || 2) + ";";
      canvas.parentNode.insertBefore(cv, canvas.nextSibling);
      hoverLayer.cv = cv; hoverLayer.ctx = cv.getContext("2d");
    })();
    // 深处的一句话。字和纹饰只在条目、字体或版面变动时排一次。
    // 锚点存在缩放前的画面坐标里,推近、拖动、退回时仍然指向刚才那颗粒子。
    const passage = { entry: -1, site: null, cv: null, painted: null, source: null, layout: "", left: 0, top: 0, w: 0, h: 0,
                      opacity: 0, since: 0, repick: false, repositionAt: 0, box: new Float32Array(4) };
    function siteAt(x,y) {
      return [(2*x/canvas.clientWidth-1-view.cpanX)/view.czoom, (1-2*y/canvas.clientHeight-view.cpanY)/view.czoom];
    }
    function siteOnScreen(s=passage.site) {
      return [(1+s[0]*view.czoom+view.cpanX)*canvas.clientWidth/2, (1-s[1]*view.czoom-view.cpanY)*canvas.clientHeight/2];
    }
    function choosePassage(index,x,y) {
      const entry=book.entries[index];
      if (!entry || !entry.text.trim()) { clearPassage(); return; }
      if (passage.entry!==index) passage.since=nowMs;
      passage.entry=index; passage.site=siteAt(x,y); passage.repick=false;
    }
    function clearPassage() {
      passage.entry=-1; passage.site=null; passage.repick=false; passage.painted=null; passage.opacity=0; passage.repositionAt=0;
      if (passage.cv) passage.cv.hidden=true;
      showSource(null);
    }
    function showSource(entry) {
      if (passage.source===entry) return;
      passage.source=entry;
      if (opts.onPassage) opts.onPassage(entry);
    }
    function paintPassage(entry, width, height, dpr) {
      if (!passage.cv) {
        const cv=document.createElement("canvas"); cv.setAttribute("aria-hidden","true");
        cv.style.cssText="position:absolute;left:0;top:0;pointer-events:none;z-index:"+(opts.overlayZ || 2);
        hoverLayer.cv.after(cv); passage.cv=cv;
      }
      const cv=passage.cv, ctx=cv.getContext("2d"), pad=22;
      const size=Math.min(34,Math.max(21,Math.round(width*.029))), lineH=Math.round(size*1.52);
      const measure=Math.max(48,Math.min(590,width*.62,width-2*pad-20));
      const font="500 "+size+"px "+profile.font;
      ctx.font=font;
      const limit=height<300 ? 2 : 3, lines=excerptLines(ctx,entry.text,measure,limit);
      const lineW=Math.ceil(Math.max(1,...lines.map(line=>ctx.measureText(line).width)));
      const w=lineW+pad*2, h=38+lineH*lines.length;
      cv.width=Math.ceil(w*dpr); cv.height=Math.ceil(h*dpr); cv.style.width=w+"px"; cv.style.height=h+"px";
      ctx.scale(dpr,dpr); ctx.font=font; ctx.textBaseline="middle";
      ctx.fillStyle=entry.mended ? (opts.gold || "#f2c14e") : profile.ink;
      lines.forEach((line,i)=>ctx.fillText(line,pad,15+(i+.5)*lineH));
      // 纹饰只碰版心的边,正文由浏览器整行塑形,标点、连字、组合字符都随原句。
      const base=h-16, right=w-pad, accent=ctx.createLinearGradient(pad,0,right+1,0);
      accent.addColorStop(0,profile.accent); accent.addColorStop(.52,profile.body); accent.addColorStop(1,profile.shade);
      ctx.strokeStyle=accent; ctx.lineWidth=1.05; ctx.beginPath();
      if (profile===appearances.claude) {
        ctx.moveTo(pad,base); ctx.bezierCurveTo(pad+lineW*.19,base-3,right-lineW*.18,base+1,right,base-2);
        ctx.moveTo(pad+3,base+4); ctx.quadraticCurveTo(pad+20,base,pad+44,base-1);
        ctx.stroke(); ctx.fillStyle=profile.accent; ctx.beginPath();
        ctx.moveTo(pad-4,base+2); ctx.lineTo(pad+3,base-3); ctx.lineTo(pad,base+1); ctx.closePath(); ctx.fill();
      } else if (profile===appearances.codex) {
        ctx.moveTo(pad-8,29); ctx.lineTo(pad-8,14); ctx.lineTo(pad+11,14);
        ctx.moveTo(right+8,base-12); ctx.lineTo(right+8,base); ctx.lineTo(right-12,base);
        ctx.moveTo(pad,base+1); ctx.lineTo(pad+lineW*.29,base+1);
        ctx.moveTo(pad+5,base+4); ctx.lineTo(pad+lineW*.15,base+4); ctx.stroke();
      } else {
        ctx.moveTo(pad,base); ctx.bezierCurveTo(pad+lineW*.27,base-10,right-lineW*.35,base+8,right,base-3);
        ctx.moveTo(pad+lineW*.15,base); ctx.quadraticCurveTo(pad+lineW*.30,base+4,pad+lineW*.46,base-1); ctx.stroke();
        for (const [x,y,r] of [[.62,2,2.4],[.67,-2,1.5],[.78,1,1]]) {
          ctx.beginPath(); ctx.arc(pad+lineW*x,base+y,r,0,2*Math.PI); ctx.stroke();
        }
      }
      passage.w=w; passage.h=h;
    }
    function layoutPassage() {
      const w=canvas.clientWidth, h=canvas.clientHeight, entry=book.entries[passage.entry];
      let opacity=passage.site && entry ? smooth(4.15,6.2,view.czoom) : 0;
      let x=0,y=0;
      if (opacity>0) {
        [x,y]=siteOnScreen();
        const edge=Math.min(x,y,w-x,h-y);
        opacity*=smooth(-18,24,edge)*(calm ? 1 : smooth(0,220,nowMs-passage.since));
      }
      passage.opacity=opacity;
      showSource(opacity>.52 ? entry : null);
      if (opacity<.003) { if (passage.cv && !passage.cv.hidden) passage.cv.hidden=true; return; }
      const dpr=Math.min(2,window.devicePixelRatio||1), layout=[w,h,dpr,profile.mode].join("/");
      const repaint=!passage.painted || passage.painted.text!==entry.text || passage.painted.mended!==entry.mended || passage.layout!==layout;
      if (repaint) {
        paintPassage(entry,w,h,dpr); passage.painted=entry; passage.layout=layout;
      }
      const cv=passage.cv, snap=v=>Math.round(v*dpr)/dpr;
      const left=snap(Math.max(5,Math.min(w-passage.w-5,x-passage.w*.5)));
      const top=snap(Math.max(5,Math.min(h-passage.h-5,y-passage.h*.68)));
      const moved=cv.hidden || left!==passage.left || top!==passage.top || !cv.style.transform;
      if (moved) cv.style.transform="translate("+left+"px,"+top+"px)";
      passage.left=left; passage.top=top; cv.hidden=false;
      if (reading>=0 && opts.onPinLayout) {
        if (moved || repaint) passage.repositionAt=nowMs+100;
        else if (passage.repositionAt && nowMs>=passage.repositionAt) {
          passage.repositionAt=0; opts.onPinLayout(readingPoint(x,y));
        }
      }
      const alpha=(Math.round(opacity*100)/100).toString(); if (cv.style.opacity!==alpha) cv.style.opacity=alpha;
      const scale=canvas.width/w;
      passage.box.set([(left+passage.w*.5)*scale,(h-top-passage.h*.5)*scale,(passage.w*.54+14)*scale,(passage.h*.64+8)*scale]);
    }
    function overPassage(x,y) {
      return passage.opacity>.45 && x>=passage.left && y>=passage.top && x<=passage.left+passage.w && y<=passage.top+passage.h;
    }
    const rr = (a, b) => a + Math.random() * (b - a), pickOne = a => a[Math.floor(Math.random() * a.length)];
    function grainSprite(x, y, dx, dy, radius, tail, color, opacity) {
      if (opacity<.006) return;
      const length=Math.hypot(dx,dy) || 1;
      gl.uniform4f(grainU.u_ray,x,y,dx/length,dy/length);
      gl.uniform2f(grainU.u_size,radius,tail);
      gl.uniform4f(grainU.u_light,color[0],color[1],color[2],opacity);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }

    // 远空的坐标只轻微跟随镜头。流星先于云、脊线和字流绘制,每次只有一条短尾。
    let meteor=null;
    function startMeteor() {
      const left=Math.random()<.5;
      meteor={t0:nowMs,ms:rr(1550,2300),x:rr(.18,.82),y:rr(.13,.54),
              dx:(left ? -1 : 1)*rr(.07,.13),dy:rr(.035,.08),color:mix3(theme().rim,theme().line,.46)};
    }
    function drawMeteor(w,h) {
      const m=meteor, t=(nowMs-m.t0)/m.ms;
      if (t>=1) { meteor=null; return; }
      const unit=Math.min(w,h), px=unit*(m.dx*t+view.cpanX*.026+Math.sin(view.cyaw)*.035);
      const py=unit*(m.dy*t-view.cpanY*.020+Math.sin(view.cpitch)*.023);
      const visible=smooth(0,.16,t)*(1-smooth(.56,1,t))*(1-smooth(1.35,3.0,view.czoom));
      grainSprite(w*m.x+px,h*m.y+py,m.dx,m.dy,.92,Math.min(14,unit*.019),m.color,.32*visible);
    }

    const drops=[];
    function inflow(ev={}) {
      const kind=ev.kind || "mem";
      if (kind==="pass" || ev.family==="pass") {
        if (!calm) startMeteor();
        return "pass";
      }
      const u=ev.u ?? (view.czoom>=PAN_AT ? nearestU(...mid()) : randU());
      const site={u:(u%1+1)%1,s:ev.s ?? rr(-.5,.42)};
      if (calm) { if (ev.onArrive) ev.onArrive(site); return kind; }
      const T=theme(), paint=Array.isArray(ev.colors) && ev.colors.find(c=>typeof c==="string" && /^#[0-9a-f]{6}$/i.test(c));
      const pigment=ev.color || (kind==="draw" && paint);
      const color=pigment ? (typeof pigment==="string" ? hex(pigment) : pigment)
                          : kind==="mend" ? gold : kind==="talkA" || kind==="think" ? T.accent : T.rim;
      const target=project(site.u,site.s,0,0,true) || mid();
      const tangent=project(site.u+.002,site.s,0,0,true) || [target[0]+1,target[1]];
      const tx=tangent[0]-target[0], ty=tangent[1]-target[1], norm=Math.hypot(tx,ty) || 1;
      const w=canvas.clientWidth, h=canvas.clientHeight, center=starXY() || mid();
      let from=ev.from;
      if (!from) {
        if (kind==="think" || kind==="talkA") from=center;
        else if (kind==="talkU") from=[w*rr(.25,.75),h];
        else {
          const outside=(target[0]-center[0])*(-ty)+(target[1]-center[1])*tx;
          const side=outside<0 ? -1 : 1, skew=rr(-.7,.7);
          from=[target[0]+(-side*ty+tx*skew)/norm*100,target[1]+(side*tx+ty*skew)/norm*100];
        }
      }
      const dx=from[0]-target[0], dy=from[1]-target[1], distance=Math.hypot(dx,dy) || 1;
      const reach=Math.min(Math.max(48,Math.min(w,h)*rr(.15,.24)),160);
      // 起点留在可见天区。旋转、放大或改变窗宽时,轨迹的末端始终贴在同一块云面。
      const sx=Math.max(10,Math.min(w-10,target[0]+dx/distance*reach))-target[0];
      const sy=Math.max(10,Math.min(h-10,target[1]+dy/distance*reach))-target[1];
      // 短时间里来很多件时,较早的几滴融进底色,各自仍在真正落下的时刻完成。
      if (drops.length>=8) drops[drops.length-8].quiet=true;
      drops.push({site,kind,t0:nowMs,ms:rr(1450,1950)*(WARP ? .65 : 1),
        along:(sx*tx+sy*ty)/norm,across:(-sx*ty+sy*tx)/norm,reach,zoom:view.czoom,
        bend:rr(-.24,.24),color:mix3(color,T.PAPER,.23),endColor:mix3(T.line,T.rim,.24),onArrive:ev.onArrive});
      if (WARP) for (let k=0;k<Math.round(1800*FXWARP/50);k++) draw(.05);
      return kind;
    }
    function drawDrop(drop,t) {
      const site=drop.site, end=project(site.u,site.s,0,0,true), near=project(site.u+.002,site.s,0,0,true);
      if (!end || !near) return;
      let tx=near[0]-end[0], ty=near[1]-end[1];
      const norm=Math.hypot(tx,ty) || 1; tx/=norm; ty/=norm;
      const scale=Math.max(.42,Math.min(1.8,view.czoom/drop.zoom));
      const leaving=drop.kind==="forget", R=drop.reach;
      // 贝塞尔的最后一段与河相切。笔锋的弧度、晶面的走向和水的摆幅都留在同一条流线上。
      function at(time) {
        const a=leaving ? 1-time : time, b=1-a;
        const curve=profile===appearances.claude ? .17 : profile===appearances.codex ? .04 : -.10;
        const run=drop.along*b*b*(1+1.45*a)+R*(drop.bend+curve)*3*b*b*a-R*.14*3*b*a*a;
        let cross=drop.across*b*b*(1+1.15*a);
        if (profile===appearances.deepseek) cross+=R*.055*Math.sin(6.28*a)*4*a*b;
        return [end[0]+(tx*run-ty*cross)*scale,end[1]+(ty*run+tx*cross)*scale];
      }
      const p=at(t), prev=at(Math.max(0,t-.026)), depth=smooth(.10,.96,t);
      const opacity=smooth(0,.09,t)*(.09+.91*(1-depth))*(1-smooth(.88,1,t))*(1-.64*passage.opacity);
      const radius=leaving ? 1.25-.65*t : 2.85-2.19*depth;
      grainSprite(p[0],p[1],p[0]-prev[0],p[1]-prev[1],radius,leaving ? 2 : 1.2+10*(1-depth),
                  mix3(drop.color,drop.endColor,depth),opacity*(leaving ? .36 : .92));
    }
    function drawMovingGrains() {
      if (!meteor && !drops.length) return;
      gl.bindVertexArray(null); gl.useProgram(grain);
      gl.uniform2f(grainU.u_canvas,canvas.clientWidth,canvas.clientHeight);
      if (meteor) drawMeteor(canvas.clientWidth,canvas.clientHeight);
      for (let i=drops.length-1;i>=0;i--) {
        const drop=drops[i];
        if (!drop) continue;
        const t=(nowMs-drop.t0)/drop.ms;
        if (t<1) { if (!drop.quiet) drawDrop(drop,t); continue; }
        drops.splice(i,1);
        if (!drop.quiet && drop.kind!=="forget") splash(drop.site.u,.37,drop.endColor,drop.site.s);
        if (drop.onArrive) drop.onArrive(drop.site);
      }
    }
    // 挑起来的那一句:两头还在河里,中间拱起来,字从中间往两头一个个立起来;松开时倒着收回去
    function drawStrand(ctx) {
      const st = pull.strand, k = Math.min(1, pull.k);
      let A = project(st.u - st.du, st.s, st.layer, st.wmin), B = project(st.u + st.du, st.s, st.layer, st.wmin);
      if (!A || !B) return;
      const flat = Math.abs(B[0] - A[0]) >= Math.abs(B[1] - A[1]);
      if (flat ? B[0] < A[0] : B[1] < A[1]) [A, B] = [B, A];                 // 横的从左往右读,竖的从上往下读
      const H = 20*(1-Math.pow(1-k,3)), N=24, pts=[], acc=[0];
      for (let i = 0; i <= N; i++) {
        const t = i/N;
        let rise = 4*t*(1-t);
        if (profile === appearances.codex) rise = Math.min(1,t*4,(1-t)*4)*.83;
        if (profile === appearances.deepseek) rise *= .74+.24*Math.sin(t*6.283+(calm ? 0 : clock*.22));
        pts.push([A[0]+(B[0]-A[0])*t+st.dir[0]*H*rise, A[1]+(B[1]-A[1])*t+st.dir[1]*H*rise]);
        if (i) acc.push(acc[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
      }
      const len = acc[N], step = st.size * 1.06, room = Math.floor(len * .9 / step);
      let chars = st.chars; if (chars.length > room) chars = chars.slice(0, Math.max(1, room - 1)).concat("…");
      const n = chars.length, at = d => { let j = 1; while (j < N && acc[j] < d) j++; const f = (d - acc[j - 1]) / Math.max(1e-6, acc[j] - acc[j - 1]), p = pts[j - 1], q = pts[j]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[1] - p[1], q[0] - p[0])]; };
      const css = (c, a) => "rgba(" + c.map(v => Math.round(v * 255)).join(",") + "," + a + ")";
      ctx.globalCompositeOperation = "source-over";
      ctx.save(); ctx.translate(-st.dir[0]*6,-st.dir[1]*6);
      ctx.strokeStyle = css(theme().accent,.35*k); ctx.lineWidth=.75;
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
      if (profile === appearances.codex) {
        for (const p of [pts[6],pts[18]]) { ctx.beginPath(); ctx.moveTo(p[0],p[1]); ctx.lineTo(p[0]+st.dir[0]*3,p[1]+st.dir[1]*3); ctx.stroke(); }
      } else if (profile === appearances.deepseek) {
        for (const i of [5,18]) { const p=pts[i]; ctx.beginPath(); ctx.arc(p[0],p[1]+2,i===5 ? 1.4 : .9,0,2*Math.PI); ctx.stroke(); }
      } else {
        const p=at(len*(calm ? .82 : .12+.76*((nowMs*.00022)%1)));
        ctx.fillStyle=profile.accent; ctx.beginPath(); ctx.arc(p[0],p[1],1,0,Math.PI*2); ctx.fill();
      }
      ctx.restore();
      ctx.font = "500 " + st.size + "px " + profile.font; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.shadowColor = css(st.glow,.36); ctx.shadowBlur=1;
      for (let i = 0; i < n; i++) {
        const off = n > 1 ? Math.abs(i - (n - 1) / 2) / ((n - 1) / 2) : 0, show = Math.max(0, Math.min(1, (k * 1.3 - off) * 3.2));
        if (show <= 0) continue;
        const [x, y, ang] = at(len / 2 + (i - (n - 1) / 2) * step);
        let rot = flat ? ang : 0; if (rot > Math.PI / 2) rot -= Math.PI; if (rot < -Math.PI / 2) rot += Math.PI;
        ctx.save(); ctx.translate(x - st.dir[0] * 7 * (1 - show), y - st.dir[1] * 7 * (1 - show)); ctx.rotate(rot);
        ctx.fillStyle = css(st.color,.90*show*k); ctx.fillText(chars[i],0,0); ctx.restore();
      }
      ctx.shadowBlur = 0;
    }
    function paintHoverStrand() {
      const cv=hoverLayer.cv, st=pull.strand;
      if (!st || pull.k<.025) { if (!cv.hidden) cv.hidden=true; return; }
      const center=project(st.u,st.s,st.layer,st.wmin);
      if (!center) { cv.hidden=true; return; }
      const side=176, dpr=Math.min(2,window.devicePixelRatio || 1), pixels=Math.ceil(side*dpr);
      if (cv.width!==pixels) { cv.width=cv.height=pixels; cv.style.width=cv.style.height=side+"px"; }
      const x=Math.round(center[0]-side/2), y=Math.round(center[1]-side/2);
      cv.style.transform="translate("+x+"px,"+y+"px)"; cv.hidden=false;
      const ctx=hoverLayer.ctx;
      ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,side,side);
      ctx.save(); ctx.translate(-x,-y); drawStrand(ctx); ctx.restore();
    }

    // ---------------------------------------------------------- 悬停:放大镜、停一会儿拉出来
    const lens = { x: -999, y: -999, k: 0, target: 0, R: opts.lensR || 40, on: opts.lens !== false };
    const pull = { owner: 0, u: 0, k: 0, target: 0, on: opts.pull !== false, entry: -1, at: [0, 0], du: .05, dir: [0, -1], strand: null };
    const laneSel = { kind: 0, a: 0, b: 0, on: false, t: -1e9, at: [0, 0] };   // 放大镜对着的那一股
    const zoomLane = new Float32Array(4);
    let lastZoomPick = -Infinity;
    function focusStrand(x, y, preset=false) {
      if (!vpNow || !shown) return;
      const dpr = canvas.width / canvas.clientWidth;
      const px=x*dpr, py=canvas.height-y*dpr;
      let hit=pickAt(px,py,false,Math.ceil(12*dpr),2);
      if (hit[0]<0 && book.chain.length) hit=pickAt(px,py,false,Math.ceil((preset ? 30 : 10)*dpr),1);
      const [entry,id]=hit;
      const lane = id < 0 ? null : laneOf(id);
      zoomLane.set(lane ? [...lane, 1] : [0, 0, 0, 0]);
      if (entry>=0) choosePassage(reading>=0 ? reading : entry,hit[2]/dpr,(canvas.height-hit[3])/dpr);
      else if (reading<0) clearPassage();
      lastZoomPick = nowMs;
    }
    let lastMove = 0, drag = null, moved = 0, nativePinch = null, touchPinch = null, macroHover = false, hoverOn = opts.hover !== false;
    const touches = new Map();
    const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    function release() {
      if (pull.target === 0 && pull.entry < 0) return;
      pull.target = 0; pull.entry = -1; pull.previewLane=null;
      if (opts.onHover) opts.onHover(null);
    }
    function laneOf(id) {                 // 这个字位在哪一股上:种类 + 认它的两个数(和着色器里的 key 一样)
      const i = id * FIELDS, kind = Math.round(field[i + 20]);
      if (kind === KIND.lane || kind === KIND.orbit || kind === KIND.echo) return [kind, field[i + 1], field[i + 7]];
      if (kind === KIND.arc) return [kind, field[i + 1], field[i + 2]];
      if (kind === KIND.crown) return [kind, field[i + 1], field[i + 3]];
      return null;
    }
    function pickLane(x, y) {
      if (!vpNow || !shown) return;
      const dpr = canvas.width / canvas.clientWidth, [, id] = pickAt(x * dpr, canvas.height - y * dpr, true), k = id >= 0 ? laneOf(id) : null;
      if (k) { laneSel.kind = k[0]; laneSel.a = k[1]; laneSel.b = k[2]; laneSel.on = true; laneSel.at = [x, y]; }
      else if (Math.hypot(x - laneSel.at[0], y - laneSel.at[1]) > lens.R * .5) laneSel.on = false;
    }
    function strandOf(e, id) {            // 挑起来的那一句:沿着那一股取一段,往外(背着星)拱成一道弧
      const i = id * FIELDS, kind = Math.round(field[i + 20]), s = field[i + 1], layer = field[i + 7], wmin = kind === KIND.orbit ? .85 : 0, u = pull.u;
      const a = project(u - .01, s, layer, wmin), b = project(u + .01, s, layer, wmin), P = project(u, s, layer, wmin), C = starXY() || mid();
      if (!a || !b || !P) return null;
      const per = Math.hypot(b[0] - a[0], b[1] - a[1]) / .02;
      const du=Math.min(.057,60/Math.max(1,per));
      let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const nn = Math.hypot(nx, ny) || 1; nx /= nn; ny /= nn;
      if ((P[0] - C[0]) * nx + (P[1] - C[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const en = book.entries[e], T = theme(), tier = en.tier === "talk" ? "talkA" : en.tier;
      const head = en.tier === "talk" && en.title ? en.title + "：" : en.tier === "mid" && en.title ? en.title + "  " : "";
      const chars = [...(head + String(en.text || "").replace(/\s+/g, " ").trim())];
      if (!chars.length) return null;
      return { u, s, layer, wmin, du, dir: [nx, ny], chars, color: en.mended ? gold : T.PAPER, glow: T[tier] || T.line, size: 12.5 };
    }
    function hoverTick() {
      if (macroHover && !drag && reading<0 && view.czoom>=3.9 && nowMs-lastMove>=440) {
        macroHover=false;
        if (overPassage(lens.x,lens.y)) return;
        const scale=canvas.width/canvas.clientWidth, [entry,id]=pickAt(lens.x*scale,canvas.height-lens.y*scale,false,Math.ceil(7*scale));
        if (entry>=0) {
          pull.entry=entry; pull.at=[lens.x,lens.y]; pull.previewLane=laneOf(id);
          pull.target=pull.k=0; pull.strand=null;
        }
        if (opts.onHover) opts.onHover(entry<0 ? null : {entry:book.entries[entry],index:entry,x:lens.x,y:lens.y});
        return;
      }
      if (!hoverOn || drag || !pull.on || pull.entry >= 0 || lens.target <= 0) return;
      if (nowMs - lastMove < 380 || lens.k < .5) return;
      lastMove = nowMs + 1e9;                         // 找到了就不再试
      const dpr = canvas.width / canvas.clientWidth, [e, id] = pickAt(lens.x * dpr, canvas.height - lens.y * dpr, false, Math.round(9 * dpr));
      if (e < 0) { lastMove = nowMs - 80; return; }   // 鼠标下是没字的 0101:过 0.3 秒再找一次
      pull.entry = e; pull.owner = e + 1; pull.u = uOfInst(id); pull.target = pull.u >= 0 ? 1 : .001; pull.at = [lens.x, lens.y];
      pull.strand = pull.u >= 0 ? strandOf(e, id) : null;
      if (pull.strand) { pull.dir = pull.strand.dir; pull.du = pull.strand.du; lens.target = 0; }      // 挑起来的时候放大镜收起
      const lk = laneOf(id); pull.previewLane=lk;
      if (lk) { laneSel.kind = lk[0]; laneSel.a = lk[1]; laneSel.b = lk[2]; laneSel.on = true; laneSel.at = [lens.x, lens.y]; }
      if (opts.onHover) opts.onHover({ entry: book.entries[e], index: e, x: lens.x, y: lens.y, dir: pull.strand ? pull.strand.dir.slice() : null });
    }
    canvas.addEventListener("pointermove", e => {
      const [x, y] = local(e);
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, [x,y]);
        if (touchPinch) {
          const {center, distance} = twoFingers();
          zoomAt(touchPinch.zoom * distance / touchPinch.distance, ...siteOnScreen(touchPinch.site), false, center);
          return;
        }
      }
      if (drag) {
        interacting();
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
        if (moved < 4) return;
        if (dx || dy) drag.resumed=false;
        view.touched = true; view.sway = false;
        if (drag.pan) { view.panX += dx * 2 / canvas.clientWidth; view.panY -= dy * 2 / canvas.clientHeight; clampPan(); }
        else { view.yaw += dx * .006; view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + dy * .006)); }
        return;
      }
      if (!hoverOn) return;
      lens.x = x; lens.y = y;
      if (view.zoom>=3.9 || reading>=0) {
        lens.target=0;
        const inside=overPassage(x,y);
        if (reading>=0 || inside || Math.hypot(x-pull.at[0],y-pull.at[1])>9) release();
        macroHover=reading<0 && pull.entry<0 && !inside; lastMove=nowMs; return;
      }
      if (pull.entry >= 0 && Math.hypot(x - pull.at[0], y - pull.at[1]) > lens.R*.72) release();
      lens.target = lens.on && pull.entry < 0 ? 1 : 0;
      if (pull.entry < 0) lastMove = nowMs;
      if (lens.on && pull.entry < 0 && nowMs - laneSel.t > 60) { laneSel.t = nowMs; pickLane(x, y); }
    });
    canvas.addEventListener("pointerleave", () => { macroHover=false; lens.target = 0; laneSel.on = false; release(); if (opts.onHover && reading<0) opts.onHover(null); });
    function twoFingers() {
      const [a,b] = touches.values();
      return {center:[(a[0]+b[0])/2,(a[1]+b[1])/2], distance:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))};
    }
    function startTouchPinch() {
      const {center,distance}=twoFingers();
      touchPinch={site:siteAt(...center),zoom:view.czoom,distance};
      drag=null; moved=4; lens.target=0;
    }
    canvas.addEventListener("pointerdown", e => {
      if (e.button!==0) return;
      const [x,y]=local(e), hinted=Math.hypot(x-pull.at[0],y-pull.at[1])<=9 ? book.entries[pull.entry] : null;
      const lane=pull.previewLane;
      macroHover=false; release(); canvas.setPointerCapture(e.pointerId);
      if (flight) { flight=null; view.zoom=view.czoom; view.panX=view.cpanX; view.panY=view.cpanY; }
      if (e.pointerType==="touch") {
        touches.set(e.pointerId,local(e));
        if (touches.size>=2) { if (!touchPinch) startTouchPinch(); return; }
      }
      drag = { x:e.clientX, y:e.clientY, pan:e.shiftKey || view.zoom>=PAN_AT, hinted, lane }; moved=0;
    });
    function readingPoint(x,y) {
      return {x,y,avoid:passage.opacity>.45 ? [passage.left,passage.top,passage.w,passage.h] : null};
    }
    function selectReading(i,x,y,lane) {
      reading=i;
      if (i>=0 && view.czoom>=3.9 && !overPassage(x,y)) {
        choosePassage(i,x,y);
        if (lane!==undefined) zoomLane.set(lane ? [...lane,1] : [0,0,0,0]);
      }
      if (opts.onRead) opts.onRead(i>=0 ? book.entries[i] : null,i,readingPoint(x,y));
    }
    function pinPassage() {
      if (passage.opacity>.45) selectReading(passage.entry,...siteOnScreen());
    }
    function endTouch(e) {
      if (!touches.delete(e.pointerId) || !touchPinch) return false;
      if (touches.size>=2) startTouchPinch();
      else {
        touchPinch=null; drag=null;
        if (touches.size) {
          const [p]=touches.values(), r=canvas.getBoundingClientRect();
          drag={x:p[0]+r.left,y:p[1]+r.top,pan:true,resumed:true};
          moved=4;
        }
      }
      return true;
    }
    canvas.addEventListener("pointerup", e => {
      if (endTouch(e)) return;
      if (drag && drag.pan && !drag.resumed && moved >= 4 && view.zoom >= 2.2 && reading<0) focusStrand(...local(e));
      if (drag && moved < 4) {
        const [x,y]=local(e), dpr=canvas.width/canvas.clientWidth;
        const hint=drag.hinted ? book.entries.indexOf(drag.hinted) : -1;
        if (overPassage(x,y)) selectReading(passage.entry,x,y);
        else if (hint>=0) selectReading(hint,x,y,drag.lane);
        else {
          const [i,id]=pickAt(x*dpr,canvas.height-y*dpr,false,Math.ceil(5*dpr));
          if (i>=0 || reading>=0) selectReading(i,x,y,id>=0 ? laneOf(id) : null);
        }
      }
      drag = null; lastMove = nowMs;
    });
    canvas.addEventListener("pointercancel", e => { if (!endTouch(e)) drag=null; });
    canvas.addEventListener("wheel", e => {
      e.preventDefault();
      if (e.ctrlKey && nativePinch!==null) return;
      const scale=e.deltaMode===1 ? 16 : e.deltaMode===2 ? canvas.clientHeight : 1;
      zoomAt(view.zoom*Math.exp(-e.deltaY*scale/(e.ctrlKey ? 100 : 500)),...local(e));
    }, { passive: false });
    canvas.addEventListener("gesturestart", e => { e.preventDefault(); nativePinch = view.czoom; });
    canvas.addEventListener("gesturechange", e => { e.preventDefault(); if (!touchPinch && nativePinch!==null) zoomAt(nativePinch * e.scale, ...local(e)); });
    canvas.addEventListener("gestureend", e => { e.preventDefault(); nativePinch=null; });
    function zoomAt(next, x, y, center = false, destination = null) {
      interacting();
      flight=null;
      view.sway = false; view.touched = true;
      next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
      if (next>=2.0) {
        const peek=view.czoom>=3.9 && next>view.zoom && reading<0 && Math.hypot(x-pull.at[0],y-pull.at[1])<=9 ? pull.entry : -1;
        const lane=pull.previewLane;
        macroHover=false; lens.target=0; laneSel.on=false; release();
        const site=passage.site && siteOnScreen();
        const newCenter=center && site && Math.hypot(site[0]-x,site[1]-y)>8 && !overPassage(x,y);
        if (peek>=0 && book.entries[peek].text.trim()) {
          choosePassage(peek,x,y); zoomLane.set(lane ? [...lane,1] : [0,0,0,0]);
        } else if (view.zoom<2.0 || (!site && nowMs-lastZoomPick>250) || newCenter) {
          focusStrand(x,y,center);
          if (center && passage.site) [x,y]=siteOnScreen();
          else if (center && book.chain.length) { passage.site=siteAt(x,y); passage.repick=true; }
        }
      }
      const source=siteAt(x,y), end=destination || [x,y];
      view.panX=(center ? 0 : 2*end[0]/canvas.clientWidth-1) - source[0]*next;
      view.panY=(center ? 0 : 1-2*end[1]/canvas.clientHeight) - source[1]*next;
      view.zoom = next; clampPan();
      if (center) easeToPreset();
    }
    function zoomToStrand(next) {
      const p=passage.site ? siteOnScreen() : project(.13,-.12);
      if (p) zoomAt(next,p[0],p[1],true);
    }
    canvas.tabIndex=0;
    canvas.addEventListener("keydown",e=>{
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key==="+" || e.key==="=") zoomToStrand(view.zoom*1.4);
      else if (e.key==="-") zoomToStrand(view.zoom/1.4);
      else if (e.key==="0" || e.key==="Home") api.front();
      else if (e.key==="Enter" && passage.opacity>.45) pinPassage();
      else return;
      e.preventDefault();
    });

    // ---------------------------------------------------------- 平时的变化
    const amb = { on: opts.ambient !== false, next: { glint: 3, comet: 16, recall: 8, current: 12 } };
    function ambientTick() {
      if (!amb.on || calm || pull.entry >= 0 || reading>=0 || passage.opacity>.35) return;
      const t = nowMs / 1000;
      if (t > amb.next.glint) { splash(Math.random(),rr(.12,.26),theme().rim); amb.next.glint=t+rr(7,14); }
      if (t > amb.next.current) { rateMul = rr(.78, 1.22); amb.next.current = t + rr(10, 22); }
      if (t > amb.next.comet) { if (L2(axNow.read)>3 && view.czoom<2) startMeteor(); amb.next.comet=t+rr(22,42); }
      if (t > amb.next.recall && !fx.owner) {
        const pool = book.entries.map((e, i) => [e, i]).filter(([e]) => e.tier === "long" || e.tier === "short" || e.tier === "think");
        if (pool.length) { const [e, i] = pickOne(pool); playFx("surface", { index: i }); if (opts.onAmbient) opts.onAmbient("recall", e); }
        amb.next.recall = t + rr(16, 30);
      }
    }

    const api = {
      show(msg) {
        const next = msg.who ? appearance(msg.who) : profile;
        const swap = started && next !== profile;
        const displayed=book.entries[passage.entry], pinned=book.entries[reading], oldSite=passage.site;
        if (!swap && pull.entry>=0) { release(); pull.k=0; pull.strand=null; }
        if (swap) {
          meteor=null; drops.length=0; impactUntil=-1;
          release(); pull.k = pull.target = pull.owner = 0; pull.strand = null;
          lens.k = lens.target = 0; laneSel.on = false;
          hoverLayer.cv.hidden=true;
          fx.owner=0; fx.site=null; wave.t0=-1; spl.fill(0);
          clearPassage(); passage.site=oldSite; passage.repick=!!oldSite; macroHover=false;
        }
        profile = next;
        if (swap || !started) { applyMaterial(); useAtlas(profile.font); }
        loadBook(msg);
        const target = Object.assign({ stage: 1, talk: 0, mem: 0, firm: 0, think: 0, read: 0, draw: 0, days: 0 }, msg.axes || {});
        const before = grownOf(lastAx), first = !started;
        setAxes(target, first ? (calm ? 1 : (msg.growMs === undefined ? 2600 : msg.growMs)) : (msg.growMs === undefined ? 1500 : msg.growMs));
        buildField(countsOf(target));
        const locate = old => !old || swap ? -1 : book.entries.findIndex(e=>e.tier===old.tier && (old.id!=null ? e.id===old.id : e.text===old.text && e.title===old.title));
        reading=locate(pinned);
        if (displayed && !swap) {
          const index=locate(displayed);
          if (index<0 || !book.entries[index].text.trim()) { clearPassage(); zoomLane[3]=0; }
          else passage.entry=index;
        }
        if (!swap && pinned && opts.onRead) {
          if (reading<0) opts.onRead(null,-1);
          else if (pinned.text!==book.entries[reading].text) opts.onRead(book.entries[reading],reading,passage.site ? readingPoint(...siteOnScreen()) : undefined);
        }
        if (!first && !swap && opts.onLevel) {
          const after = grownOf(target);
          for (const k of Object.keys(after)) if (after[k] > before[k]) opts.onLevel({ what: k, from: before[k], to: after[k], axes: target });
        }
        if (first) { started = true; nowMs = 0; syncFrames(); }
        if (WARP) for (let k = 0; k < WARP * 20; k++) draw(.05);
        return true;
      },
      inflow, splash, fx: playFx,
      focus(name) { focusGrp = name && GROUP[name] !== undefined ? GROUP[name] : -1; },
      lens(on) { lens.on = !!on; if (!on) lens.target = 0; },
      pull(on) { pull.on = !!on; if (!on) release(); },
      ambient(on) { amb.on = !!on; },
      read(i) {
        const index=typeof i==="number" ? i : entryIndex(i);
        reading=book.entries[index] ? index : -1;
        if (reading>=0 && passage.site) choosePassage(reading,...siteOnScreen());
        return reading;
      },
      front() {
        interacting(); macroHover=false; release(); lens.target=0;
        if (reading>=0) selectReading(-1,0,0);
        view.sway=false; view.touched=true; view.yaw=view.pitch=view.panX=view.panY=0; view.zoom=1;
        easeToPreset();
      },
      zoomAt, zoomToStrand, pinPassage,
      zoomBy(by) { zoomAt(view.zoom * by, canvas.clientWidth / 2, canvas.clientHeight / 2); },
      project, nearestU, star: starXY, entries: () => book.entries, levels: () => grownOf(lastAx), steps: STEP, axes: () => Object.assign({}, lastAx),
      active(on) { pageActive = !!on; syncFrames(); },
      stop() { running = false; syncFrames(); detachFrames(); }, step(dt) { draw(dt === undefined ? 1 / 60 : dt); },
      debug: () => ({ fps, draws, total, shown, built, clock, intro, zoom: view.czoom, reading, passage: passage.entry, passageOpacity: passage.opacity, entries: book.entries.length, chars: book.chain.length, fx: fx.owner, flying: drops.filter(d=>!d.quiet).length, meteor: !!meteor, axes: Object.assign({}, axNow), pull: pull.entry, lens: lens.k, pullK: pull.k, strand: !!pull.strand, lane: laneSel.on ? [laneSel.kind, laneSel.a, laneSel.b] : null }),
      view, canvas,
    };
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); running = false; clearPassage(); syncFrames(); detachFrames(); if (opts.onLost) opts.onLost(); });
    return api;
  }

  window.RING3 = { mount, appearance, styleStage, TIERS, MARKS, STEP, countsOf, grownOf };
})();
