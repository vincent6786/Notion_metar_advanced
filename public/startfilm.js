/* METAR GO startup films: "Your badge" and "First light" (5.66.0), "Short final", "Spool-up" and "From orbit" (5.67.0).

   Who gets it: Features in Testing "startfilms" (admin → Startup films). Two places load this file, nobody else downloads it:
     index.html, top of #launchScreen   at launch, once this device has the feature and has saved the film files
     app.js startFilmSync()             after launch: saves the files and shows Settings → Look & feel → Startup film
   A film is painted on a canvas above the app and opens real holes in it. The app underneath is never moved, resized or
   filtered, and the status and access checks run exactly as they do without a film.

   1 Files on this device    2 Small helpers         3 Drawing engine (WebGL2)   4 Lettering and the weather line
   5 Startup aircraft        6 Film: Your badge      7 Film: First light         8 Film: Short final
   9 Film: Spool-up         10 Film: From orbit     11 Player                   12 Settings
  13 Release window: users choose a film once, when the admin switches it on */
(function () {
  'use strict';
  if (window.FILM) return;

  /* ================================================================ 1  FILES ON THIS DEVICE */
  const VER = '1';   // a file that changes gets a new name, so phones fetch only that one; raising VER makes every phone fetch the whole set again
  const DIR = '/startfilm/', CACHE = 'metar-go-film-' + VER, SCRIPT = '/startfilm.js?v=' + (window.APP_VERSION || '');
  const FILES = ['badge-color.webp', 'badge-plate.webp', 'badge-normal.webp', 'badge-height.webp', 'badge-mask.webp',
                 'fan.webp', 'earth.webp', 'airports.bin', 'archivo.woff2', 'b612-mono.woff2', 'b612-mono-bold.woff2', 'tiles-6.webp'];
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } };

  /* Saved in the background after the app has started, in their own cache so an app update does not fetch them again.
     efb_film_ready tells the script in index.html that a film can play at the next launch, with or without a connection. */
  let saving = null;
  function save() {
    return saving || (saving = (async () => {
      if (!window.caches) return false;
      const box = await caches.open(CACHE), list = [...FILES.map(f => DIR + f), SCRIPT];
      for (const u of list) {
        if (await box.match(u)) continue;
        const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status);
        await box.put(u, r);
      }
      put('efb_film_ready', VER);
      for (const q of await box.keys()) { const u = new URL(q.url); if (!list.includes(u.pathname + u.search)) await box.delete(q); }   // left over from an older version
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
  const D2 = Math.PI / 180;   // degrees to radians
  /* What this phone already has about an airport: the station record core.js saved ({ latitude, longitude, elevation_ft, runways }), or
     the position the map kept. A film never looks anything up. */
  const known = icao => { try { return JSON.parse(get('cache_/api/weather?type=station&station=' + icao)).data || {}; } catch (e) { return {}; } };
  const where = icao => {
    let S = known(icao); if (S.latitude == null) try { const c = JSON.parse(get('efb_coords_v1'))[icao] || {}; S = { latitude: c.lat, longitude: c.lon }; } catch (e) { }
    return S.latitude == null || S.longitude == null || !isFinite(S.latitude) || !isFinite(S.longitude) ? null : [+S.latitude, +S.longitude];
  };
  const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

  /* ================================================================ 3  DRAWING ENGINE
     A small WebGL2 engine, no libraries. Every film is a pure function of time. It draws into a floating-point picture;
     the last pass adds bloom, film tone and grain, and writes alpha, so a film can open a real hole onto the app. */
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265359
#define sat(x) clamp(x,0.,1.)
float sm(float a,float b,float x){float t=sat((x-a)/(b-a));return t*t*(3.-2.*t);}
float sq(float x){return x*x;} // pow() of a negative number is undefined, and one such pixel spreads through the bloom: use sq(), or max(..., 0.)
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
  const FINISH = HEAD + `in vec2 uv; out vec4 o; uniform sampler2D t,b; uniform vec2 R; uniform float E,B,V,Gr,Se,T,Fade,Sat,HG; uniform vec3 Tint,Top;
vec3 film(vec3 x){return sat((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));}
void main(){vec4 s=textureLod(t,uv,0.);vec3 g=textureLod(b,uv,0.).rgb*B;float a=sat(s.a);
 vec2 q=(uv-.5)*vec2(min(1.,R.x/R.y*1.25),1.);float v=1.-V*sm(.18,.78,length(q));
 vec3 c=film((s.rgb+g)*E*v*Tint);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,Sat);c=pow(c,vec3(1./2.2));
 vec3 gl=pow(film(g*E*v),vec3(1./2.2));
 float n=h2(ivec2(gl_FragCoord.xy)+ivec2(int(T*60.)*37,int(T*60.)*17))-.5;c+=n*(Gr*(1.-.6*l)+1./255.);
 c*=Fade*(1.-Top.z*sm(Top.x,Top.y,uv.y));o=vec4(sat(c)*a+gl*HG*(1.-a)*Fade,a);}`;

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
    texture(name, o) {   // o: {img} or {data,w,h}; one = a single channel, mip = smaller copies for smooth shrinking, float = a table of numbers for the vertex shader
      const gl = this.gl, T = { tex: gl.createTexture(), dim: gl.TEXTURE_2D }, F = o.float ? [gl.RGBA32F, gl.RGBA] : o.one ? [gl.R8, gl.RED] : [gl.RGBA8, gl.RGBA], soft = o.float ? gl.NEAREST : gl.LINEAR;
      gl.bindTexture(T.dim, T.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (o.img) { gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(T.dim, 0, F[0], F[1], gl.UNSIGNED_BYTE, o.img); }
      else gl.texImage2D(T.dim, 0, F[0], o.w, o.h, 0, F[1], o.float ? gl.FLOAT : gl.UNSIGNED_BYTE, o.data);
      const wrap = on => on ? gl.REPEAT : gl.CLAMP_TO_EDGE; if (o.mip) gl.generateMipmap(T.dim);
      gl.texParameteri(T.dim, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : soft); gl.texParameteri(T.dim, gl.TEXTURE_MAG_FILTER, soft);
      gl.texParameteri(T.dim, gl.TEXTURE_WRAP_S, wrap(o.repeat || o.repeatX)); gl.texParameteri(T.dim, gl.TEXTURE_WRAP_T, wrap(o.repeat));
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
        else if (u.type === gl.INT) gl.uniform1i(u.loc, v);
        else if (u.type === gl.FLOAT) { if (u.size > 1) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v); }
        else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.loc, v); else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.loc, v); else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.loc, v);
      };
      set('uN', this.noise); for (const k in U) set(k, U[k]);
    }
    to(T) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, T ? T.fb : null); gl.viewport(0, 0, T ? T.w : this.canvas.width, T ? T.h : this.canvas.height); }
    blend(add) { const gl = this.gl; if (!add) return gl.disable(gl.BLEND); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); }
    quad(prog, U, T, add) { const gl = this.gl; this.to(T); gl.bindVertexArray(this.vao); this.use(this.program(prog), U); this.blend(add); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    instances(prog, U, T, count, corners = 4) {   // glowing sprites, streaks and lines, placed by the vertex shader
      const gl = this.gl; this.to(T); gl.bindVertexArray(this.empty); this.use(this.program(prog), U); this.blend(true); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, corners, count); this.blend();
    }
    /* Thousands of small squares in one go (at most 16,383): drawn one by one, each would cost a slow graphics chip as much as a large one.
       The vertex shader gets square gl_VertexID >> 2 and corner gl_VertexID & 3. */
    sprites(prog, U, T, count) {
      const gl = this.gl;
      if (!(this.many >= count)) {
        const I = new Uint16Array(count * 6); for (let i = 0; i < I.length; i++) I[i] = (i / 6 | 0) * 4 + [0, 1, 2, 2, 1, 3][i % 6];
        this.many = count; this.squares = this.squares || gl.createVertexArray(); gl.bindVertexArray(this.squares); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
      }
      this.to(T); gl.bindVertexArray(this.squares); this.use(this.program(prog), U); this.blend(true); gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, 0); this.blend();
    }
    finish(src, knee, o) {   // bloom, then the last pass onto the canvas
      const L = []; let p = src, w = src.w, h = src.h;
      for (let i = 0; i < 5; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); const T = this.target('_b' + i, w, h); this.quad('_down', { t: p, px: [1 / p.w, 1 / p.h], knee: i ? 0 : knee }, T); L.push(T); p = T; }
      for (let i = 4; i > 0; i--) this.quad('_up', { t: L[i], px: [1 / L[i].w, 1 / L[i].h], k: .92 }, L[i - 1], true);
      this.quad('_finish', { t: src, b: L[0], R: [this.canvas.width, this.canvas.height], E: o.exposure, B: o.bloom, V: o.vignette, Gr: o.grain, T: o.t, Fade: o.fade, Sat: 1, HG: o.holeGlow ?? .5, Tint: [1, 1, 1], Top: o.top || [0, 1, 0] }, null);   // top: a soft shade behind lettering, from height a to height b, how dark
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
  const column = E => Math.min(E.w * .70, 430, E.h * .62);   // one centred column shared by all films

  /* the name settles in letter by letter: k runs 0..1 */
  function title(C, E, y, k, a, size = 1) {
    if (k <= 0 || a <= 0) return; const w = column(E) * size, x = (E.w - w) / 2, z = w / MARK.w; MARK.p = MARK.p || MARK.g.map(g => new Path2D(g.d));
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

  /* the app version, on every film (5.69.0): centred at the bottom; on a phone held sideways, where that place is taken, top right */
  const sideways = E => E.h < 500;
  function version(C, E, a, { ink, shade } = {}) {   // ink: a dark colour for a bright picture; shade: how much the lower edge is darkened behind it, 0..1
    if (a <= 0 || !window.APP_VERSION) return;
    const dark = !sideways(E) && ink, s = 'VERSION ' + window.APP_VERSION, fs = clamp(E.w * .032, 12, 13.5), low = sideways(E), edge = E.edge || { r: 0, b: 0 };
    C.save(); mono(C, fs, 0); const step = C.measureText('0').width + fs * .17, adv = ch => ch === '.' ? step * .5 : step, w = [...s].reduce((n, ch) => n + adv(ch), -fs * .17), y = low ? 32 : E.h - Math.max(32, edge.b + 14); let x = low ? E.w - w - Math.max(24, edge.r + 10) : (E.w - w) / 2;
    if (shade && !low) { const G = C.createLinearGradient(0, y - 84, 0, E.h); G.addColorStop(0, 'rgba(0,6,16,0)'); G.addColorStop(.62, 'rgba(0,6,16,.52)'); G.addColorStop(1, 'rgba(0,6,16,.62)'); C.globalAlpha = a * shade; C.fillStyle = G; C.fillRect(0, y - 84, E.w, E.h - y + 84); }
    C.globalAlpha = a * (dark ? .9 : .82); C.fillStyle = dark || '#fff'; C.shadowColor = dark ? 'rgba(255,255,255,.55)' : 'rgba(0,12,30,.7)'; C.shadowBlur = 5 * E.dpr;
    for (const ch of s) { C.fillText(ch, x - (step - adv(ch)) / 2, y); x += adv(ch); }   // letter by letter: not every phone knows letter spacing on a canvas
    C.restore();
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
 float nv=max(dot(N,V),.02);vec3 F=F0+(1.-F0)*pow(max(1.-nv,0.),5.)*(1.-ro);vec3 R=reflect(-V,N);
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
 vec2 asp=min(uR.x,uR.y*.72)/uR;vec2 d=S[0]-S[1];float l=max(length(d),1e-4);d/=l;vec2 n=vec2(-d.y,d.x);int c=gl_VertexID;q=vec2(c&1,c>>1);float th=.0032;vec2 P=mix(S[1],S[0],q.y)+n*(q.x-.5)*th*2.;gl_Position=vec4(P*asp,0.,1.);e=pow(max(1.-s/life,0.),1.6)*(1.6+2.*h1(i*19));}`;
  const SPF = HEAD + `in vec2 q; in float e; out vec4 o; void main(){float w=1.-abs(q.x*2.-1.);o=vec4(vec3(5.5,2.3,.62)*e*w*w*q.y*q.y,0.);}`;
  /* Dust in the lamp beam. */
  const DUV = HEAD + `uniform vec2 uR; uniform float uT,uRakeX,uRake,uKey; out vec2 q; out float e;
void main(){int i=gl_InstanceID;vec3 p=vec3(h1(i*5),h1(i*5+1),h1(i*5+2));p.x=fract(p.x+uT*(.012+.02*p.z));p.y=fract(p.y+uT*.02*(p.z-.4)+.02*sin(uT*1.3+float(i)));vec2 s=p.xy*2.-1.;float a=uR.x/uR.y;
 float d=(s.x-uRakeX*.75);e=(uRake*.55*exp(-d*d*7.)+uKey*.05)*(.25+.75*h1(i*7+9));float r=mix(.0022,.0085,p.z*p.z);e*=mix(1.,.28,p.z);q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;gl_Position=vec4(s+q*r*vec2(1./min(a,1.)*min(a,1.)*1.,a)*vec2(1.6,1.6),0.,1.);}`;
  const DUF = HEAD + `in vec2 q; in float e; out vec4 o; void main(){float r=length(q);o=vec4(vec3(1.,.92,.8)*e*sm(1.,.15,r)*.55,0.);}`;

  const badge = {
    name: 'Your badge', way: 'Opens like a hatch', maxPixels: 1.15e6,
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
 vec2 g;jet(f0,g);vec2 gp=g;float gl=log2(float(textureSize(tJ,0).x)/(uJet.z*uR.y));   // which copy of the picture fits this size. Left to the chip, an iPad picks a tiny one along the edge of the picture: thin dark dashes around the aircraft
 if(all(greaterThan(g,vec2(-.02)))&&all(lessThan(g,vec2(1.02)))){vec4 J=textureLod(tJ,g,gl);float a=sat((J.a-.03)*1.14);
  if(a>.004){vec2 e=vec2(.0052,.0156);vec2 n=vec2(0.);for(int i=0;i<3;i++){float l=2.+float(i);vec2 s=e*pow(2.,float(i))*.55;n+=vec2(al(g-vec2(s.x,0.),l)-al(g+vec2(s.x,0.),l),al(g+vec2(0.,s.y),l)-al(g-vec2(0.,s.y),l));}
   n*=.62;float n1=length(n);if(n1>.96)n*=.96/n1;vec3 N=vec3(n,sqrt(max(1.-dot(n,n),.02)));vec3 A=pow(J.rgb,vec3(2.2));
   vec3 sd=normalize(vec3(uSd.x,uSd.z*1.0+.06,-uSd.y*mix(1.,.15,sm(.2,.5,uSd.z))));float nl=dot(N,sd);vec3 bounce=uAt*.36+uSc*.040+uHor*.16;vec3 up=uMid*.62+uZen*.55+uHor*.20;
   vec3 lit=mix(bounce,up,sat(N.y*.5+.5))*1.05+uSc*(sat(nl)*.30+sat(nl*.6+.4)*.030);
   vec3 c=A*lit;float fr=.035+.60*pow(max(1.-N.z,0.),3.);vec3 Rf=vec3(2.*N.z*N.x,-(2.*N.z*N.z-1.),2.*N.z*N.y);c+=sky(normalize(Rf),0.)*fr*.85;
   float rim=pow(max(1.-N.z,0.),2.4)*sat(dot(normalize(n+1e-4),normalize(vec2(uSd.x,uSd.z+.22)))*.75+.35);c+=uSc*rim*.55;
   float w=textureLod(tM,g,gl).r;c=mix(c,vec3(1.,.72,.40)*(uWin*1.7)+c*.4,w*sat(uWin));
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

  const rgb = (a, k) => a.map(v => v * k);
  const TOD = {
    dawn: { el: 4.6, sc: rgb([1, .43, .165], 5.4), zen: [.018, .050, .155], mid: [.130, .185, .330], hor: [.88, .335, .130], at: [.135, .195, .360], ab: [.075, .070, .125], ex: .92, night: 0, win: .55 },
    day: { el: 32, sc: rgb([1, .94, .85], 4.7), zen: [.022, .095, .320], mid: [.105, .285, .620], hor: [.42, .62, .84], at: [.300, .430, .680], ab: [.150, .210, .330], ex: .84, night: 0, win: 0 },
    dusk: { el: 1.7, sc: rgb([1, .235, .085], 4.6), zen: [.0075, .0125, .052], mid: [.085, .058, .165], hor: [.80, .185, .085], at: [.070, .072, .190], ab: [.055, .030, .070], ex: 1.12, night: .25, win: 1 },
    night: { moon: 1, el: 13.4, sc: rgb([.58, .74, 1], .62), zen: [.0012, .0028, .0095], mid: [.0036, .0085, .0245], hor: [.0105, .0205, .0450], at: [.0110, .0195, .0430], ab: [.0050, .0072, .0150], ex: 2.3, night: 1, win: 1 }
  };

  const light = {
    name: 'First light', way: 'With your startup aircraft', maxPixels: 1.0e6,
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
    ver: E => ({ ink: E.tod === 'day' ? '#1d3854' : '', shade: E.tod === 'dawn' || E.tod === 'dusk' ? .75 : 0 }),   // the version stands on cloud: white by day, golden at dawn and dusk
    overlay(C, t, E) { const y = E.h * (E.w / E.h > .8 ? .12 : .155), [k, wx, a] = this.ink(t); title(C, E, y, k, a); strip(C, E, y + column(E) * MARK.h / MARK.w + Math.min(34, E.h * .06), wx); }
  };

  /* ================================================================ 8  FILM: SHORT FINAL
     A night approach from the cockpit to a runway at the home airport, then along that runway into the app, which stands there as
     a lit screen. Lamps and paint follow the FAA's published figures for a precision runway; the town around it is made up.
     Feet: x right of the centreline, y along it (threshold 0, runway ahead +), z up. */
  const final = (() => {
    const RW = 75, RL = 8200;   // runway: half width, length

    /* One record per lamp: x, y, z, radius, red, green, blue, kind + phase (0 to .98).
       kind 0 steady, 1 running flasher, 2 town, 3 also mirrored by the wet runway, 4 red on a mast, 5 airport beacon */
    function lamps() {
      let s = 7; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);   // the same town every time
      const W = [1, .93, .80], CW = [.92, .96, 1], RD = [1, .09, .05], GR = [.06, 1, .42], BL = [.10, .28, 1], AM = [1, .55, .16], NA = [1, .60, .26];
      const L = [], wet = [], add = (x, y, z, r, c, k, kind = 0, ph = 0) => (kind === 3 ? wet : L).push(x, y, z, r, c[0] * k, c[1] * k, c[2] * k, kind + clamp(ph, 0, .98)), both = f => { f(-1); f(1); };
      // approach lights: a five-lamp bar every 100 ft out to 2,400, flashers beyond the 1,000 ft bar, red side rows inside it
      for (let d = 100; d <= 2400; d += 100) {
        const z = 2 + d * .004; for (let i = -2; i <= 2; i++) add(i * 3.4, -d, z, .46, W, 9);
        if (d >= 1000) add(0, -d - 4, z, 1.5, CW, 90, 1, (2400 - d) / 1500);
        if (d <= 900) both(k => { for (let i = 0; i < 3; i++) add(k * (36 + i * 5), -d, z, .46, RD, 9); });
      }
      both(k => { for (let i = 0; i < 8; i++) add(k * (15 + i * 5), -1000, 6, .46, W, 9); for (let i = 0; i < 4; i++) add(k * (15 + i * 5), -500, 4, .46, W, 9); });
      for (let i = -24; i <= 24; i++) add(i * 5, -9, .8, .5, GR, 8, 3);   // green threshold, 45 ft past each edge
      // runway: edge lights every 200 ft, yellow for the last 2,000; centreline every 50, red and white, then red; touchdown-zone bars to 3,000
      for (let y = 0; y <= RL; y += 200) both(k => add(k * (RW + 6), y, 1.6, .52, y > RL - 2000 ? AM : W, 9, 3));
      for (let y = 75; y < RL; y += 50) { const left = RL - y; add(1.5, y, .1, .30, left < 1000 || (left < 3000 && (y / 50 & 1)) ? RD : W, 5.5, 3); }
      for (let y = 100; y <= 3000; y += 100) both(k => { for (let i = 0; i < 3; i++) add(k * (36 + i * 5), y, .1, .32, W, 5.2, 3); });
      for (let i = -14; i <= 14; i++) add(i * 5, RL + 8, .8, .5, RD, 6, 3);
      for (let i = 0; i < 4; i++) add(-(RW + 50 + i * 30), 1000, 3.5, 1.25, i < 2 ? [1, .07, .05] : [1, .97, .90], 34);   // PAPI on the glide path: red nearest the runway, white outside
      // taxiways
      const tw = (x0, y0, x1, y1, gap, green) => { const n = Math.hypot(x1 - x0, y1 - y0) / gap, nx = -(y1 - y0) / (n * gap), ny = (x1 - x0) / (n * gap); for (let i = 0; i <= n; i++) { const X = mix(x0, x1, i / n), Y = mix(y0, y1, i / n); both(k => add(X + nx * 38 * k, Y + ny * 38 * k, 1.2, .5, BL, 6.5)); if (green) add(X, Y, .1, .3, GR, 2.6); } };
      tw(520, -60, 520, 8300, 130, 1); for (const y of [40, 2300, 4100, 6100, 8100]) tw(120, y, 480, y, 70, 1); tw(560, 1400, 1150, 1400, 90, 0); tw(560, 3300, 1150, 3300, 90, 0);
      // apron, terminal and tower on the right
      for (let i = 0; i < 26; i++) add(1180 + 14 * Math.sin(i), 1100 + i * 118, 62, 2.2, i % 3 ? CW : NA, 13, 2, rnd());
      for (let f = 0; f < 4; f++) for (let i = 0; i < 74; i++) if (rnd() > .28) add(1420, 1300 + i * 26, 14 + f * 15, 2, rnd() > .25 ? [1, .80, .52] : CW, 1.5 + 2.2 * rnd(), 2, rnd());
      for (let i = 0; i < 46; i++) add(1160 + rnd() * 120, 1100 + rnd() * 2900, 12 + rnd() * 26, 1.3, rnd() > .5 ? RD : CW, 5, 4, rnd());
      add(1560, 4300, 190, 5, [.95, 1, .95], 10, 5); for (let i = 0; i < 9; i++) add(1552 + i * 5, 4296, 176, 2, [.7, 1, .85], 3);
      // the town: streets on a grid either side, highways, scattered homes, masts far away
      const road = (x0, y0, x1, y1, gap, c, k, j) => { const n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / gap); for (let i = 0; i <= n; i++) add(mix(x0, x1, i / n) + (rnd() - .5) * j, mix(y0, y1, i / n) + (rnd() - .5) * j, 24, 3.6, c, k * (.6 + .8 * rnd()), 2, rnd()); };
      both(k => {
        for (let i = 0; i < 13; i++) { const x = k * (1900 + i * 780 + rnd() * 260); road(x, -3800, x + k * 900, 24000, 330 + 60 * rnd(), rnd() > .42 ? NA : CW, 7, 40); }
        for (let i = 0; i < 24; i++) { const y = -3600 + i * 1150 + rnd() * 500; road(k * (y < 9500 ? 1900 : 240), y, k * 13500, y + 700 * (rnd() - .5), 340 + 90 * rnd(), rnd() > .5 ? NA : CW, 6, 40); }
      });
      for (let i = 0; i < 9; i++) { const y = 10800 + i * i * 260 + i * 700; road(-9000, y, 9000, y + 900 * (rnd() - .5), 230, i % 3 ? NA : CW, 9, 60); }
      for (let i = 0; i < 4200; i++) { const far = Math.pow(rnd(), 1.5), y = -3600 + far * 42000, sp = 1700 + Math.max(0, y) * .52 + 2600 * rnd(), k = rnd() < .5 ? -1 : 1; let x = k * (1750 + rnd() * sp * 2.2); if (y > 9800) x = (rnd() - .5) * 2 * sp * 1.7; const c = rnd(); add(x, y, 8 + 30 * rnd(), 2.6, c < .52 ? NA : c < .88 ? CW : c < .94 ? RD : c < .97 ? GR : [.5, .7, 1], 2 + 9 * Math.pow(rnd(), 3), 2, rnd()); }
      for (let i = 0; i < 7; i++) add((i - 3) * 2300 + 900 * rnd(), 30000, 420 + 500 * rnd(), 9, RD, 34, 4, rnd());
      return { data: new Float32Array(wet.concat(L)), wet: wet.length / 8 };   // the runway's own lamps come first: only they show on the wet surface
    }

    /* The end with the most headwind in the last saved report, on the longest of parallel runways. Without a usable wind: the longest runway. */
    function landing(S, wx, icao) {
      const m = /^(\d{3})(\d{2,3})/.exec((wx && wx.parts[0]) || ''), wind = m && +m[2] > 3 ? +m[1] : null; let best = null;
      for (const r of Array.isArray(S.runways) ? S.runways.filter(Boolean) : []) for (const [id, hdg] of [[r.ident1, r.true_heading1], [r.ident2, r.true_heading2]]) {
        const d = /^(\d{1,2})([LCR]?)$/.exec(String(id || '').toUpperCase()); if (!d || +d[1] < 1 || +d[1] > 36) continue;
        const h = hdg != null && isFinite(hdg) ? +hdg : +d[1] * 10, score = (wind == null ? 0 : Math.round(Math.cos((wind - h) * D2) * 50)) * 1e5 + (+r.length_ft || 0);
        if (!best || score > best.score) best = { n: d[1], side: d[2], score };
      }
      best = best || { n: '22', side: '' };   // airport not on this phone yet
      return { n: /^(K|P[AGHMW]|TJ)/.test(icao) ? String(+best.n) : best.n.padStart(2, '0'), side: best.side, hdg: +best.n * 10 };   // 4L in the United States, 04L elsewhere
    }
    function numerals(R) {   // as painted, 20 x 60 ft each: first digit, second digit, letter
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 512; c.height = 384; x.fillRect(0, 0, 512, 384); x.fillStyle = '#fff'; x.textAlign = 'center'; sans(x, 300, 700);
      const o = x.measureText('0'), sx = 108 / ((o.actualBoundingBoxLeft + o.actualBoundingBoxRight) || 180), sy = 364 / (o.actualBoundingBoxAscent || 210);
      [R.n[0], R.n[1], R.side].forEach((ch, i) => { if (ch) { x.setTransform(sx, 0, 0, sy, i * 128 + 64, 373); x.fillText(ch, 0, 0); } });
      return c;
    }

    const CAM = `uniform vec2 uR; uniform vec3 uC; uniform vec2 uLook; uniform float uF,uBank,uT,uSpeed,uHood;
float hood(float x){return -.795-.55*uHood-.050*pow(abs(x+.16)*1.5,2.6)+.012*sm(.10,.0,abs(x+.16)-.52);}
vec3 toCam(vec3 p){vec3 d=p-uC;float cy=cos(uLook.x),sy=sin(uLook.x),cp=cos(uLook.y),sp=sin(uLook.y);
 vec3 a=vec3(d.x*cy-d.y*sy,d.x*sy+d.y*cy,d.z);vec3 b=vec3(a.x,a.y*cp+a.z*sp,-a.y*sp+a.z*cp);float c=cos(uBank),s=sin(uBank);return vec3(b.x*c+b.z*s,b.y,-b.x*s+b.z*c);}
vec2 proj(vec3 c){return c.xz/c.y*uF;}
vec3 ray(vec2 f){vec3 b=normalize(vec3(f/uF,1.)).xzy;float c=cos(uBank),s=sin(uBank);b=vec3(b.x*c-b.z*s,b.y,b.x*s+b.z*c);float cp=cos(uLook.y),sp=sin(uLook.y);vec3 a=vec3(b.x,b.y*cp-b.z*sp,b.y*sp+b.z*cp);float cy=cos(uLook.x),sy=sin(uLook.x);return vec3(a.x*cy+a.y*sy,-a.x*sy+a.y*cy,a.z);}
`;
    const GROUND = HEAD + NOISE + CAM + `in vec2 uv; out vec4 o; uniform sampler2D uD; uniform float uLand,uGlow,uSpill,uOpen,uRad; uniform vec4 uCard,uPn;
float box(vec2 p,vec2 c,vec2 h,float e){vec2 d=abs(p-c)-h;return sm(e,-e,max(d.x,d.y));}
float mark(vec2 p,float n){vec2 u=vec2(p.x/20.+.5,p.y/60.+.5);if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return 0.;return textureLod(uD,vec2((n+u.x)/4.,1.-u.y),0.).r;}
vec2 paint(vec2 g,float e){   // white paint, rubber
 float x=g.x,y=g.y,p=0.;float ax=abs(x);if(ax>${RW}.+e||y<-e||y>${RL}.)return vec2(0.);
 p=max(p,sm(${RW}.-3.-e,${RW}.-3.+e,ax)*sm(${RW}.+e,${RW}.-e,ax));
 if(y>18.&&y<172.){float c=abs(fract((ax-2.875)/11.5)-.5)*11.5;p=max(p,step(4.,ax)*step(ax,71.8)*sm(2.875+e,2.875-e,c)*sm(20.-e,20.+e,y)*sm(170.+e,170.-e,y));}
 p=max(p,mark(vec2(x+uPn.y,y-uPn.x),0.));if(uPn.y>0.)p=max(p,mark(vec2(x-uPn.y,y-uPn.x),1.));if(uPn.z>0.)p=max(p,mark(vec2(x,y-uPn.z),2.));   // runway number, and the letter nearer the threshold
 if(y>uPn.w){float c=mod(y-uPn.w,200.);p=max(p,sm(1.5+e,1.5-e,ax)*sm(-e,e,c)*sm(120.+e,120.-e,c));}
 p=max(p,box(vec2(ax,y),vec2(51.,1095.),vec2(15.,75.),e));   // aiming point
 for(int i=1;i<=6;i++){if(i==2)continue;float yy=float(i)*500.;float n=i<2?3.:i<5?2.:1.;float k=(ax-36.)/11.;p=max(p,step(36.-e,ax)*step(k,n)*sm(3.+e,3.-e,abs(fract(k)*11.-3.))*box(vec2(0.,y),vec2(0.,yy+37.),vec2(9.,37.),e));}
 float rub=exp(-sq((ax-13.)/9.))*sm(500.,1000.,y)*sm(3000.,1500.,y)*(.6+.5*n2(vec2(x*.8,y*.01)));return vec2(p,rub);}
void main(){vec2 f=(gl_FragCoord.xy-.5*uR)/uR.y*2.;vec3 d=ray(f);vec3 col;
 float az=atan(d.x,d.y);
 /* sky: town glow on the haze, broken cloud lit from below, a few stars */
 vec3 hz=vec3(.115,.082,.070)*(.75+.5*n2(vec2(az*3.+3.,1.)));vec3 sky=mix(vec3(.0035,.0060,.0140),vec3(.012,.018,.036),exp(-max(d.z,0.)*5.));sky+=hz*exp(-max(d.z,0.)*17.);
 if(d.z>.0){vec2 q=d.xy/(d.z+.055);float c=fbm(q*.62+vec2(3.,uT*.02));float c2=fbm(q*2.3+c*1.5);float m=sm(.43,.74,c*.72+c2*.30)*sm(.0,.10,d.z);vec3 lit=mix(vec3(.013,.016,.026),vec3(.105,.070,.052),exp(-d.z*6.))*(.45+1.2*c2);
  vec2 sc=vec2(az,d.z)*170.;ivec2 id=ivec2(floor(sc));float st=step(.988,h2(id))*sm(.35,.0,length(fract(sc)-.5))*h2(id+7);sky+=st*vec3(.8,.9,1.)*.7*sm(.06,.25,d.z)*(1.-m);sky=mix(sky,lit,m*.85);}
 col=sky;
 float rg=.0065+.020*fbm(vec2(az*3.6+5.,2.))*sm(.0,.5,abs(az+.02)+.18);col=mix(col,vec3(.010,.011,.017)+hz*.16,sm(rg+.0011,rg-.0011,d.z));
 /* a small downtown on the horizon: lit windows, two depths */
 for(int k=0;k<2;k++){float kk=float(k);float a2=az+(k==0?.135:.150);float id=floor(a2*(k==0?300.:210.));float u=fract(a2*(k==0?300.:210.));float env=exp(-a2*a2*(k==0?420.:260.));float hh=(.004+.030*pow(h1(int(id)+k*131+40),1.6))*env+.0016;float bw=.42+.10*h1(int(id)+77);
  if(d.z>-.003&&d.z<hh&&abs(u-.5)<bw){vec2 wc=vec2(floor(u*7.),floor(d.z*(k==0?1250.:1000.)));vec2 wf=vec2(fract(u*7.),fract(d.z*(k==0?1250.:1000.)));float on=step(.50,h2(ivec2(int(id)*31+int(wc.x),int(wc.y)+k*57)));float col1=h1(int(id)+9);
   vec3 b=vec3(.012,.013,.019)+hz*.12;b+=on*step(.2,wf.x)*step(.25,wf.y)*mix(vec3(1.,.74,.42),vec3(.72,.86,1.),step(.62,col1))*(.20+.42*h2(ivec2(int(wc.x)+int(id)*7,int(wc.y))))*(1.-.35*kk);col=b;}}
 if(d.z<-.0004){float t=-uC.z/d.z;vec2 g=uC.xy+d.xy*t;float e=max(.25,t*2.2/uR.y/uF/max(.05,-d.z)*1.);float ex=max(.2,t*1.7/uR.y/uF);
  float far=exp(-t/26000.);float gn=fbm(g*.0021),gf=mix(fbm(g*.11),.5,sat(t/1500.));vec3 gr=vec3(.0022,.0029,.0038)*(.35+1.1*gn)*(.5+gf);gr+=vec3(.030,.021,.013)*pow(fbm(g*.00042+9.),2.)*sm(1500.,3400.,abs(g.x)+max(0.,g.y-9000.));
  float pud=0.;float ax=abs(g.x);float rw=sm(${RW}.+12.+ex,${RW}.+12.-ex,ax)*sm(-60.-e,-60.+e,g.y)*sm(${RL}.+60.,${RL}.,g.y);
  float as=.5+.28*n2(g*vec2(1.7,1.1))+.22*n2(g*vec2(6.1,3.3)+7.);as=mix(as,.75,sat(t/700.));as=mix(as,.5+.5*n2(g*21.),.35*sat(1.-t/70.));float gro=.5+.5*sin(g.y*1.9);gro=mix(gro,.5,sat(t/350.));
  vec3 rc=vec3(.0021,.0025,.0033)*(.45+1.0*as)*(.88+.24*gro);rc*=1.-.35*sm(.6,.0,abs(mod(g.y,50.)-25.))*sm(700.,100.,t)-.3*sm(.5,.0,abs(mod(g.x+12.5,25.)-12.5))*sm(500.,80.,t);
  {vec2 wp=g*vec2(.030,.0065);pud=sm(.47,.64,fbm(wp+3.));rc=mix(rc,rc*.35,pud*.7);}vec2 p=vec2(0.);if(rw>0.){p=paint(g,min(max(e*.35,ex),12.));rc=mix(rc,rc*.45,p.y*.8);}
  /* the pool from our own landing light, travelling ahead of us */
  vec2 lc=vec2(uC.x,uC.y+150.+uC.z*3.2);vec2 ld=(g-lc)/vec2(40.+uC.z*.62,150.+uC.z*2.2);float pool=(exp(-dot(ld,ld)*1.3)+.22*exp(-dot(ld,ld)*.28))*uLand;
  vec3 pc=vec3(.55,.56,.54)*(.55+.6*as);rc=mix(rc,pc*(.026+pool*.50),p.x*.88);rc+=vec3(.021,.0212,.0215)*pool*(1.-p.x)*(.15+1.5*as*as)*(1.-.6*pud);
  /* sheen of a wet surface under the glowing cloud */
  float cs=sat(-d.z);float fr=.030+.97*pow(1.-cs,7.);float rz=cs+(n2(g*vec2(.22,.030))-.5)*.05*mix(1.6,.4,pud);vec3 rs=mix(vec3(.0050,.0085,.0190),vec3(.013,.019,.037),exp(-max(rz,0.)*5.))+hz*.95*exp(-max(rz,0.)*13.);
  float cl=fbm(d.xy/(cs+.10)*.62+vec2(3.,uT*.02)+(n2(g*.05)-.5)*.35);rs+=vec3(.080,.055,.042)*sm(.42,.70,cl)*exp(-cs*5.)*.8;rc+=rs*fr*mix(.55,1.55,pud);
  float grass=1.-rw;gr+=vec3(.012,.018,.010)*pool*grass*1.3*(.2+1.5*gf*gf);
  /* light spilling from each approach bar onto the ground around it */
  if(g.y<60.&&g.y>-2520.){float c=mod(g.y+50.,100.)-50.;float b=exp(-c*c/(170.+ax*2.))*sm(-2470.,-2380.,g.y);vec3 sp=vec3(1.,.93,.80)*b*exp(-ax*ax/420.)*.34;
   sp+=vec3(1.,.09,.05)*b*exp(-sq((ax-41.)/15.))*.36*sm(-960.,-900.,g.y);float xb=g.y+1000.;sp+=vec3(1.,.93,.80)*.30*exp(-xb*xb/200.)*sm(62.,44.,ax);xb=g.y+500.;sp+=vec3(1.,.93,.80)*.26*exp(-xb*xb/200.)*sm(44.,28.,ax);
   sp+=vec3(.06,1.,.42)*.30*exp(-sq((g.y+9.)/13.))*sm(136.,114.,ax);gr+=sp*(.10+.42*gf)*grass*.42;}
  vec3 gc=mix(gr,rc,rw);
  /* concrete taxiway and apron */
  float tx=sm(42.,38.,abs(g.x-520.))*sm(-100.,-60.,g.y),ap=sm(1170.,1190.,g.x)*sm(1420.,1400.,g.x)*sm(1050.,1100.,g.y)*sm(4200.,4100.,g.y);gc+=vec3(.012,.013,.016)*sat(tx+ap)+vec3(.050,.050,.052)*ap;
  col=mix(hz*.85+vec3(.010,.013,.022),gc,far);}
 /* the app, standing on the runway as a lit screen: plain light from far away (uOpen 0), a real opening in the film as we fly in (1), and its reflection on the wet surface */
 float a=1.;if(d.y>0.){float tc=(uCard.y-uC.y)/max(d.y,1e-4);vec3 h=uC+d*tc;vec2 q=vec2(h.x,h.z-uCard.z);vec2 hs=vec2(uCard.w*uCard.x,uCard.w);float rr=uRad*uCard.w;vec2 e=abs(q)-hs+rr;float sd=length(max(e,0.))+min(max(e.x,e.y),0.)-rr;float aa=tc*2./uR.y/uF;
   float in_=sm(aa*.7,-aa*.7,sd);col+=vec3(.46,.68,1.)*uGlow*(.42*exp(-max(sd,0.)/(uCard.w*.07))+.13*exp(-max(sd,0.)/(uCard.w*.8)))*(1.-in_);col=mix(col,vec3(.30,.44,.66)*(.25+uGlow),in_*(1.-uOpen));a=1.-in_*uOpen;col*=a;
  if(d.z<0.&&a>.99){float t=-uC.z/d.z;vec3 g=uC+d*t;float dy=uCard.y-g.y;if(dy>0.&&abs(g.x)<${RW}.){float ry=dy*(-d.z/d.y);float rx=g.x+d.x/d.y*dy;float sp=1.+dy*.020;float v=sm(uCard.w*uCard.x+sp,uCard.w*uCard.x-sp,abs(rx))*sm(uCard.z+uCard.w+sp*3.,uCard.z-uCard.w,ry);col+=vec3(.40,.62,1.)*uGlow*v*.20*(.5+.8*n2(g.xy*vec2(.5,.06)));}}
 }
 {float gy=hood(f.x);float e=f.y-gy;if(e<.004){float k=sm(.004,-.002,e);float gr2=n2(gl_FragCoord.xy*.55)*.6+n2(gl_FragCoord.xy*.12)*.4;
   vec3 hd=vec3(.0035,.0040,.0050)*(.6+.8*gr2);hd+=vec3(.030,.030,.032)*exp(e*70.)*(.35+uSpill)*(.5+gr2);hd+=vec3(.010,.022,.040)*sm(-.02,-.26,e)*(.5+.6*gr2)*exp(-sq((f.x+.16)*1.7));hd*=1.-.5*exp(-sq((e+.030)*160.));col=mix(col,hd,k);a=max(a,k);}}
 o=vec4(col,a);}`;
    /* Lamps in three passes: 0 a tight core, stretched by our speed; 1 its smear on the wet runway; 2 a soft halo in the damp air */
    const LAMP_V = HEAD + CAM + `uniform sampler2D uL; uniform int uLW; uniform float uPass,uFlash; uniform vec4 uCard; out vec2 q; out vec4 c; out float sh;
void main(){int i=gl_VertexID>>2;ivec2 a=ivec2((i%uLW)*2,i/uLW);vec4 P=texelFetch(uL,a,0),C=texelFetch(uL,a+ivec2(1,0),0);float kind=floor(C.a),ph=fract(C.a);vec3 col=C.rgb;gl_Position=vec4(3.,3.,0.,1.);q=vec2(0.);c=vec4(0.);sh=0.;
 if(uPass>.5&&uPass<1.5&&kind!=3.)return;
 vec3 v=toCam(P.xyz);vec3 w=toCam(P.xyz-vec3(0.,-uSpeed,0.));if(v.y<6.||w.y<3.)return;
 float dist=v.y;if(P.y>uCard.y){vec3 h=uC+(P.xyz-uC)*((uCard.y-uC.y)/(P.y-uC.y));if(abs(h.x)<uCard.w*uCard.x*1.06&&abs(h.z-uCard.z)<uCard.w*1.06)return;}
 if(kind==1.){float s=fract(uFlash-ph*.42);col*=exp(-s*60.)*2.4;if(s>.12)return;}
 if(kind==2.)col*=(.72+.28*sin(uT*(5.+9.*ph)+ph*90.)*sm(1500.,9000.,dist))*mix(.22,1.,sm(20.,260.,uC.z));
 if(kind==4.)col*=pow(max(0.,sin(uT*(3.2+ph*1.4)+ph*40.)),6.)*1.3+.10;
 if(kind==5.){float s=fract(uT*.42);col=mix(vec3(1.,1.,.95),vec3(.15,1.,.4),step(.5,s))*(6.+900.*exp(-sq((fract(s*2.)-.5)*15.)));}
 col*=exp(-dist/21000.);
 vec2 A=proj(v),B=proj(w);float px=2./uR.y;float r=P.w/dist*uF;float core=min(max(r,px*.95),.0105);float gain=min(1.,pow(r/core,1.2)*2.6+.05)*min(1.,pow(uR.y/900.,.9));
 vec2 k=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;q=k;vec2 asp=vec2(uR.y/uR.x,1.);
 if(uPass<.5){vec2 m=A-B;float l=length(m);vec2 u=l>1e-5?m/l:vec2(0.,1.);vec2 n=vec2(-u.y,u.x);float R=core*2.2;vec2 p=(A+B)*.5+u*k.y*(l*.5+R)+n*k.x*R;sh=l/(l+2.*R);c=vec4(col*gain*min(1.,2.2*R/(l+2.*R)+.15),0.);gl_Position=vec4(p*asp,0.,1.);}
 else if(uPass<1.5){vec3 g0=vec3(P.xy,0.);float len=clamp(dist*.075,4.,160.)*(1.+uC.z*.003);vec3 a0=toCam(g0),a1=toCam(g0-vec3(0.,len,0.));if(a1.y<8.)return;vec2 S=proj(a0),T=proj(a1);vec2 p=mix(S,T,k.y*.5+.5)+vec2(max(core*1.2,.85/dist*uF),0.)*k.x;c=vec4(col*gain*.26,1.);gl_Position=vec4(p*asp,0.,1.);}
 else{float lum=max(col.r,max(col.g,col.b));if(lum*gain<1.1)return;float R=min(kind==1.?.060:.085,core*(3.4+lum*.08)+.009);vec2 p=A+k*R;c=vec4(col*gain*.030*sm(1.1,4.,lum*gain),2.);gl_Position=vec4(p*asp,0.,1.);}
}`;
    const LAMP_F = HEAD + CAM + `in vec2 q; in vec4 c; in float sh; out vec4 o; uniform float uKeep;
void main(){float v;if(c.a<.5){float y=max(0.,abs(q.y)-sh)/max(1e-3,1.-sh);float r=length(vec2(q.x,y));v=sm(.62,.18,r)+.22*exp(-r*r*5.)*sm(1.,.7,r);}
 else if(c.a<1.5){float t=q.y*.5+.5;v=(1.-abs(q.x))*(1.-abs(q.x))*pow(max(1.-t,0.),1.6);}
 else{float r=length(q);v=pow(sm(1.,0.,r),2.6);}
 vec2 f=(gl_FragCoord.xy-.5*uR)/uR.y*2.;v*=sm(-.004,.002,f.y-hood(f.x));o=vec4(c.rgb*v*uKeep,0.);}`;

    return {
      name: 'Short final', way: 'Landing at your airport', maxPixels: 1.3e6, dur: 3.0, cut: 1.76, hold: 2.02, still: 1.12, rush: 1.25,
      about: wx => `The runway is one at your home airport${wx ? ', chosen by the wind in your last saved report' : ''}. It is decoration, not a runway to expect.`, landing,
      async load(G, E) {
        const ready = G.warm([['ground', GROUND], ['lamps', LAMP_F, LAMP_V]]), S = known(E.icao), R = landing(S, E.metar, E.icao), { data: D, wet } = lamps(), row = 256, h = Math.ceil(D.length / 8 / row), data = new Float32Array(row * h * 8);
        ready.catch(() => { }); await fonts(); data.set(D); this.n = D.length / 8; this.wet = wet; this.R = R; this.elev = +S.elevation_ft || 0;
        this.t = { uL: G.texture('lamps', { data, w: row * 2, h, float: true }), uLW: row, uD: G.texture('numerals', { img: numerals(R), mip: true }), uPn: [R.side ? 320 : 240, R.n[1] ? 15 : 0, R.side ? 240 : 0, R.side ? 390 : 310] };
        await ready;
      },
      /* the eye: down a three-degree path to the threshold, then along the runway into the app. While the film waits it rolls on slowly. */
      cam(t, E, F) {
        const T1 = this.hold, k = clamp(t / T1), T = t + E.idle, end = 330 + 420 * (1 - Math.exp(-E.idle / 14)), Y = 3300, H = 21; let y = mix(-4700, end, .8 * k + .2 * k * k);
        if (t > T1) { const n = 2.98 - T1, u = Math.min(t - T1, n), d = Y - end, a = (end + 4700) * 1.2 / T1 / d, b = (Math.log(d / (H * F)) - a * n) / Math.pow(n, 2.6); y = Y - d * Math.exp(-(a * u + b * Math.pow(u, 2.6))); }
        const D = 1000 - y, s = 1 - sm(.2, 2, t), z = mix(Math.max(0, D) * .0535, H + 1.2, sm(1150, 420, D));
        return { y, z: z + (1.8 * s + .3 * (1 - sm(T1, T1 + .5, t))) * Math.sin(T * 2.3), x: 30 * s * Math.sin(1.1 + T * 1.2), bank: .034 * Math.sin(T * 1.8 + .4) * s, yaw: -.0035 * Math.sin(1.1 + T * 1.2) * s, Y, H };
      },
      view: (E, t) => { const wide = E.w / E.h > .8; return { F: wide ? 2.5 : 1.8, pitch: mix(wide ? -.045 : -.085, 0, sm(1.75, 2.35, t)) }; },
      draw(G, t, E) {
        const w = G.canvas.width, h = G.canvas.height, S = G.target('scene', w, h), { F, pitch } = this.view({ w, h }, t), T = t + E.idle, C = this.cam(t, E, F), out = 1 - sm(2.7, 2.98, t);
        const U = Object.assign({
          uR: [w, h], uC: [C.x, C.y, C.z], uLook: [C.yaw, pitch], uF: F, uBank: C.bank, uT: T, uSpeed: clamp((this.cam(t + 1 / 60, E, F).y - C.y) * E.pace * mix(.20, .85, sm(1.9, 2.5, t)), 0, 420), uFlash: T * 2, uKeep: 1 - sm(2.78, 2.98, t),
          uLand: .12 + .88 * sm(330, 70, C.z), uHood: sm(1.75, 2.5, t), uSpill: sm(.6, 1.7, t) * (.6 + .4 * Math.sin(T * 38)),
          uCard: [w / h, C.Y, C.H + 1.2, C.H * 1.001], uRad: .10 * (1 - sm(2.7, 2.97, t)), uOpen: sm(2.02, 2.22, t), uGlow: sm(.9, 1.7, t) * mix(.5, 1, sm(2.0, 2.2, t)) * out   // the screen brightens when the app is there
        }, this.t);
        G.quad('ground', U, S); for (const [uPass, n] of [[1, this.wet], [0, this.n], [2, this.n]]) G.sprites('lamps', Object.assign({ uPass }, U), S, n);
        G.finish(S, 1.5, { exposure: 1.6, bloom: .50, vignette: .36 * (1 - sm(2.4, 2.95, t)), grain: .030, holeGlow: .28, t: T, fade: sm(0, .25, t) });
      },
      ink: t => { const a = 1 - sm(2.05, 2.35, t); return [sm(.15, 1, t), sm(.7, 1.1, t) * a, a]; },
      rows: E => { const y = E.h * (E.w / E.h > .8 ? (E.h < 500 ? .09 : .13) : .155); return { y, line: y + column(E) * MARK.h / MARK.w + Math.min(34, E.h * .06) }; },
      overlay(C, t, E) { const R = this.rows(E), [k, wx, a] = this.ink(t); title(C, E, R.y, k, a); strip(C, E, R.line, wx); },
      /* Head-up display. Its marks are placed with the film's own camera, so they stay on the runway all the way down. */
      hud(X, t, E) {
        const on = sm(.25, .6, t) * (1 - sm(1.72, 1.98, t)); if (on <= 0) return;
        const { F, pitch } = this.view(E, t), C = this.cam(t, E, F), T = t + E.idle, half = E.h / 2, u = clamp(E.w / 390, .9, 1.5), reach = Math.min(E.w * .40, 250 * u), flick = .94 + .06 * Math.sin(T * 90);
        const cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cb = Math.cos(C.bank), sb = Math.sin(C.bank);
        const at = (x, y, z) => { const dx = x - C.x, dy = y - C.y, dz = z - C.z, ax = dx * cy - dy * sy, ay = dx * sy + dy * cy, by = ay * cp + dz * sp, bz = -ay * sp + dz * cp; return by < 2 ? null : [E.w / 2 + (ax * cb + bz * sb) / by * F * half, E.h / 2 - (bz * cb - ax * sb) / by * F * half]; };
        const line = (f, lw = 1.35) => { X.beginPath(); f(); X.globalAlpha = on * .13 * flick; X.lineWidth = lw * 3.4 * u; X.stroke(); X.globalAlpha = on * .95 * flick; X.lineWidth = lw * u; X.stroke(); };   // a faint wide stroke under a thin bright one
        const seg = (a, b) => { if (a && b) { X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); } }, word = (s, x, y, px, bold) => { mono(X, px * u, bold); X.globalAlpha = on * .95 * flick; X.fillText(s, x, y); };
        X.strokeStyle = X.fillStyle = '#6dff9c'; X.lineCap = X.lineJoin = 'round'; X.textBaseline = 'middle'; X.textAlign = 'center';
        const far = a => at(C.x + Math.sin(a) * 1e5, C.y + Math.cos(a) * 1e5, C.z), O = far(0), tilt = (x, y) => [O[0] + x * cb - y * sb, O[1] + x * sb + y * cb], flat = (x0, y0, x1, y1) => seg(tilt(x0, y0), tilt(x1, y1)), deg = Math.tan(D2) * F * half;
        // horizon, five degrees up, three degrees down
        line(() => { for (const s of [-1, 1]) flat(s * reach, 0, s * 26 * u, 0); }, 1.5);
        line(() => { for (const s of [-1, 1]) { flat(s * 34 * u, -5 * deg, s * 74 * u, -5 * deg); flat(s * 74 * u, -5 * deg, s * 74 * u, -5 * deg + 7 * u); } });
        X.setLineDash([7 * u, 5 * u]); line(() => { for (const s of [-1, 1]) flat(s * 34 * u, 3 * deg, s * 92 * u, 3 * deg); }); X.setLineDash([]);
        word('5', ...tilt(-90 * u, -5 * deg), 10.5); word('-3', ...tilt(-108 * u, 3 * deg), 10.5);
        // compass marks along the horizon
        for (let h = -10; h <= 10; h += 5) { const q = far(h * D2); if (Math.abs(q[0] - E.w / 2) > reach) continue; line(() => { X.moveTo(q[0], q[1]); X.lineTo(q[0] + 5 * sb * u, q[1] - 6 * u); }, 1.1); if (h % 10 === 0 && h) word(String((this.R.hdg + h + 350) % 360 / 10 + 1), q[0], q[1] - 14 * u, 10.5); }
        // runway outline, then the flight path on the touchdown point with the guidance dot inside it
        const near = Math.max(0, C.y + 60), rw = [at(-81, near, 0), at(-81, RL, 0), at(81, RL, 0), at(81, near, 0)]; if (rw.every(Boolean)) line(() => { for (let i = 0; i < 4; i++) seg(rw[i], rw[(i + 1) % 4]); }, 1);
        const aim = at(0, 1000, 0); if (aim) {
          const x = aim[0] + 2.5 * Math.sin(T * 5), y = aim[1] + 1.6 * Math.sin(T * 6.3 + 1), r = 6.5 * u;
          line(() => { X.moveTo(x + r, y); X.arc(x, y, r, 0, 7); X.moveTo(x - r, y); X.lineTo(x - r * 2.7, y); X.moveTo(x + r, y); X.lineTo(x + r * 2.7, y); X.moveTo(x, y - r); X.lineTo(x, y - r * 2); }, 1.7);
          X.globalAlpha = on; X.beginPath(); X.arc(aim[0], aim[1], 2.1 * u, 0, 7); X.fill();
        }
        // speed left, height right (field height + height above the runway), and the scales beside them
        const by = O[1] + 74 * u, bx = Math.min(E.w * .5 - 34 * u, reach - 14 * u), ft = Math.max(0, Math.round((C.z - 14) / 10) * 10);
        for (const [s, big, small, v] of [[-1, String(Math.round(68 + 3 * Math.sin(T * 2))), 'KT', 6], [1, String(Math.round((this.elev + ft) / 10) * 10), 'RA ' + ft, -70]]) {
          const x = E.w / 2 + s * bx; line(() => { X.rect(x - 25 * u, by - 12 * u, 50 * u, 24 * u); }, 1.2); word(big, x, by + 1, 14, 1); word(small, x, by + 22 * u, 9.5);
          line(() => { for (let i = -3; i <= 3; i++) { const y = by + i * 20.9 * u + (T * v % 11) * .4 * u; if (Math.abs(y - by) < 17 * u) continue; const e = x + s * 25 * u; X.moveTo(e, y); X.lineTo(e - s * (i % 2 ? 5 : 8) * u, y); } }, .9);
        }
      }
    };
  })();

  /* ================================================================ 9  FILM: SPOOL-UP
     A turbofan, stored as the picture of one blade passage (which way each point faces) and lit here. At rest it catches the lights,
     then it spools up until the blades are a blur you can see through, and we pass through it into the app. */
  const fan = (() => {
    const DISC = HEAD + NOISE + `in vec2 uv; out vec4 o; uniform sampler2D tF; uniform vec2 uR,uSh; uniform float uA,uW,uZoom,uThru,uKey,uRim,uCore;
  const float NB=20.,R0=.2033,R1=.6761,RS=.2109,RL=.6523,RP=.7930,RO=.9180;
  /* studio: a big overhead softbox, a cool strip left, a warm strip right, and a dim hangar */
  vec3 env(vec3 d,float ro){float w=.05+ro*.55;vec3 c=mix(vec3(.010,.013,.019),vec3(.035,.047,.070),sm(-.4,1.,d.y));
   float k=sm(.42-w,.42+w,d.y)*sm(.96+w,.96-w,abs(d.x+.10));float sx=abs(fract(d.x*2.3+.5)-.5);float st=sm(.40+w*.25,.27-w*.25,sx);float bar=mix(.62,st*(1.15-.55*sm(.45,1.,d.y)),1.-sat(ro*2.6-.1));c+=uKey*vec3(1.,1.02,1.08)*1.45*k*bar;
   c+=uKey*vec3(.38,.60,1.)*1.25*sm(.50-w,.50+w,-d.x)*sm(.72+w,.72-w,abs(d.y-.02));
   c+=uRim*vec3(1.,.56,.28)*1.6*sm(.66-w,.66+w,d.x)*sm(.46+w,.46-w,abs(d.y+.14));
   c+=uKey*vec3(.10,.12,.16)*sm(.2,-.9,d.y);return c;}
  vec4 tile(float x,float v,float l){float m=.002+.004*exp2(l),y=clamp(v,m,1.-m),g=.25;return vec4(textureLod(tF,vec2(x,y*g),l).r,textureLod(tF,vec2(x,(y+1.)*g),l).r,textureLod(tF,vec2(x,(y+2.)*g),l).r,textureLod(tF,vec2(x,(y+3.)*g),l).r);}
  vec3 shade(vec3 n,vec3 V,vec3 F0,vec3 dif,float ro,float ao){float nv=max(dot(n,V),.02);vec3 F=F0+(1.-F0)*pow(max(1.-nv,0.),5.)*(1.-ro);vec3 R=reflect(-V,n);return dif*env(n,1.)*1.5*ao+env(R,ro)*F*mix(ao,1.,.25);}
  void main(){vec2 f=((gl_FragCoord.xy-.5*uR)/min(uR.x,uR.y*.72)*2.-uSh)/uZoom;float r=length(f);vec2 er=f/max(r,1e-4),et=vec2(-er.y,er.x);float an=atan(f.y,f.x);
   vec3 V=normalize(vec3(-f*.27,1.));vec3 c=vec3(0.);float a=1.;float px=2./min(uR.x,uR.y*.72)/uZoom;
   /* everything outside the engine: a dark hangar with a soft pool of light behind the cowl */
   vec3 bg=vec3(.0065,.0080,.0115)*(1.+1.6*exp(-dot(f-vec2(-.2,.9),f-vec2(-.2,.9))*.55)*uKey);bg+=vec3(.010,.013,.019)*uKey*exp(-pow(max(r-RO,0.)*4.2,1.2));bg*=.82+.36*fbm(f*1.6+3.);
   if(r>=RO+px)c=bg;
   else if(r>RP-px){ // polished inlet lip
    float k=(r-RP)/(RO-RP);float nr=mix(-.985,.995,sm(-.06,1.06,k));nr=mix(nr,2.*k-1.,.55);nr=clamp(nr,-.995,.995);
    nr+=(n2(vec2(an*46.,k*3.))-.5)*.010;float seam=0.;for(int i=0;i<4;i++){float s=float(i)*1.5708+.62;float d=abs(mod(an-s+PI,2.*PI)-PI)*r;seam=max(seam,sm(.0030,.0010,d));}
    vec3 n=normalize(vec3(er*nr,sqrt(max(1.-nr*nr,.004))));float br=n2(vec2(an*340.,k*5.))*.6+n2(vec2(an*900.,k*9.))*.4;
    c=shade(n,V,vec3(.80,.81,.83)*(.88+.18*br),vec3(0.),.05+.10*br,1.);c*=1.-.55*seam;float rv=abs(fract(an*NB*2.4/6.2832*2.)-.5)/(NB*2.4)*6.2832*.5*r;float rr=length(vec2(rv,r-(RP+.012)));c*=1.-.35*sm(.0036,.0022,rr);
    vec3 cu=c;c=mix(cu,bg,sm(RO-px,RO+px,r));}
   else if(r>RL){ // acoustic liner: perforated panels, seams, screws
    float k=(r-RL)/(RP-RL);float z=pow(k,1.7);float nr=mix(-.995,-.955,sm(.6,1.,k));vec3 n=normalize(vec3(er*nr,sqrt(1.-nr*nr)));
    float dz=-log(max(1.-k*.80,.05))*1.0;vec2 h=vec2(an*84.,dz*40.);h.x+=.5*mod(floor(h.y),2.);vec2 hf=fract(h)-.5;float ho=sm(.34,.22,length(hf*vec2(1.,1.)));float vis=sm(.28,.12,px*84./max(r,.1));float hole=mix(.24,ho,vis)*sm(.02,.10,k)*sm(1.,.94,k);
    float pn=abs(fract(an*6./6.2832+.13)-.5)/6.*6.2832*r;float ps=sm(.0042,.0016,pn);float ring=sm(.012,.004,abs(k-.90))+sm(.012,.004,abs(k-.30))*.6;
    float ao=mix(.22,1.,sm(-.05,.85,k));vec3 al=mix(vec3(.155,.165,.185),vec3(.24,.25,.27),k)*(.9+.2*n2(vec2(an*30.,dz*20.)));al*=1.-.62*hole;
    c=shade(n,V,vec3(.05),al,.42,ao);c*=1.-.5*ps;c*=1.-.35*sat(ring);
    vec2 sc=vec2(abs(fract(an*18./6.2832)-.5)/18.*6.2832*r,(k-.945)*(RP-RL));float s=length(sc);c+=vec3(.16,.17,.19)*uKey*sm(.0050,.0036,s)*(1.-.8*sm(.0012,.0006,abs(sc.x+sc.y)*.7));
    /* light from the core spilling on the liner */ c+=vec3(.42,.66,1.)*uCore*.22*sq(1.-k);}
   else if(r>RS){ // the fan disc: integrate over the arc each blade sweeps while the shutter is open
    float v=(r-R0)/(R1-R0);float u0=(an-uA)*NB/6.2832+.5;float sw=uW*NB/6.2832;const int S=14;vec3 ac=vec3(0.);float gap=0.,wt=0.;
    int N=int(clamp(ceil(sw*92.),1.,float(S)));float lod=clamp(log2(sw*128./float(N)),0.,5.);for(int i=0;i<S;i++){if(i>=N)break;float w=(float(i)+.5)/float(N);float u=u0+sw*(w-.5);vec4 q=tile(u,v,lod);float cr=u-floor(u);
     vec2 nn=q.xy*2.-1.;float l=length(nn);if(l>.995)nn*=.995/l;vec3 n=normalize(vec3(er*nn.x+et*nn.y,sqrt(max(1.-dot(nn,nn),.006))));
     float edge=sm(.22,.42,q.w)*sm(.80,.60,q.w),gp=sm(.60,.85,q.w);float id=floor(u);float tone=.92+.16*h1(int(mod(id,NB))+5);
     float wv=mix(n2(vec2(cr*30.+v*22.,v*110.-cr*14.))*.5+n2(vec2(cr*60.-v*40.,v*200.))*.5,.5,sm(.02,.12,sw));
     vec3 dif=vec3(.020,.0225,.0275)*tone*(.72+.56*wv);vec3 F0=vec3(.055)*(.85+.3*wv);float ro=.27+.10*wv;
     vec3 s=shade(n,V,F0,dif,ro,pow(q.z,1.25));vec3 m=shade(n,V,vec3(.66,.65,.63),vec3(.01),.20,mix(.55,1.,q.z));vec3 b=mix(s,m,edge);
     b+=vec3(.42,.66,1.)*uCore*.55*pow(max(1.-q.z,0.),2.2)*sm(1.,.1,v)*(1.-gp);
     vec3 gc=vec3(.0040,.0050,.0070)+vec3(.42,.66,1.)*uCore*(.9*exp(-v*1.3));b=mix(b,gc,gp);ac+=b;gap+=gp;wt+=1.;}
    c=ac/wt;gap/=wt;
    float sh=mix(1.,.55,sm(.80,1.03,v));c*=sh;c*=mix(.62,1.,sm(-.01,.10,v));
    /* at speed the disc is mostly air: the app shows through, first in the middle of the span */
    c=mix(c,vec3(.60,.76,1.)*.16*uCore,sat(uThru*.8));a=1.-sat(uThru*(1.06+.25*gap));c*=a;}
   else { // spinner: satin composite with the white spiral ground crews look for
    float k=r/RS;float nr=.984*pow(k,1.05);vec3 n=normalize(vec3(er*nr,sqrt(1.-nr*nr)));float A=an-uA;const int S=8;float sp=0.;for(int i=0;i<S;i++){float w=(float(i)+.5)/float(S)-.5;float q=A+uW*w;float th=mod(q-k*3.9+.9,6.2832);float wd=.62*sm(.10,.55,k)*sm(1.02,.80,k);float e=px/RS*5.;sp+=sm(wd+e+.02,wd-e,abs(th-1.2));}sp/=float(S);sp*=sm(.10,.16,k)*sm(.97,.93,k);
    vec3 dif=mix(vec3(.018,.020,.025),vec3(.62,.63,.65),sp);c=shade(n,V,vec3(.05),dif,mix(.20,.34,sp),mix(1.,.55,sm(.90,1.,k)));
    float bq=abs(fract((an-uA)*10./6.2832)-.5)/10.*6.2832*r,bolt=sm(.0058,.0040,length(vec2(bq,r-RS*.955)));c=mix(c,c*.35+vec3(.05)*uKey,bolt*sm(.35,.1,uW));
    c+=vec3(.42,.66,1.)*uCore*.5*sm(.86,1.,k);a=1.-uThru*sm(0.,1.,uThru*1.6-.3);c*=a;}
   o=vec4(c,a);}`;

    const DEG = 2.9, ang = s => .05 * s + 1.35 * Math.pow(s, DEG), rate = s => .05 + 1.35 * DEG * Math.pow(s, DEG - 1);   // turn so far and turning speed, in radians, s seconds after the start

    return {
      name: 'Spool-up', way: 'Through the engine', maxPixels: 1.1e6, dur: 2.82, cut: 1.7, hold: 1.95, still: 1.02, rush: 1.3,
      async load(G) { const ready = G.warm([['disc', DISC]]); ready.catch(() => { }); this.t = { tF: G.texture('fan', { img: await picture('fan.webp'), one: true, repeatX: true, mip: true }) }; await ready; },
      rows(E) {   // name and weather under the engine; on a low wide screen the engine moves up to make room
        const wide = E.w / E.h > .8, k = wide ? .8 : 1, mark = column(E) * k * MARK.h / MARK.w, gap = wide ? 26 : 34, R = Math.min(E.w, E.h * .72) / 2;
        const y = wide ? Math.min(E.h * .845, E.h - mark - gap - 44) : E.h * .795; return { k, y, line: y + mark + gap, up: wide ? Math.max(0, (E.h / 2 + R * .93 + 8 - y) / R) : .10 };
      },
      draw(G, t, E) {
        const w = G.canvas.width, h = G.canvas.height, S = G.target('scene', w, h), s = Math.max(0, t - .12), full = rate(this.hold - .12), go = clamp((t - 2.12) / .86), T = t + E.idle;
        G.quad('disc', Object.assign({
          uR: [w, h], uSh: [0, this.rows(E).up * (1 - sm(2.1, 2.8, t))], uZoom: mix(.93, 1, ease.out(t / 1.8)) * Math.exp(3.15 * Math.pow(go, 2.4)),
          uA: -(ang(s) + full * E.idle), uW: Math.min(1.2, (rate(s) * E.pace + full * (1 - E.pace)) / 60 * 1.15 * sm(0, .05, s)),   // keeps turning while the film waits; uW is the turn during one frame, which sets the blur
          uThru: sm(1.95, 2.75, t), uKey: sm(.05, .75, t), uRim: sm(.3, 1.1, t), uCore: sm(1.05, 2.3, t) * (1 - .6 * sm(2.5, 2.95, t))
        }, this.t), S);
        G.finish(S, 1.05, { exposure: 1.16, bloom: .26, vignette: .34 * (1 - go), grain: .026, holeGlow: .3, t: T, fade: sm(0, .28, t) });
      },
      ink: t => { const a = 1 - sm(1.95, 2.25, t); return [sm(.3, 1, t), sm(.6, 1, t) * a, a]; },   // complete at `still`
      overlay(C, t, E) { const R = this.rows(E), [k, wx, a] = this.ink(t); title(C, E, R.y, k, a, R.k); strip(C, E, R.line, wx); }
    };
  })();

  /* ================================================================ 10  FILM: FROM ORBIT
     The Earth as the sun lights it at this moment. Every light is an airport in the app. The view swings round to the home airport
     and drops in, and a compass ring opens onto the app. Coastlines and airports are real. The land colours and the clouds are
     made up: they are not weather. */
  const orbit = (() => {
    const vec = (la, lo) => [Math.cos(la * D2) * Math.cos(lo * D2), Math.cos(la * D2) * Math.sin(lo * D2), Math.sin(la * D2)];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
    const slerp = (a, b, t) => { const o = Math.acos(clamp(dot(a, b), -1, 1)); if (o < 1e-4) return b; const s = Math.sin(o); return a.map((v, i) => (Math.sin((1 - t) * o) * v + Math.sin(t * o) * b[i]) / s); };
    /* where the sun is overhead at a moment (short formula, good to about half a degree) */
    function sunAt(ms) {
      const n = (ms - Date.UTC(2000, 0, 1, 12)) / 864e5, g = (357.529 + .98560028 * n) * D2, L = (280.459 + .98564736 * n + 1.915 * Math.sin(g) + .020 * Math.sin(2 * g)) * D2, tilt = 23.439 * D2;
      return vec(Math.asin(Math.sin(tilt) * Math.sin(L)) / D2, Math.atan2(Math.cos(tilt) * Math.sin(L), Math.cos(L)) / D2 - (18.697374558 + 24.06570982441908 * n) % 24 * 15);
    }
    const CAM = `uniform vec2 uR,uSh; uniform vec3 uC,uX,uY,uZ_; uniform float uF,uT; uniform vec3 uSun;
vec3 ray(vec2 f){return normalize(uX*f.x+uY*f.y+uZ_*uF);}
`;
    const GLOBE = HEAD + CAM + `in vec2 uv; out vec4 o; uniform sampler2D tE; uniform sampler3D uV; uniform vec4 uRing; uniform float uCl;
float ld(vec3 p,float l){vec2 q=vec2(atan(p.y,p.x)/(2.*PI)+.5,acos(clamp(p.z,-1.,1.))/PI);return textureLod(tE,q,l).r;}
vec4 v3(vec3 p,float l){return textureLod(uV,p,l);}
float cloud(vec3 P,float l){vec3 w=v3(P*.42+.1,1.).xyz-.5;vec3 q=P;float s=sin(P.z*7.+w.x*5.)*.10;q=vec3(q.x*cos(s)-q.y*sin(s),q.x*sin(s)+q.y*cos(s),q.z);
 float c=v3(q*.95+w*.55,l).r*.52+v3(q*2.2+w*.9,l).a*.26+v3(q*4.9+w*1.1,l).g*.17+v3(q*11.+w*1.3,l+.5).g*.08+v3(q*23.+w,l+1.).g*.045;float la=abs(P.z);float zone=.03*sin(la*9.)-.05*sm(.30,.42,la)*sm(.62,.48,la)+.05*sm(.55,.8,la);return pow(sm(.505,.735,c+zone),1.15);}
void main(){vec2 f0=(gl_FragCoord.xy-.5*uR)/uR.y*2.,f=f0+uSh;vec3 d=ray(f);float b=dot(uC,d),cc=dot(uC,uC),h2_=b*b-cc+1.;vec3 col=vec3(0.);
 /* space */
 {vec3 a=abs(d);vec2 s=a.x>a.y&&a.x>a.z?d.yz/a.x:a.y>a.z?d.xz/a.y:d.xy/a.z;vec2 q=s*150.;ivec2 id=ivec2(floor(q))+ivec2(a.x>a.y&&a.x>a.z?0:a.y>a.z?999:1999);float r=h2(id);float st=step(.975,r)*sm(.30,.04,length(fract(q)-.5))*pow(h2(id+5),4.);col+=st*mix(vec3(1.,.85,.7),vec3(.7,.84,1.),h2(id+9))*1.5;
  float mw=exp(-sq(dot(d,normalize(vec3(.35,-.42,.84)))*3.1));float n=v3(d*.8,0.).r*.6+v3(d*2.4,0.).g*.4;col+=vec3(.010,.012,.020)*mw*pow(n,2.)*2.6;}
 vec3 cp=uC-d*b;float bl=length(cp);float lim=bl-1.;
 if(h2_>0.&&b<0.){float t=-b-sqrt(h2_);vec3 P=normalize(uC+d*t);float nv=max(dot(P,-d),0.);float fw=t/uF/uR.y*2./max(nv,.25);float lod=clamp(log2(fw*2048./6.2832),0.,6.);float vl=clamp(log2(fw*64.*2.2),0.,5.);
  float sd=ld(P,lod*.8)*2.-1.;float n1=v3(P*1.7+.3,vl).r;vec3 pw=P*2.3+(v3(P*.9+.7,1.).xyz-.5)*.55;float nz=v3(pw,vl).r*.60+v3(pw*2.7+.4,vl+.8).g*.40,n3=v3(P*9.3+pw,vl+1.4).g;sd+=((nz-.5)*.020+(n3-.5)*.010)*sm(1.,.1,abs(sd)*6.);float wd=max(fw*2048./6.2832/64.,.004);float land=sm(-wd,wd,sd);
  float la=P.z,al=abs(la);float lon=atan(P.y,P.x);
  /* biomes: rough, but the deserts, forests and ice sit where they should */
  float dry=sm(.16,.30,al)*sm(.60,.44,al);float w=(sm(-.40,.0,lon)*sm(1.35,.9,lon))*sm(-.0,.22,la)+(sm(1.98,2.10,lon)*sm(2.66,2.5,lon))*sm(-.1,-.3,la)+(sm(-2.10,-2.02,lon)*sm(-1.72,-1.84,lon))*sm(.36,.45,la)*.9+(sm(1.0,1.2,lon)*sm(2.0,1.7,lon))*sm(.45,.58,la)*sm(.76,.66,la)*.8;
  float arid=sat(dry*(w*1.25+(n1-.5)*1.1));float ice=sat(sm(.86,.95,al+(nz-.5)*.10)+sm(-1.30,-1.18,lon)*sm(-.36,-.50,lon)*sm(.85,.90,la)+sm(-.88,-.92,la));
  vec3 lc=mix(vec3(.019,.033,.016),vec3(.058,.060,.034),sm(.35,.70,n1*.5+nz*.5));lc=mix(lc,vec3(.024,.031,.021),sm(.68,.80,al));lc=mix(lc,vec3(.190,.135,.084)*(.72+.55*nz),arid);lc*=.62+.62*nz+.16*n3;lc=mix(lc,vec3(.62,.67,.73),ice);
  vec3 oc=mix(vec3(.0035,.0135,.0360),vec3(.012,.062,.085),exp(sd*9.)*.55*(1.-ice));oc=mix(oc,vec3(.42,.50,.58),sm(.90,.965,al)*.8);
  float nl=dot(P,uSun);vec3 T=normalize(uSun-P*nl);float e=.010;float relief=(v3(pw,vl).r-v3(pw+T*e*2.3,vl).r)*3.2+(v3(pw*2.7+.4,vl+.5).g-v3((pw+T*e*1.4)*2.7+.4,vl+.5).g)*1.4;
  vec3 A=mix(oc,lc*(1.+clamp(relief,-.45,.55)*land),land);
  float cv=cloud(P,vl)*uCl;float cs=cloud(normalize(P+T*.016),vl+.6)*uCl;A*=1.-.62*cs*(1.-cv);
  float day=sat(nl*1.15+.03);vec3 warm=mix(vec3(1.,.50,.26),vec3(1.,.97,.92),sm(-.02,.24,nl));vec3 S=warm*day*3.1;
  vec3 c=A*S;vec3 H=normalize(uSun-d);float ph=max(dot(P,H),0.);float sw=.35+1.3*pow(v3(P*13.+pw,vl+.5).g,2.);float sp=(pow(ph,90.)*.16+pow(ph,22.)*.050)*sw*(1.-land)*(1.-cv)*(1.-.6*cs);c+=warm*sp*sm(-.02,.12,nl);
  float rel=cv-cs;c=mix(c,vec3(.80,.83,.88)*S*(.40+.18*rel*1.0+.12*v3(P*9.,vl).g)*(1.+.7*clamp(rel,-.5,.6)),cv*.94);
  float nt=sm(.06,-.16,nl);float zc=sm(.55,.10,sqrt(cc)-1.);float hz=v3(P*31.+pw,vl).r*.55+v3(P*83.+pw,vl).g*.30+v3(P*190.,vl).g*.15;float hr=(hz-(v3((P+uX*.0030)*31.+pw,vl).r*.55+v3((P+uX*.0014)*83.+pw,vl).g*.30+v3((P+uX*.0007)*190.,vl).g*.15));float nr=(1.+1.6*sm(1.4,.15,sqrt(cc)-1.))*(1.+zc*land*clamp(hr*4.6,-.34,.55));c+=nt*zc*vec3(.020,.052,.095)*(exp(-abs(sd)*75.)*.55+exp(-abs(sd)*14.)*.10);c+=nt*nr*(mix(vec3(.0008,.0020,.0052),vec3(.0052,.0062,.0082)*(.45+1.0*nz),land)*(1.-cv)+vec3(.0075,.0100,.0165)*cv*(.35+.8*cv));
  float fr=pow(max(1.-nv,0.),2.6);vec3 at=mix(vec3(1.,.40,.16)*.55,vec3(.20,.46,1.),sm(-.05,.22,nl))*sm(-.24,.16,nl);{vec3 ai=mix(vec3(.62,.40,.34)*.17,vec3(.20,.46,1.),sm(-.06,.24,nl))*sm(-.20,.20,nl);c=mix(c,c*.35+ai*1.05,sat(fr*.92));c+=ai*(.018+.05*fr);}c+=vec3(.030,.070,.130)*pow(max(1.-nv,0.),5.)*nt*.55;col=c;}
 else if(b<0.){vec3 L=normalize(cp);float nl=dot(L,uSun);float g=exp(-lim*62.)*1.05+exp(-lim*17.)*.17;vec3 at=mix(vec3(1.,.34,.10)*.85,vec3(.16,.42,1.),sm(-.04,.24,nl))*sm(-.27,.14,nl)*1.25;col=col*sm(0.,.03,lim)+at*g+vec3(.020,.050,.090)*exp(-lim*85.)*.8+vec3(.012,.040,.022)*exp(-sq((lim-.016)*160.))*.6;}
 float a=1.;if(uRing.z>0.){vec2 q=f0-uRing.xy;float r=length(q),R=uRing.z,px=2./uR.y;a=sm(R-px,R+px,r);float A=atan(q.x,q.y);float n72=A*72./6.28318;float dq=abs(fract(n72+.5)-.5)/72.*6.28318*r;float maj=step(abs(fract(A*12./6.28318+.5)-.5)/12.*6.28318*r,dq+px*.5);
   float tl=mix(.022,.046,maj)*(.5+R*.6);float tick=sm(px*1.3,px*.4,dq)*step(R,r)*step(r,R+tl);float ln=sm(px*2.0,px*.6,abs(r-R-px));float gl=exp(-max(r-R,0.)*26.);float fd=uRing.w;
   col+=(vec3(.85,.93,1.)*(tick*.8+ln*.95)+vec3(.20,.42,1.)*gl*.13)*fd*step(R-px*2.,r);col*=a;}
 o=vec4(col,a);}`;
    /* airports: one light each, brighter for busier ones, only where it is dark */
    const DOT_V = HEAD + CAM + `uniform sampler2D uA; uniform int uAW; uniform float uPx; uniform vec4 uRing; out vec2 q; out vec3 c;
void main(){int i=gl_VertexID>>2;vec4 A=texelFetch(uA,ivec2(i%uAW,i/uAW),0);vec3 P=A.xyz;q=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;c=vec3(0.);gl_Position=vec4(3.,3.,0.,1.);
 vec3 r=P*1.0008-uC;float z=dot(r,uZ_);if(z<.002)return;float vis=dot(normalize(-r),P);if(vis<.02)return;vec2 s=vec2(dot(r,uX),dot(r,uY))/z*uF-uSh;float w=A.w;
 float n=sm(.10,-.14,dot(P,uSun));float tw=.86+.14*sin(uT*7.*(.5+h1(i))+float(i));float near=sm(2.2,.12,length(uC)-1.);float e=(.13+1.15*pow(w,1.4))*mix(1.,1.7,near)*n*tw*sm(.02,.30,vis);if(e<.004)return;
 if(uRing.z>0.&&length(s-uRing.xy)<uRing.z*1.10+.012)return;float R=(.80+1.15*w+2.6*near*w)*uPx*(1.+.6*near);vec3 k=mix(vec3(1.,.50,.17),vec3(1.,.80,.55),h1(i*3+1));c=k*e*min(1.,pow(uR.y/900.,1.35));gl_Position=vec4((s+q*R*2.6)*vec2(uR.y/uR.x,1.),0.,1.);}`;
    const DOT_F = HEAD + `in vec2 q; in vec3 c; out vec4 o; void main(){float r=length(q);float v=sm(.42,.12,r)*1.3+.055*pow(sm(1.,.0,r),2.);o=vec4(c*v,0.);}`;
    /* thin great-circle lines from home to the airports on the dashboard */
    const ARC_V = HEAD + CAM + `uniform vec3 uHome; uniform vec3 uTo[6]; uniform float uGrow[6]; uniform float uPx; out float e; out float v;
void main(){int i=gl_InstanceID,k=gl_VertexID>>1;float s=gl_VertexID%2==0?-1.:1.;const float N=48.;float t=min(float(k)/N,1.)*uGrow[i];vec3 A=uHome,B=uTo[i];float w=acos(clamp(dot(A,B),-1.,1.));
 vec3 p[2];for(int j=0;j<2;j++){float u=t+float(j)*.01;p[j]=(sin((1.-u)*w)*A+sin(u*w)*B)/max(sin(w),1e-4)*(1.001+.16*w*u*(1.-u));}
 vec3 r=p[0]-uC,r2=p[1]-uC;float z=dot(r,uZ_),z2=dot(r2,uZ_);v=s;e=0.;gl_Position=vec4(3.,3.,0.,1.);if(z<.003||z2<.003||w<1e-3)return;vec2 a=vec2(dot(r,uX),dot(r,uY))/z*uF-uSh,b=vec2(dot(r2,uX),dot(r2,uY))/z2*uF-uSh;vec2 m=normalize(b-a+1e-6);
 float vis=dot(normalize(-r),normalize(p[0]));e=sm(-.02,.12,vis)*step(.001,uGrow[i])*(.45+.55*sm(.80,1.,float(k)/N));gl_Position=vec4((a+vec2(-m.y,m.x)*s*uPx*1.5)*vec2(uR.y/uR.x,1.),0.,1.);}`;
    const ARC_F = HEAD + `in float e; in float v; out vec4 o; uniform float uAl; void main(){o=vec4(vec3(.42,.74,1.)*e*(1.-abs(v))*1.7*uAl,0.);}`;

    return {
      name: 'From orbit', way: 'Down to your airport', maxPixels: 1.1e6, dur: 3.14, cut: 1.75, hold: 2.0, still: 1.62, rush: 1.5,
      about: () => 'Day and night are where they are right now, and the lines run to the airports on your dashboard. The clouds are decoration, not weather.',
      async load(G, E) {
        const ready = G.warm([['vol', VOL], ['globe', GLOBE], ['airports', DOT_F, DOT_V], ['arcs', ARC_F, ARC_V]]); ready.catch(() => { });
        const [img, bin] = await Promise.all([picture('earth.webp'), file('airports.bin').then(b => b.arrayBuffer())]);
        // five bytes an airport: latitude and longitude as 16-bit numbers, then how busy it is
        const V = new DataView(bin), n = Math.floor(V.byteLength / 5), W = 128, H = Math.ceil(n / W), D = new Float32Array(W * H * 4);
        for (let i = 0; i < n; i++) D.set([...vec(V.getInt16(i * 5, true) / 32767 * 90, V.getInt16(i * 5 + 2, true) / 32767 * 180), clamp(V.getUint8(i * 5 + 4) / 24)], i * 4);
        this.n = n; this.t = { tE: G.texture('earth', { img, one: true, repeatX: true, mip: true }), uA: G.texture('airports', { data: D, w: W, h: H, float: true }), uAW: W };
        let list = []; try { list = JSON.parse(get('efb_multi_airports')) || []; } catch (e) { }
        const at = where(E.icao); this.pinned = !!at; this.home = at || [35, -new Date().getTimezoneOffset() / 4];   // home not known on this phone: its time zone is close enough, without the pin
        this.to = !at || !Array.isArray(list) ? [] : list.filter(c => c !== E.icao).map(where).filter(Boolean).slice(0, 6);
        await ready; this.t.uV = G.volume('volume', 64, 'vol');
      },
      cam(t, E) {
        const wide = E.w / E.h > .8, [la, lo] = this.home, H = vec(la, lo), k = ease.io((t - .05) / 2.35), far = mix(wide ? 3.5 : 3.25, wide ? 2.62 : 2.34, ease.out(t / 1.7)), up = (far - 1) * Math.exp(-3.35 * Math.pow(clamp((t - 1.35) / 1.55), 2.1));
        const sway = Math.sin(E.idle * .5) * 2.2 * up * (1 - sm(this.hold, this.hold + .6, t));   // drifts a little while the film waits
        const c = unit(slerp(vec(la * .35 + 4, lo + 74), vec(la, lo + sway), Math.pow(k, .8))), C = c.map(v => v * (1 + up)), Z = c.map(v => -v), X = unit(cross(Z, [0, 0, 1])), Y = cross(X, Z), a = mix(.34, 0, k);
        return { C, Z, H, X: X.map((v, i) => v * Math.cos(a) + Y[i] * Math.sin(a)), Y: X.map((v, i) => -v * Math.sin(a) + Y[i] * Math.cos(a)), F: 1.9, sh: [0, (wide ? .44 : .455) * (1 - sm(1.55, 2.55, t))] };
      },
      pin(V) { const r = V.H.map((v, i) => v * 1.0008 - V.C[i]), z = dot(r, V.Z); return [dot(r, V.X) / z * V.F - V.sh[0], dot(r, V.Y) / z * V.F - V.sh[1]]; },   // home on the screen, in half heights from the middle
      ring: (t, a) => { const o = clamp((t - 2.36) / .80); return o ? .012 + Math.pow(o, 2.3) * 1.25 * Math.sqrt(1 + a * a) : 0; },
      draw(G, t, E) {
        const w = G.canvas.width, h = G.canvas.height, S = G.target('scene', w, h), V = this.cam(t, E), p = this.pin(V), R = this.ring(t, w / h), T = t + E.idle, to = this.to, rest = 6 - to.length, L = this.rows(E).line, [k, , a] = this.ink(t);
        const U = Object.assign({
          uR: [w, h], uSh: V.sh, uC: V.C, uX: V.X, uY: V.Y, uZ_: V.Z, uF: V.F, uT: T, uSun: sunAt(E.now || Date.now()), uHome: V.H, uRing: [p[0], p[1], R, 1 - sm(2.95, 3.15, t)], uCl: 1 - .55 * sm(2, 2.8, t),
          uPx: 2 / h * Math.max(1, h / 1100), uAl: sm(1, 1.4, t) * (1 - sm(2.3, 2.6, t)),
          uTo: [...to.flatMap(q => vec(q[0], q[1])), ...Array(rest * 3).fill(0)], uGrow: [...to.map((_, i) => ease.io((t - 1.05 - i * .07) / .75)), ...Array(rest).fill(0)]
        }, this.t);
        G.quad('globe', U, S); if (R < .4) { G.sprites('airports', U, S, this.n); if (to.length) G.instances('arcs', U, S, to.length, 98); }
        G.finish(S, 1.0, { exposure: 1.38, bloom: .34, vignette: .26 * (1 - sm(2.3, 2.9, t)), grain: .026, holeGlow: .3, t: T, fade: sm(0, .35, t), top: [1 - (L + 120) / E.h, 1 - (L + 14) / E.h, .58 * k * a] });   // white clouds can lie behind the lettering
      },
      rows: E => { const y = E.h * (E.w / E.h > .8 ? .085 : .115); return { y, line: y + column(E) * MARK.h / MARK.w + Math.min(34, E.h * .06) }; },
      ink: t => { const a = 1 - sm(2.0, 2.35, t); return [sm(.3, 1.15, t), sm(.8, 1.25, t) * a, a]; },
      ver: () => ({ shade: 1 }),   // desert, sea or cloud at the bottom, depending on the home airport and the hour
      overlay(C, t, E) { const R = this.rows(E), [k, wx, a] = this.ink(t); title(C, E, R.y, k, a); strip(C, E, R.line, wx); },
      hud(X, t, E) {   // the home airport's mark, then the compass ring's figures
        const half = E.h / 2, p = this.pin(this.cam(t, E)), x = E.w / 2 + p[0] * half, y = half - p[1] * half, o = clamp((t - 2.36) / .80), on = this.pinned ? sm(1, 1.3, t) * (1 - sm(2.32, 2.5, t)) : 0;
        if (o > .12) {
          const R = this.ring(t, E.w / E.h) * half, fs = clamp(9 + R * .035, 10, 19), r = R * (1 + .046 * (.5 + R / E.h * 1.2)) + fs * 1.25; X.fillStyle = '#e8f1ff'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.globalAlpha = sm(.12, .26, o) * (1 - sm(.86, 1, o));
          for (let i = 0; i < 12; i++) { const A = i * Math.PI / 6; sans(X, i % 3 ? fs : fs * 1.25, 600); X.save(); X.translate(x + Math.sin(A) * r, y - Math.cos(A) * r); X.rotate(A); X.fillText(i % 3 ? String(i * 3) : 'NESW'[i / 3], 0, 0); X.restore(); }
        }
        if (on <= 0) return; const u = clamp(E.w / 390, 1, 1.35), pulse = (t + E.idle) * 1.4 % 1, lx = x - 26 * u, ly = y + 30 * u, circle = r => { X.beginPath(); X.arc(x, y, r * u, 0, 7); };
        X.strokeStyle = X.fillStyle = '#fff'; X.globalAlpha = on; X.lineWidth = 1.5 * u; circle(4.2); X.stroke(); circle(1.4); X.fill(); X.globalAlpha = on * (1 - pulse) * .7; circle(5 + 20 * pulse); X.stroke();
        X.globalAlpha = on * .8; X.lineWidth = u; X.beginPath(); X.moveTo(x - 4 * u, y + 5 * u); X.lineTo(lx, ly); X.lineTo(lx - 44 * u, ly); X.stroke();
        X.globalAlpha = on; X.shadowColor = 'rgba(0,0,0,.7)'; X.shadowBlur = 8 * E.dpr; mono(X, 13 * u, 1); X.textAlign = 'left'; X.fillText(E.icao, lx - 44 * u, ly - 5 * u);
      }
    };
  })();

  const FILMS = { badge, light, final, fan, orbit };

  /* ================================================================ 11  PLAYER
     play(host, o) paints a film on `host` and returns { ready, skip, stop }.
     o: id, len 'full' | 'short', still (Reduce Motion, or a phone that was too slow), stay (ms a still is shown at least),
        icao (home airport), weather, onStart, onEnd, onFail(reason, error), report({at, still, fps, size})
     The clock starts once the first picture is on the screen. The film waits just before its opening until ready() was called
     (the app is there) and the page has stopped being busy; a stall pauses the film, it never makes it jump.
     A film has draw(G, t, E), overlay(C, t, E) for the lettering, ink(t) = what the lettering depends on, and may have hud(C, t, E) for
     figures that move with the picture and ver(E), how the version stays readable where the picture is bright. E.idle grows while the film waits, so t + E.idle is the real time since the start. */
  const SLOW = [180, 130, 55];   // milliseconds for one picture that count as too slow: at the first try, while the film runs, over the whole film
  const tooSlow = () => put('efb_film_slow', (+get('efb_film_slow') || 0) + 1);   // 2 in a row = still picture, 4 = today's splash (index.html)

  function play(host, o) {
    const film = FILMS[o.id], short = o.len === 'short', E = { w: 1, h: 1, dpr: 1, idle: 0, pace: 1, tod: todNow(), metar: o.weather || null, icao: o.icao || '' };
    const stage = document.createElement('div'), glc = document.createElement('canvas'), ink = document.createElement('canvas'), X = ink.getContext('2d');
    stage.className = 'film-stage'; stage.setAttribute('role', 'img'); stage.setAttribute('aria-label', 'METAR GO'); stage.append(glc, ink); host.appendChild(stage);
    let px = {}; try { px = JSON.parse(get('efb_film_px')) || {}; } catch (e) { }   // picture size that ran smoothly last time, per film
    let G = null, t = short ? film.cut : 0, scale = clamp(+px[o.id] || 1, .5, 1), raf = 0, last = 0, seen = 0, app = false, waited = 0, quick = 0;
    let frozen = !!o.still, opening = false, leaving = false, skipped = false, dead = false, inkNow = '', six = [], all = [];

    function size() {   // as sharp as the screen, within what this phone can draw in time
      const r = host.getBoundingClientRect(), w = Math.max(1, r.width), h = Math.max(1, r.height), dpr = Math.min(window.devicePixelRatio || 1, 3);
      const set = (c, k) => { const x = Math.max(2, Math.round(w * k)), y = Math.max(2, Math.round(h * k)); if (c.width !== x || c.height !== y) { c.width = x; c.height = y; } };
      set(glc, Math.min(dpr, Math.sqrt(film.maxPixels / (w * h))) * (frozen ? 1 : scale)); set(ink, Math.min(dpr, Math.sqrt(4e6 / (w * h))));
      const pad = getComputedStyle(stage); E.edge = { r: parseFloat(pad.paddingRight) || 0, b: parseFloat(pad.paddingBottom) || 0 };   // home bar and rounded corners (styles.css)
      E.w = w; E.h = h; E.dpr = ink.width / w; inkNow = '';
    }
    function draw() {
      film.draw(G, t, E);
      const v = film.ink(t), k = v.map(v => v.toFixed(3)).join(), ver = () => version(X, E, v.length > 1 ? v[0] * v[2] : v[0], film.ver && film.ver(E)), under = film.hud && !sideways(E); X.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
      if (k !== inkNow) { inkNow = k; X.clearRect(0, 0, E.w + 1, E.h + 1); film.overlay(X, t, E); if (!under) ver(); }   // the lettering is only drawn again when it changes
      if (!film.hud) return;
      const y = v[2] > 0 ? Math.round(film.rows(E).line + 36) : 0;   // moving figures keep below the lettering while that is there
      X.save(); X.beginPath(); X.rect(0, y, E.w + 1, E.h + 1 - y); X.clip(); X.clearRect(0, y, E.w + 1, E.h + 1 - y); film.hud(X, t, E); if (under) ver(); X.restore();
    }
    /* First time on this phone: time a few real frames and pick the picture size from that. The frame rate alone cannot tell a
       slow graphics chip from Low Power Mode, which holds every page at 30 frames a second. */
    function measure() {
      const gl = G.gl, dot = new Uint8Array(4), one = at => { const a = performance.now(); film.draw(G, at, E); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); return performance.now() - a; };
      let ms = 0; one(film.still);   // the first one also sets things up
      for (const at of [film.still, film.hold + .45]) { let m = 1e9; for (let i = 0; i < 3 && (!i || m < 60); i++) m = Math.min(m, one(at)); ms = Math.max(ms, m); if (ms > SLOW[0]) break; }
      if (ms > SLOW[0]) { tooSlow(); return still(); }   // too slow even at half size: the still picture, straight away
      scale = clamp(Math.sqrt(11 / ms), .5, 1); size(); draw();
    }
    function still() { frozen = true; cancelAnimationFrame(raf); t = film.still; E.idle = 0; E.pace = 1; size(); draw(); settle(); }
    function tick(now) {
      if (dead) return;
      const ms = Math.max(0, now - last), dt = Math.min(ms, 70) / 1000; last = now;
      if (app) { waited += ms; quick = ms < 45 ? quick + 1 : 0; }
      // until the app is there the film glides to a stop at hold; then it picks up speed again and opens
      const go = opening || (app && (quick > 1 || waited > 450)), want = opening && short ? film.rush : go ? 1 : clamp((film.hold - t) / .3);
      E.pace += (want - E.pace) * Math.min(1, dt / .07); const step = dt * E.pace; E.idle += dt - step; t = go ? t + step : Math.min(film.hold, t + step);
      if (go && !opening && t >= film.hold) { opening = true; host.classList.add('film-open'); }
      if (t >= film.dur) return end();
      try {
        draw();
        // six frames at a time: a phone that cannot keep up gets a coarser picture, one far too slow gets the still
        all.push(ms); six.push(ms);
        if (six.length === 6) { const m = median(six); six = []; if (m > SLOW[1] && !opening) { tooSlow(); return still(); } if (m > 40 && scale > .5) { scale = Math.max(.5, scale * .8); size(); draw(); } }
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
      px[o.id] = m < 22 ? Math.min(1, scale * 1.2) : scale; put('efb_film_px', JSON.stringify(px)); if (m > SLOW[2]) tooSlow(); else put('efb_film_slow', null);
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
  if (L && L.on && L.id !== 'spellbound') {   // Spellbound's own film (/spellbound/) may still be running when this file arrives
    L.at = performance.now();
    L.play = play(document.getElementById('launchScreen'), { id: L.id, len: L.len, still: L.still, icao: L.icao, weather: savedWeather(L.wx, L.icao), onStart: () => { L.shown = true; }, onEnd: () => L.end(), onFail: (why, e) => L.fail(why, e), report: r => put('efb_film_last', JSON.stringify(r)) });
    if (L.ready) L.play.ready();
  }

  /* ================================================================ 12  SETTINGS → LOOK & FEEL → STARTUP FILM
     Filled into #startFilmRow (index.html), which stays hidden unless the feature is on or an admin session is open. */
  const KEYS = { pick: 'efb_start_film', first: 'efb_start_film_first', later: 'efb_start_film_later', wx: 'efb_start_film_wx', asked: 'efb_film_asked' };   // synced between devices (SYNC_KEYS in core.js)
  const everyone = () => !!get('efb_film_all');   // the films are on for all users (tools-extension.js). Nobody gets one unasked then: without a choice the original start screen stays (same rule in index.html)
  const prefs = () => {
    const p = get(KEYS.pick), len = (k, d) => (['full', 'short', 'off'].includes(get(k)) ? get(k) : d);
    return { pick: FILMS[p] || p === 'classic' ? p : everyone() ? 'classic' : 'badge', first: len(KEYS.first, 'full'), later: len(KEYS.later, 'short'), wx: get(KEYS.wx) !== 'off' };
  };
  const choose = (k, v) => {
    if (k === 'pick' && v !== prefs().pick && get('efb_film_slow') !== 'no') put('efb_film_slow', null);   // another film gets its own chance on this device
    if (typeof syncPref === 'function') syncPref(KEYS[k], v); else put(KEYS[k], v); fetchSoon(400); paint();
  };
  const say = (f, m) => m === 'off' ? 'no film, the app opens as soon as its checks are done' : m === 'full' ? `the full film, about ${Math.round(f.dur)} seconds` : 'the short version, about 1 second';
  const plan = (f, p) => `First open each day: ${say(f, p.first)}. After that: ${say(f, p.later)}. `, none = p => p.first === 'off' && p.later === 'off';
  const home = () => { try { const d = JSON.parse(get('efb_default_station')); if (typeof d === 'string' && d) return d; } catch (e) { } return get('efb_last_icao') || ''; };
  const $ = id => document.getElementById(id);
  const TILES = [...Object.keys(FILMS).map(id => [id, FILMS[id].name, FILMS[id].way]), ['classic', 'Original', 'No film']];   // same order as the pictures in tiles-6.webp, three in a row
  const tiles = () => TILES.map((x, i) => `<button type="button" role="radio" data-k="pick" data-v="${x[0]}"><i style="background-position:${i % 3 * 50}% ${Math.floor(i / 3) * 100}%" aria-hidden="true"></i><b>${x[1]}</b><small>${x[2]}</small></button>`).join('');
  const mark = (box, id) => box.querySelectorAll('[role=radio]').forEach(b => { const on = b.dataset.v === id; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); });
  const arrows = (box, pick) => box.addEventListener('keydown', e => {   // a radio group moves with the arrow keys
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault();
    const all = [...box.querySelectorAll('[role=radio]')], n = all[(all.indexOf(document.activeElement) + step + all.length) % all.length]; pick(n.dataset.v); n.focus();
  });
  const backdrop = id => id === 'light' ? 'light-' + todNow() : id;   // styles.css, [data-film]
  let member = false, note = '';

  function build(row) {
    const seg = (k, label) => `<div class="film-line"><span id="film-${k}">${label}</span><div class="appearance-seg" role="group" aria-labelledby="film-${k}">${[['full', 'Full'], ['short', 'Short'], ['off', 'Off']].map(b => `<button type="button" data-k="${k}" data-v="${b[0]}">${b[1]}</button>`).join('')}</div></div>`;
    row.innerHTML = `<details class="set-fold" id="startFilmFold"><summary><span class="sf-title">🎬 Startup film<em class="film-tag" id="startFilmTag">Testing</em></span><span class="sf-cur" id="startFilmCur"></span><span class="sf-arrow" aria-hidden="true">▾</span></summary>
      <div class="sf-body">
        <div class="film-tiles" role="radiogroup" aria-label="Startup film">${tiles()}</div>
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
    arrows(row.querySelector('.film-tiles'), v => choose('pick', v));
    $('startFilmWx').addEventListener('change', e => choose('wx', e.target.checked ? 'on' : 'off'));
    $('startFilmFold').addEventListener('toggle', paint);
  }

  function paint() {
    const row = $('startFilmRow'); if (!row || !row.firstChild) return;
    const p = prefs(), f = FILMS[p.pick], slow = get('efb_film_slow'), icao = home();
    mark(row, p.pick); $('startFilmTag').hidden = everyone();
    row.querySelectorAll('.film-line [data-k]').forEach(b => { const on = p[b.dataset.k] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('startFilmWx').checked = p.wx; $('startFilmMore').hidden = $('startFilmPlay').hidden = !f;
    $('startFilmCur').textContent = f ? f.name : 'Original'; $('startFilmPlay').textContent = f ? `▶ Preview ${f.name}` : '';
    $('startFilmSum').textContent = !f ? 'Every open shows the original start screen with your startup aircraft.' : none(p) ? 'No film. Every open goes to the app as soon as its checks are done.'
      : plan(f, p) + (!p.wx ? 'No weather on it. ' : icao ? `Your last saved ${icao} report shows on it with its age. ` : '') + (f.about ? f.about(p.wx) + ' ' : '') + 'Tap the screen to skip a film.';
    const notes = [note, ...(f ? here() : [])];
    if (f && !member) notes.push('You see this as admin. To get films at every start, tick yourself as a tester in the admin page.');
    else if (f && !note && !get('efb_film_ready')) notes.push(saver() ? 'Data Saver is on. Tap Preview once to save the film files (about 0.5 MB).' : 'The film files are being saved on this device (about 0.5 MB, once). The film plays from your next start.');
    $('startFilmNote').textContent = notes.filter(Boolean).join(' '); $('startFilmAgain').hidden = !(f && +slow > 1);
    $('startFilmLast').textContent = f ? lastStart() : '';
  }

  /* what this device does differently with a film */
  function here() {
    const slow = get('efb_film_slow'), out = []; let theme = ''; try { theme = JSON.parse(get('efb_theme')); } catch (e) { }
    if (slow === 'no') out.push('This browser cannot draw the films, so the original start screen shows instead.');
    else if (+slow > 1) out.push(`The film started slowly on this device, so ${+slow > 3 ? 'the original start screen' : 'a still picture'} shows instead.`);
    else if (reduced()) out.push('Reduce Motion is on, so you get a still picture and a fade.');
    if (theme === 'cockpit') out.push('Cockpit Night keeps its own dim red start screen.');
    if (theme === 'spellbound') out.push('Spellbound plays its own film: see its options under App Theme.');
    return out;
  }

  /* how the last start with a film went on this device: helps to tell a slow phone from a slow connection */
  function lastStart() {
    let r = null; try { r = JSON.parse(get('efb_film_last')); } catch (e) { } if (!r) return '';
    const why = { late: 'the connection was slow', script: 'it could not be loaded', slow: 'it took too long to start', files: 'its files had been cleared', gl: 'this browser cannot draw it' };
    return 'Last start: ' + (r.why ? `no film, ${why[r.why] || 'error: ' + r.why + (r.e ? ', ' + r.e : '')}.`
      : `${r.still ? 'still picture' : 'film'} after ${(r.at / 1000).toFixed(1)} s${!r.still && r.fps ? `, ${r.fps} frames a second` : ''}${!r.still && r.size < 100 ? `, picture size ${r.size}%` : ''}.`);
  }

  let showing = false;
  /* plays a film over the page and opens onto it. which() = the film, asked again once the files are there; say(text) = what to write meanwhile, '' at the end */
  async function watch(which, say) {
    if (showing || !FILMS[which()]) return; showing = true;
    const end = text => { showing = false; say(text || ''); };
    say(get('efb_film_ready') ? '' : 'Getting the film files, about 0.5 MB, once…');
    if (!await save()) return end('The film files could not be saved. Check your connection and try again.');
    const id = which(); if (!FILMS[id]) return end();
    say('');
    const host = document.createElement('div'); host.className = 'film film-host'; host.dataset.film = backdrop(id); document.body.appendChild(host);
    const icao = home(), drop = text => { host.remove(); end(text); };
    play(host, { id, len: 'full', still: reduced(), stay: 1800, icao, weather: prefs().wx ? savedWeather(get('cache_/api/weather?type=metar&station=' + icao), icao) : null, onEnd: () => drop(),
      onFail: why => { if (why === 'gl') put('efb_film_slow', 'no'); drop('The film could not start here.'); } }).ready();
  }
  function preview() {   // over Settings
    const btn = $('startFilmPlay');
    watch(() => prefs().pick, text => { note = text; if (btn) btn.disabled = showing; paint(); if (btn && !showing) btn.focus({ preventScroll: true }); });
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
    const w = draft(); if (w) ask(w, true); else if (on) ask(window._filmWindow);
  }

  /* ================================================================ 13  RELEASE WINDOW
     Asks each user once: one of the films, or the original start screen? The admin switches it on and writes its headline and text
     (admin.html → Startup films); get_config then sends { id, title, text } as film_window to users who have the films. Every
     time it is switched on it gets a new id, and efb_film_asked keeps the id a user has answered. The app opens as usual first, and the
     window waits until no other window is open. If What's New is due, its button leads on to this one. */
  const TRIAL = 'efb_film_window_draft';   // "See it in the app" on the admin page, same browser only: the real window, nothing is saved
  function draft() {
    let d = null; try { d = JSON.parse(get(TRIAL)); } catch (e) { } if (!d) return null;
    put(TRIAL, null); return Date.now() - d.at < 6e5 ? d : null;
  }
  const newcomer = !get('efb_onboarded') && !home();   // a first visit has its own welcome: the window comes the next time
  let asking = 0, draws = null;
  function ask(w, trial) {
    clearTimeout(asking); newsLeadsOn(false); if ($('filmWindow') || !w) return;
    const over = () => !trial && (get(KEYS.asked) === w.id || newcomer || !member || document.body.classList.contains('cockpit-dark') || !drawable());   // also: answered on another device meanwhile; Cockpit Night plays no films, and bright pictures would spoil it
    let n = 0;
    const look = () => {
      const at = document.activeElement; if (over()) return newsLeadsOn(false); newsLeadsOn(true);
      const busy = document.hidden || showing || (at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) || typeof _wishReady !== 'function' || !_wishReady();
      if (!busy) show(w, trial); else if (++n < 1500) asking = setTimeout(look, 400);   // up to ten minutes
    };
    asking = setTimeout(look, 1200);
  }
  function newsLeadsOn(yes) {   // the button of What's New
    const b = document.querySelector('#whatsNewModal .whatsnew-btn'); if (!b) return;
    if (!b.dataset.own) b.dataset.own = b.textContent; b.textContent = yes ? 'Next: your start screen  →' : b.dataset.own;
  }
  function drawable() {   // without WebGL 2 there is nothing to choose
    if (draws !== null || get('efb_film_slow') === 'no') return !!draws;
    let gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch (e) { }
    draws = !!gl; if (!gl) put('efb_film_slow', 'no');
    const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); return draws;
  }
  function show(w, trial) {
    newsLeadsOn(false);
    const before = prefs().pick, box = document.createElement('div'), name = id => FILMS[id] ? FILMS[id].name : 'the original'; let pick = before, said = '';
    box.id = 'filmWindow'; box.className = 'whatsnew-overlay active film-ask'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'filmWinTitle');
    box.innerHTML = `<div class="whatsnew-card" tabindex="-1"><div class="whatsnew-badge" id="filmWinHead"></div><div class="whatsnew-title" id="filmWinTitle">Choose your start screen</div>
      <div class="whatsnew-list"><p class="film-ask-text" id="filmWinText"></p><div class="film-tiles" role="radiogroup" aria-labelledby="filmWinTitle">${tiles()}</div></div>
      <p class="film-ask-note" id="filmWinNote" aria-live="polite"></p><button type="button" class="whatsnew-btn" id="filmWinUse"></button>
      <p class="film-ask-small">Change it any time in Settings → Look &amp; feel</p></div>`;
    document.body.appendChild(box);
    $('filmWinHead').textContent = '✦ ' + (w.title || 'What’s new'); $('filmWinText').textContent = w.text || 'METAR GO can now open with a short film. Pick one, or keep the start screen you know.';
    const again = () => pick !== before && FILMS[pick] && none(prefs());   // a new film for a user who had switched every film off: they play again
    const fill = () => {
      mark(box, pick); $('filmWinUse').textContent = (pick === before ? 'Keep ' : 'Use ') + name(pick);
      $('filmWinNote').textContent = said || (FILMS[pick] ? plan(FILMS[pick], again() ? { first: 'full', later: 'short' } : prefs()) + here().join(' ') : 'Tap a film to watch it.');
    };
    const take = v => { pick = v; said = ''; fill(); };
    const done = v => {
      pick = v; if (!trial) {
        if (again()) { choose('first', 'full'); choose('later', 'short'); }
        choose('pick', v); choose('asked', w.id); if (FILMS[v]) save();
      }
      document.removeEventListener('keydown', esc); box.remove();
      if (typeof showToast === 'function') showToast(trial ? 'That was a preview. Nothing was saved.' : v === before ? `You keep ${name(v)}${FILMS[v] ? '' : ' start screen'}`
        : FILMS[v] ? `🎬 ${name(v)} plays from your next start` : 'Your next start shows the original start screen', 4000);
    };
    const esc = e => { if (e.key === 'Escape' && !showing) done(before); }, born = performance.now();
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || showing && b.id === 'filmWinUse' || performance.now() - born < 600) return;   // a tap meant for the page underneath, as the window came up
      if (b.id === 'filmWinUse') return done(pick);
      take(b.dataset.v); if (FILMS[pick]) watch(() => pick, text => { said = text; fill(); });
    });
    arrows(box.querySelector('.film-tiles'), take); document.addEventListener('keydown', esc); fill();
    box.firstChild.focus({ preventScroll: true });
    if (!saver()) save();   // so that the first film starts at once
  }

  window.FILM = { sync, save, preview, savedWeather };
})();
