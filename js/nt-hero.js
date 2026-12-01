/* NT — animação do hero: mini runtime WebGL para atlas/esqueleto no formato Spine 4.1 */
/* ============================================================================
   Mini runtime WebGL para o subconjunto Spine 4.1 usado aqui
   - atlas de texto + páginas de imagem
   - ossos (x,y,rotation,scale) e timelines rotate/translate/scale/rgba (linear)
   - cada region attachment vira uma malha em grade (mesh) para permitir deformação
   - "look": deformação procedural da cabeça: os vértices perto da cabeça são
     girados sobre uma esfera (yaw/pitch) com profundidade por camada (paralaxe)
   ============================================================================ */
let ASSETS = null;

function parseAtlas(text) {
  const pages = [], regions = {}; let page = null; const L = text.split(/\r?\n/);
  for (let i = 0; i < L.length; i++) {
    const line = L[i].trim();
    if (!line) { page = null; continue; }
    if (!page) { page = { file: line }; pages.push(page); continue; }
    if (line.includes(':')) { const [k, v] = line.split(':'); if (k === 'size') page.size = v.split(',').map(Number); continue; }
    const r = { page, name: line };
    while (i + 1 < L.length && L[i + 1].includes(':')) {
      const [k, v] = L[++i].trim().split(':');
      if (k === 'bounds') [r.x, r.y, r.w, r.h] = v.split(',').map(Number);
    }
    regions[line] = r;
  }
  return { pages, regions };
}
const loadImage = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('imagem ' + src.slice(0, 40))); im.src = src; });

class Skeleton {
  constructor(d) {
    this.data = d;
    this.bones = d.bones.map(b => ({ name: b.name, parent: b.parent || null, sx: b.x || 0, sy: b.y || 0, srot: b.rotation || 0,
      ssx: b.scaleX ?? 1, ssy: b.scaleY ?? 1, x: 0, y: 0, rot: 0, scx: 1, scy: 1, a: 1, b: 0, c: 0, d: 1, wx: 0, wy: 0 }));
    this.boneMap = Object.fromEntries(this.bones.map(b => [b.name, b]));
    for (const b of this.bones) b.parentRef = b.parent ? this.boneMap[b.parent] : null;
    this.slots = d.slots.map(s => ({ ...s, boneRef: this.boneMap[s.bone], color: [1, 1, 1, 1] }));
    this.skin = d.skins[0].attachments;
    this.extra = {}; // ajustes extras por osso (olhar do mouse)
  }
  setup() { for (const b of this.bones) { b.x = b.sx; b.y = b.sy; b.rot = b.srot; b.scx = b.ssx; b.scy = b.ssy; } for (const s of this.slots) s.color = [1, 1, 1, 1]; }
  updateWorld() {
    for (const b of this.bones) {
      const r = b.rot * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
      const la = cos * b.scx, lb = -sin * b.scy, lc = sin * b.scx, ld = cos * b.scy, p = b.parentRef;
      if (!p) { b.a = la; b.b = lb; b.c = lc; b.d = ld; b.wx = b.x; b.wy = b.y; continue; }
      b.wx = p.a * b.x + p.b * b.y + p.wx; b.wy = p.c * b.x + p.d * b.y + p.wy;
      b.a = p.a * la + p.b * lc; b.b = p.a * lb + p.b * ld; b.c = p.c * la + p.d * lc; b.d = p.c * lb + p.d * ld;
    }
  }
}
function sample(keys, t, f) {
  const tm = k => k.time || 0;
  if (t <= tm(keys[0])) return f.map(x => keys[0][x]);
  for (let i = 0; i < keys.length - 1; i++) { const a = keys[i], b = keys[i + 1];
    if (t <= tm(b)) { const u = (t - tm(a)) / (tm(b) - tm(a) || 1); return f.map(x => a[x] + (b[x] - a[x]) * u); } }
  return f.map(x => keys[keys.length - 1][x]);
}
const hex = h => [0, 2, 4, 6].map(i => parseInt(h.substr(i, 2), 16) / 255);
function applyAnimation(sk, anim, t) {
  sk.setup();
  for (const [bn, tl] of Object.entries(anim.bones || {})) { const b = sk.boneMap[bn];
    if (tl.rotate) b.rot = b.srot + sample(tl.rotate, t, ['value'])[0];
    if (tl.translate) { const [x, y] = sample(tl.translate, t, ['x', 'y']); b.x = b.sx + x; b.y = b.sy + y; }
    if (tl.scale) { const [x, y] = sample(tl.scale, t, ['x', 'y']); b.scx = b.ssx * x; b.scy = b.ssy * y; } }
  for (const [sn, tl] of Object.entries(anim.slots || {})) { const s = sk.slots.find(s => s.name === sn);
    if (tl.rgba) s.color = sample(tl.rgba.map(k => { const c = hex(k.color); return { time: k.time || 0, r: c[0], g: c[1], b: c[2], a: c[3] }; }), t, ['r', 'g', 'b', 'a']); }
}
function animDuration(a) { let d = 0; for (const o of [a.bones, a.slots]) for (const tl of Object.values(o || {})) for (const ks of Object.values(tl)) for (const k of ks) d = Math.max(d, k.time || 0); return d; }

// ---------------- WebGL ----------------
const VS = `attribute vec2 aPos; attribute vec2 aUV; uniform vec4 uCam; varying vec2 vUV;
void main(){ vUV=aUV; gl_Position=vec4(aPos.x*uCam.x+uCam.z, aPos.y*uCam.y+uCam.w, 0.0, 1.0); }`;
const FS = `precision mediump float; varying vec2 vUV; uniform sampler2D uTex; uniform vec4 uColor; uniform float uCut;
void main(){ vec4 c = texture2D(uTex, vUV); if (c.a < uCut) discard; gl_FragColor = c * uColor; }`;

window.mountNTHero = async function (box) {
  ASSETS = window.DEAZ_ASSETS;
  const cv = document.createElement('canvas'), ov = document.createElement('canvas'), octx = ov.getContext('2d');
  cv.className = 'hero-gl'; ov.className = 'hero-ov'; box.append(cv, ov);
  try {
    const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true, stencil: true });
    if (!gl) throw new Error('WebGL indisponível neste navegador');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    const aPos = gl.getAttribLocation(prog, 'aPos'), aUV = gl.getAttribLocation(prog, 'aUV');
    const uCam = gl.getUniformLocation(prog, 'uCam'), uColor = gl.getUniformLocation(prog, 'uColor'), uCut = gl.getUniformLocation(prog, 'uCut');
    gl.enableVertexAttribArray(aPos); gl.enableVertexAttribArray(aUV); gl.enable(gl.BLEND);

    const atlas = parseAtlas(ASSETS.atlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    await Promise.all(atlas.pages.map(async p => {
      const img = await loadImage(ASSETS.images[p.file] || ('./assets/' + p.file));
      p.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      p.W = img.width; p.H = img.height;
    }));

    const sd = ASSETS.skeleton, LOOK = ASSETS.look;
    const sk = new Skeleton(sd), anim = sd.animations.idle, dur = animDuration(anim);
    const headBone = sk.boneMap.head;

    // malha em grade para cada attachment (células ~32 unidades nas partes perto da cabeça)
    const meshes = sk.slots.map(s => {
      const att = sk.skin[s.name][s.attachment], reg = atlas.regions[s.attachment];
      const depth = LOOK.depth[s.name];
      const hairM = s.name.match(/^(?:outline_)?hair_(\d)$/);
      const isCloth = s.name === LOOK.cloth.slot, isChain = LOOK.chain.slots.includes(s.name);
      const deform = depth !== undefined || s.name.startsWith('outline') || (LOOK.weight[s.name] !== undefined) || isCloth || isChain;
      const cell = deform ? 30 : 1e9;
      const nx = Math.max(1, Math.min(48, Math.ceil(att.width / cell))), ny = Math.max(1, Math.min(48, Math.ceil(att.height / cell)));
      const local = [], uv = [], idx = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const u = i / nx, v = j / ny;
        local.push(att.x - att.width / 2 + u * att.width, att.y + att.height / 2 - v * att.height);
        uv.push((reg.x + u * reg.w) / reg.page.W, (reg.y + v * reg.h) / reg.page.H);
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      const n = local.length / 2;
      // cabelo: distância de cada vértice até a raiz (origem do osso) para curvar mais na ponta
      let hairS = null;
      if (hairM) { hairS = new Float32Array(n); let mx = 1; for (let i = 0; i < n; i++) { hairS[i] = Math.hypot(local[2 * i], local[2 * i + 1]); mx = Math.max(mx, hairS[i]); } for (let i = 0; i < n; i++) hairS[i] /= mx; }
      const m = { hairS, hairK: hairM ? +hairM[1] : 0, isCloth, isChain,
        hairAmp: hairM ? (LOOK.bangs.includes('hair_' + hairM[1]) ? 5.0 : 2.6) : 0, slot: s, reg, deform, depth: depth ?? 0, nx, ny, local: new Float32Array(local), world: new Float32Array(n * 2),
        vb: gl.createBuffer(), ub: gl.createBuffer(), ib: gl.createBuffer(), count: idx.length,
        isIris: LOOK.iris.includes(s.name), isBg: LOOK.bgSlots.includes(s.name),
        weight: LOOK.weight[s.name] ?? 1, isMouth: LOOK.mouth.slots.includes(s.name),
        isMask: Object.values(LOOK.masks).includes(s.name),
        stencilRef: Object.values(LOOK.masks).indexOf(s.name) + 1 || (LOOK.masks[s.name] ? Object.values(LOOK.masks).indexOf(LOOK.masks[s.name]) + 1 : 0) };
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ub); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferData(gl.ARRAY_BUFFER, m.world.byteLength, gl.DYNAMIC_DRAW);
      return m;
    });

    // ---------- brilhos do pingente (textura gerada em canvas) ----------
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sx2 = sc.getContext('2d');
    const rg = sx2.createRadialGradient(64, 64, 0, 64, 64, 40); rg.addColorStop(0, 'rgba(255,255,255,0.95)'); rg.addColorStop(0.25, 'rgba(235,240,255,0.45)'); rg.addColorStop(1, 'rgba(220,230,255,0)');
    sx2.fillStyle = rg; sx2.fillRect(0, 0, 128, 128);
    sx2.fillStyle = '#fff';
    for (const [w0, l0, r0] of [[5, 62, 0], [3, 34, Math.PI / 4]]) { sx2.save(); sx2.translate(64, 64); sx2.rotate(r0);
      for (let q = 0; q < 4; q++) { sx2.rotate(Math.PI / 2); sx2.beginPath(); sx2.moveTo(-w0, 0); sx2.quadraticCurveTo(0, -w0 * 0.6, 0, -l0); sx2.quadraticCurveTo(0, -w0 * 0.6, w0, 0); sx2.closePath(); sx2.fill(); }
      sx2.restore(); }
    const spTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, spTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const spVB = gl.createBuffer(), spUB = gl.createBuffer(), spIB = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, spUB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spIB); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 2, 1, 3]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, spVB); gl.bufferData(gl.ARRAY_BUFFER, 32, gl.DYNAMIC_DRAW);
    const CH = LOOK.chain, chainBone = sk.boneMap.chains;
    const sparkLocal = CH.sparkles.map(([x, y, size, ph]) => ({ x: x - CH.anchor[0], y: y - CH.anchor[1], size, ph }));
    let chTheta = 0, chOmega = 0, prevAx = null, prevAy = null;

    // ---------- câmera ----------
    const Wc = 1750, Hc = 1950, cam = LOOK.camera; // coordenadas de pixel (meia resolução) da arte
    const ZOOM = 1.04; let dpr = 1, VW = 1, VH = 1, k = 1, fk = 1, ox = 0, oy = 0, fr = { x: 0, y: 0, w: 1, h: 1 };
    function resize() {
      const rc = box.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2); VW = Math.max(1, rc.width); VH = Math.max(1, rc.height);
      for (const c of [cv, ov]) { c.width = Math.round(VW * dpr); c.height = Math.round(VH * dpr); }
      // enquadra o personagem: altura do topo da mão até a base; largura mínima para o tronco estendido
      // quadro da arte centralizado na tela, com leve zoom para esconder as bordas quando partes se mexem
      // a arte cobre a caixa inteira (como object-fit: cover), centrada no rosto
      k = Math.max(VW / Wc, VH / Hc) * ZOOM; fk = k;
      ox = VW / 2; oy = Math.min(Hc * k, Math.max(VH, VH / 2 + 1080 * k));
      fr = { x: 0, y: 0, w: VW, h: VH };
    }
    const boxRO = new ResizeObserver(resize); boxRO.observe(box); resize();
    let onScreen = true; const boxIO = new IntersectionObserver(es => { onScreen = es[0].isIntersecting; }); boxIO.observe(box);
    // mundo Spine (origem = base-centro da arte, y para cima) -> tela em px CSS
    const toScreen = (x, y) => [ox + x * k, oy - y * k];

    // ---------- interação ----------
    let mouse = null, lookOn = true, lookAmt = 1, lx = 0, ly = 0;
    addEventListener('pointermove', e => { mouse = [e.clientX, e.clientY]; });
    addEventListener('pointerdown', e => { mouse = [e.clientX, e.clientY]; });
    document.addEventListener('pointerleave', () => { mouse = null; });
    addEventListener('blur', () => { mouse = null; });
    let playing = true, speed = 1, showWire = false, showBones = false, t = 0, last = performance.now();

    const sstep = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
    const DEG = Math.PI / 180;

    function frame(now) {
      if (!onScreen) { last = now; requestAnimationFrame(frame); return; }
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (playing) t = (t + dt * speed) % dur;
      applyAnimation(sk, anim, t);

      // alvo do olhar a partir da posição do mouse relativa à cabeça na tela
      sk.updateWorld();
      const hcX = headBone.a * LOOK.center[0] + headBone.b * LOOK.center[1] + headBone.wx;
      const hcY = headBone.c * LOOK.center[0] + headBone.d * LOOK.center[1] + headBone.wy;
      if (mouse !== 'fixed') {
        let tx = 0, ty = 0;
        if (mouse && lookOn) {
          const rc = box.getBoundingClientRect(), [sx, sy] = toScreen(hcX, hcY);
          tx = Math.tanh((mouse[0] - rc.left - sx) / (innerWidth * 0.3)); ty = Math.tanh(-(mouse[1] - rc.top - sy) / (innerHeight * 0.3));
        }
        const e = 1 - Math.exp(-dt * 5);
        lx += (tx * lookAmt - lx) * e; ly += (ty * lookAmt - ly) * e;
      }
      // ossos reagem um pouco também (inclinação e leve deslocamento)
      sk.boneMap.head.rot += -lx * 2.2 + ly * 0.4;  sk.boneMap.head.x += lx * 6; sk.boneMap.head.y += ly * 4;
      sk.boneMap.neck.rot += -lx * 0.6; sk.boneMap.body.rot += -lx * 0.35;
      for (let i = 1; i <= 8; i++) sk.boneMap['hair_' + i].rot += lx * 1.2; // cabelo "atrasa" o movimento
      sk.updateWorld();
      const cX = headBone.a * LOOK.center[0] + headBone.b * LOOK.center[1] + headBone.wx;
      const cY = headBone.c * LOOK.center[0] + headBone.d * LOOK.center[1] + headBone.wy;
      // boca: abre e fecha devagar, no ritmo do idle (ciclo de 4 s, suave nas pontas)
      const MC = LOOK.mouth.center;
      const mX = headBone.a * MC[0] + headBone.b * MC[1] + headBone.wx, mY = headBone.c * MC[0] + headBone.d * MC[1] + headBone.wy;
      const ph = t / dur, smile = 0;
      const open = Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * ph), 1.5) * 0.9;
      const mrx = LOOK.mouth.rx, mry = LOOK.mouth.ry;
      const R = LOOK.radius, yaw = lx * LOOK.yaw * DEG, pitch = ly * LOOK.pitch * DEG;
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), spt = Math.sin(pitch);

      // deslocamento da esfera do olhar num ponto (usado para prender o colar ao pescoço)
      const lookDisp = (x, y, depth) => {
        const u = (x - cX) / R, v = (y - cY) / R, r2 = u * u + v * v, w = 1 - sstep(0.7, 1.65, Math.sqrt(r2));
        if (w <= 0) return [0, 0];
        const z = Math.sqrt(Math.max(0, 1 - Math.min(r2, 1))) * 0.85 + depth;
        const u2 = u * cyw + z * syw, z1 = -u * syw + z * cyw, v2 = v * cp + z1 * spt;
        return [(u2 - u) * R * w, (v2 - v) * R * w];
      };
      // colar: pêndulo com mola, preso no pescoço; balança com o movimento da cabeça
      const Ax = chainBone.wx, Ay = chainBone.wy, [Dx, Dy] = lookDisp(Ax, Ay, -0.05);
      const ax = Ax + Dx;
      if (prevAx !== null && dt > 0) {
        const vA = (ax - prevAx) / dt;
        chOmega += (-26 * chTheta - 3.0 * chOmega - vA * 0.9) * dt;
        chTheta += chOmega * dt; chTheta = Math.max(-9, Math.min(9, chTheta));
      }
      prevAx = ax;
      const chainXform = (wx, wy) => {
        const s2 = Math.min(1, Math.max(0, (Ay - wy) / CH.len)), ang = chTheta * Math.pow(s2, 1.1) * DEG;
        const ca = Math.cos(ang), sa = Math.sin(ang), rx = wx - Ax, ry = wy - Ay;
        return [Ax + rx * ca - ry * sa + Dx * (1 - 0.5 * s2), Ay + rx * sa + ry * ca + Dy * (1 - 0.5 * s2)];
      };
      const drawSparkles = () => {
        gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.uniform1f(uCut, 0); gl.blendFunc(gl.ONE, gl.ONE); gl.bindTexture(gl.TEXTURE_2D, spTex);
        for (const sp of sparkLocal) {
          const bx = chainBone.a * sp.x + chainBone.b * sp.y + chainBone.wx, by = chainBone.c * sp.x + chainBone.d * sp.y + chainBone.wy;
          const [px, py] = chainXform(bx, by);
          const I = Math.pow(Math.max(0, Math.sin(2 * Math.PI * (t / dur) * 2 + sp.ph)), 6);
          if (I < 0.01) continue;
          const sz = sp.size * (0.55 + 0.65 * I), r = t * 0.9 + sp.ph, c = Math.cos(r) * sz, s = Math.sin(r) * sz;
          const q = new Float32Array([px - c + s, py - s - c, px + c + s, py + s - c, px - c - s, py - s + c, px + c - s, py + s + c]);
          gl.uniform4f(uColor, 0.92 * I, 0.95 * I, 1.0 * I, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, spVB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, q); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, spUB); gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spIB); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
        }
      };

      gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.STENCIL_TEST);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.round(fr.x * dpr), Math.round((VH - fr.y - fr.h) * dpr), Math.round(fr.w * dpr), Math.round(fr.h * dpr));
      gl.uniform4f(uCam, 2 * k / VW, 2 * k / VH, 2 * ox / VW - 1, 1 - 2 * oy / VH);
      octx.setTransform(dpr, 0, 0, dpr, 0, 0); octx.clearRect(0, 0, VW, VH);

      for (const m of meshes) {
        const s = m.slot, b = s.boneRef, L = m.local, Wd = m.world, n = L.length / 2;
        for (let i = 0; i < n; i++) {
          const x = L[2 * i], y = L[2 * i + 1];
          let wx = b.a * x + b.b * y + b.wx, wy = b.c * x + b.d * y + b.wy;
          if (m.hairS) {
            // franja/mechas: curva ondulante que se propaga da raiz até a ponta
            const s2 = m.hairS[i], ang = m.hairAmp * Math.pow(s2, 1.3) * Math.sin(2 * Math.PI * t / dur - (1.1 + 0.22 * m.hairK) - s2 * 1.6) * DEG;
            const ca = Math.cos(ang), sa = Math.sin(ang), rx = wx - b.wx, ry = wy - b.wy;
            wx = b.wx + rx * ca - ry * sa; wy = b.wy + rx * sa + ry * ca;
          }
          if (m.isCloth) {
            // pano pendurado: preso no topo, ondula mais embaixo
            const s2 = Math.min(1, Math.max(0, (LOOK.cloth.top - wy) / LOOK.cloth.len));
            const ph2 = 2 * Math.PI * t / dur;
            wx += 11 * Math.pow(s2, 1.4) * Math.sin(ph2 - s2 * 2.4) + 3 * s2 * s2 * Math.sin(2 * ph2 - s2 * 3.0);
            wy += 2.5 * s2 * Math.sin(ph2 - 0.8 - s2 * 2.4);
          }
          if (m.isMouth) {
            const dx = wx - mX, dy = -(wy - mY); // y de imagem (para baixo)
            const ex = Math.exp(-(dx / mrx) * (dx / mrx));
            const wl = sstep(-12, 18, dy) * Math.exp(-Math.pow(Math.max(0, dy - 45) / 110, 2));
            const wu = sstep(12, -14, dy) * Math.exp(-Math.pow(Math.min(0, dy + 25) / 45, 2));
            const wc = Math.exp(-Math.pow((Math.abs(dx) - 140) / 70, 2)) * Math.exp(-(dy / 45) * (dy / 45));
            const ddy = (open * 9 * wl - open * 2.5 * wu) * ex - smile * 5 * wc;
            const ddx = smile * 4 * Math.sign(dx) * wc;
            wx += ddx; wy -= ddy;
          }
          if (m.isChain) { const r2 = chainXform(wx, wy); wx = r2[0]; wy = r2[1]; }
          else if (m.deform) {
            // rotação sobre uma esfera centrada na cabeça + paralaxe por profundidade de camada
            const u = (wx - cX) / R, v = (wy - cY) / R, r2 = u * u + v * v, r = Math.sqrt(r2);
            const w = (1 - sstep(0.7, 1.65, r)) * m.weight;
            if (w > 0) {
              const z = Math.sqrt(Math.max(0, 1 - Math.min(r2, 1))) * 0.85 + m.depth;
              const u2 = u * cyw + z * syw, z1 = -u * syw + z * cyw;
              const v2 = v * cp + z1 * spt;
              wx += (u2 - u) * R * w; wy += (v2 - v) * R * w;
            }
            if (m.isIris) { wx += lx * LOOK.iris_move[0]; wy += ly * LOOK.iris_move[1]; }
          } else if (m.isBg) { wx -= lx * 22; wy -= ly * 12; }
          Wd[2 * i] = wx; Wd[2 * i + 1] = wy;
        }
        if (m.isMask) { // escreve só no stencil
          gl.colorMask(false, false, false, false); gl.stencilFunc(gl.ALWAYS, m.stencilRef, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        } else if (m.isIris) { gl.stencilFunc(gl.EQUAL, m.stencilRef, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); }
        else { gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); }
        gl.uniform1f(uCut, m.isMask ? 0.5 : 0.0);
        const add = s.blend === 'additive', a = m.isMask ? 1 : s.color[3];
        gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform4f(uColor, s.color[0] * a, s.color[1] * a, s.color[2] * a, add ? 0 : a);
        gl.bindTexture(gl.TEXTURE_2D, m.reg.page.tex);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, Wd); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.ub); gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
        if (m.isMask) gl.colorMask(true, true, true, true);
        if (s.name === 'chains') drawSparkles();
        if (showWire && m.deform && !s.name.startsWith('outline')) {
          octx.strokeStyle = 'rgba(106,166,255,.35)'; octx.lineWidth = 0.6; octx.beginPath();
          for (let j = 0; j <= m.ny; j++) for (let i = 0; i <= m.nx; i++) {
            const q = j * (m.nx + 1) + i, [px, py] = toScreen(Wd[2 * q], Wd[2 * q + 1]);
            if (i < m.nx) { const [qx, qy] = toScreen(Wd[2 * q + 2], Wd[2 * q + 3]); octx.moveTo(px, py); octx.lineTo(qx, qy); }
            if (j < m.ny) { const q2 = q + m.nx + 1, [qx, qy] = toScreen(Wd[2 * q2], Wd[2 * q2 + 1]); octx.moveTo(px, py); octx.lineTo(qx, qy); }
          }
          octx.stroke();
        }
      }
      if (showBones) {
        octx.lineWidth = 1.5;
        for (const b of sk.bones) {
          const [x, y] = toScreen(b.wx, b.wy);
          if (b.parentRef) { const [px, py] = toScreen(b.parentRef.wx, b.parentRef.wy); octx.strokeStyle = 'rgba(106,166,255,.85)'; octx.beginPath(); octx.moveTo(px, py); octx.lineTo(x, y); octx.stroke(); }
          octx.fillStyle = '#ff5a7a'; octx.beginPath(); octx.arc(x, y, 4, 0, 7); octx.fill();
        }
        const [hx, hy] = toScreen(cX, cY); octx.strokeStyle = 'rgba(255,214,112,.7)'; octx.beginPath(); octx.arc(hx, hy, R * k, 0, 7); octx.stroke();
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  } catch (e) { box.classList.add('hero-failed'); console.error(e); }
};
