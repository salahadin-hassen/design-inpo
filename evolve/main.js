(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Stat count-up ---------- */
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  const format = (value, decimals, suffix) => value.toFixed(decimals) + suffix;

  const animateValue = (el, i) => {
    const target = parseFloat(el.dataset.target);
    const decimals = parseInt(el.dataset.decimals || "0", 10);
    const suffix = el.dataset.suffix || "";

    if (reduceMotion) {
      el.textContent = format(target, decimals, suffix);
      return;
    }

    const duration = 1500 + i * 80;
    const delay = 480 + i * 90;

    setTimeout(() => {
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min((now - start) / duration, 1);
        el.textContent = format(target * easeOutCubic(t), decimals, suffix);
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, delay);
  };

  const values = Array.from(document.querySelectorAll(".stat-value"));

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          animateValue(entry.target, values.indexOf(entry.target));
          obs.unobserve(entry.target);
        });
      },
      { threshold: 0.25 }
    );
    values.forEach((el) => io.observe(el));
  } else {
    values.forEach(animateValue);
  }

  /* ---------- Mobile menu ---------- */
  const burger = document.querySelector(".burger");
  const menu = document.getElementById("mobile-menu");
  const overlay = document.querySelector(".menu-overlay");

  const setOpen = (open) => {
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menu.hidden = !open;
    overlay.hidden = !open;
    document.body.classList.toggle("menu-open", open);
  };

  const isOpen = () => burger.getAttribute("aria-expanded") === "true";

  burger.addEventListener("click", () => setOpen(!isOpen()));
  overlay.addEventListener("click", () => setOpen(false));

  menu.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => setOpen(false))
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen()) {
      setOpen(false);
      burger.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 720 && isOpen()) setOpen(false);
  });
})();

/* ==========================================================================
   Interactive background
   Rebuilds the hero scene live on a canvas, framed like `object-fit: cover`
   on a 1920x1080 stage:
   - colour field: six baked keyframes of the dunes and sky (assets/scene.js),
     cross-faded over a 10s loop and warped per pixel for interaction
   - glyph field: a fixed grid of thin monoline glyphs that keep mutating
   - film texture: grain + halftone dots
   Interaction: the dunes parallax and swell under the pointer, glyphs near
   it brighten and scramble; a click / tap sends a ripple through the dunes
   and a scrambling shockwave through the glyphs.
   ========================================================================== */
(() => {
  "use strict";

  const canvas = document.querySelector(".bg-canvas");
  const scene = window.EVOLVE_SCENE;
  if (!canvas || !scene) return;

  const ctx = canvas.getContext("2d", { alpha: false });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Stage constants (1920x1080 reference) ---------- */
  const REF_W = 1920, REF_H = 1080;
  const FW = 480, FH = 270, KEYS = 6, LOOP = 10.04;
  const COLS = 120;
  const CELL_W = 16, CELL_H = 25, GLYPH_X = 7, GLYPH_Y = -12.5, GW = 11, GH = 15;
  const PAD = 4; // atlas padding around a glyph (ref px)

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* ---------- Viewport / cover transform ---------- */
  let W = 0, H = 0, DPR = 1, S = 1, OX = 0, OY = 0;

  /* ---------- Colour field ---------- */
  const field = document.createElement("canvas");
  field.width = FW;
  field.height = FH;
  const fctx = field.getContext("2d");
  const fimg = fctx.createImageData(FW, FH);
  const fpx = fimg.data;
  let keys = null; // Uint8Array[KEYS], rgb per pixel

  const depth = new Float32Array(FH); // 0 sky -> 1 front dune
  const band = new Float32Array(FH);  // rows where dunes swell / ripple
  for (let y = 0; y < FH; y++) {
    const v = (y + 0.5) / FH;
    depth[y] = smooth(0.3, 0.62, v);
    band[y] = smooth(0.24, 0.36, v) * (1 - smooth(0.62, 0.82, v));
  }
  const colLift = new Float32Array(FW);

  const loadField = () =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = FW;
        c.height = FH * KEYS;
        const cc = c.getContext("2d", { willReadFrequently: true });
        cc.drawImage(img, 0, 0);
        const d = cc.getImageData(0, 0, FW, FH * KEYS).data;
        keys = [];
        for (let k = 0; k < KEYS; k++) {
          const a = new Uint8Array(FW * FH * 3);
          for (let i = 0, o = k * FW * FH * 4; i < FW * FH; i++, o += 4) {
            a[i * 3] = d[o];
            a[i * 3 + 1] = d[o + 1];
            a[i * 3 + 2] = d[o + 2];
          }
          keys.push(a);
        }
        initGL(img);
        sizeGL();
        resolve();
      };
      img.onerror = reject;
      img.src = scene.field;
    });

  // Fill the field canvas for time t (seconds), optionally warped.
  const renderField = () => {
    const A = keys[fs.a], B = keys[fs.b], f = fs.f, g = 1 - f;
    const warp = fs.warp, parX = fs.parX, parY = fs.parY;

    if (!warp) {
      for (let i = 0, j = 0, n = FW * FH; i < n; i++, j += 3) {
        const o = i * 4;
        fpx[o] = A[j] * g + B[j] * f;
        fpx[o + 1] = A[j + 1] * g + B[j + 1] * f;
        fpx[o + 2] = A[j + 2] * g + B[j + 2] * f;
        fpx[o + 3] = 255;
      }
    } else {
      for (let y = 0; y < FH; y++) {
        const dep = depth[y], bd = band[y];
        const dy = parY * dep;
        for (let x = 0; x < FW; x++) {
          let sx = x + parX * dep;
          let sy = y + dy + colLift[x] * bd;
          sx = sx < 0 ? 0 : sx > FW - 1.001 ? FW - 1.001 : sx;
          sy = sy < 0 ? 0 : sy > FH - 1.001 ? FH - 1.001 : sy;
          const x0 = sx | 0, y0 = sy | 0;
          const fx = sx - x0, fy = sy - y0;
          const i00 = (y0 * FW + x0) * 3, i10 = i00 + 3, i01 = i00 + FW * 3, i11 = i01 + 3;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          const o = (y * FW + x) * 4;
          for (let ch = 0; ch < 3; ch++) {
            const a = A[i00 + ch] * w00 + A[i10 + ch] * w10 + A[i01 + ch] * w01 + A[i11 + ch] * w11;
            const b = B[i00 + ch] * w00 + B[i10 + ch] * w10 + B[i01 + ch] * w01 + B[i11 + ch] * w11;
            fpx[o + ch] = a * g + b * f;
          }
          fpx[o + 3] = 255;
        }
      }
    }
    fctx.putImageData(fimg, 0, 0);
  };

  // Current field state, shared by the GPU/CPU renderers and the sampler.
  const fs = { a: 0, b: 1, f: 0, warp: false, parX: 0, parY: 0 };
  const setFieldTime = (t) => {
    const p = ((t % LOOP) / LOOP) * KEYS;
    fs.a = Math.floor(p) % KEYS;
    fs.b = (fs.a + 1) % KEYS;
    fs.f = p - Math.floor(p);
  };

  // Luminance (0-1) of the current (warped) field at a ref-space point.
  const fieldLum = (rx, ry) => {
    let x = (rx / REF_W) * FW - 0.5, y = (ry / REF_H) * FH - 0.5;
    if (fs.warp) {
      const yi = clamp(Math.round(y), 0, FH - 1), xi = clamp(Math.round(x), 0, FW - 1);
      x += fs.parX * depth[yi];
      y += fs.parY * depth[yi] + colLift[xi] * band[yi];
    }
    const o = (clamp(Math.round(y), 0, FH - 1) * FW + clamp(Math.round(x), 0, FW - 1)) * 3;
    const A = keys[fs.a], B = keys[fs.b], g = 1 - fs.f, f = fs.f;
    return (0.2126 * (A[o] * g + B[o] * f) + 0.7152 * (A[o + 1] * g + B[o + 1] * f) +
      0.0722 * (A[o + 2] * g + B[o + 2] * f)) / 255;
  };

  /* ---------- GPU field renderer (WebGL) ---------- */
  const LIFT_MAX = FH * 0.08;
  const liftBytes = new Uint8Array(FW);
  const glCanvas = document.createElement("canvas");
  let gl = null, glu = null;

  const initGL = (img) => {
    try {
      gl = glCanvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
    } catch (e) {
      gl = null;
    }
    if (!gl) return;
    const sh = (type, src) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, src);
      gl.compileShader(o);
      return o;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision highp float;
uniform sampler2D uKeys, uLift;
uniform vec2 uRes;
uniform vec3 uCover;
uniform float uKA, uKB, uF, uLiftMax;
uniform vec2 uPar;
float sm(float a, float b, float v) { float t = clamp((v - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 f = (px - uCover.xy) / uCover.z / vec2(${REF_W}., ${REF_H}.) * vec2(${FW}., ${FH}.) - .5;
  float v = (f.y + .5) / ${FH}.;
  float dep = sm(.3, .62, v);
  float bd = sm(.24, .36, v) * (1. - sm(.62, .82, v));
  float lift = (texture2D(uLift, vec2((f.x + .5) / ${FW}., .5)).r - .5) * 2. * uLiftMax;
  vec2 s = clamp(f + vec2(uPar.x * dep, uPar.y * dep + lift * bd), vec2(0.), vec2(${FW - 1}., ${FH - 1}.));
  vec2 ua = vec2((s.x + .5) / ${FW}., (s.y + .5 + uKA * ${FH}.) / ${FH * KEYS}.);
  vec2 ub = vec2(ua.x, (s.y + .5 + uKB * ${FH}.) / ${FH * KEYS}.);
  gl_FragColor = vec4(mix(texture2D(uKeys, ua).rgb, texture2D(uKeys, ub).rgb, uF), 1.);
}`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl = null;
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = (unit, w, h, data) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    tex(0, FW, FH * KEYS, null);
    liftBytes.fill(128);
    tex(1, FW, 1, liftBytes);
    glu = {};
    for (const n of ["uKeys", "uLift", "uRes", "uCover", "uKA", "uKB", "uF", "uLiftMax", "uPar"]) glu[n] = gl.getUniformLocation(prog, n);
    gl.uniform1i(glu.uKeys, 0);
    gl.uniform1i(glu.uLift, 1);
    gl.uniform1f(glu.uLiftMax, LIFT_MAX);
    glCanvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      gl = null;
    });
  };

  const sizeGL = () => {
    if (!gl) return;
    glCanvas.width = canvas.width;
    glCanvas.height = canvas.height;
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.uniform2f(glu.uRes, glCanvas.width, glCanvas.height);
    gl.uniform3f(glu.uCover, OX * DPR, OY * DPR, S * DPR);
  };

  const renderFieldGL = () => {
    if (fs.warp) {
      for (let x = 0; x < FW; x++) liftBytes[x] = clamp(Math.round(128 + (colLift[x] / LIFT_MAX) * 127), 0, 255);
    } else liftBytes.fill(128);
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FW, 1, gl.LUMINANCE, gl.UNSIGNED_BYTE, liftBytes);
    gl.uniform1f(glu.uKA, fs.a);
    gl.uniform1f(glu.uKB, fs.b);
    gl.uniform1f(glu.uF, fs.f);
    gl.uniform2f(glu.uPar, fs.warp ? fs.parX : 0, fs.warp ? fs.parY : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /* ---------- Glyph shapes ---------- */
  const CHARS = ["0", "8", "X", "S", "$", "#", "%"];
  const EDGE_SET = [0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 3];
  const CENTRE_SET = [3, 3, 3, 4, 5, 5, 1, 0, 6];

  const strokeGlyph = (g, ch) => {
    const r = (x, y, w, h, rad) => {
      g.moveTo(x + rad, y);
      g.arcTo(x + w, y, x + w, y + h, rad);
      g.arcTo(x + w, y + h, x, y + h, rad);
      g.arcTo(x, y + h, x, y, rad);
      g.arcTo(x, y, x + w, y, rad);
      g.closePath();
    };
    g.beginPath();
    switch (ch) {
      case "0":
        r(1.2, 1, 8.6, 13, 3.4);
        break;
      case "8":
        r(1.7, 1, 7.6, 6.3, 2.6);
        r(1.2, 7.3, 8.6, 6.7, 2.8);
        break;
      case "X":
        g.moveTo(1.4, 1); g.lineTo(9.6, 14);
        g.moveTo(9.6, 1); g.lineTo(1.4, 14);
        break;
      case "S":
      case "$":
        g.moveTo(9.6, 3.4);
        g.arcTo(9.6, 1, 5.5, 1, 2.6);
        g.arcTo(1.4, 1, 1.4, 5, 2.6);
        g.arcTo(1.4, 7.3, 5.5, 7.3, 2.4);
        g.arcTo(9.6, 7.3, 9.6, 11, 2.6);
        g.arcTo(9.6, 14, 5.5, 14, 2.6);
        g.arcTo(1.4, 14, 1.4, 11.6, 2.6);
        g.lineTo(1.4, 11.6);
        if (ch === "$") {
          g.moveTo(5.5, -0.6); g.lineTo(5.5, 15.6);
        }
        break;
      case "#":
        g.moveTo(3.8, 1); g.lineTo(3.8, 14);
        g.moveTo(7.2, 1); g.lineTo(7.2, 14);
        g.moveTo(0.8, 5.2); g.lineTo(10.2, 5.2);
        g.moveTo(0.8, 9.8); g.lineTo(10.2, 9.8);
        break;
      case "%":
        r(1.2, 1.4, 3.6, 4.4, 1.6);
        r(6.2, 9.2, 3.6, 4.4, 1.6);
        g.moveTo(9.6, 1); g.lineTo(1.4, 14);
        break;
    }
    g.stroke();
  };

  let atlas = null, atlasCellW = 0, atlasCellH = 0;
  const buildAtlas = () => {
    const k = S * DPR;
    atlasCellW = Math.ceil((GW + PAD * 2) * k);
    atlasCellH = Math.ceil((GH + PAD * 2) * k);
    atlas = document.createElement("canvas");
    atlas.width = atlasCellW * CHARS.length;
    atlas.height = atlasCellH * 2; // row 0: crisp, row 1: soft (centre bloom)
    const g = atlas.getContext("2d");
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#fff";
    for (let row = 0; row < 2; row++) {
      CHARS.forEach((ch, i) => {
        g.save();
        g.translate(i * atlasCellW, row * atlasCellH);
        g.scale(k, k);
        g.translate(PAD, PAD);
        g.lineWidth = row ? 1.8 : 1.2;
        if (row) {
          g.shadowColor = "#fff";
          g.shadowBlur = 2.6 * k;
        }
        strokeGlyph(g, ch);
        g.restore();
      });
    }
  };

  /* ---------- Glyph cells ---------- */
  const cells = [];
  scene.cells.forEach((line, r) => {
    let runChar = -1;
    for (let c = 0; c < COLS; c++) {
      const m = parseInt(line[c], 36);
      if (!m) {
        runChar = -1;
        continue;
      }
      const u = (GLYPH_X + c * CELL_W + GW / 2) / REF_W;
      const set = Math.abs(u - 0.5) < 0.24 ? CENTRE_SET : EDGE_SET;
      if (runChar < 0 || Math.random() < 0.2) runChar = set[(Math.random() * set.length) | 0];
      cells.push({ x: GLYPH_X + c * CELL_W, y: GLYPH_Y + r * CELL_H, m, set, ch: runChar, a: 0, base: 0, soft: 0, row: r, col: c });
    }
  });
  cells.forEach((cell, i) => {
    const p = cells[i - 1], n = cells[i + 1];
    cell.prev = p && p.row === cell.row && p.col === cell.col - 1 ? p : null;
    cell.next = n && n.row === cell.row && n.col === cell.col + 1 ? n : null;
  });

  // Glyph strength m is the mean brightness the glyph adds over its 11x15 box
  // in the source; convert it to stroke alpha against the local background.
  const GLYPH_GAIN = 0.19;
  let calibrated = false;
  const calibrateCells = () => {
    for (const cell of cells) {
      const L = fieldLum(cell.x + GW / 2, cell.y + GH / 2);
      cell.base = L;
      cell.soft = smooth(0.74, 0.88, L);
      cell.a = clamp(cell.m / (255 * Math.max(0.06, 1 - L) * GLYPH_GAIN), 0, 1 - cell.soft * 0.35);
    }
    calibrated = true;
  };

  /* ---------- Cached glyph layer ---------- */
  const glyphLayer = document.createElement("canvas");
  const gctx = glyphLayer.getContext("2d");

  const blitGlyph = (g, cell, ch, alpha, ox = 0, oy = 0) => {
    const dx = (OX + (cell.x + ox - PAD) * S) * DPR, dy = (OY + (cell.y + oy - PAD) * S) * DPR;
    const sx = ch * atlasCellW, soft = cell.soft;
    if (soft < 0.99) {
      g.globalAlpha = alpha * (1 - soft);
      g.drawImage(atlas, sx, 0, atlasCellW, atlasCellH, dx, dy, atlasCellW, atlasCellH);
    }
    if (soft > 0.01) {
      g.globalAlpha = Math.min(1, alpha * soft * 0.8);
      g.drawImage(atlas, sx, atlasCellH, atlasCellW, atlasCellH, dx, dy, atlasCellW, atlasCellH);
    }
  };

  const paintAllGlyphs = () => {
    glyphLayer.width = canvas.width;
    glyphLayer.height = canvas.height;
    for (const cell of cells) if (cell.a > 0.01) blitGlyph(gctx, cell, cell.ch, cell.a);
    gctx.globalAlpha = 1;
  };

  // Repaint one cell's slot (plus the soft overlap of its row neighbours).
  const repaintCell = (cell) => {
    const x = (OX + (cell.x - (CELL_W - GW) / 2) * S) * DPR;
    const y = (OY + (cell.y - (CELL_H - GH) / 2) * S) * DPR;
    const w = CELL_W * S * DPR, h = CELL_H * S * DPR;
    gctx.save();
    gctx.beginPath();
    gctx.rect(x, y, w, h);
    gctx.clip();
    gctx.clearRect(x, y, w, h);
    for (const n of [cell.prev, cell, cell.next]) if (n && n.a > 0.01) blitGlyph(gctx, n, n.ch, n.a);
    gctx.restore();
    gctx.globalAlpha = 1;
  };

  /* ---------- Halftone dots (fixed, as in the source) ---------- */
  const dotData = Uint8Array.from(atob(scene.dots), (c) => c.charCodeAt(0));
  const dotLayer = document.createElement("canvas");
  const buildDots = () => {
    dotLayer.width = canvas.width;
    dotLayer.height = canvas.height;
    const g = dotLayer.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, dotLayer.width, dotLayer.height);
    const k = S * DPR, r = 1.45 * k;
    for (let i = 0; i < dotData.length; i += 5) {
      const x = OX * DPR + (dotData[i] | (dotData[i + 1] << 8)) * k + 0.5 * k;
      const y = OY * DPR + (dotData[i + 2] | (dotData[i + 3] << 8)) * k + 0.5 * k;
      if (x < -r || y < -r || x > dotLayer.width + r || y > dotLayer.height + r) continue;
      const v = Math.round(255 * (1 - Math.min(0.8, (dotData[i + 4] / 255) * DOT_GAIN)));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  };
  const DOT_GAIN = 1.25;

  /* ---------- Film grain, one overlay pass ---------- */
  const GRAIN = 33; // noise amplitude around mid-grey
  let grainTiles = [];
  // Noise is generated in stage pixels and resampled to the screen, so it
  // scales with the scene exactly like the source footage's grain does.
  const REF_TILE = 384;
  const refGrain = [];
  const makeRefGrain = () => {
    for (let t = 0; t < 3; t++) {
      const c = document.createElement("canvas");
      c.width = c.height = REF_TILE;
      const g = c.getContext("2d");
      const img = g.createImageData(REF_TILE, REF_TILE);
      const d = img.data;
      // fine noise + a coarser "pebble" octave (~3 px), like the source's film grain
      const C = REF_TILE / 3;
      const coarse = new Float32Array(C * C).map(() => Math.random() + Math.random() - 1);
      for (let y = 0, i = 0; y < REF_TILE; y++) {
        const cy = y / 3, y0 = cy | 0, fy = cy - y0, y1 = (y0 + 1) % C;
        for (let x = 0; x < REF_TILE; x++, i += 4) {
          const cx = x / 3, x0 = cx | 0, fx = cx - x0, x1 = (x0 + 1) % C;
          const cc = (coarse[y0 * C + x0] * (1 - fx) + coarse[y0 * C + x1] * fx) * (1 - fy) +
            (coarse[y1 * C + x0] * (1 - fx) + coarse[y1 * C + x1] * fx) * fy;
          const n = ((Math.random() + Math.random() + Math.random() - 1.5) * 0.75 + cc * 0.9) * GRAIN;
          d[i] = d[i + 1] = d[i + 2] = 128 + n;
          d[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      refGrain.push(c);
    }
  };
  let TILE = REF_TILE;
  const buildGrain = () => {
    if (!refGrain.length) makeRefGrain();
    TILE = Math.max(64, Math.round(REF_TILE * S * DPR));
    grainTiles = refGrain.map((src) => {
      const c = document.createElement("canvas");
      c.width = c.height = TILE;
      const g = c.getContext("2d");
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(src, 0, 0, TILE, TILE);
      return ctx.createPattern(c, "repeat");
    });
  };

  /* ---------- Interaction state ---------- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, amt: 0, active: false };
  const ripples = []; // { x, y (ref px), t }
  let parX = 0, parY = 0;

  /* ---------- Resize ---------- */
  const resize = () => {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    S = Math.max(W / REF_W, H / REF_H);
    OX = (W - REF_W * S) / 2;
    OY = (H - REF_H * S) / 2;
    buildAtlas();
    buildGrain();
    buildDots();
    sizeGL();
    if (calibrated) paintAllGlyphs();
    if (keys && reduceMotion) frame(0, 0);
  };

  /* ---------- Frame ---------- */
  let clock = 0;
  const frame = (t, dt) => {
    const k = Math.min(1, dt * 6);
    pointer.x += (pointer.tx - pointer.x) * k;
    pointer.y += (pointer.ty - pointer.y) * k;
    pointer.amt += ((pointer.active ? 1 : 0) - pointer.amt) * Math.min(1, dt * 2.5);
    const prx = (pointer.x - OX) / S, pry = (pointer.y - OY) / S; // ref space

    // parallax: nearer dunes drift against the pointer
    const tpx = pointer.active ? (pointer.x / W - 0.5) * FW * 0.035 : 0;
    const tpy = pointer.active ? (pointer.y / H - 0.5) * FH * 0.02 : 0;
    parX += (tpx - parX) * Math.min(1, dt * 2);
    parY += (tpy - parY) * Math.min(1, dt * 2);

    while (ripples.length && t - ripples[0].t > 4.5) ripples.shift();

    // per-column lift: swell under the pointer + travelling ripples
    const warping = Math.abs(parX) > 0.02 || Math.abs(parY) > 0.02 || pointer.amt > 0.01 || ripples.length > 0;
    if (warping) {
      const pfx = (prx / REF_W) * FW;
      for (let x = 0; x < FW; x++) {
        const d = (x - pfx) / (FW * 0.13);
        let lift = pointer.amt * Math.exp(-d * d) * FH * 0.03;
        for (const rp of ripples) {
          const age = t - rp.t;
          const dist = Math.abs(x - (rp.x / REF_W) * FW);
          const front = age * FW * 0.5;
          if (dist > front + FW * 0.2) continue;
          const ph = (dist - front) / (FW * 0.09);
          lift += Math.sin(ph * 2.4) * Math.exp(-ph * ph) * Math.exp(-age * 0.9) * FH * 0.016;
        }
        colLift[x] = lift;
      }
    }

    setFieldTime(t);
    fs.warp = warping;
    fs.parX = parX;
    fs.parY = parY;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    if (gl) {
      renderFieldGL();
      ctx.drawImage(glCanvas, 0, 0);
    } else {
      renderField();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
      ctx.drawImage(field, OX * DPR, OY * DPR, REF_W * S * DPR, REF_H * S * DPR);
    }

    // glyphs: cached layer + live mutations
    if (!calibrated) {
      calibrateCells();
      paintAllGlyphs();
    }
    if (dt > 0) {
      const n = cells.length * dt * 0.35;
      for (let i = 0; i < n || (i === 0 && Math.random() < n); i++) {
        const cell = cells[(Math.random() * cells.length) | 0];
        cell.ch = cell.set[(Math.random() * cell.set.length) | 0];
        repaintCell(cell);
        if (cell.next && Math.random() < 0.5) {
          cell.next.ch = cell.ch; // runs of repeats, like the source
          repaintCell(cell.next);
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(glyphLayer, 0, 0);

    // live glyphs: brightened + scrambled near the pointer and in shockwaves
    if (pointer.amt > 0.01 || ripples.length) {
      const R = 270;
      for (const cell of cells) {
        if (cell.a < 0.04) continue;
        const cx = cell.x + GW / 2, cy = cell.y + GH / 2;
        let boost = 0, ox = 0, oy = 0;
        if (pointer.amt > 0.01) {
          const dx = cx - prx, dy = cy - pry;
          const d2 = dx * dx + dy * dy;
          if (d2 < R * R) {
            const d = Math.sqrt(d2);
            const h = (1 - d / R) * pointer.amt;
            boost += h * 1.1;
            const push = h * h * 7;
            ox = (dx / (d || 1)) * push;
            oy = (dy / (d || 1)) * push;
          }
        }
        for (const rp of ripples) {
          const age = t - rp.t;
          const d = Math.hypot(cx - rp.x, cy - rp.y);
          const e = (1 - Math.abs(d - age * 950) / 110) * Math.exp(-age * 1.2);
          if (e > 0) boost += e * 0.9;
        }
        if (boost < 0.03) continue;
        const cover = clamp((fieldLum(cx, cy) / cell.base - 0.62) / 0.3, 0, 1);
        const ch = Math.random() < boost * 0.5 ? cell.set[(Math.random() * cell.set.length) | 0] : cell.ch;
        blitGlyph(ctx, cell, ch, Math.min(1, boost) * cover * (0.35 + 0.65 * smooth(0.04, 0.35, cell.a)), ox, oy);
      }
    }

    // halftone dots
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(dotLayer, 0, 0);

    // film grain
    clock += dt;
    const fr = (clock * 24) | 0;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = grainTiles[fr % grainTiles.length];
    ctx.save();
    const tx = (fr * 97) % TILE, ty = (fr * 61) % TILE;
    ctx.translate(-tx, -ty);
    // the source keeps the sky smooth and the dunes grainy: fade grain by depth
    const BANDS = 12;
    for (let i = 0; i < BANDS; i++) {
      const v0 = 0.24 + (i / BANDS) * 0.24, v1 = 0.24 + ((i + 1) / BANDS) * 0.24;
      const y0 = i === 0 ? 0 : (OY + v0 * REF_H * S) * DPR;
      const y1 = i === BANDS - 1 ? canvas.height : (OY + v1 * REF_H * S) * DPR;
      if (y1 <= y0) continue;
      ctx.globalAlpha = 0.2 + 0.8 * smooth(0, 1, (i + 0.5) / BANDS);
      ctx.fillRect(tx, y0 + ty, canvas.width, y1 - y0);
    }
    ctx.restore();

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  };

  /* ---------- Loop ---------- */
  let last = 0, start = 0, raf = 0;
  const loop = (now) => {
    if (!start) start = last = now;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    frame((now - start) / 1000, dt);
    raf = requestAnimationFrame(loop);
  };
  const now = () => (start ? (performance.now() - start) / 1000 : 0);

  /* ---------- Input ---------- */
  const setPointer = (e) => {
    pointer.tx = e.clientX;
    pointer.ty = e.clientY;
    if (!pointer.active) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    }
    pointer.active = true;
  };
  window.addEventListener("pointermove", setPointer, { passive: true });
  window.addEventListener(
    "pointerdown",
    (e) => {
      setPointer(e);
      if (reduceMotion || e.target.closest("a, button, .mobile-menu, .menu-overlay")) return;
      ripples.push({ x: (e.clientX - OX) / S, y: (e.clientY - OY) / S, t: now() });
      if (ripples.length > 5) ripples.shift();
    },
    { passive: true }
  );
  window.addEventListener("pointerup", (e) => {
    if (e.pointerType === "touch") pointer.active = false;
  });
  document.documentElement.addEventListener("pointerleave", () => (pointer.active = false));
  window.addEventListener("blur", () => (pointer.active = false));

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    if (reduceMotion || !keys) return;
    if (document.hidden) cancelAnimationFrame(raf);
    else {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  });

  /* ---------- Boot ---------- */
  resize();
  loadField().then(() => {
    if (reduceMotion) frame(0, 0);
    else raf = requestAnimationFrame(loop);
  });
})();
