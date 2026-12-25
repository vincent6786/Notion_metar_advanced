/* METAR GO startup films (5.66.0): "Your badge" and "First light".

   Who gets it: Features in Testing "startfilms" (admin → Tools). Two places load this file, nobody else downloads it:
     index.html, top of #launchScreen   at launch, once this device has the feature and has saved the film files
     app.js startFilmSync()             after launch: saves the files and shows Settings → Look & feel → Startup film
   A film is painted on a canvas above the app and opens real holes in it. The app underneath is never moved, resized or
   filtered, and the status and access checks run exactly as they do without a film.

   1 Files on this device    2 Small helpers      3 Drawing engine (WebGL2)   4 Lettering and the weather line
   5 Startup aircraft        6 Film: Your badge   7 Film: First light         8 Player      9 Settings */
(function () {
  'use strict';
  if (window.FILM) return;

  /* ================================================================ 1  FILES ON THIS DEVICE */
  const VER = '1';   // bump when a file in /startfilm/ changes: every device then fetches the new set
  const DIR = '/startfilm/', CACHE = 'metar-go-film-' + VER, SCRIPT = '/startfilm.js?v=' + (window.APP_VERSION || '');
  const FILES = ['badge-color.webp', 'badge-plate.webp', 'badge-normal.webp', 'badge-height.webp', 'badge-mask.webp',
                 'archivo.woff2', 'b612-mono.woff2', 'b612-mono-bold.woff2', 'tiles.webp'];
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };

  /* Saved in the background after the app has started, in their own cache so an app update does not fetch them again.
     efb_film_ready tells the script in index.html that a film can play at the next launch, with or without a connection. */
  let saving = null;
  function save() {
    return saving || (saving = (async () => {
      if (!window.caches) return false;
      const box = await caches.open(CACHE), have = async u => !!(await box.match(u));
      for (const u of [...FILES.map(f => DIR + f), SCRIPT]) {
        if (await have(u)) continue;
        const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status);
        await box.put(u, r);
      }
      put('efb_film_ready', VER);
      for (const q of await box.keys()) { const u = new URL(q.url); if (u.pathname === '/startfilm.js' && u.pathname + u.search !== SCRIPT) await box.delete(q); }
      for (const k of await caches.keys()) if (/^metar-go-film-/.test(k) && k !== CACHE) await caches.delete(k);
      return true;
    })().catch(e => { console.warn('[film] files not saved yet:', e.message); saving = null; return false; }));
  }
  async function file(name) {
    const r = await (await caches.open(CACHE)).match(DIR + name);
    if (!r) { put('efb_film_ready', null); throw new Error('files'); }   // cleared by the phone: today's splash until they are saved again
    return r.blob();
  }
  const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = () => no(new Error('picture')); i.src = src; });
  async function picture(name) { const u = URL.createObjectURL(await file(name)); try { return await image(u); } finally { setTimeout(() => URL.revokeObjectURL(u), 4000); } }
  let lettering = null;
  function fonts() {
    return lettering || (lettering = Promise.all([['FilmSans', 'archivo.woff2', { weight: '500 700' }], ['FilmMono', 'b612-mono.woff2', { weight: '400' }], ['FilmMono', 'b612-mono-bold.woff2', { weight: '700' }]]
      .map(async ([n, f, d]) => { const F = new FontFace(n, await (await file(f)).arrayBuffer(), d); await F.load(); document.fonts.add(F); })).catch(e => { lettering = null; if (e.message === 'files') throw e; }));   // a font that will not load is not a reason to drop the film
  }

  /* ================================================================ 2  SMALL HELPERS */
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const ease = {
    out: t => 1 - Math.pow(1 - clamp(t), 3), in: t => Math.pow(clamp(t), 3),
    io: t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    back: t => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  };
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const todNow = () => { const h = new Date().getHours(); return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night'; };   // same hours as the splash (data-tod)
  const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

  /* ================================================================ 3  DRAWING ENGINE
     A small WebGL2 engine, no libraries. Every film is a pure function of time. It draws into a floating-point picture;
     the last pass adds bloom, film tone and grain, and writes alpha, so a film can open a real hole onto the app. */
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265359
#define sat(x) clamp(x,0.,1.)
float sm(float a,float b,float x){float t=sat((x-a)/(b-a));return t*t*(3.-2.*t);}
uint hu(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
float h1(int a){return float(hu(uint(a)*2654435761u+7u)>>8)/16777215.;}
float h2(ivec2 a){return float(hu(uint(a.x)+hu(uint(a.y)+91u))>>8)/16777215.;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;
  const NOISE = `uniform sampler2D uN;
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(uN,(i+f+.5)/256.,0.).r;}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+17.3;a*=.5;}return s;}
`;
  /* tileable cloud noise: R lumpy base, G fine billows, B smooth, A billows */
  const VOL = HEAD + `in vec2 uv; out vec4 o; uniform float uZ,uN3;
vec3 h3(ivec3 c,int per){c=((c%per)+per)%per;uint x=hu(uint(c.x)+hu(uint(c.y)+hu(uint(c.z)+uint(per)*13u)));return vec3(float(x&1023u),float((x>>10)&1023u),float((x>>20)&1023u))/1023.;}
float wor(vec3 p,int per){ivec3 i=ivec3(floor(p));vec3 f=fract(p);float d=4.;for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 r=vec3(x,y,z)+h3(i+ivec3(x,y,z),per)-f;d=min(d,dot(r,r));}return 1.-sat(sqrt(d));}
float per(vec3 p,int n){ivec3 i=ivec3(floor(p));vec3 f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);float s=0.;for(int k=0;k<8;k++){ivec3 o=ivec3(k&1,(k>>1)&1,k>>2);vec3 g=h3(i+o,n)*2.-1.;vec3 w=mix(1.-u,u,vec3(o));s+=w.x*w.y*w.z*dot(g,f-vec3(o));}return s;}
void main(){vec3 p=vec3(uv,uZ);float pf=per(p*4.,4)*.6+per(p*8.,8)*.3+per(p*16.,16)*.15;pf=sat(pf*.95+.5);
 float w1=wor(p*4.,4)*.62+wor(p*8.,8)*.26+wor(p*16.,16)*.12,w2=wor(p*8.,8)*.60+wor(p*16.,16)*.28+wor(p*32.,32)*.12;
 float pw=sat((pf-(w1-1.)*.55)/(1.+.55)*1.0);pw=mix(w1,pw,.42);o=vec4(pw,w2,pf,w1);}`;
  const QUAD = `#version 300 es
in vec2 p; out vec2 uv; void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
  /* bloom: five half-size steps down, then back up */
  const DOWN = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float knee;
void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;vec3 s=textureLod(t,uv+d*px*.5,0.).rgb;if(knee>0.){s=min(s,vec3(24.));float l=max(s.r,max(s.g,s.b));s*=max(l-knee,0.)/max(l,1e-4)*.85+.03;}c+=s;}o=vec4(c*.25,1.);}`;
  const UP = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 px; uniform float k;
void main(){vec3 c=textureLod(t,uv,0.).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;c+=textureLod(t,uv+d*px,0.).rgb;}vec2 e=px*1.6;c+=(textureLod(t,uv+vec2(e.x,0.),0.).rgb+textureLod(t,uv-vec2(e.x,0.),0.).rgb+textureLod(t,uv+vec2(0.,e.y),0.).rgb+textureLod(t,uv-vec2(0.,e.y),0.).rgb)*2.;o=vec4(c/16.*k,1.);}`;
  /* last pass: exposure, bloom, filmic curve, vignette, grain, and the film's own alpha */
  const FINISH = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t,b; uniform vec2 R; uniform float E,B,V,Gr,Se,T,Fade,Sat,HG; uniform vec3 Tint;
vec3 film(vec3 x){return sat((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));}
void main(){vec4 s=textureLod(t,uv,0.);vec3 g=textureLod(b,uv,0.).rgb*B;float a=sat(s.a);
 vec2 q=(uv-.5)*vec2(min(1.,R.x/R.y*1.25),1.);float v=1.-V*sm(.18,.78,length(q));
 vec3 c=film((s.rgb+g)*E*v*Tint);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,Sat);c=pow(c,vec3(1./2.2));
 vec3 gl=pow(film(g*E*v),vec3(1./2.2));
 float n=h2(ivec2(gl_FragCoord.xy)+ivec2(int(T*60.)*37,int(T*60.)*17))-.5;c+=n*(Gr*(1.-.6*l)+1./255.);
 c=mix(vec3(0.),c,Fade);o=vec4(sat(c)*a+gl*HG*(1.-a)*Fade,a);}`;

  class Stage {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('gl');
      this.gl = gl; this.canvas = canvas; this.programs = {}; this.pending = {}; this.targets = {}; this.textures = {};
      this.hdr = !!(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));   // ask for both: some phones only have the first
      gl.getExtension('EXT_color_buffer_float');
      this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.empty = gl.createVertexArray();
      const n = 256, d = new Uint8Array(n * n * 4); let s = 12345;
      for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s >>> 24; }
      this.noise = this.texture('noise', { data: d, w: n, h: n, repeat: true });
    }
    begin(name, frag, vert) {   // starts compiling; program() below waits for the result
      const gl = this.gl, P = gl.createProgram(), sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); return s; };
      const v = sh(gl.VERTEX_SHADER, vert || QUAD), f = sh(gl.FRAGMENT_SHADER, frag); gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P); return (this.pending[name] = { P, v, f });
    }
    program(name) {
      if (this.programs[name]) return this.programs[name];
      const gl = this.gl, B = this.pending[name], P = B.P; delete this.pending[name];
      if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error('shader ' + name + ': ' + (gl.isContextLost() ? 'lost' : gl.getShaderInfoLog(B.v) || gl.getShaderInfoLog(B.f) || gl.getProgramInfoLog(P)));
      const u = {}, n = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(P, i), k = a.name.replace(/\[0\]$/, ''); u[k] = { loc: gl.getUniformLocation(P, a.name), type: a.type, size: a.size }; }
      return (this.programs[name] = { P, u });
    }
    /* compile in the background where the browser can, so the page does not freeze while a film loads */
    async warm(list) {
      const gl = this.gl, K = gl.getExtension('KHR_parallel_shader_compile'), all = [...list, ['_down', DOWN], ['_up', UP], ['_finish', FINISH]];
      for (const a of all) this.begin(...a);
      const busy = () => all.some(a => this.pending[a[0]] && !gl.getProgramParameter(this.pending[a[0]].P, K.COMPLETION_STATUS_KHR));
      for (let i = 0; K && i < 600 && !gl.isContextLost() && busy(); i++) await new Promise(r => setTimeout(r, 12));
      for (const a of all) this.program(a[0]);
    }
    texture(name, o) {   // o: {img} or {data,w,h}; one = a single channel, mip = smaller copies for smooth shrinking
      const gl = this.gl, T = { tex: gl.createTexture(), dim: gl.TEXTURE_2D }, F = o.one ? [gl.R8, gl.RED] : [gl.RGBA8, gl.RGBA];
      gl.bindTexture(T.dim, T.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (o.img) { gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(T.dim, 0, F[0], F[1], gl.UNSIGNED_BYTE, o.img); }
      else gl.texImage2D(T.dim, 0, F[0], o.w, o.h, 0, F[1], gl.UNSIGNED_BYTE, o.data);
      const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; if (o.mip) gl.generateMipmap(T.dim);
      gl.texParameteri(T.dim, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T.dim, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(T.dim, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(T.dim, gl.TEXTURE_WRAP_T, wrap);
      const A = gl.getExtension('EXT_texture_filter_anisotropic'); if (A && o.mip) gl.texParameterf(T.dim, A.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return (this.textures[name] = T);
    }
    target(name, w, h) {
      w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const gl = this.gl; let T = this.targets[name];
      if (T && T.w === w && T.h === h) return T;
      if (!T) T = this.targets[name] = { tex: gl.createTexture(), fb: gl.createFramebuffer(), dim: gl.TEXTURE_2D };
      T.w = w; T.h = h; gl.bindTexture(gl.TEXTURE_2D, T.tex);
      if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.tex, 0);
      return T;
    }
    /* a small cube of tileable noise, computed once on the graphics chip */
    volume(name, n, prog) {
      const gl = this.gl, T = this.textures[name] = { tex: gl.createTexture(), dim: gl.TEXTURE_3D }, fb = gl.createFramebuffer(), P = this.program(prog);
      gl.bindTexture(gl.TEXTURE_3D, T.tex); gl.texStorage3D(gl.TEXTURE_3D, Math.log2(n) + 1, gl.RGBA8, n, n, n);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
      gl.bindVertexArray(this.vao); this.use(P, { uN3: n }); this.blend(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, n, n);
      for (let z = 0; z < n; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T.tex, 0, z); gl.uniform1f(P.u.uZ.loc, (z + .5) / n); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.bindTexture(gl.TEXTURE_3D, T.tex); gl.generateMipmap(gl.TEXTURE_3D); gl.deleteFramebuffer(fb); return T;
    }
    use(prog, U) {
      const gl = this.gl; gl.useProgram(prog.P); let unit = 0;
      const set = (k, v) => {
        const u = prog.u[k]; if (!u || v == null) return;
        if (u.type === gl.SAMPLER_2D || u.type === gl.SAMPLER_3D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(v.dim, v.tex); gl.uniform1i(u.loc, unit++); }
        else if (u.type === gl.FLOAT) { if (u.size > 1) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v); }
        else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.loc, v); else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.loc, v); else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.loc, v);
      };
      set('uN', this.noise); for (const k in U) set(k, U[k]);
    }
    to(T) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.fb : null); gl.viewport(0, 0, T ? T.w : this.canvas.width, T ? T.h : this.canvas.height); }
    blend(add) { const gl = this.gl; if (!add) return gl.disable(gl.BLEND); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); }
    quad(prog, U, T, add) { const gl = this.gl; this.to(T); gl.bindVertexArray(this.vao); this.use(this.program(prog), U); this.blend(add); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    instances(prog, U, T, count) {   // glowing sprites and streaks, placed by the vertex shader
      const gl = this.gl; this.to(T); gl.bindVertexArray(this.empty); this.use(this.program(prog), U); this.blend(true); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); this.blend();
    }
    finish(src, knee, o) {   // bloom, then the last pass onto the canvas
      const L = []; let p = src, w = src.w, h = src.h;
      for (let i = 0; i < 5; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); const T = this.target('_b' + i, w, h); this.quad('_down', { t: p, px: [1 / p.w, 1 / p.h], knee: i ? 0 : knee }, T); L.push(T); p = T; }
      for (let i = 4; i > 0; i--) this.quad('_up', { t: L[i], px: [1 / L[i].w, 1 / L[i].h], k: .92 }, L[i - 1], true);
      this.quad('_finish', { t: src, b: L[0], R: [this.canvas.width, this.canvas.height], E: o.exposure, B: o.bloom, V: o.vignette, Gr: o.grain, T: o.t, Fade: o.fade, Sat: 1, HG: o.holeGlow ?? .5, Tint: [1, 1, 1] }, null);
    }
    free() { const x = this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  }

  /* ================================================================ 4  LETTERING AND THE WEATHER LINE
     Drawn over the film on a plain 2D canvas, so it stays crisp when the film itself is drawn smaller to keep up.
     C is already scaled to CSS pixels; E.w and E.h are the screen in CSS pixels, E.dpr its canvas pixels per CSS pixel. */
  /* the METAR GO wordmark as outlines */
  const MARK = { w: 7931, h: 686, g: [
    { x: 0, d: 'M97 686V-1H333L490 352Q497 368 508 396Q520 425 532 456Q545 488 555 514H562Q571 491 583 461Q595 431 607 402Q619 373 627 354L784 -1H1015V686H863V266Q863 249 864 228Q864 207 865 186Q866 166 867 151H859Q854 166 846 187Q838 208 830 229Q822 250 815 266L628 686H480L292 266Q283 246 274 224Q266 203 260 184Q253 164 248 151H240Q241 163 242 182Q242 202 242 224Q243 245 243 266V686Z' },
    { x: 1262, d: 'M1359 686V-1H2054V126H1511V273H1994V400H1511V559H2062V686Z' },
    { x: 2278, d: 'M2609 686V133H2304V-1H3066V133H2761V686Z' },
    { x: 3242, d: 'M3266 686 3610 -1H3782L4126 686H3959L3894 553H3487L3422 686ZM3547 430H3834L3754 262Q3749 251 3740 230Q3730 208 3720 186Q3711 163 3704 146Q3696 130 3695 129H3687Q3678 149 3666 175Q3655 201 3644 225Q3634 249 3627 263Z' },
    { x: 4300, d: 'M4397 686V-1H4941Q5014 -1 5060 28Q5107 58 5130 106Q5153 155 5153 214Q5153 275 5122 328Q5090 382 5024 412L5170 686H4999L4873 441H4549V686ZM4549 315H4899Q4946 315 4972 288Q4997 260 4997 217Q4997 188 4986 168Q4975 147 4953 136Q4931 126 4899 126H4549Z' },
    { x: 5750.4, d: 'M6233 698Q6025 698 5921 610Q5817 522 5817 343Q5817 226 5870 146Q5923 67 6024 27Q6124 -13 6264 -13Q6355 -13 6430 2Q6505 18 6560 50Q6614 81 6644 129Q6673 177 6673 242H6525Q6525 206 6504 181Q6483 156 6447 142Q6411 127 6366 120Q6320 114 6270 114Q6206 114 6152 126Q6097 139 6057 166Q6017 192 5995 233Q5973 274 5973 330V354Q5973 432 6007 480Q6041 527 6104 549Q6166 571 6251 571Q6345 571 6406 554Q6466 537 6496 505Q6525 473 6525 430V422H6247V302H6674V686H6580L6564 596Q6527 632 6476 654Q6424 677 6363 688Q6301 698 6233 698Z' },
    { x: 6913.4, d: 'M7422 698Q7286 698 7187 656Q7087 615 7034 536Q6980 456 6980 342Q6980 228 7034 149Q7087 70 7187 28Q7286 -13 7422 -13Q7559 -13 7658 28Q7757 70 7811 149Q7864 228 7864 342Q7864 456 7811 536Q7757 615 7658 656Q7559 698 7422 698ZM7422 571Q7484 571 7536 557Q7588 543 7627 516Q7665 489 7687 448Q7708 407 7708 353V330Q7708 276 7687 236Q7665 195 7627 168Q7588 141 7536 128Q7484 114 7422 114Q7360 114 7308 128Q7256 141 7218 168Q7179 195 7158 236Q7137 276 7137 330V353Q7137 407 7158 448Q7179 489 7218 516Q7256 543 7308 557Q7360 571 7422 571Z' }] };
  const CAT = { VFR: '#34d17a', MVFR: '#4aa3ff', IFR: '#ff5c5c', LIFR: '#e07bff' };
  const sans = (C, px, wt) => { C.font = `${wt} ${px}px FilmSans, system-ui, sans-serif`; }, mono = (C, px, bold) => { C.font = `${bold ? 700 : 400} ${px}px FilmMono, ui-monospace, Menlo, monospace`; };
  const column = E => Math.min(E.w * .70, 430, E.h * .62);   // one centred column shared by both films

  /* the name settles in letter by letter: k runs 0..1 */
  function title(C, E, y, k, a) {
    if (k <= 0 || a <= 0) return; const w = column(E), x = (E.w - w) / 2, z = w / MARK.w; MARK.p = MARK.p || MARK.g.map(g => new Path2D(g.d));
    C.save(); C.shadowColor = 'rgba(0,0,0,.28)'; C.shadowBlur = 18 * E.dpr; C.fillStyle = '#fff';
    MARK.p.forEach((p, i) => { const s = ease.out(clamp(k * 1.9 - i / MARK.p.length * .9)); if (s <= 0) return; C.save(); C.globalAlpha = a * s; C.translate(x, y + (1 - s) * 10); C.scale(z, z); C.fill(p); C.restore(); });
    C.restore();
  }

  /* The last report this device saved, exactly as text from the report, always with its age.
     raw = localStorage 'cache_/api/weather?type=metar&station=ICAO' ({ts, data}, written by core.js). */
  function savedWeather(raw, icao, now = Date.now()) {
    let d; try { d = JSON.parse(raw).data; } catch (e) { return null; }
    if (!d || typeof d.raw !== 'string' || !d.time) return null;
    const min = Math.floor((now - Date.parse(d.time.dt)) / 60000); if (!(min > -30)) return null;   // no time, or a clock that is wrong
    const body = d.raw.split(/\s(?:RMK|TEMPO|BECMG|NOSIG)\b/)[0].replace(/^\S+(\s+\S*Z)?/, '') + ' ', one = re => (body.match(re) || [, ''])[1];
    const sky = body.match(/\b(?:(?:FEW|SCT|BKN|OVC|VV)\d{3}(?:CB|TCU)?|CLR|SKC|NSC|NCD)\b/g) || [];
    const parts = [
      one(/\s((?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS|KMH))\s/),
      one(/\s(CAVOK|\d+ \d\/\d{1,2}SM|[PM]?\d+(?:\/\d{1,2})?SM|\d{4})(?:NDV)?\s/),
      one(/\s((?:[+-]|VC)?(?:(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|SQ|FC|SS|DS)+|TS|SH))\s/),
      sky.find(s => /^(BKN|OVC|VV)/.test(s)) || sky[0] || ''   // the ceiling, else the lowest layer
    ].filter(Boolean);
    const n = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`, h = Math.floor(min / 60), r = min % 60;
    const age = min < 1 ? 'just now' : (min < 60 ? n(min, 'minute') : h < 24 ? n(h, 'hour') + (r ? ' ' + n(r, 'minute') : '') : n(Math.floor(h / 24), 'day')) + ' ago';
    return { id: d.station || icao || '', cat: CAT[d.flight_rules] ? d.flight_rules : '', parts, age: 'Observed ' + age, old: min > 60 };   // over an hour = old, as on the dashboard
  }

  function strip(C, E, y, a) {
    const M = E.metar; if (!M || a <= 0) return;
    const fs = clamp(E.w * .034, 12.5, 16), gap = fs * 1.05, dot = fs * .74, ink = M.old ? '#ffc069' : '#fff', words = [[M.id, 1], ...M.parts.map(p => [p, 0])];
    C.save(); C.globalAlpha = a; C.translate(0, (1 - a) * 8); C.shadowColor = 'rgba(0,12,30,.62)'; C.shadowBlur = 5 * E.dpr;
    sans(C, fs, 700); const cw = M.cat ? C.measureText(M.cat).width + dot * 1.45 + gap : 0, wide = words.map(p => { mono(C, fs, p[1]); return C.measureText(p[0]).width; });
    const tw = cw + wide.reduce((s, w) => s + w, 0) + gap * (words.length - 1), k = Math.min(1, (E.w - 28) / tw); let x = -tw / 2;
    C.save(); C.translate(E.w / 2, y); C.scale(k, k);   // a long line shrinks to fit
    if (M.cat) { C.fillStyle = CAT[M.cat]; C.beginPath(); C.arc(x + dot / 2, -fs * .34, dot / 2, 0, 7); C.fill(); C.fillStyle = ink; sans(C, fs, 700); C.fillText(M.cat, x + dot * 1.45, 0); x += cw; }
    words.forEach((p, i) => { mono(C, fs, p[1]); C.fillStyle = ink; C.globalAlpha = a * (p[1] ? 1 : .92); C.fillText(p[0], x, 0); x += wide[i] + gap; });
    C.restore(); sans(C, fs * .94, 500); C.fillStyle = ink; C.globalAlpha = a * (M.old ? 1 : .78); C.textAlign = 'center'; C.fillText(M.age, E.w / 2, y + fs * 1.75); C.restore();
  }

  /* ================================================================ 5  STARTUP AIRCRAFT
     First light flies the aircraft chosen in Settings → Startup Aircraft. Its cabin windows are found in the picture itself. */
  /* near wingtip in the 640 x 213 launch picture, read from each picture by eye; * = no flashing beacons.
     An aircraft without an entry here simply has no wingtip light. */
  const TIPS = ('eva-787:177,88 eva-787-10:192,85 eva-777:160,87 eva-a333:196,107 eva-a321:257,114 eva-777f:161,116 eva-777-besties:227,127 eva-777-lolly:171,105 ' +
    'eva-a333-celebration:207,122 eva-a333-joyful:238,118 eva-a321-pinky:245,121 eva-787-star:172,78 cal-787:159,93 cal-777:183,92 cal-a350-carbon:147,76 ' +
    'cal-a350-pikachu:156,89 cal-777-boeing:160,97 cal-a333:227,101 cal-a333-skyteam:253,108 cal-a321neo:257,109 cal-737:234,126 cal-777f:185,106 ' +
    'jxa-a350-1000:198,93 jxa-a350-900:147,82 jxa-a339:168,76 jxa-a321neo:260,100 jxa-a350-gold:167,94 jxa-a350-silver:183,78 ana-789:251,106 ' +
    'ana-787-10:202,117 ana-77w:160,97 ana-772:191,116 ana-a380-lani:115,134 ana-a380-kai:195,143 ana-a380-la:223,143 ana-737:237,140 ' +
    'ana-737-furusato:230,134 ana-a320neo:257,132 ana-767-chiikawa:237,146 ana-789-pikachu:152,122 ana-789-pokemon-green:194,137 ana-789-star:144,109 ' +
    'ana-777f:162,79 ana-777f-bluejay:181,96 ana-767f:203,141 beluga-1:151,128 beluga-2:205,133 beluga-3:199,135 beluga-4:139,131 beluga-4-super:237,142 ' +
    'beluga-5:143,129 beluga-xl:215,112 super-guppy:216,141 an-124:184,115 an-225:76,95 boeing-dreamlifter:59,121 usaf-vc25b:29,126 usaf-e4b:168,142 ' +
    'usaf-e3:133,128 jasdf-e767:65,134 usaf-c5:188,111 caf-b29-fifi:270,136* aai-l1011:80,139 dlh-ju52:121,129* dlh-787-100:168,127 eva-da40:362,113*').split(' ');
  function lights(px, W, H, id) {   // four lights as x, y (0..1), fitted: wingtip, beacon on top, beacon below, tail
    const tip = TIPS.find(t => t.startsWith(id + ':')), at = tip ? tip.slice(id.length + 1).replace('*', '').split(',') : null, beacon = !(tip && tip.endsWith('*')), solid = (x, y) => px[(y * W + x) * 4 + 3] > 128;
    let top = -1, low = -1, left = W, tail = null;
    const tx = Math.round(W * .56), lx = Math.round(W * .30), edge = [];
    for (let y = 0; y < H && top < 0; y++) if (solid(tx, y)) top = y;
    for (let y = H - 1; y >= 0 && low < 0; y--) if (solid(lx, y)) low = y;
    for (let y = H >> 1; y < H; y++) { let x = 0; while (x < W && !solid(x, y)) x++; edge[y] = x; left = Math.min(left, x); }
    for (let y = H - 1; y >= H >> 1 && !tail; y--) if (left < W && edge[y] <= left + W * .047) tail = [edge[y], y];
    return new Float32Array([...(at ? [at[0] / W, at[1] / H, 1] : [0, 0, 0]), ...(beacon && top >= 0 ? [tx / W, top / H, 1] : [0, 0, 0]), ...(beacon && low >= 0 ? [lx / W, low / H, 1] : [0, 0, 0]), ...(tail ? [tail[0] / W, tail[1] / H, 1] : [0, 0, 0])]);
  }

  /* Cabin windows: rows of small dark spots at a regular spacing. Freighters and lettering stay dark. */
  function findWindows(px, W, H) {
    const N = W * H, L = new Float32Array(N), D = new Float32Array(N), out = new Uint8ClampedArray(N), rows = [];
    for (let i = 0; i < N; i++) L[i] = px[i * 4 + 3] > 230 ? (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) / 255 : -9;
    // D: how much darker a pixel is than what lies 2 to 3 pixels to its left and right (three lines averaged)
    for (let y = 4; y < H - 4; y++) for (let x = 5; x < W - 5; x++) {
      const i = y * W + x, m = a => (L[a - W] + L[a] + L[a + W]) / 3, l = (m(i - 2) + m(i - 3)) / 2, r = (m(i + 2) + m(i + 3)) / 2;
      if (L[i - 5] < 0 || L[i + 5] < 0 || L[i - 3 * W] < 0 || L[i + 3 * W] < 0) continue;
      D[i] = Math.max(0, Math.min(l, r) - m(i));
    }
    const spots = y => { const g = []; for (let x = 6; x < W - 6; x++) for (let k = -1; k < 2; k++) { const i = (y + k) * W + x; if (D[i] > .04 && D[i] >= D[i - 1] && D[i] > D[i + 1]) { if (!g.length || x - g[g.length - 1] >= 3) g.push(x); break; } } return g; };
    const line = y => {   // the best run of evenly spaced spots on this line, five or more in a row
      const g = spots(y); let best = { len: 0, n: 0, runs: [] }; if (g.length < 10) return best;
      for (let p = 3.8; p < 10; p += .2) {
        const runs = []; let a = 0, len = 0, n = 0;
        const end = b => { if (b - a >= 4) { runs.push([g[a], g[b], p]); len += g[b] - g[a]; n += b - a + 1; } };
        for (let i = 1; i < g.length; i++) if (Math.abs(g[i] - g[i - 1] - p) > .95) { end(i - 1); a = i; }
        end(g.length - 1); if (len > best.len) best = { len, n, runs };
      }
      return best;
    };
    const R = []; for (let y = 0; y < H; y++) R[y] = y > 36 && y < H - 26 ? line(y) : { len: 0, n: 0, runs: [] };
    const S = R.map((r, y) => r.n < 10 ? 0 : Math.min(r.len, (R[y - 1] || r).len, (R[y + 1] || r).len));   // a window is several lines tall
    for (let tries = 0; rows.length < 2 && tries < 12; tries++) {   // one deck, or two
      let y = 0; for (let i = 1; i < H; i++) if (S[i] > S[y]) y = i;
      const v = S[y]; if (v < 60) break;
      if (rows.length) {
        if (v < rows[0].v * .5) break;
        if (Math.abs(y - rows[0].y) < 16) { for (let i = Math.max(0, y - 3); i <= y + 3; i++) S[i] = 0; continue; }   // too close: still the first deck
      }
      let a = y, b = y; while (a > y - 4 && S[a - 1] > v * .7) a--; while (b < y + 4 && S[b + 1] > v * .7) b++;
      const c = (a + b) / 2, runs = R[Math.round(c)].runs.length ? R[Math.round(c)].runs : R[y].runs; rows.push({ y: c, v });
      for (const [x0, x1, p] of runs) for (let yy = Math.ceil(c - 2.6); yy <= c + 2.6; yy++) for (let x = Math.round(x0 - p * 1.4); x <= x1 + p * 1.4; x++) { const i = yy * W + x; out[i] = Math.max(out[i], D[i] * 900); }
      for (let i = Math.max(0, y - 7); i <= y + 7; i++) S[i] = 0;
    }
    return out;
  }

  async function aircraft() {   // { img, id } of the aircraft picked for this launch (small script in #launchScreen)
    for (let i = 0; i < 100 && !window.__launchAircraft && document.readyState === 'loading'; i++) await new Promise(r => setTimeout(r, 12));
    const el = document.querySelector('#launchScreen .launch-aircraft-img'), list = window.LAUNCH_AIRCRAFT || [];
    const src = (el && el.getAttribute('src')) || (list[0] && list[0].src); if (!src) throw new Error('aircraft');
    const late = new Promise((ok, no) => setTimeout(() => no(new Error('late')), 700));
    try { return { img: await Promise.race([image(src), late]), id: window.__launchAircraft || '' }; }
    catch (e) { return { img: await image(list[0].src), id: list[0].id }; }   // picture missing, or slow to arrive: the first aircraft in the list, which every phone has saved
  }

  /* ================================================================ 6  FILM: YOUR BADGE
     The app's own icon, lit as real steel: rivets go in hot, the lettering presses out of the plate under a raking light,
     then the plate swings open like a hatch onto the app. */
  const RIV = [[-.0021, .9308], [.4615, .8081], [.8039, .4658], [.9251, .005], [.811, -.4429], [.4729, -.7924], [.0021, -.9251], [-.4743, -.7924], [-.811, -.4444], [-.9265, .005], [-.8053, .4629], [-.4615, .8067]];
  const CAM = `
uniform vec2 uR; uniform vec2 uTilt; uniform float uZoom,uDolly; uniform vec2 uShift;
const float CZ=4.4;
mat3 tiltM(){float a=uTilt.x,b=uTilt.y;return mat3(cos(a),0.,-sin(a), sin(a)*sin(b),cos(b),cos(a)*sin(b), sin(a)*cos(b),-sin(b),cos(a)*cos(b));}
`;
  const FRAG = HEAD + NOISE + CAM + `
in vec2 uv; out vec4 o;
uniform sampler2D tA,tP,tN,tH,tM; uniform vec2 uRiv[12]; uniform float uHeat[12],uPop[12];
uniform float uT,uRakeX,uRake,uKey,uRim,uStamp,uPlq,uDoor,uLock,uRose,uGlow;
const float HOLE=.792;
vec2 tc(vec2 p){return vec2(.49964+p.x*.49787,.49964-p.y*.49787);}
float letter(vec2 p){float x=p.x+.12*p.y;float w=uStamp*2.4-1.2;return sm(w+.02,w-.20,x);}   // the press follows the light, left to right
float height(vec2 p){float r=length(p);if(r>1.004)return -.2;vec2 c=tc(p);float h=textureLod(tH,c,0.).r*.102-.013;vec3 m=textureLod(tM,c,0.).rgb;
 h*=mix(1.,letter(p),m.g)*mix(1.,uPlq,m.b);
 for(int i=0;i<12;i++){vec2 d=p-uRiv[i];float q=dot(d,d);if(q<.0018){float base=.062;h=mix(base,h,sat(uPop[i]))+max(0.,uPop[i]-1.)*.03;}}
 return h;}
struct Hit{vec2 p;float z;bool ok;};
Hit trace(vec3 ro,vec3 rd,float rmin,float rmax){Hit H;H.ok=false;if(abs(rd.z)<1e-4)return H;float t0=(.098-ro.z)/rd.z,t1=(-.016-ro.z)/rd.z;if(t0<0.&&t1<0.)return H;
 vec3 a=ro+rd*max(t0,0.),b=ro+rd*t1;float pd=1e3;vec3 pp=a;const int S=16;
 for(int i=0;i<=S;i++){vec3 q=mix(a,b,float(i)/float(S));float d=q.z-height(q.xy);if(d<0.){float k=pd>=1e3?0.:pd/(pd-d);q=mix(pp,q,k);H.p=q.xy;H.z=q.z;float r=length(H.p);H.ok=r>=rmin&&r<=rmax;return H;}pd=d;pp=q;}
 return H;}
vec3 env(vec3 d,float ro){float w=.05+ro*.6;vec3 c=vec3(.010,.013,.020)+vec3(.016,.024,.040)*sm(-.4,1.,d.y);
 c+=uKey*vec3(.27,.285,.31)*sm(-.55,.75,d.y+.25*d.x);
 c+=uKey*vec3(1.,1.02,1.07)*1.05*sm(.36-w,.36+w,d.y)*sm(.92+w,.92-w,abs(d.x+.12));
 c+=uKey*vec3(.40,.58,1.)*.62*sm(.55-w,.55+w,-d.x)*sm(.60+w,.60-w,abs(d.y+.05));
 c+=uRim*vec3(1.,.60,.34)*.95*sm(.62-w,.62+w,d.x)*sm(.55+w,.55-w,abs(d.y+.18));
 return c;}
vec3 black(float h){return vec3(7.*h*h,2.5*h*h*h,.9*h*h*h*h*h)*1.5;}
vec3 surface(vec2 p,float z,vec3 V,mat3 M,float door){
 vec2 q=p;float ra=0.;vec2 rc=vec2(-.1148,.5842);float rr=length(p-rc);if(rr<.128){ra=uRose*sm(.128,.118,rr);q=rc+rot(ra)*(p-rc);}
 vec2 c=tc(q);float r=length(p);vec3 m=textureLod(tM,c,0.).rgb;float L=mix(1.,letter(p),m.g)*1.,Q=mix(1.,uPlq,m.b);float st=L*Q;
 vec3 full=textureLod(tA,c,0.).rgb,bare=textureLod(tP,c,0.).rgb;vec3 a=mix(bare,full,mix(1.,sm(.15,.75,L),m.g)*mix(1.,sm(.2,.8,uPlq),m.b));a=pow(a,vec3(2.2));
 vec2 nn=vec2(textureLod(tN,vec2(c.x,c.y*.5),0.).r,textureLod(tN,vec2(c.x,.5+c.y*.5),0.).r)*2.-1.;float dark=m.b*uPlq*sm(.20,.07,dot(full,vec3(.3333)));nn*=mix(1.,L,m.g)*mix(1.,uPlq,m.b)*(1.-.55*dark);
 {float k=max((1.-L)*m.g,(1.-uPlq)*m.b);if(k>.01){vec2 g=p*150.;nn+=k*.16*(vec2(n2(g),n2(g+31.7))-.5);}}if(ra!=0.)nn=rot(-ra)*nn;
 float pop=1.,heat=0.;vec3 spill=vec3(0.);
 for(int i=0;i<12;i++){vec2 d=p-uRiv[i];float l=length(d);if(l<.036){nn*=mix(.15,1.,sat(uPop[i]));heat=uHeat[i]*sm(.035,.026,l);pop=sat(uPop[i]);}spill+=black(uHeat[i])*.055/(1.+l*l*260.);}
 vec3 n=normalize(vec3(nn,sqrt(max(.02,1.-dot(nn,nn)))));vec3 N=normalize(M*n);
 float steel=m.r*mix(1.,L,m.g)*(r>.86?pop:1.);float lum=dot(a,vec3(.3333));float worn=sm(.030,.12,lum)*sm(.02,-.02,a.b-a.r);
 float metal=max(steel,max(worn*.75*(1.-m.g),m.b*uPlq));float ro=mix(.50,.30,steel);ro=mix(ro,.26,m.b*uPlq);ro=clamp(ro+(n2(p*90.)-.5)*.10,.12,.8);
 vec3 F0=mix(vec3(.045),clamp(a*2.1+.05,0.,1.),metal)*(1.-.82*dark);vec3 dc=a*(1.-metal*.75);
 float nv=max(dot(N,V),.02);vec3 F=F0+(1.-F0)*pow(1.-nv,5.)*(1.-ro);vec3 R=reflect(-V,N);
 float ao=mix(.55,1.,sat((z+.012)/.05))*mix(1.,.62,sm(.86,.80,r)*sm(.74,.79,r));
 vec3 col=dc*env(N,1.)*1.9*ao+F*env(R,ro)*mix(.7,1.,ao);
 /* the raking light: a tall strip close to the surface, with real shadows from the relief */
 vec3 P=vec3(p,z);vec3 lp=vec3(uRakeX,clamp(P.y,-1.1,1.1),.30);vec3 lv=lp-P;float ld=length(lv);vec3 l=lv/ld;vec3 ln=normalize(M*l);
 float nl=max(dot(N,ln),0.);float sh=1.;if(uRake>.01&&nl>0.){vec2 dir=l.xy/max(length(l.xy),1e-3);float sl=l.z/max(length(l.xy),1e-3);float j=h2(ivec2(gl_FragCoord.xy))*.7+.3;
  for(int i=0;i<9;i++){float s=(float(i)+j)*.0135;float hh=height(p+dir*s);sh=min(sh,sm(.010,-.002,hh-(z+.002+sl*s)));}}
 vec3 H=normalize(ln+V);float nh=max(dot(N,H),0.),al=max(ro*ro,.02);float D=al*al/(PI*pow(nh*nh*(al*al-1.)+1.,2.));
 float att=1./(.10+ld*ld*1.15);vec3 lc=vec3(1.,.93,.82)*uRake*att;
 col+=(dc/PI*2.6+F*min(D,18.)*.26)*nl*sh*lc;
 col+=(dc*2.2+F*.5)*spill*sat(1.-heat);
 col+=black(heat)*(.75+.5*n.z);
 return col;}
void main(){
 vec2 f=(gl_FragCoord.xy-.5*uR)/min(uR.x,uR.y*.72)*2.;f-=uShift;mat3 M=tiltM();
 vec3 rd=normalize(vec3(f/uZoom,-CZ)),ro=vec3(0.,0.,CZ*(1.-uDolly));vec3 lo=ro*M,ld=rd*M;
 float a=1.;vec3 col;
 /* behind: a painted hangar wall that catches the lamp and the badge's shadow */
 {float t=(-.34-lo.z)/ld.z;vec3 w=lo+ld*t;float tex=fbm(w.xy*3.1+4.)*.6+fbm(w.xy*vec2(23.,1.3))*.4;float str=sm(.52,.78,fbm(w.xy*vec2(9.,.8)+11.));vec3 wc=mix(vec3(.034,.041,.056),vec3(.020,.020,.022),str*.7)*(.5+tex);
  float cx=fract(w.x*2.35+.5)-.5;float fold=sm(.30,.42,abs(cx));float edge=sm(.27,.33,abs(cx))*sm(.45,.39,abs(cx))*sign(cx);   // pressed ribs
  float s=mix(1.,sm(.78,1.75,length(w.xy-vec2(-.10*uRakeX,-.16))),.94);
  float band=abs(abs(w.y+.05)-2.05);float seam=1.-.6*sm(.014,.0,band);vec2 bq=vec2(fract(w.x*2.35)-.5,(abs(w.y+.05)-2.05)*2.35+.16);float bolt=sm(.052,.040,length(bq));float bl=bolt*(.5+.9*sm(-.04,.05,bq.y));
  float d=length(vec2((w.x-uRakeX)*.8,w.y*.35));float side=sat(.62-edge*.9*sign(uRakeX-w.x)*sat(abs(uRakeX-w.x)*1.2));
  float cone=exp(-pow(abs(w.x)/(1.05+.42*(2.9-w.y)),2.)*1.35)*sm(4.6,.2,2.9-w.y)*(1.25-.18*(2.9-w.y));
  vec3 lit=vec3(1.,.9,.76)*uRake*1.25*side/(1.+d*d*2.4)+uKey*vec3(1.,.95,.86)*1.15*max(cone,0.)*(1.-.30*fold+.35*abs(edge))+vec3(.05,.06,.08);
  col=wc*lit*s*seam*(1.+bl*.9)*(1.-.35*bolt*sm(.02,-.05,bq.y));}
 bool hatch=uDoor>.001||uLock>.001;Hit h;h.ok=false;
 if(!hatch){h=trace(lo,ld,0.,1.002);if(h.ok)col=surface(h.p,h.z,-rd,M,0.);}
 else{
  mat2 rl=rot(uLock);vec3 ro2=lo,rd2=ld;ro2.xy=rl*ro2.xy;rd2.xy=rl*rd2.xy;mat3 Mr=M*mat3(rl[0][0],rl[1][0],0.,rl[0][1],rl[1][1],0.,0.,0.,1.);
  /* the ring turns to unlock */
  h=trace(ro2,rd2,HOLE,1.002);
  if(h.ok)col=surface(h.p,h.z,-rd,Mr,0.);
  else{
   /* inside the hole: ring wall, then the swinging door, then the app */
   float t=(0.-lo.z)/ld.z;vec3 q=lo+ld*max(t,0.);bool inside=length(q.xy)<HOLE||lo.z<0.;
   if(inside){a=0.;col=vec3(0.);
    float A=dot(ld.xy,ld.xy),B=dot(lo.xy,ld.xy),C=dot(lo.xy,lo.xy)-HOLE*HOLE;float dd=B*B-A*C;float tw=dd>0.?(-B+sqrt(dd))/A:-1.;vec3 w=lo+ld*tw;
    if(tw>0.&&w.z>-.17&&w.z<.03){vec3 n=vec3(-normalize(w.xy),0.);float g=n2(vec2(atan(w.y,w.x)*40.,w.z*60.));vec3 k=vec3(.055,.062,.080)*(.6+.6*g);col=k*(uGlow*vec3(.55,.75,1.)*2.4*sm(.03,-.17,w.z)+.35+uKey*.5*sat(n.y*-1.+.3));a=1.;}
    /* the door: the lettered plate, hinged on the left, swinging away from us */
    float th=uDoor;vec3 hg=vec3(-HOLE,0.,0.);mat3 D=mat3(cos(th),0.,sin(th),0.,1.,0.,-sin(th),0.,cos(th));   // local -> badge
    vec3 dO=(lo-hg)*D+hg,dD=ld*D;Hit e=trace(dO,dD,0.,HOLE-.004);
    if(e.ok&&th<1.5){col=surface(e.p,e.z,-rd,M*D,1.)*(1.-.25*sm(.6,1.3,th));a=1.;
      col+=uGlow*vec3(.55,.75,1.)*.8*sm(HOLE-.05,HOLE,length(e.p))*sm(.0,.3,th);}
    else if(th>.02){for(int i=1;i<=5;i++){float zz=-.014*float(i);float tt=(zz-dO.z)/dD.z;vec3 y=dO+dD*tt;if(tt>0.&&length(y.xy)<HOLE-.004){col=vec3(.05,.056,.07)*(.5+uGlow*1.3)+vec3(.5,.7,1.)*.06*uGlow*float(i);a=1.;break;}}}
   }}
 }
 o=vec4(col,a);}`;
  /* sparks off each rivet: short bright streaks that fall and die */
  const SPV = HEAD + CAM + `uniform vec2 uRiv[12]; uniform float uT,uT0,uDt; out vec2 q; out float e;
void main(){int i=gl_InstanceID,rv=i%12,k=i/12;float s=uT-(uT0+float(rv)*uDt)-h1(i*3)*.03;float life=.22+.42*h1(i*7+1);e=0.;q=vec2(0.);gl_Position=vec4(2.,2.,0.,1.);if(s<0.||s>life)return;
 float an=h1(i*11+2)*6.2831;float sp=(.45+1.5*pow(h1(i*13+3),2.));vec3 v=vec3(cos(an)*sp,sin(an)*sp+.35,.5+1.1*h1(i*17+4));vec3 g=vec3(0.,-3.0,0.);float dr=2.2;
 vec3 p0=vec3(uRiv[rv],.07);mat3 M=tiltM();vec2 S[2];for(int j=0;j<2;j++){float u=max(0.,s-float(j)*.030);float w=(1.-exp(-dr*u))/dr;vec3 P=M*(p0+v*w+g*u*u*.5);float z=CZ-P.z;S[j]=P.xy/z*CZ*uZoom+uShift;}
 vec2 asp=min(uR.x,uR.y*.72)/uR;vec2 d=S[0]-S[1];float l=max(length(d),1e-4);d/=l;vec2 n=vec2(-d.y,d.x);int c=gl_VertexID;q=vec2(c&1,c>>1);float th=.0032;vec2 P=mix(S[1],S[0],q.y)+n*(q.x-.5)*th*2.;gl_Position=vec4(P*asp,0.,1.);e=pow(1.-s/life,1.6)*(1.6+2.*h1(i*19));}`;
  const SPF = HEAD + `in vec2 q; in float e; out vec4 o; void main(){float w=1.-abs(q.x*2.-1.);o=vec4(vec3(5.5,2.3,.62)*e*w*w*q.y*q.y,0.);}`;
  /* Dust in the lamp beam. */
  const DUV = HEAD + `uniform vec2 uR; uniform float uT,uRakeX,uRake,uKey; out vec2 q; out float e;
void main(){int i=gl_InstanceID;vec3 p=vec3(h1(i*5),h1(i*5+1),h1(i*5+2));p.x=fract(p.x+uT*(.012+.02*p.z));p.y=fract(p.y+uT*.02*(p.z-.4)+.02*sin(uT*1.3+float(i)));vec2 s=p.xy*2.-1.;float a=uR.x/uR.y;
 float d=(s.x-uRakeX*.75);e=(uRake*.55*exp(-d*d*7.)+uKey*.05)*(.25+.75*h1(i*7+9));float r=mix(.0022,.0085,p.z*p.z);e*=mix(1.,.28,p.z);q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;gl_Position=vec4(s+q*r*vec2(1./min(a,1.)*min(a,1.)*1.,a)*vec2(1.6,1.6),0.,1.);}`;
  const DUF = HEAD + `in vec2 q; in float e; out vec4 o; void main(){float r=length(q);o=vec4(vec3(1.,.92,.8)*e*sm(1.,.15,r)*.55,0.);}`;

  const badge = {
    name: 'Your badge', way: 'opens like a hatch', maxPixels: 1.15e6,
    // seconds: length, where the short version begins, where it waits for the app, the picture for Reduce Motion, and how much faster the short version opens
    dur: 2.94, cut: 1.8, hold: 2.05, still: 1.92, rush: 1.2,
    async load(G) {
      const ready = G.warm([['badge', FRAG], ['sparks', SPF, SPV], ['dust', DUF, DUV]]);
      const P = await Promise.all(['badge-color.webp', 'badge-plate.webp', 'badge-normal.webp', 'badge-height.webp', 'badge-mask.webp'].map(picture));
      this.t = {}; ['tA', 'tP', 'tN', 'tH', 'tM'].forEach((k, i) => { this.t[k] = G.texture(k, { img: P[i] }); });
      await ready;
    },
    draw(G, t, E) {
      const w = G.canvas.width, h = G.canvas.height, S = G.target('scene', w, h), T0 = .16, DT = .062, T = t + E.idle;
      const heat = RIV.map((_, i) => { const s = t - (T0 + i * DT); return s < 0 ? 0 : Math.exp(-s * 3.3) * sm(0, .03, s); });
      const pop = RIV.map((_, i) => { const s = (t - (T0 + i * DT)) / .16; return s < 0 ? 0 : ease.back(s); });
      const wide = w / h > .8, open = sm(2.16, 2.98, t), door = ease.io((t - 2.24) / .62) * 1.62, hit = t > 1.34 ? Math.exp(-(t - 1.34) * 16) * Math.sin((t - 1.34) * 95) : 0;
      const U = Object.assign({
        uR: [w, h], uT: T, uRiv: RIV.flat(), uHeat: heat, uPop: pop, uT0: T0 + .02, uDt: DT,
        // the plate turns toward us; while it waits for the app it sways a little, so it never looks frozen
        uTilt: [mix(-.30, .075, ease.out(t / 1.9)) - .05 * open - .028 * Math.sin(E.idle * .9), mix(.17, -.055, ease.out(t / 2.0)) + .020 * Math.sin(E.idle * 1.3)],
        uZoom: mix(.80, .865, ease.out(t / 2.1)), uDolly: Math.pow(sm(2.34, 3.02, t), 1.7) * .985, uShift: [hit * .006, (wide ? .02 : .10) * (1 - open) + hit * .008],
        uRakeX: mix(-1.75, 1.85, clamp((t - .42) / 1.18)), uRake: 1.5 * sm(.05, .55, t) * (1 - .86 * sm(1.35, 1.85, t)),
        uKey: sm(1.10, 1.95, t), uRim: .10 * sm(0, .4, t) + .9 * sm(1.2, 2, t), uStamp: clamp((t - .56) / .86), uPlq: t < 1.2 ? 0 : ease.back((t - 1.2) / .22),
        uDoor: door, uLock: ease.io((t - 2.06) / .26) * .30, uRose: (1 - ease.out((t - .9) / 1.1)) * -2.4, uGlow: sm(2.2, 2.6, t)
      }, this.t);
      G.quad('badge', U, S);
      if (t < 1.7) G.instances('sparks', U, S, 12 * 22);
      if (open < .5) G.instances('dust', U, S, 90);
      G.finish(S, 1.25, { exposure: 1.32, bloom: .42, vignette: .40 * (1 - open), grain: .030, t: T, fade: sm(0, .22, t) });
    },
    ink: t => [sm(.8, 1.2, t) * (1 - sm(2.2, 2.45, t))],   // what the overlay depends on: it is only redrawn when this changes
    overlay(C, t, E) { strip(C, E, E.h * (E.w / E.h > .8 ? .878 : .80), this.ink(t)[0]); }
  };

  /* ================================================================ 7  FILM: FIRST LIGHT
     A sea of cloud, ray-marched in real 3D, lit by the sun or moon where it is for the viewer's own time of day.
     The startup aircraft flies through it and takes its light from the same scene. */
  const VIEW = `uniform vec2 uR,uSh; uniform float uF,uPitch,uT; uniform vec3 uC,uSd,uSc,uZen,uMid,uHor,uAt,uAb; uniform float uNight,uDisc;
vec3 ray(vec2 f){vec3 b=normalize(vec3(f.x,uF,f.y));float c=cos(uPitch),s=sin(uPitch);return vec3(b.x,b.y*c-b.z*s,b.y*s+b.z*c);}
vec3 sky(vec3 d,float disc){float e=max(d.z,0.);float mu=max(dot(d,uSd),0.);float az=max(dot(normalize(d.xy),normalize(uSd.xy)),0.);
 vec3 hor=mix(uHor*vec3(.55,.66,.86),uHor,pow(az,5.));vec3 c=mix(hor,uMid,sm(-.02,.20,e));c=mix(c,uZen,sm(.06,.72,e));
 c+=uSc*(.030*pow(mu,7.)*exp(-e*3.5)+.075*pow(mu,90.)+.16*pow(mu,900.)*(1.-.75*step(.99,uNight)));{float ds=dot(d,uSd);float dk=sm(.99984,.999865,ds);if(uNight>.9){dk=sm(.99992,.999932,ds);if(dk>0.){vec2 mq=(d.xz-uSd.xz)*160.;dk*=.62+.55*h1(3)*0.+.38*(.5+.5*sin(mq.x*2.1+1.)*cos(mq.y*2.6+.6));}}c+=uSc*disc*uDisc*dk;}return c;}
`;
  const CLOUD = HEAD + NOISE + VIEW + `in vec2 uv; out vec4 o; uniform sampler3D uV; uniform float uCity;
float dens(vec3 p,float lod,float fine){
 float a=textureLod(uV,vec3(p.xy*.060,.13),max(lod-2.,0.)).r,b=textureLod(uV,vec3(p.xy*.157+.37,.61),max(lod-1.,0.)).r;
 float top=(a-.50)*1.75+(b-.50)*1.05;float d=(top-p.z)/.20;if(d<-1.3)return 0.;
 float n=textureLod(uV,p*vec3(.42,.42,.55)+vec3(0.,0.,uT*.004),lod).r;d+=(n-.52)*3.9;if(d<=0.)return 0.;
 if(fine>0.){float e=textureLod(uV,p*vec3(1.30,1.30,1.6)+.21,lod+.2).g*.68+textureLod(uV,p*vec3(3.7,3.7,4.3)+.63,lod+1.1).g*.32;d-=(1.-e)*2.1*fine*sm(2.2,.0,d);}
 return sat(d);}
float hg(float mu,float g){float k=1.+g*g-2.*g*mu;return (1.-g*g)/(k*sqrt(k))*.0796;}
void main(){vec2 f=(gl_FragCoord.xy-.5*uR)/uR.y*2.+uSh;vec3 d=ray(f);o=vec4(0.,0.,0.,1.);
 const float TOP=.62,BOT=-.75;float t0=0.,t1=70.;
 if(uC.z>TOP){if(d.z>-.004)return;t0=(TOP-uC.z)/d.z;}if(d.z<0.)t1=min(t1,(BOT-uC.z)/d.z);else t1=min(t1,(TOP-uC.z)/max(d.z,1e-4));
 float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float mu=dot(d,uSd);float ph=mix(hg(mu,.72),hg(mu,-.18),.42)+.030;float t=t0,Tr=1.;vec3 L=vec3(0.);float td=0.,wd=0.;t+=j*max(.035,t*.022);
 for(int i=0;i<64;i++){if(t>t1||Tr<.02)break;vec3 p=uC+d*t;float lod=clamp(log2(t*.42+.001)+.0,0.,4.);float ds=max(.045,t*.024);float r=dens(p,lod,1.);
  if(r>.002){float ext=r*9.5;
   float od=0.,s=.07;vec3 q=p;for(int k=0;k<4;k++){q+=uSd*s;od+=dens(q,lod+.5,0.)*s;s*=1.9;}
   float sh=exp(-od*10.)+.13*exp(-od*1.9);float pw=1.-.66*exp(-r*3.4-od*3.4);float hh=sat((p.z+.55)/1.0);
   vec3 am=mix(uAb,uAt,hh)*(.16+.84*hh)*(.55+.45*exp(-r*1.4));
   if(uCity>0.){float cx=sm(.55,.80,n2(p.xy*.42+3.))*sm(.25,-.55,p.z);am+=vec3(1.,.55,.22)*cx*uCity;}
   vec3 S=uSc*ph*sh*pw*3.6+am;float a=1.-exp(-ext*ds);L+=Tr*a*S;td+=Tr*a*t;wd+=Tr*a;Tr*=1.-a;}
  t+=ds*(r>.002?.62:1.);}
 if(wd>1e-3){float m=td/wd;float hz=1.-exp(-pow(m/24.,1.5));vec3 hc=sky(normalize(vec3(d.xy,.012)),0.);L=mix(L,hc*wd,hz);}
 o=vec4(L,Tr);}`;
  const COMP = HEAD + NOISE + VIEW + `in vec2 uv; out vec4 o; uniform sampler2D tC,tJ,tM; uniform vec4 uJet; uniform float uRoll,uFog,uDis,uBeacon,uStrobe,uWin,uTy; uniform vec2 uCp; uniform vec3 uLt[4];
vec4 jet(vec2 f,out vec2 g){vec2 p=rot(uRoll)*(f-uJet.xy);g=vec2(p.x/uJet.z*.5+.5,.5-p.y/(uJet.z*2.*uJet.w)*1.);return vec4(0.);}
float al(vec2 g,float l){return textureLod(tJ,g,l).a;}
void main(){vec2 f0=(gl_FragCoord.xy-.5*uR)/uR.y*2.,f=f0+uSh;vec3 d=ray(f);vec3 S=sky(d,1.);
 /* high cirrus, and stars after dark */
 if(d.z>.01){vec2 q=d.xy/(d.z+.16);q.x+=uC.x*.012;float c=fbm(vec2(q.x*.55+fbm(q*.9)*.9,q.y*1.9));float w=fbm(q*vec2(2.2,5.)+7.);float m=sm(.46,.80,c*.78+w*.26)*sm(.02,.16,d.z);float mu=max(dot(d,uSd),0.);
  vec3 cc=uSc*(.040+.15*pow(mu,5.))+uAt*.42;S=mix(S,cc,m*(.50-.22*uNight));
  if(uNight>0.){vec2 sc=vec2(atan(d.x,d.y),d.z)*215.;ivec2 id=ivec2(floor(sc));float st=step(.984,h2(id))*sm(.34,.05,length(fract(sc)-.5))*pow(h2(id+7),2.);S+=st*vec3(.8,.9,1.)*1.9*uNight*sm(.03,.2,d.z)*(1.-m)*(1.-sm(.20,.15,abs(f0.y-uTy)));}}
 /* clouds were marched at lower resolution: a small tent filter hides it */
 vec4 C=vec4(0.);vec2 px=uCp;C=textureLod(tC,uv,0.)*.36+(textureLod(tC,uv+vec2(px.x,0.),0.)+textureLod(tC,uv-vec2(px.x,0.),0.)+textureLod(tC,uv+vec2(0.,px.y),0.)+textureLod(tC,uv-vec2(0.,px.y),0.))*.16;
 vec3 col=S*C.a+C.rgb;
 /* the aircraft: painted art, lit again by this sky, this sun and the cloud below it */
 vec2 g;jet(f0,g);vec2 gp=g;if(all(greaterThan(g,vec2(-.02)))&&all(lessThan(g,vec2(1.02)))){vec4 J=texture(tJ,g);float a=sat((J.a-.03)*1.14);
  if(a>.004){vec2 e=vec2(.0052,.0156);vec2 n=vec2(0.);for(int i=0;i<3;i++){float l=2.+float(i);vec2 s=e*pow(2.,float(i))*.55;n+=vec2(al(g-vec2(s.x,0.),l)-al(g+vec2(s.x,0.),l),al(g+vec2(0.,s.y),l)-al(g-vec2(0.,s.y),l));}
   n*=.62;float n1=length(n);if(n1>.96)n*=.96/n1;vec3 N=vec3(n,sqrt(max(1.-dot(n,n),.02)));vec3 A=pow(J.rgb,vec3(2.2));
   vec3 sd=normalize(vec3(uSd.x,uSd.z*1.0+.06,-uSd.y*mix(1.,.15,sm(.2,.5,uSd.z))));float nl=dot(N,sd);vec3 bounce=uAt*.36+uSc*.040+uHor*.16;vec3 up=uMid*.62+uZen*.55+uHor*.20;
   vec3 lit=mix(bounce,up,sat(N.y*.5+.5))*1.05+uSc*(sat(nl)*.30+sat(nl*.6+.4)*.030);
   vec3 c=A*lit;float fr=.035+.60*pow(1.-N.z,3.);vec3 Rf=vec3(2.*N.z*N.x,-(2.*N.z*N.z-1.),2.*N.z*N.y);c+=sky(normalize(Rf),0.)*fr*.85;
   float rim=pow(1.-N.z,2.4)*sat(dot(normalize(n+1e-4),normalize(vec2(uSd.x,uSd.z+.22)))*.75+.35);c+=uSc*rim*.55;
   float w=texture(tM,g).r;c=mix(c,vec3(1.,.72,.40)*(uWin*1.7)+c*.4,w*sat(uWin));
   col=mix(col,c,a);}
 }
 /* its lights: x, y in the picture, z = fitted */
 {vec2 asp=vec2(1.,uJet.w)*uJet.z*2.,q;float r;
  if(uLt[0].z>.5){q=(gp-uLt[0].xy)*asp;r=dot(q,q);col+=vec3(.95,.98,1.)*uStrobe*(.00016/(r+.00004)+.0030/(r+.010))+vec3(.10,1.,.42)*(.10+.9*uNight)*.000030/(r+.00002);}   // near wingtip: strobe and green
  if(uLt[1].z>.5){q=(gp-uLt[1].xy)*asp;r=dot(q,q);col+=vec3(1.,.07,.04)*uBeacon*(.00009/(r+.00003)+.0016/(r+.008));}                                                         // beacon on top
  if(uLt[2].z>.5){q=(gp-uLt[2].xy)*asp;r=dot(q,q);col+=vec3(1.,.07,.04)*uBeacon*(.00006/(r+.00003)+.0012/(r+.008));}                                                         // beacon below
  if(uLt[3].z>.5){q=(gp-uLt[3].xy)*asp;r=dot(q,q);col+=vec3(1.,.96,.88)*(.06+.75*uNight)*.000022/(r+.00002);}}                                                                 // white tail light
 /* wisps between us and the aircraft, then into the cloud, then it thins to the app */
 float near=fbm(vec2(f0.x*.9+uC.x*2.6,f0.y*2.6-uC.z*2.2));float w1=sm(.50,.86,near)*sm(.35,-.75,f0.y)*.55;
 vec3 fc=uAt*.80+uAb*.35+uSc*(.060+.11*pow(max(dot(d,uSd),0.),4.));col=mix(col,fc,w1*(1.-uFog));
 float nz=fbm(vec2(f0.x*1.1+uC.x*1.7,f0.y*1.5-uC.z*3.)),n3=fbm(vec2(f0.x*2.4+uC.x*2.1+4.,f0.y*2.9-uC.z*4.+9.));float fg=sat(uFog*2.1-nz*1.0-.10);fg=fg*fg*(3.-2.*fg);
 col=mix(col,fc*(.72+.62*n3),fg);float q=sat((nz*.60+n3*.40-.5)*2.3+.5);float a=1.-sm(q-.24,q+.24,uDis*1.56-.28);
 o=vec4(col*a,a);}`;

  const rgb = (a, k) => a.map(v => v * k), D2 = Math.PI / 180;
  const TOD = {
    dawn: { el: 4.6, sc: rgb([1, .43, .165], 5.4), zen: [.018, .050, .155], mid: [.130, .185, .330], hor: [.88, .335, .130], at: [.135, .195, .360], ab: [.075, .070, .125], ex: .92, night: 0, win: .55 },
    day: { el: 32, sc: rgb([1, .94, .85], 4.7), zen: [.022, .095, .320], mid: [.105, .285, .620], hor: [.42, .62, .84], at: [.300, .430, .680], ab: [.150, .210, .330], ex: .84, night: 0, win: 0 },
    dusk: { el: 1.7, sc: rgb([1, .235, .085], 4.6), zen: [.0075, .0125, .052], mid: [.085, .058, .165], hor: [.80, .185, .085], at: [.070, .072, .190], ab: [.055, .030, .070], ex: 1.12, night: .25, win: 1 },
    night: { moon: 1, el: 13.4, sc: rgb([.58, .74, 1], .62), zen: [.0012, .0028, .0095], mid: [.0036, .0085, .0245], hor: [.0105, .0205, .0450], at: [.0110, .0195, .0430], ab: [.0050, .0072, .0150], ex: 2.3, night: 1, win: 1 }
  };

  const light = {
    name: 'First light', way: 'the cloud thins out', maxPixels: 1.0e6,
    dur: 3.08, cut: 1.5, hold: 1.74, still: 1.45, rush: 1.6,
    async load(G, E) {
      const ready = G.warm([['vol', VOL], ['cloud', CLOUD], ['scene', COMP]]);
      const { img, id } = await aircraft(), W = 640, H = 213, c = document.createElement('canvas'); c.width = W; c.height = H;   // every launch picture is 640 x 213
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, W, H); const px = x.getImageData(0, 0, W, H).data;
      this.t = { tJ: G.texture('jet', { img, mip: true }), tM: G.texture('windows', { data: TOD[E.tod].win ? findWindows(px, W, H) : new Uint8Array(W * H), w: W, h: H, one: true, mip: true }), uLt: lights(px, W, H, id) };
      this.shape = img.naturalHeight / img.naturalWidth;
      await ready; this.t.uV = G.volume('volume', 64, 'vol');
    },
    draw(G, t, E) {
      const w = G.canvas.width, h = G.canvas.height, wide = w / h > .8, a = w / h, P = TOD[E.tod], sink = ease.in(clamp((t - 1.75) / 1.05)), T = t + E.idle;   // T keeps flying while the film waits for the app
      const az = P.moon ? (wide ? .30 : .092) : (wide ? -Math.atan(Math.min(.74 * a, 1.2) / 2.1) : -.115), el = P.el * D2, sd = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];
      const jw = wide ? Math.min(.62 * a, .98) : a * .93, jx = mix(-.10 * jw, .055 * jw, ease.out(t / 2.6)), jy = (wide ? .10 : .085) + .010 * Math.sin(T * 1.9) + sink * .55;
      const s = P.night ? 1 : .8, flash = (p, k, len) => { const u = ((T + p) % k) / len; return u < 1 ? Math.pow(1 - u, 1.5) : 0; };
      const U = Object.assign({
        uR: [w, h], uSh: [0, wide ? .02 : .16], uF: wide ? 2.1 : 1.9, uPitch: .012, uT: T, uC: [T * 1.45 + 3.1, 1.2, mix(1.02, .93, ease.io(t / 2)) - sink * 1.05],
        uSd: sd, uSc: P.sc, uZen: P.zen, uMid: P.mid, uHor: P.hor, uAt: P.at, uAb: P.ab, uNight: P.night, uDisc: P.moon ? 5 : 13, uTy: wide ? .66 : .58, uCity: E.tod === 'night' ? .13 : E.tod === 'dusk' ? .10 : 0,
        uJet: [jx, jy, jw, this.shape], uRoll: -.010 + .012 * Math.sin(T * 1.3), uFog: sm(1.95, 2.66, t), uDis: clamp((t - 2.42) / .76), uBeacon: s * flash(.35, 1.1, .22), uStrobe: s * (flash(.80, 1.25, .07) + flash(.66, 1.25, .07)), uWin: P.win
      }, this.t);
      const k = clamp(Math.sqrt(2.1e5 / (w * h)), .22, .6), C = G.target('clouds', w * k, h * k), S = G.target('scene', w, h);   // cloud is marched at a lower resolution
      G.quad('cloud', Object.assign({}, U, { uR: [C.w, C.h] }), C); U.tC = C; U.uCp = [.9 / C.w, .9 / C.h];
      G.quad('scene', U, S);
      G.finish(S, 1.6, { exposure: P.ex, bloom: .42, vignette: .30 * (1 - sm(1.9, 2.6, t)), grain: P.night ? .035 : .018, holeGlow: .25, t: T, fade: 1 });
    },
    ink: t => { const a = 1 - sm(1.95, 2.3, t); return [sm(.25, 1.1, t), sm(.75, 1.2, t) * a, a]; },
    overlay(C, t, E) { const y = E.h * (E.w / E.h > .8 ? .12 : .155), [k, wx, a] = this.ink(t); title(C, E, y, k, a); strip(C, E, y + column(E) * MARK.h / MARK.w + Math.min(34, E.h * .06), wx); }
  };
  const FILMS = { badge, light };

  /* ================================================================ 8  PLAYER
     play(host, o) paints a film on `host` and returns { ready, skip, stop }.
     o: id, len 'full' | 'short', still (Reduce Motion, or a phone that was too slow), stay (ms a still is shown at least),
        weather, onStart, onEnd, onFail(reason, error), report({at, still, fps, size})
     The clock starts once the first picture is on the screen. The film waits just before its opening until ready() was called
     (the app is there) and the page has stopped being busy; a stall pauses the film, it never makes it jump. */
  const tooSlow = () => put('efb_film_slow', (+get('efb_film_slow') || 0) + 1);   // 2 in a row = still picture, 4 = today's splash (index.html)

  function play(host, o) {
    const film = FILMS[o.id], short = o.len === 'short', E = { w: 1, h: 1, dpr: 1, idle: 0, tod: todNow(), metar: o.weather || null };
    const stage = document.createElement('div'), glc = document.createElement('canvas'), ink = document.createElement('canvas'), X = ink.getContext('2d');
    stage.className = 'film-stage'; stage.setAttribute('role', 'img'); stage.setAttribute('aria-label', 'METAR GO'); stage.append(glc, ink); host.appendChild(stage);
    let px = {}; try { px = JSON.parse(get('efb_film_px')) || {}; } catch (e) { }   // picture size that ran smoothly last time, per film
    let G = null, t = short ? film.cut : 0, scale = clamp(+px[o.id] || 1, .5, 1), raf = 0, last = 0, seen = 0, app = false, waited = 0, quick = 0;
    let frozen = !!o.still, opening = false, leaving = false, skipped = false, dead = false, inkNow = '', six = [], all = [];

    function size() {   // as sharp as the screen, within what this phone can draw in time
      const r = host.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height), dpr = Math.min(window.devicePixelRatio || 1, 3);
      const set = (c, k) => { const x = Math.max(2, Math.round(w * k)), y = Math.max(2, Math.round(h * k)); if (c.width !== x || c.height !== y) { c.width = x; c.height = y; } };
      set(glc, Math.min(dpr, Math.sqrt(film.maxPixels / (w * h))) * (frozen ? 1 : scale)); set(ink, Math.min(dpr, Math.sqrt(4e6 / (w * h))));
      E.w = w; E.h = h; E.dpr = ink.width / w; inkNow = '';
    }
    function draw() {
      film.draw(G, t, E);
      const k = film.ink(t).map(v => v.toFixed(3)).join(); if (k === inkNow) return; inkNow = k;
      X.setTransform(1, 0, 0, 1, 0, 0); X.clearRect(0, 0, ink.width, ink.height); X.setTransform(E.dpr, 0, 0, E.dpr, 0, 0); film.overlay(X, t, E);
    }
    /* First time on this phone: time a few real frames and pick the picture size from that. The frame rate alone cannot tell a
       slow graphics chip from Low Power Mode, which holds every page at 30 frames a second. */
    function measure() {
      const gl = G.gl, dot = new Uint8Array(4), one = at => { const a = performance.now(); film.draw(G, at, E); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); return performance.now() - a; };
      let ms = 0; one(film.still);   // the first one also sets things up
      for (const at of [film.still, film.hold + .45]) { let m = 1e9; for (let i = 0; i < 3 && (!i || m < 60); i++) m = Math.min(m, one(at)); ms = Math.max(ms, m); if (ms > 180) break; }
      if (ms > 180) { tooSlow(); return still(); }   // too slow even at half size: the still picture, straight away
      scale = clamp(Math.sqrt(11 / ms), .5, 1); size(); draw();
    }
    function still() { frozen = true; cancelAnimationFrame(raf); t = film.still; E.idle = 0; size(); draw(); settle(); }
    function tick(now) {
      if (dead) return;
      const ms = Math.max(0, now - last), dt = Math.min(ms, 70) / 1000; last = now;
      if (app) { waited += ms; quick = ms < 45 ? quick + 1 : 0; }
      if (t < film.hold) t = Math.min(film.hold, t + dt);
      else if (opening || (app && (quick > 1 || waited > 450))) { if (!opening) { opening = true; host.classList.add('film-open'); } t += dt * (short ? film.rush : 1); }
      else E.idle += dt;
      if (t >= film.dur) return end();
      try {
        draw();
        // six frames at a time: a phone that cannot keep up gets a coarser picture, one far too slow gets the still
        all.push(ms); six.push(ms);
        if (six.length === 6) { const m = median(six); six = []; if (m > 130 && !opening) { tooSlow(); return still(); } if (m > 40 && scale > .5) { scale = Math.max(.5, scale * .8); size(); draw(); } }
      } catch (e) { return fail('draw', e); }
      raf = requestAnimationFrame(tick);
    }
    function settle() {   // what to do once the app is there: a tap or a still picture ends in a short fade
      if (dead || !app) return;
      if (document.hidden || (skipped && !seen)) end();
      else if (skipped) leave(220);
      else if (frozen && seen) setTimeout(() => leave(320), Math.max(0, (o.stay || 600) - (performance.now() - seen)));
    }
    function leave(ms) { if (leaving || dead) return; leaving = true; host.classList.add('film-open'); stage.style.transition = `opacity ${ms}ms linear`; stage.style.opacity = '0'; setTimeout(end, ms + 20); }
    function verdict() {   // remember how this phone coped, for the next launch
      const m = all.length ? median(all.slice(-40)) : 0; if (o.report && seen) o.report({ at: Math.round(seen), still: frozen, fps: m ? Math.round(1000 / m) : 0, size: Math.round(scale * 100) });
      if (frozen || all.length < 20) return;
      px[o.id] = m < 22 ? Math.min(1, scale * 1.2) : scale; put('efb_film_px', JSON.stringify(px)); if (m > 55) tooSlow(); else put('efb_film_slow', null);
    }
    function clean() {
      cancelAnimationFrame(raf); window.removeEventListener('resize', turned); document.removeEventListener('visibilitychange', away); window.removeEventListener('keydown', key); host.removeEventListener('click', skip);
      stage.remove(); if (G) { const g = G; G = null; g.free(); }
    }
    function end() { if (dead) return; dead = true; verdict(); try { o.onEnd(); } finally { clean(); } }
    function fail(why, e) { if (dead) return; dead = true; console.warn('[film]', why, e || ''); try { o.onFail(why, e); } finally { clean(); } }
    const skip = () => { skipped = true; settle(); }, key = e => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') skip(); };
    const away = () => { if (document.hidden) skip(); };   // left the app: do not play the rest to nobody
    const turned = () => { if (!G || !seen) return; size(); if (frozen) try { draw(); } catch (e) { fail('draw', e); } };
    const shown = () => new Promise(r => { let ok = 0; const go = () => { if (!ok++) r(); }; requestAnimationFrame(go); setTimeout(go, 120); });
    host.addEventListener('click', skip); window.addEventListener('keydown', key); window.addEventListener('resize', turned); document.addEventListener('visibilitychange', away);

    (async () => {
      G = new Stage(glc); glc.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G) fail('lost'); });
      await Promise.all([film.load(G, E), fonts()]); if (dead) return;
      if (frozen) still(); else { size(); draw(); if (!px[o.id]) measure(); }
      await shown(); await shown(); if (dead) return;   // the first picture can be slow; it must not eat into the film
      seen = performance.now(); stage.classList.add('on'); if (o.onStart) o.onStart(); settle();
      if (!frozen && !dead) raf = requestAnimationFrame(now => { last = now; tick(now); });
    })().catch(e => fail(e && /^(gl|files|picture|aircraft)$/.test(e.message) ? e.message : 'load', e));

    return { ready() { if (!app) { app = true; settle(); } }, skip, stop() { if (!dead) { dead = true; clean(); } } };
  }

  /* At launch. index.html has already decided which film plays, and shows today's splash if this does not start in time. */
  const L = window.__startFilm;
  if (L && L.on) {
    L.at = performance.now();
    L.play = play(document.getElementById('launchScreen'), { id: L.id, len: L.len, still: L.still, weather: savedWeather(L.wx, L.icao), onStart: () => { L.shown = true; }, onEnd: () => L.end(), onFail: (why, e) => L.fail(why, e), report: r => put('efb_film_last', JSON.stringify(r)) });
    if (L.ready) L.play.ready();
  }

  /* ================================================================ 9  SETTINGS → LOOK & FEEL → STARTUP FILM
     Filled into #startFilmRow (index.html), which stays hidden unless the feature is on or an admin session is open. */
  const KEYS = { pick: 'efb_start_film', first: 'efb_start_film_first', later: 'efb_start_film_later', wx: 'efb_start_film_wx' };   // synced between devices (SYNC_KEYS in core.js)
  const prefs = () => {
    const p = get(KEYS.pick), len = (k, d) => (['full', 'short', 'off'].includes(get(k)) ? get(k) : d);
    return { pick: FILMS[p] || p === 'classic' ? p : 'badge', first: len(KEYS.first, 'full'), later: len(KEYS.later, 'short'), wx: get(KEYS.wx) !== 'off' };
  };
  const choose = (k, v) => { if (typeof syncPref === 'function') syncPref(KEYS[k], v); else put(KEYS[k], v); fetchSoon(400); paint(); };
  const home = () => { try { const d = JSON.parse(get('efb_default_station')); if (typeof d === 'string' && d) return d; } catch (e) { } return get('efb_last_icao') || ''; };
  const $ = id => document.getElementById(id);
  let member = false, note = '';

  function build(row) {
    const seg = (k, label) => `<div class="film-line"><span id="film-${k}">${label}</span><div class="appearance-seg" role="group" aria-labelledby="film-${k}">${[['full', 'Full'], ['short', 'Short'], ['off', 'Off']].map(b => `<button type="button" data-k="${k}" data-v="${b[0]}">${b[1]}</button>`).join('')}</div></div>`;
    row.innerHTML = `<details class="set-fold" id="startFilmFold"><summary><span class="sf-title">🎬 Startup film<em class="film-tag">Testing</em></span><span class="sf-cur" id="startFilmCur"></span><span class="sf-arrow" aria-hidden="true">▾</span></summary>
      <div class="sf-body">
        <div class="film-tiles" role="radiogroup" aria-label="Startup film">${[['badge', 'Your badge', 'Opens like a hatch'], ['light', 'First light', 'With your startup aircraft'], ['classic', 'Today’s splash', 'No film']].map((x, i) =>
          `<button type="button" role="radio" data-k="pick" data-v="${x[0]}"><i style="background-position:${i * 50}% 0" aria-hidden="true"></i><b>${x[1]}</b><small>${x[2]}</small></button>`).join('')}</div>
        <div id="startFilmMore">${seg('first', 'First open of the day')}${seg('later', 'Later opens')}
          <div class="film-line"><span id="film-wx">Show my last saved weather</span><label class="toggle-switch"><input type="checkbox" id="startFilmWx" aria-labelledby="film-wx"><span class="toggle-slider"></span></label></div></div>
        <p class="la-note" id="startFilmSum" aria-live="polite"></p>
        <button type="button" class="tool-btn" id="startFilmPlay"></button>
        <p class="la-note film-note" id="startFilmNote" aria-live="polite"></p>
        <button type="button" class="tool-btn film-again" id="startFilmAgain">Try the moving film again</button>
        <p class="la-note film-note" id="startFilmLast"></p>
      </div></details>`;
    row.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) choose(b.dataset.k, b.dataset.v);
      else if (b.id === 'startFilmPlay') preview();
      else if (b.id === 'startFilmAgain') { put('efb_film_slow', null); put('efb_film_px', null); paint(); preview(); }
    });
    row.querySelector('.film-tiles').addEventListener('keydown', e => {   // a radio group moves with the arrow keys
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault();
      const all = [...row.querySelectorAll('[role=radio]')], n = all[(all.indexOf(document.activeElement) + step + all.length) % all.length]; choose('pick', n.dataset.v); n.focus();
    });
    $('startFilmWx').addEventListener('change', e => choose('wx', e.target.checked ? 'on' : 'off'));
    $('startFilmFold').addEventListener('toggle', paint);
  }

  function paint() {
    const row = $('startFilmRow'); if (!row || !row.firstChild) return;
    const p = prefs(), f = FILMS[p.pick], slow = get('efb_film_slow'), icao = home();
    row.querySelectorAll('[role=radio]').forEach(b => { const on = b.dataset.v === p.pick; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); });
    row.querySelectorAll('.film-line [data-k]').forEach(b => { const on = p[b.dataset.k] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('startFilmWx').checked = p.wx; $('startFilmMore').hidden = $('startFilmPlay').hidden = !f;
    $('startFilmCur').textContent = f ? f.name : 'Today’s splash'; $('startFilmPlay').textContent = f ? `▶ Preview ${f.name}` : '';
    const say = m => m === 'off' ? 'no film, the app opens as soon as its checks are done' : m === 'full' ? `the full film, about ${Math.round(f.dur)} seconds` : 'the short version, about 1 second';
    $('startFilmSum').textContent = !f ? 'Every open shows today’s splash, exactly as it is now.' : p.first === 'off' && p.later === 'off' ? 'No film. Every open goes to the app as soon as its checks are done.'
      : `First open each day: ${say(p.first)}. After that: ${say(p.later)}. ` + (!p.wx ? 'No weather on it. ' : icao ? `Your last saved ${icao} report shows on it with its age. ` : '') + 'Tap the screen to skip a film.';
    let theme = ''; try { theme = JSON.parse(get('efb_theme')); } catch (e) { }
    const notes = [note];
    if (f && slow === 'no') notes.push('This browser cannot draw the films, so today’s splash shows instead.');
    else if (f && +slow > 1) notes.push(`The film started slowly on this device, so ${+slow > 3 ? 'today’s splash' : 'a still picture'} shows instead.`);
    else if (f && reduced()) notes.push('Reduce Motion is on, so you get a still picture and a fade.');
    if (f && theme === 'cockpit') notes.push('Cockpit Night keeps its own dim red start screen.');
    if (f && !member) notes.push('You see this as admin. To get films at every start, tick yourself as a tester in the admin page.');
    else if (f && !note && !get('efb_film_ready')) notes.push(saver() ? 'Data Saver is on. Tap Preview once to save the film files (about 0.4 MB).' : 'The film files are being saved on this device (about 0.4 MB, once). The film plays from your next start.');
    $('startFilmNote').textContent = notes.filter(Boolean).join(' '); $('startFilmAgain').hidden = !(f && +slow > 1);
    $('startFilmLast').textContent = f ? lastStart() : '';
  }

  /* how the last start with a film went on this device: helps to tell a slow phone from a slow connection */
  function lastStart() {
    let r = null; try { r = JSON.parse(get('efb_film_last')); } catch (e) { } if (!r) return '';
    const why = { late: 'the connection was slow', script: 'it could not be loaded', slow: 'it took too long to start', files: 'its files had been cleared', gl: 'this browser cannot draw it' };
    return 'Last start: ' + (r.why ? `no film, ${why[r.why] || 'error: ' + r.why + (r.e ? ', ' + r.e : '')}.`
      : `${r.still ? 'still picture' : 'film'} after ${(r.at / 1000).toFixed(1)} s${!r.still && r.fps ? `, ${r.fps} frames a second` : ''}${!r.still && r.size < 100 ? `, picture size ${r.size}%` : ''}.`);
  }

  let showing = false;
  async function preview() {   // plays over Settings and opens onto it
    const p = prefs(); if (showing || !FILMS[p.pick]) return; showing = true;
    const btn = $('startFilmPlay'); if (btn) btn.disabled = true;
    if (!get('efb_film_ready')) { note = 'Getting the film files, about 0.4 MB, once…'; paint(); }
    const ok = await save(), done = () => { showing = false; if (btn) btn.disabled = false; paint(); if (btn) btn.focus({ preventScroll: true }); };
    note = ok ? '' : 'The film files could not be saved. Check your connection and try again.'; if (!ok) return done();
    const host = document.createElement('div'); host.className = 'film film-host'; host.dataset.film = p.pick === 'light' ? 'light-' + todNow() : 'badge'; document.body.appendChild(host);
    const icao = home(), drop = () => { host.remove(); done(); };
    const run = play(host, { id: p.pick, len: 'full', still: reduced(), stay: 1800, weather: p.wx ? savedWeather(get('cache_/api/weather?type=metar&station=' + icao), icao) : null, onEnd: drop,
      onFail: why => { if (why === 'gl') put('efb_film_slow', 'no'); note = 'The film could not start here.'; drop(); } });
    run.ready();
  }

  /* from app.js: after launch, and when the admin's switches arrive. on = this user has the feature (not only an admin session) */
  let queued = false;
  const saver = () => !!(navigator.connection && navigator.connection.saveData);
  function fetchSoon(ms) {
    if (!member || queued || prefs().pick === 'classic' || saver()) return;
    queued = true; setTimeout(() => save().then(ok => { queued = ok; paint(); }), ms);
  }
  function sync(on) {
    member = on; const row = $('startFilmRow'); if (row && !row.firstChild) build(row); paint();
    fetchSoon(4000);   // after the start has settled
  }

  window.FILM = { sync, save, preview, savedWeather };
})();
