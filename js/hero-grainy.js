/* =========================================================
   Hero 背景: grainy-blur-studio の WebGL 描画をサイト上でそのまま動かす
   （動画を書き出す代わりに、ブラウザで毎フレーム描く）

   ・シェーダーは ~/Desktop/grainy-blur-studio/grainy-blur-studio.html からそのまま移植
   ・WebGL2 が使えない / 失敗したときは、CSS の背景に置いたポスター画像のまま
   ・Hero が画面外、タブ非表示のときは止める。「視差効果を減らす」設定では静止画
   ========================================================= */
(() => {
  /* ▼ grainy-blur-studio の「設定（JSON）」→「コピー」した内容を、そのまま貼り付けて置き換える
     （今の値は書き出し動画のフレームから推定したもの） */
  const SETTINGS = {
    seed: 1,
    bg: "#f0f0f0",
    transparent: false,
    flicker: false,
    colors: { "#d8dee1": "#cccccc" },
    objs: {},
    blur: 70,
    ink: 3,
    grainSize: 1.2,
    amount: 0.15,
    gamma: 1,
    noise: 0.03,
    fade: 0,
    angle: 90,
    pos: 0.62,
    soft: 0.8,
    scatter: 0,
    edge: 1,
    pad: 0.06,
    flow: 0.6,
    fscale: 650,
    fdir: 270,
    fspeed: 0.5,
    warp: 60,
    wscale: 300,
    loop: 20,
  };

  /* 形の SVG（assets/hero-grainy.svg と同じ内容）。file:// で開いても読めるよう、ファイルを読み込まずに直接書く。
     形を変えるときは、ここを新しい SVG の中身に置き換える */
  const SVG_SOURCE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1982.75 1352.42">
  <defs><clipPath id="clippath"><rect y="43.38" width="1919.82" height="1082.7" fill="none"/></clipPath></defs>
  <g clip-path="url(#clippath)">
    <ellipse fill="#d8dee1" cx="1301.29" cy="676.21" rx="676.07" ry="681.47" transform="translate(476.7983 1888.9891) rotate(-83.2492)"/>
  </g>
</svg>`;
  /* 描く長辺の上限(px)。粒の大きさは長辺に比例して決まるので、ここを下げても見た目の粒の大きさは同じで、
     細かさ（くっきり具合）だけが落ちる。重い端末向けに軽くしたいときはここを下げる */
  const MAX_L = 2000;
  const FPS = 30;

  const canvas = document.querySelector("canvas.hero__grain");
  if (!canvas) return;
  const hero = canvas.closest(".hero") || canvas.parentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ツールの初期値 → 貼り付けた設定 の順で上書き
  const P = {
    seed: 1, bg: "#f4f1ea", transparent: false, flicker: false, colors: {}, objs: {},
    blur: 60, ink: 1.8, grainSize: 1.6, amount: 0.6, gamma: 1, noise: 0.06,
    fade: 0.7, angle: 90, pos: 0.62, soft: 0.8, scatter: 0, edge: 1, pad: 0.18,
    flow: 0, fscale: 300, fdir: 270, fspeed: 0, warp: 0, wscale: 240, loop: 8,
    ...SETTINGS,
  };
  // SVG が1オブジェクトなので、オブジェクト個別の設定は「全体」のものだけ使う
  Object.assign(P, (P.objs && P.objs["全体"]) || {});

  /* ---------- シェーダー（grainy-blur-studio と同じ） ---------- */
  const VS = `#version 300 es
in vec2 p;out vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0,1);}`;
  const FS_COPY = `#version 300 es
precision highp float;in vec2 uv;uniform sampler2D t;out vec4 o;void main(){o=texture(t,uv);}`;
  const FS_BLUR = `#version 300 es
precision highp float;in vec2 uv;uniform sampler2D t;uniform vec2 dir;uniform float sigma;out vec4 o;
void main(){int r=int(ceil(sigma*3.));vec4 s=vec4(0);float ws=0.;
for(int i=-64;i<=64;i++){if(i<-r||i>r)continue;float x=float(i);float w=exp(-(x*x)/(2.*sigma*sigma));
s+=texture(t,uv+dir*x)*w;ws+=w;}o=s/ws;}`;
  const HASH = `uint h(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v.x^v.y^v.z;}`;
  const FS_WARP = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform vec2 res,lp,fv;uniform float k,wscale,fscale,fph,lofs;
${HASH}
float h4(ivec4 c){return float(h(uvec3(ivec2(c.xy),h(uvec3(uvec2(c.zw),777u))))&0xffffffu)/16777216.;}
float vn4(vec4 x){vec4 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);ivec4 b=ivec4(i);float r=0.;
  for(int n=0;n<16;n++){ivec4 c=ivec4(n&1,(n>>1)&1,(n>>2)&1,(n>>3)&1);vec4 w=mix(1.-f,f,vec4(c));r+=h4(b+c)*w.x*w.y*w.z*w.w;}
  return r;}
float pat(vec2 s,vec4 l){vec2 q=vec2(vn4(vec4(s,0,0)+l),vn4(vec4(s+vec2(5.2,1.3),3.1,-2.2)+l.zwxy));
  return .65*vn4(vec4(s+3.*q+vec2(1.7,9.2),0,0)+l.yxzw)+.35*vn4(vec4(2.*s+3.*q+vec2(8.3,2.8),4.4,0)+l);}
void main(){
  vec2 p=uv*res/(k*wscale)+lofs;
  vec2 d=vec2(vn4(vec4(p,lp)),vn4(vec4(p+vec2(31.4,-12.7),lp+vec2(5.2,9.1))))-.5;
  d+=.5*(vec2(vn4(vec4(p*2.1+vec2(-7.3,4.1),lp+vec2(2.7,-3.3))),vn4(vec4(p*2.1+vec2(11.9,23.5),lp+vec2(-8.4,1.6))))-.5);
  vec2 s=uv*res/(k*fscale)+lofs*1.3;vec4 l=vec4(lp*1.7,0,0);
  float m;
  if(dot(fv,fv)>0.){float p1=fract(fph),p2=fract(fph+.5);m=mix(pat(s-fv*p2,l),pat(s-fv*p1,l),1.-abs(2.*p1-1.));}
  else m=pat(s,l);
  o=vec4(clamp(d/1.5+.5,0.,1.),smoothstep(.2,.8,m),1);
}`;
  const FS_FINAL = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;
uniform sampler2D t,wt;uniform vec2 res;uniform float grainPx,amount,gamma,ink,noise,fade,angle,pos,soft,seed,warpPx,scatterPx,edge,flow;
${HASH}
float rnd(vec2 c,float s){return float(h(uvec3(ivec3(ivec2(c),int(s))))&0xffffffu)/16777216.;}
float vn(vec2 x,float s){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(rnd(i,s),rnd(i+vec2(1,0),s),f.x),mix(rnd(i+vec2(0,1),s),rnd(i+vec2(1,1),s),f.x),f.y);}
void main(){
  vec2 fc=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);
  vec2 wd=(texture(wt,uv).xy-.5)*3.*warpPx;
  vec2 jc=floor(fc/max(grainPx*.5,.5));float r1=rnd(jc,seed+53.),r2=rnd(jc,seed+71.);
  float a0=clamp(texture(t,uv+wd/res).a*ink,0.,1.);
  float rr=scatterPx*(pow(r1,1.5)+edge*(1.-a0));
  vec2 su=uv+(wd+rr*vec2(cos(6.2832*r2),sin(6.2832*r2)))/res;
  vec4 b=texture(t,su);float a=b.a;vec3 col=a>1e-4?b.rgb/a:vec3(0);
  vec2 q=vec2(su.x,1.-su.y)-.5;vec2 d=vec2(cos(radians(angle)),sin(radians(angle)));
  float ext=.5*(abs(d.x)*res.x+abs(d.y)*res.y)/max(res.x,res.y);
  float tt=dot(q*res/max(res.x,res.y),d)/(2.*ext)+.5;
  float f=1.-fade*smoothstep(pos-soft*.5,pos+soft*.5,tt);
  float den=clamp(a*ink,0.,1.)*f;
  den=clamp(den*mix(1.,2.*texture(wt,su).z,flow),0.,1.);
  float r=mix(vn(fc/grainPx,seed),rnd(floor(fc/(grainPx*.5)),seed+31.),.3);
  r=clamp((r-.5)*1.7+.5,0.,1.);
  float st=clamp((pow(den,gamma)-r)/max(fwidth(r),1e-3)+.5,0.,1.)*smoothstep(0.,.03,den);
  float al=clamp(mix(den,st,amount),0.,1.);
  float n=(rnd(floor(fc/max(grainPx*.6,1.)),seed+97.)-.5)*noise;
  o=vec4(clamp(col+n,0.,1.)*al,al);
}`;
  const FS_BG = `#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform vec2 res;uniform float grainPx,noise,seed,transparent;uniform vec3 bg;
${HASH}
float rnd(vec2 c,float s){return float(h(uvec3(ivec3(ivec2(c),int(s))))&0xffffffu)/16777216.;}
void main(){vec2 fc=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y);
  float n=(rnd(floor(fc/max(grainPx*.6,1.)),seed+97.)-.5)*noise;
  o=transparent>.5?vec4(0):vec4(clamp(bg+n,0.,1.),1);}`;

  /* ---------- レンダラー（grainy-blur-studio の Renderer を1オブジェクト用に整理） ---------- */
  class Renderer {
    constructor(cv) {
      const gl = cv.getContext("webgl2", { premultipliedAlpha: true, antialias: false, alpha: true });
      if (!gl) throw new Error("WebGL2 unavailable");
      this.gl = gl;
      this.canvas = cv;
      this.half = !!gl.getExtension("EXT_color_buffer_float");
      const mk = (fs) => {
        const p = gl.createProgram();
        [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]].forEach(([ty, src]) => {
          const s = gl.createShader(ty);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
          gl.attachShader(p, s);
        });
        gl.bindAttribLocation(p, 0, "p");
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        const u = {};
        const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) {
          const k = gl.getActiveUniform(p, i).name;
          u[k] = gl.getUniformLocation(p, k);
        }
        return { p, u };
      };
      this.copy = mk(FS_COPY);
      this.blur = mk(FS_BLUR);
      this.fin = mk(FS_FINAL);
      this.warp = mk(FS_WARP);
      this.bgp = mk(FS_BG);
      const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.layer = null;
    }
    tex(w, h, data) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (data) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, this.half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA,
          this.half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
      return t;
    }
    setSource(c) {
      const gl = this.gl;
      if (this.layer) {
        gl.deleteTexture(this.layer.src);
        this.layer.fbos.forEach((f) => { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.f); });
      }
      this.layer = { src: this.tex(0, 0, c), fbos: [], blurKey: null };
      this.w = c.width;
      this.h = c.height;
      this.canvas.width = this.w;
      this.canvas.height = this.h;
    }
    fbo(l, i, w, h) {
      const gl = this.gl;
      let f = l.fbos[i];
      if (f && f.w === w && f.h === h) return f;
      if (f) { gl.deleteTexture(f.t); gl.deleteFramebuffer(f.f); }
      const t = this.tex(w, h);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return (l.fbos[i] = { f: fb, t, w, h });
    }
    pass(prog, target, w, h, tex, set, blend) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, w, h);
      if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
      gl.useProgram(prog.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(prog.u.t, 0);
      if (set) set(prog.u);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    render(p, phase = 0) {
      const gl = this.gl, W = this.w, H = this.h, L = Math.max(W, H), k = L / 1000;
      const steps = Math.max(1, Math.round(p.loop * 12));
      const seed = p.seed + (p.flicker ? (Math.floor(phase * steps) % steps) * 101 : 0);
      const grainPx = Math.max(0.5, p.grainSize * k), bg = parseInt(p.bg.slice(1), 16);
      this.pass(this.bgp, null, W, H, null, (u) => {
        gl.uniform2f(u.res, W, H); gl.uniform1f(u.grainPx, grainPx); gl.uniform1f(u.noise, p.noise);
        gl.uniform1f(u.seed, seed); gl.uniform1f(u.transparent, p.transparent ? 1 : 0);
        gl.uniform3f(u.bg, (bg >> 16) / 255, ((bg >> 8) & 255) / 255, (bg & 255) / 255);
      });
      const l = this.layer, o = p, lph = (phase + (o.toff || 0)) % 1, lth = 2 * Math.PI * lph;
      const sigma = o.blur * k;
      let blurred = l.src;
      if (sigma > 0.3) {
        // ぼかしは設定とサイズが変わらない限り1回だけ計算して使い回す
        const key = sigma + "|" + W + "x" + H;
        const ds = Math.max(1, sigma / 18), bw = Math.max(1, Math.round(W / ds)), bh = Math.max(1, Math.round(H / ds)), s = sigma / ds;
        const A = this.fbo(l, 0, bw, bh), B = this.fbo(l, 1, bw, bh);
        if (l.blurKey !== key) {
          this.pass(this.copy, A.f, bw, bh, l.src);
          this.pass(this.blur, B.f, bw, bh, A.t, (u) => { gl.uniform2f(u.dir, 1 / bw, 0); gl.uniform1f(u.sigma, s); });
          this.pass(this.blur, A.f, bw, bh, B.t, (u) => { gl.uniform2f(u.dir, 0, 1 / bh); gl.uniform1f(u.sigma, s); });
          l.blurKey = key;
        }
        blurred = A.t;
      }
      // 動きの場は滑らかなので 1/8 の解像度で十分
      const ww = Math.max(2, Math.ceil(W / 8)), wh = Math.max(2, Math.ceil(H / 8)), Wf = this.fbo(l, 2, ww, wh);
      const fa = (o.fdir * Math.PI) / 180;
      if (o.warp > 0 || o.flow > 0)
        this.pass(this.warp, Wf.f, ww, wh, null, (u) => {
          gl.uniform2f(u.res, W, H); gl.uniform1f(u.k, k);
          gl.uniform1f(u.wscale, o.wscale); gl.uniform1f(u.fscale, o.fscale); gl.uniform1f(u.lofs, 0);
          gl.uniform2f(u.fv, o.fspeed * Math.cos(fa), -o.fspeed * Math.sin(fa)); gl.uniform1f(u.fph, lph * 2);
          gl.uniform2f(u.lp, 0.9 * Math.cos(lth), 0.9 * Math.sin(lth));
        });
      this.pass(this.fin, null, W, H, blurred, (u) => {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, Wf.t); gl.uniform1i(u.wt, 1); gl.activeTexture(gl.TEXTURE0);
        gl.uniform1f(u.warpPx, o.warp * k); gl.uniform1f(u.scatterPx, o.scatter * k); gl.uniform1f(u.edge, o.edge); gl.uniform1f(u.flow, o.flow);
        gl.uniform2f(u.res, W, H); gl.uniform1f(u.grainPx, grainPx);
        gl.uniform1f(u.amount, o.amount); gl.uniform1f(u.gamma, o.gamma); gl.uniform1f(u.ink, o.ink); gl.uniform1f(u.noise, o.noise);
        gl.uniform1f(u.fade, o.fade); gl.uniform1f(u.angle, o.angle); gl.uniform1f(u.pos, o.pos); gl.uniform1f(u.soft, o.soft);
        gl.uniform1f(u.seed, seed);
      }, true);
    }
  }

  /* ---------- SVG → 余白付きのラスタ画像（ツールの rasterize と同じ配置） ---------- */
  let svgText = null;
  let svgSize = null;

  async function loadSvg() {
    let text = SVG_SOURCE;
    // 色の置き換え（ツールの「色」の設定）
    for (const [from, to] of Object.entries(P.colors || {})) {
      text = text.replace(new RegExp(from, "gi"), to);
    }
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    const vb = doc.documentElement.getAttribute("viewBox").split(/[\s,]+/).map(Number);
    svgText = text;
    svgSize = { w: vb[2], h: vb[3] };
  }

  const padded = () => {
    const pad = P.pad * Math.max(svgSize.w, svgSize.h);
    return { pad, TW: svgSize.w + 2 * pad, TH: svgSize.h + 2 * pad };
  };

  function rasterize(L) {
    return new Promise((resolve, reject) => {
      const { pad, TW, TH } = padded();
      const s = L / Math.max(TW, TH);
      const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
      const el = doc.documentElement;
      el.setAttribute("width", svgSize.w * s);
      el.setAttribute("height", svgSize.h * s);
      el.setAttribute("preserveAspectRatio", "none");
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(el));
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(TW * s));
        c.height = Math.max(1, Math.round(TH * s));
        c.getContext("2d").drawImage(img, pad * s, pad * s, svgSize.w * s, svgSize.h * s);
        resolve(c);
      };
      img.onerror = () => reject(new Error("SVG rasterize failed"));
      img.src = url;
    });
  }

  // Hero を覆う（object-fit: cover）ときの表示幅から、描く長辺を決める
  function targetL() {
    const { TW, TH } = padded();
    const a = TW / TH;
    const r = hero.getBoundingClientRect();
    const shownW = Math.max(r.width, r.height * a);
    const longSide = Math.max(shownW, shownW / a);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    return Math.max(300, Math.min(MAX_L, Math.round(longSide * dpr)));
  }

  /* ---------- 再生 ---------- */
  let R = null;
  let currentL = 0;
  let phase = 0;
  let last = 0;
  let raf = 0;
  let inView = true;

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (last && now - last < 1000 / FPS - 2) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    phase = (phase + dt / P.loop) % 1;
    R.render(P, phase);
  };
  const start = () => {
    if (raf || !R || reduceMotion || !inView || document.hidden) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  async function setup() {
    R = new Renderer(canvas);
    currentL = targetL();
    R.setSource(await rasterize(currentL));
    R.render(P, phase);
    canvas.classList.add("is-ready");
    start();
  }

  async function init() {
    try {
      await loadSvg();
      await setup();
    } catch (e) {
      // WebGL2 非対応など：ポスター画像（CSS 背景）のまま
      stop();
      R = null;
      console.warn("hero background:", e);
      return;
    }

    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      inView ? start() : stop();
    }).observe(hero);
    document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));

    // 画面サイズが大きく変わったら描く解像度を合わせ直す
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        if (!R) return;
        const L = targetL();
        if (Math.abs(L - currentL) / currentL < 0.15) return;
        currentL = L;
        R.setSource(await rasterize(L));
        R.render(P, phase);
      }, 250);
    });

    // GPU のリセット等で描画が失われたら作り直す（その間はポスター画像）
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      stop();
      R = null;
      canvas.classList.remove("is-ready");
    });
    canvas.addEventListener("webglcontextrestored", () => setup().catch(() => {}));
  }

  init();
})();
