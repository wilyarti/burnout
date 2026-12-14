// BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause
// WebGL bloom overlay. Glow sources are DOM elements; each frame we draw their
// outlines into a half-res scene texture, threshold, blur (half + quarter res,
// separable gaussian) and composite additively over the page (mix-blend: screen).
// Renders only when something changes; the rAF loop stops when nothing animates.
// Falls back to CSS box/text-shadow when WebGL is unavailable.

const VS = 'attribute vec2 a;uniform vec4 u_quad;uniform vec2 u_res;varying vec2 v_px;varying vec2 v_uv;' +
  'void main(){vec2 px=u_quad.xy+a*u_quad.zw;v_px=px;vec2 c=px/u_res*2.0-1.0;c.y=-c.y;v_uv=c*0.5+0.5;gl_Position=vec4(c,0.0,1.0);}';
const PREC = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
const FS_SHAPE = PREC + 'varying vec2 v_px;uniform vec4 u_box;uniform vec3 u_col;uniform float u_rad;uniform float u_w;' +
  'float sd(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;}' +
  'void main(){vec2 c=u_box.xy+u_box.zw*0.5;float d=sd(v_px-c,u_box.zw*0.5,u_rad);' +
  'float ring=1.0-smoothstep(0.0,u_w,abs(d));float fill=(1.0-step(0.0,d))*0.22;gl_FragColor=vec4(u_col*(ring+fill),1.0);}';
const FS_THRESH = PREC + 'varying vec2 v_uv;uniform sampler2D t;uniform float u_k;' +
  'void main(){vec3 c=texture2D(t,v_uv).rgb;gl_FragColor=vec4(max(c-u_k,0.0)/(1.0-u_k),1.0);}';
const FS_BLUR = PREC + 'varying vec2 v_uv;uniform sampler2D t;uniform vec2 u_dir;' +
  'void main(){vec3 c=texture2D(t,v_uv).rgb*0.2270270270;' +
  'c+=texture2D(t,v_uv+u_dir*1.3846153846).rgb*0.3162162162;c+=texture2D(t,v_uv-u_dir*1.3846153846).rgb*0.3162162162;' +
  'c+=texture2D(t,v_uv+u_dir*3.2307692308).rgb*0.0702702703;c+=texture2D(t,v_uv-u_dir*3.2307692308).rgb*0.0702702703;' +
  'gl_FragColor=vec4(c,1.0);}';
const FS_COMP = PREC + 'varying vec2 v_uv;uniform sampler2D t0;uniform sampler2D t1;' +
  'void main(){vec3 c=texture2D(t0,v_uv).rgb*1.1+texture2D(t1,v_uv).rgb*1.7;c=min(c,vec3(1.0));' +
  'gl_FragColor=vec4(c,max(c.r,max(c.g,c.b)));}';

export function createBloom(canvas) {
  let gl = null;
  try { gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false }); } catch (e) { gl = null; }
  if (!gl) return cssBloom(canvas);

  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  };
  let P;
  try { P = { shape: prog(FS_SHAPE), thresh: prog(FS_THRESH), blur: prog(FS_BLUR), comp: prog(FS_COMP) }; }
  catch (e) { console.warn('bloom: shader failed, using CSS glow', e); return cssBloom(canvas); }

  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const target = (w, h) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  };
  let T = null, cssW = 0, cssH = 0;
  const free = () => { if (T) for (const t of Object.values(T)) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } T = null; };
  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    if (T && w === cssW && h === cssH) return;
    cssW = w; cssH = h; free();
    const hw = Math.max(1, Math.ceil(w / 2)), hh = Math.max(1, Math.ceil(h / 2));   // half res
    const qw = Math.max(1, Math.ceil(w / 4)), qh = Math.max(1, Math.ceil(h / 4));   // quarter res
    canvas.width = hw; canvas.height = hh;
    T = { a: target(hw, hh), b: target(hw, hh), c: target(qw, qh), d: target(qw, qh) };
  };

  const pulses = [];            // {el, rgb, t0, dur, amp}
  const steadies = new Map();   // key -> {el, rgb, amp}
  let raf = 0, lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; T = null; });

  const bindTarget = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); const w = t ? t.w : canvas.width, h = t ? t.h : canvas.height; gl.viewport(0, 0, w, h); return [w, h]; };
  const full = (pr, dst, tex) => {
    const [w, h] = bindTarget(dst);
    gl.useProgram(pr.p); gl.uniform4f(pr.u.u_quad, 0, 0, w, h); gl.uniform2f(pr.u.u_res, w, h);
    if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.tex); }
    return pr;
  };
  const blur = (src, tmp, spread) => {
    let pr = full(P.blur, tmp, src); gl.uniform1i(pr.u.t, 0); gl.uniform2f(pr.u.u_dir, spread / src.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    pr = full(P.blur, src, tmp); gl.uniform1i(pr.u.t, 0); gl.uniform2f(pr.u.u_dir, 0, spread / src.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  function frame(now) {
    raf = 0;
    if (lost) return;
    resize();
    const s = T.a.w / cssW; // scene scale (css px -> half-res px)
    gl.disable(gl.BLEND);
    bindTarget(T.a); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const sh = P.shape; gl.useProgram(sh.p); gl.uniform2f(sh.u.u_res, T.a.w, T.a.h);
    const draw = (el, rgb, amp) => {
      if (!el || !el.isConnected || amp <= 0.01) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.bottom < -40 || r.top > cssH + 40) return;
      const pad = 24 * s, x = r.left * s, y = r.top * s, w = r.width * s, h = r.height * s;
      gl.uniform4f(sh.u.u_quad, x - pad, y - pad, w + 2 * pad, h + 2 * pad);
      gl.uniform4f(sh.u.u_box, x, y, w, h);
      gl.uniform1f(sh.u.u_rad, Math.min(10 * s, w / 2, h / 2)); gl.uniform1f(sh.u.u_w, 2.2);
      gl.uniform3f(sh.u.u_col, rgb[0] / 255 * amp, rgb[1] / 255 * amp, rgb[2] / 255 * amp);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    for (const g of steadies.values()) draw(g.el, g.rgb, g.amp);
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i], t = (now - p.t0) / p.dur;
      if (t >= 1 || !p.el.isConnected) { pulses.splice(i, 1); continue; }
      const k = t < 0.12 ? t / 0.12 : (1 - t) * (1 - t) / 0.7744; // fast attack, soft decay
      draw(p.el, p.rgb, p.amp * k);
    }
    gl.disable(gl.BLEND);
    let pr = full(P.thresh, T.b, T.a); gl.uniform1i(pr.u.t, 0); gl.uniform1f(pr.u.u_k, 0.06); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    blur(T.b, T.a, 1.0);
    pr = full(P.blur, T.c, T.b); gl.uniform1i(pr.u.t, 0); gl.uniform2f(pr.u.u_dir, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); // downsample
    blur(T.c, T.d, 1.4); blur(T.c, T.d, 2.4);
    pr = full(P.comp, null, null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.b.tex); gl.uniform1i(pr.u.t0, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.c.tex); gl.uniform1i(pr.u.t1, 1);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
    if (pulses.length) kick(); // keep animating only while pulses live
  }
  function kick() { if (!raf && !lost) raf = requestAnimationFrame(frame); }
  window.addEventListener('resize', kick, { passive: true });
  window.addEventListener('scroll', kick, { passive: true });

  return {
    webgl: true,
    pulse(el, rgb, opt = {}) { if (!el) return; pulses.push({ el, rgb, t0: performance.now(), dur: opt.dur || 750, amp: opt.amp || 1.4 }); kick(); },
    steady(key, el, rgb, amp = 0.6) { if (el) steadies.set(key, { el, rgb, amp }); else steadies.delete(key); kick(); },
    kick,
  };
}

function cssBloom(canvas) {
  canvas.remove();
  document.documentElement.classList.add('no-webgl');
  const lit = new Map();
  return {
    webgl: false,
    pulse(el, rgb, opt = {}) {
      if (!el) return;
      el.style.setProperty('--g', 'rgb(' + rgb.join(',') + ')');
      el.classList.remove('cssglow'); void el.offsetWidth; el.classList.add('cssglow');
      setTimeout(() => el.classList.remove('cssglow'), opt.dur || 750);
    },
    steady(key, el, rgb) {
      const old = lit.get(key); if (old && old !== el) old.classList.remove('csslit');
      if (el) { el.style.setProperty('--g', 'rgb(' + rgb.join(',') + ')'); el.classList.add('csslit'); lit.set(key, el); } else lit.delete(key);
    },
    kick() {},
  };
}
