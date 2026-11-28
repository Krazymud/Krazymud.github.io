// Darkroom visual FX inspired by canvas-ui:
// 1. Retro Dither / Silver Grain (.grain -> live animated Bayer 4x4 + organic emulsion canvas)
// 2. Particle Reveal (WebGL1 silver-latent-image particle coalesce with 2D fallback)
// Mobile-safe: zero Chrome-only HTML-in-canvas APIs, instant reduced-motion fallback,
// and automatic WebGL context disposal after reveal finishes or cancels.
(() => {
  const BAYER4 = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
  ];

  const GRAIN_PRESETS = {
    desktop: {
      smooth: { w: 160, h: 112, fps: 8 },
      standard: { w: 192, h: 136, fps: 12 },
      sharp: { w: 240, h: 168, fps: 15 },
    },
    mobile: {
      smooth: { w: 144, h: 100, fps: 8 },
      standard: { w: 160, h: 112, fps: 10 },
      sharp: { w: 192, h: 136, fps: 12 },
    },
  };

  const REVEAL_CAPS = {
    desktop: { smooth: 3600, standard: 6800, sharp: 10500 },
    mobile: { smooth: 1800, standard: 2800, sharp: 3800 },
  };

  const prefersReducedMotion = () => {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  };

  const isCoarse = () => {
    try {
      return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (_) {
      return false;
    }
  };

  const qualityTier = () => {
    try {
      const q = localStorage.getItem('aroll.q');
      if (q === 'smooth' || q === 'standard' || q === 'sharp') return q;
    } catch (_) {}
    return 'standard';
  };

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  function mountGrain(el, opts = {}) {
    if (!el) return { destroy() {} };
    if (typeof el.__drGrainDestroy === 'function') {
      el.__drGrainDestroy();
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'dr-dither-grain';
    canvas.setAttribute('aria-hidden', 'true');

    let ctx = null;
    try {
      ctx = canvas.getContext('2d', { alpha: true });
    } catch (_) {}
    if (!ctx) return { destroy() {} };

    el.appendChild(canvas);
    el.classList.add('dr-grain-live');

    let destroyed = false;
    let rafId = 0;
    let lastTime = 0;
    let seed = ((Math.random() * 0x7fffffff) | 0) ^ 0x9e3779b9 || 1337;
    let preset = null;
    let imgData = null;

    const configure = () => {
      const group = isCoarse() ? GRAIN_PRESETS.mobile : GRAIN_PRESETS.desktop;
      const tier = opts.tier || qualityTier();
      preset = group[tier] || group.standard;
      canvas.width = preset.w;
      canvas.height = preset.h;
      try {
        imgData = ctx.createImageData(preset.w, preset.h);
      } catch (_) {
        imgData = { width: preset.w, height: preset.h, data: new Uint8ClampedArray(preset.w * preset.h * 4) };
      }
    };

    configure();

    const drawFrame = () => {
      if (destroyed || !imgData) return;
      const w = preset.w;
      const h = preset.h;
      const d = imgData.data;
      let s = seed | 0 || 1;
      for (let y = 0; y < h; y++) {
        const yRow = (y & 3) << 2;
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          s ^= s << 13;
          s ^= s >>> 17;
          s ^= s << 5;
          const r1 = (s >>> 0) / 4294967296;
          s ^= s << 13;
          s ^= s >>> 17;
          s ^= s << 5;
          const r2 = (s >>> 0) / 4294967296;
          const b = BAYER4[yRow | (x & 3)] / 16;
          const v = (r1 + r2) * 0.34 + b * 0.32;
          const o = (rowOff + x) * 4;
          if (v > 0.72) {
            const warmAmber = (s & 255) < 18;
            d[o] = warmAmber ? 229 : 242;
            d[o + 1] = warmAmber ? 169 : 230;
            d[o + 2] = warmAmber ? 109 : 212;
            d[o + 3] = Math.min(225, Math.round(90 + (v - 0.72) * 520));
          } else if (v < 0.28) {
            d[o] = 14;
            d[o + 1] = 9;
            d[o + 2] = 6;
            d[o + 3] = Math.min(225, Math.round(90 + (0.28 - v) * 520));
          } else {
            d[o] = 128;
            d[o + 1] = 128;
            d[o + 2] = 128;
            d[o + 3] = 0;
          }
        }
      }
      seed = s;
      try {
        ctx.putImageData(imgData, 0, 0);
      } catch (_) {}
    };

    const schedule = () => {
      if (destroyed || prefersReducedMotion()) return;
      rafId = requestAnimationFrame(tick);
    };

    const tick = (now) => {
      if (destroyed) return;
      if (document.hidden || !el.isConnected) {
        rafId = 0;
        return;
      }
      const interval = 1000 / (preset ? preset.fps : 10);
      if (now - lastTime >= interval) {
        lastTime = now;
        drawFrame();
      }
      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (!destroyed && !document.hidden && !rafId && !prefersReducedMotion()) {
        lastTime = 0;
        schedule();
      }
    };

    drawFrame();
    if (!prefersReducedMotion()) {
      document.addEventListener('visibilitychange', onVisibility);
      if (window.ROLL && typeof window.ROLL.onQuality === 'function') {
        window.ROLL.onQuality(() => {
          if (!destroyed) {
            configure();
            drawFrame();
          }
        });
      }
      schedule();
    }

    const destroy = () => {
      if (destroyed) return;
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      document.removeEventListener('visibilitychange', onVisibility);
      el.classList.remove('dr-grain-live');
      if (canvas.parentNode === el) el.removeChild(canvas);
      if (el.__drGrainDestroy === destroy) delete el.__drGrainDestroy;
    };

    el.__drGrainDestroy = destroy;
    return { destroy };
  }

  function autoGrain() {
    const nodes = document.querySelectorAll('.grain');
    const handles = [];
    nodes.forEach((node) => handles.push(mountGrain(node)));
    return handles;
  }

  function sampleParticles(img, boxW, boxH, fit, cropObj) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;

    const caps = isCoarse() ? REVEAL_CAPS.mobile : REVEAL_CAPS.desktop;
    const maxN = caps[qualityTier()] || caps.standard;
    const ar = Math.max(0.25, Math.min(4, boxW / Math.max(1, boxH)));

    let rows = Math.max(24, Math.round(Math.sqrt(maxN / ar)));
    let cols = Math.max(24, Math.round(rows * ar));
    while (cols * rows > maxN && rows > 20 && cols > 20) {
      if (cols >= rows) cols--;
      else rows--;
    }

    const sc = document.createElement('canvas');
    sc.width = cols;
    sc.height = rows;
    const sctx = sc.getContext('2d');
    if (!sctx) return null;

    let rx = 0;
    let ry = 0;
    let rw = cols;
    let rh = rows;

    const hasCrop = !!(cropObj && cropObj.crop && window.CONTENT && typeof window.CONTENT.cropRect === 'function');
    if (hasCrop || fit === 'cover') {
      if (hasCrop) {
        const cr = window.CONTENT.cropRect(cropObj, iw, ih, cols / rows);
        sctx.drawImage(img, cr.sx, cr.sy, cr.sw, cr.sh, 0, 0, cols, rows);
      } else {
        const k = Math.max(cols / iw, rows / ih);
        const dw = iw * k;
        const dh = ih * k;
        sctx.drawImage(img, (cols - dw) / 2, (rows - dh) / 2, dw, dh);
      }
    } else {
      const k = Math.min(cols / iw, rows / ih);
      rw = Math.max(1, Math.round(iw * k));
      rh = Math.max(1, Math.round(ih * k));
      rx = Math.floor((cols - rw) / 2);
      ry = Math.floor((rows - rh) / 2);
      sctx.drawImage(img, rx, ry, rw, rh);
    }

    let pixels;
    try {
      pixels = sctx.getImageData(0, 0, cols, rows).data;
    } catch (_) {
      return null;
    }

    const count = rw * rh;
    const targets = new Float32Array(count * 2);
    const starts = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 2);

    let seed = 0x517cc1b7;
    const nextRnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };

    let idx = 0;
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        const o = (y * cols + x) * 4;
        const r = pixels[o] / 255;
        const g = pixels[o + 1] / 255;
        const b = pixels[o + 2] / 255;
        const tx = ((x + 0.5) / cols) * 2 - 1;
        const ty = 1 - ((y + 0.5) / rows) * 2;
        const nx = x - rx - rw * 0.5;
        const ny = y - ry - rh * 0.5;
        const dist = clamp01(Math.hypot(nx / Math.max(1, rw * 0.5), ny / Math.max(1, rh * 0.5)));
        const angle = Math.atan2(-ny, nx) + (nextRnd() - 0.5) * 1.1;
        const spread = 0.24 + nextRnd() * 0.54;

        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const bayer = BAYER4[((y & 3) << 2) | (x & 3)] / 16;
        const delay = clamp01(0.24 * dist + 0.12 * (1 - lum) + 0.08 * bayer);

        targets[idx * 2] = tx;
        targets[idx * 2 + 1] = ty;
        starts[idx * 2] = tx + Math.cos(angle) * spread;
        starts[idx * 2 + 1] = ty + Math.sin(angle) * spread;
        colors[idx * 3] = r;
        colors[idx * 3 + 1] = g;
        colors[idx * 3 + 2] = b;
        seeds[idx * 2] = delay;
        seeds[idx * 2 + 1] = nextRnd();
        idx++;
      }
    }

    return {
      count,
      cols,
      rows,
      targets,
      starts,
      colors,
      seeds,
    };
  }

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function particleReveal(container, imgSrc, opts = {}) {
    if (!container || !imgSrc || prefersReducedMotion()) {
      if (typeof opts.onDone === 'function') opts.onDone();
      return { cancel() {} };
    }

    if (typeof container.__drRevealCancel === 'function') {
      container.__drRevealCancel();
    }

    const duration = Math.max(320, Number(opts.duration) || 960);
    const fit = opts.fit === 'cover' ? 'cover' : 'contain';
    const bg = opts.bg || [30 / 255, 20 / 255, 15 / 255];

    const canvas = document.createElement('canvas');
    canvas.className = 'dr-reveal-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const rect = container.getBoundingClientRect ? container.getBoundingClientRect() : { width: 0, height: 0 };
    const boxW = Math.max(120, Math.round(container.clientWidth || rect.width || 320));
    const boxH = Math.max(120, Math.round(container.clientHeight || rect.height || 240));

    let cancelled = false;
    let disposed = false;
    let finished = false;
    let rafId = 0;
    let safetyId = 0;
    let fadeId = 0;
    let gl = null;
    let glProg = null;
    const glBufs = [];

    const pointerTarget = container.parentElement || container;
    let ptrX = 0;
    let ptrY = 0;
    let ptrActive = 0;

    const onPointerMove = (e) => {
      if (disposed || !canvas.getBoundingClientRect) return;
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      ptrX = ((e.clientX - r.left) / r.width) * 2 - 1;
      ptrY = 1 - ((e.clientY - r.top) / r.height) * 2;
      ptrActive = 1;
    };
    const onPointerLeave = () => {
      ptrActive = 0;
    };

    pointerTarget.addEventListener('pointermove', onPointerMove, { passive: true });
    pointerTarget.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      clearTimeout(safetyId);
      clearTimeout(fadeId);
      pointerTarget.removeEventListener('pointermove', onPointerMove);
      pointerTarget.removeEventListener('pointerleave', onPointerLeave);
      if (gl) {
        try {
          glBufs.forEach((b) => gl.deleteBuffer(b));
          if (glProg) gl.deleteProgram(glProg);
          const ext = gl.getExtension('WEBGL_lose_context');
          if (ext) ext.loseContext();
        } catch (_) {}
        gl = null;
      }
      if (canvas.parentNode === container) container.removeChild(canvas);
      if (container.__drRevealCancel === cancel) delete container.__drRevealCancel;
    };

    const finish = () => {
      if (finished || disposed || cancelled) return;
      finished = true;
      canvas.style.opacity = '0';
      if (typeof opts.onDone === 'function') opts.onDone();
      fadeId = setTimeout(dispose, 260);
    };

    const cancel = () => {
      cancelled = true;
      dispose();
    };
    container.__drRevealCancel = cancel;

    const run2dFallback = (data) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        finish();
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(boxW * dpr);
      canvas.height = Math.round(boxH * dpr);
      const cw = canvas.width;
      const ch = canvas.height;
      const stride = Math.max(1, Math.ceil(data.count / 1400));
      const sz = Math.max(2, (cw / data.cols) * 1.15 * Math.sqrt(stride));
      const t0 = performance.now();

      const step = (now) => {
        if (cancelled || disposed) return;
        const u = clamp01((now - t0) / duration);
        ctx.fillStyle = '#1e140f';
        ctx.fillRect(0, 0, cw, ch);
        for (let i = 0; i < data.count; i += stride) {
          const delay = data.seeds[i * 2];
          const lp = clamp01((u - delay) / Math.max(0.15, 1 - delay));
          const e = 1 - Math.pow(1 - lp, 3);
          const nx = data.starts[i * 2] + (data.targets[i * 2] - data.starts[i * 2]) * e;
          const ny = data.starts[i * 2 + 1] + (data.targets[i * 2 + 1] - data.starts[i * 2 + 1]) * e;
          const px = (nx * 0.5 + 0.5) * cw;
          const py = (0.5 - ny * 0.5) * ch;
          const cr = Math.round(229 * (1 - e) + data.colors[i * 3] * 255 * e);
          const cg = Math.round(169 * (1 - e) + data.colors[i * 3 + 1] * 255 * e);
          const cb = Math.round(109 * (1 - e) + data.colors[i * 3 + 2] * 255 * e);
          ctx.globalAlpha = 0.25 + 0.75 * e;
          ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
          ctx.fillRect(px - sz * 0.5, py - sz * 0.5, sz, sz);
        }
        ctx.globalAlpha = 1;
        if (u < 1) rafId = requestAnimationFrame(step);
        else finish();
      };
      rafId = requestAnimationFrame(step);
    };

    const runWebGL = (data) => {
      let context = null;
      try {
        context = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
      } catch (_) {}
      if (!context) {
        run2dFallback(data);
        return;
      }

      const vsSrc = `
        attribute vec2 a_target;
        attribute vec2 a_start;
        attribute vec3 a_color;
        attribute vec2 a_seed;
        uniform float u_progress;
        uniform float u_pointSize;
        uniform vec2 u_pointer;
        uniform float u_pointerActive;
        varying vec3 v_color;
        varying float v_e;
        void main() {
          float lp = clamp((u_progress - a_seed.x) / max(0.18, 1.0 - a_seed.x), 0.0, 1.0);
          float e = 1.0 - pow(1.0 - lp, 3.2);
          vec2 pos = mix(a_start, a_target, e);
          vec2 diff = a_target - a_start;
          vec2 perp = vec2(-diff.y, diff.x);
          pos += perp * sin(lp * 3.14159265) * ((a_seed.y - 0.5) * 0.26) * (1.0 - e);
          vec2 toPtr = pos - u_pointer;
          float pd = length(toPtr);
          if (pd > 0.001 && pd < 0.36 && u_pointerActive > 0.01) {
            float push = smoothstep(0.36, 0.0, pd) * 0.09 * u_pointerActive * (1.0 - e * 0.65);
            pos += normalize(toPtr) * push;
          }
          gl_Position = vec4(pos, 0.0, 1.0);
          float grainScale = mix(0.62 + a_seed.y * 0.45, 1.16, e);
          gl_PointSize = max(1.5, u_pointSize * grainScale);
          v_color = a_color;
          v_e = e;
        }
      `;

      const fsSrc = `
        precision mediump float;
        varying vec3 v_color;
        varying float v_e;
        void main() {
          vec2 c = abs(gl_PointCoord - 0.5);
          if (max(c.x, c.y) > 0.49) discard;
          float lum = dot(v_color, vec3(0.2126, 0.7152, 0.0722));
          vec3 silver = mix(vec3(0.14, 0.09, 0.06), vec3(0.95, 0.78, 0.56), pow(lum, 0.85));
          vec3 col = mix(silver, v_color, smoothstep(0.18, 0.88, v_e));
          float alpha = smoothstep(0.0, 0.35, v_e) * (0.68 + 0.32 * v_e);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `;

      const vs = compileShader(context, context.VERTEX_SHADER, vsSrc);
      const fs = compileShader(context, context.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) {
        if (vs) context.deleteShader(vs);
        if (fs) context.deleteShader(fs);
        run2dFallback(data);
        return;
      }

      const prog = context.createProgram();
      context.attachShader(prog, vs);
      context.attachShader(prog, fs);
      context.linkProgram(prog);
      context.deleteShader(vs);
      context.deleteShader(fs);

      if (!context.getProgramParameter(prog, context.LINK_STATUS)) {
        context.deleteProgram(prog);
        run2dFallback(data);
        return;
      }

      gl = context;
      glProg = prog;
      const dpr = Math.min(window.devicePixelRatio || 1, isCoarse() ? 1.5 : 2);
      canvas.width = Math.round(boxW * dpr);
      canvas.height = Math.round(boxH * dpr);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const bindAttr = (name, arr, size) => {
        const loc = gl.getAttribLocation(prog, name);
        if (loc < 0) return;
        const buf = gl.createBuffer();
        glBufs.push(buf);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };

      bindAttr('a_target', data.targets, 2);
      bindAttr('a_start', data.starts, 2);
      bindAttr('a_color', data.colors, 3);
      bindAttr('a_seed', data.seeds, 2);

      const uProgress = gl.getUniformLocation(prog, 'u_progress');
      const uPointSize = gl.getUniformLocation(prog, 'u_pointSize');
      const uPointer = gl.getUniformLocation(prog, 'u_pointer');
      const uPointerActive = gl.getUniformLocation(prog, 'u_pointerActive');

      const cellPx = Math.max(canvas.width / data.cols, canvas.height / data.rows);
      gl.uniform1f(uPointSize, cellPx);

      const t0 = performance.now();
      const step = (now) => {
        if (cancelled || disposed || !gl) return;
        const u = clamp01((now - t0) / duration);
        gl.clearColor(bg[0], bg[1], bg[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uProgress, u);
        gl.uniform2f(uPointer, ptrX, ptrY);
        gl.uniform1f(uPointerActive, ptrActive);
        gl.drawArrays(gl.POINTS, 0, data.count);
        if (u < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          finish();
        }
      };
      rafId = requestAnimationFrame(step);
    };

    safetyId = setTimeout(finish, 1800);

    const img = new Image();
    if (/^https?:/i.test(imgSrc)) img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(safetyId);
      if (cancelled || disposed) return;
      const data = sampleParticles(img, boxW, boxH, fit, opts.crop);
      if (!data || !data.count) {
        finish();
        return;
      }
      runWebGL(data);
    };
    img.onerror = () => {
      clearTimeout(safetyId);
      finish();
    };
    img.src = imgSrc;

    return { cancel };
  }

  window.DARKROOM_FX = {
    BAYER4,
    mountGrain,
    autoGrain,
    particleReveal,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoGrain, { once: true });
  } else {
    autoGrain();
  }
})();
