/* NT — lógica do site (sem dependências) */
{
  const C = window.NT_CONFIG || {};
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const p2 = n => String(n).padStart(2, '0');
  const tcFmt = (sec, fps = 24) => { const f = Math.max(0, Math.floor(sec * fps)); return `${p2(Math.floor(f / (fps * 3600)))}:${p2(Math.floor(f / (fps * 60)) % 60)}:${p2(Math.floor(f / fps) % 60)}:${p2(f % fps)}`; };
  const works = C.trabalhos || [];
  const R = C.redes || {};
  const open = C.comissoesAbertas !== false;

  /* ================= SOM (sintetizado, sem arquivos) ================= */
  const SFX = (() => {
    let ctx = null, on = false, noise = null;
    const init = () => { if (ctx) return; try { ctx = new (window.AudioContext || window.webkitAudioContext)(); const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noise = b; } catch (e) { ctx = null; } };
    const env = (g, t, a, v, r) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + r); };
    const tone = (type, f0, f1, dur, vol) => { if (!on || !ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, 0.005, vol, dur); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.05); };
    const hiss = (f0, f1, dur, vol, q = 1.2) => { if (!on || !ctx) return; const t = ctx.currentTime, s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, dur * 0.3, vol, dur * 0.7); s.connect(bp).connect(g).connect(ctx.destination); s.start(t); s.stop(t + dur + 0.05); };
    return {
      get on() { return on; },
      set(v) { on = v; if (v) { init(); ctx && ctx.resume && ctx.resume(); } store.set('nt-sound', v); $('soundBtn').setAttribute('aria-pressed', String(v)); },
      tick: () => tone('square', 2400, 1800, 0.025, 0.02),
      click: () => tone('sine', 700, 260, 0.08, 0.08),
      whoosh: () => hiss(300, 3200, 0.5, 0.12),
      clap: () => { hiss(2500, 1200, 0.09, 0.35, 0.7); tone('sine', 140, 60, 0.12, 0.25); },
      rewind: () => { tone('sawtooth', 180, 1400, 1.2, 0.035); hiss(800, 4000, 1.2, 0.05, 3); }
    };
  })();
  $('soundBtn').addEventListener('click', () => { SFX.set(!SFX.on); SFX.click(); });

  /* ================= TEXTOS DO CONFIG ================= */
  for (const [d, t] of [['statusDot', 'statusTxt']]) { $(d).classList.toggle('off', !open); $(t).textContent = open ? 'Comissões abertas' : 'Comissões fechadas'; }
  if (C.funcao) $('funcao').textContent = C.funcao;
  if (C.chamada) $('lead').textContent = C.chamada;
  $('bio').innerHTML = (C.sobre || []).map(p => `<p>${esc(p)}</p>`).join('');
  $('valores').textContent = C.valores || '';
  $('year').textContent = new Date().getFullYear();
    $('heroStats').innerHTML = [[works.length, 'projetos'], [(C.ferramentas || []).map(f => ({ 'After Effects': 'AE', 'Photoshop': 'PS', 'Premiere Pro': 'PR', 'Illustrator': 'AI', 'Blender': 'BL' }[f] || f)).join(' · ') || '—', 'ferramentas'], [open ? 'Abertas' : 'Fechadas', 'comissões']]
    .map(([v, l]) => `<div><dt>${esc(l)}</dt><dd>${esc(v)}</dd></div>`).join('');
  const words = ['NT', 'Motion design', ...(C.ferramentas || []), 'Composição', 'Tipografia'];
  const mq = words.map(w => `<span>${esc(w)}</span>`).join('');
  $('mq1').innerHTML = mq.repeat(4);
  $('mq2').innerHTML = ['Comissões ' + (open ? 'abertas' : 'fechadas'), 'Motion design', 'Orçamentos sob consulta'].map(w => `<span>${esc(w)}</span>`).join('').repeat(4);
  $('inspector').innerHTML = [
    ['Nome', esc(C.nome || 'NT')],
    ['Função', esc(C.funcao || 'Editor de vídeo')],
    ['Status', `<span class="dot ${open ? '' : 'off'}"></span> ${open ? 'Comissões abertas' : 'Comissões fechadas'}`],
    ['Especialidade', 'Motion design'],
    ['Ferramentas', `<span class="pills">${(C.ferramentas || []).map(x => `<span>${esc(x)}</span>`).join('')}</span>`],
    ['Projetos', `${works.length}`]
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

  /* ================= PROJETOS ================= */
  const ytId = u => { const m = String(u || '').match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/); return m ? m[1] : null; };
  const thumb = w => { const id = ytId(w.youtube); return id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">` : ''; };
  const workTc = i => tcFmt(i * 37.5);
  $('sampleNote').hidden = !works.some(w => /^Título do projeto/.test(w.titulo));
  $('reel').innerHTML = works.map((w, i) => `
    <button class="work-card reveal" type="button" data-i="${i}" data-cursor="ver">
      <span class="wc-media">${thumb(w)}<span class="num">${p2(i + 1)}</span><span class="wc-tc">${workTc(i)}</span><span class="wc-play"></span></span>
      <span class="wc-info"><span><span class="wc-title">${esc(w.titulo)}</span><span class="meta"><span>${esc(w.cliente)}</span><span>${esc(w.ano)}</span><span>${esc(w.duracao)}</span></span></span></span>
    </button>`).join('') || '<p class="empty">Nenhum projeto cadastrado.</p>';
  const reel = $('reel');
  const cardW = () => (reel.querySelector('.work-card')?.offsetWidth || 400) + 18;
  const reelPos = () => { const i = Math.round(reel.scrollLeft / cardW()); $('reelPos').textContent = `${p2(Math.min(works.length, i + 1))} / ${p2(works.length)}`; };
  $('reelPrev').onclick = () => { reel.scrollBy({ left: -cardW(), behavior: 'smooth' }); SFX.tick(); };
  $('reelNext').onclick = () => { reel.scrollBy({ left: cardW(), behavior: 'smooth' }); SFX.tick(); };
  reel.addEventListener('scroll', reelPos, { passive: true }); reelPos();
  reel.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); $('reelNext').click(); } if (e.key === 'ArrowLeft') { e.preventDefault(); $('reelPrev').click(); } });
  // arrastar o reel com o mouse
  let drag = null, dragged = false;
  reel.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; drag = { x: e.clientX, s: reel.scrollLeft }; dragged = false; });
  addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) { dragged = true; reel.style.scrollSnapType = 'none'; reel.scrollLeft = drag.s - dx; } });
  addEventListener('pointerup', () => { if (!drag) return; drag = null; if (dragged) { const i = Math.round(reel.scrollLeft / cardW()); reel.style.scrollSnapType = ''; reel.scrollTo({ left: i * cardW(), behavior: 'smooth' }); } });
  reel.addEventListener('click', e => { const c = e.target.closest('.work-card'); if (!c || dragged) { dragged = false; return; } openPlayer(+c.dataset.i); });


  /* ================= PLAYER ================= */
  let pIdx = 0, lastFocus = null;
  function showWork(i) {
    pIdx = (i + works.length) % works.length; const w = works[pIdx], id = ytId(w.youtube);
    $('pIdx').textContent = p2(pIdx + 1);
    $('pTitle').textContent = w.titulo;
    $('pMeta').textContent = [w.cliente, w.ano, w.duracao].filter(Boolean).join(' · ');
    $('pScreen').innerHTML = id
      ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${esc(w.titulo)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`
      : `<div class="p-slate"><div><strong>Prévia indisponível</strong><span class="muted">Vídeo em breve</span></div></div>`;
    $('pOpen').hidden = !w.youtube; if (w.youtube) $('pOpen').href = w.youtube;
  }
  function openPlayer(i) {
    if (!works.length) return; lastFocus = document.activeElement; showWork(i);
    $('player').hidden = false; document.body.classList.add('locked'); SFX.whoosh(); $('pClose').focus();
  }
  function closePlayer() { $('player').hidden = true; $('pScreen').innerHTML = ''; document.body.classList.remove('locked'); lastFocus && lastFocus.focus(); }
  $('pClose').onclick = closePlayer;
  $('pPrev').onclick = () => { showWork(pIdx - 1); SFX.tick(); };
  $('pNext').onclick = () => { showWork(pIdx + 1); SFX.tick(); };
  $('player').addEventListener('click', e => { if (e.target === $('player')) closePlayer(); });

  /* ================= COMISSÕES ================= */
  const svcs = C.servicos || [];
  $('services').innerHTML = svcs.map(sv => `<div class="svc reveal"><h3>${esc(sv.nome)}</h3><p>${esc(sv.texto)}</p></div>`).join('');
  $('wizDot').classList.toggle('off', !open); $('wizStatus').textContent = open ? 'Comissões abertas' : 'Comissões fechadas';
  const draft = store.get('nt-order2', {});
  for (const f of ['fIdeia', 'fRefNotes', 'fNome', 'fOnde', 'fUser']) if (draft[f]) $(f).value = draft[f];
  let refs = Array.isArray(draft.refs) && draft.refs.length ? draft.refs : [''];
  const v = f => $(f).value.trim();
  function renderRefs() {
    $('refs').innerHTML = refs.map((r, i) => `<div class="ref"><label class="sr" for="ref${i}">Link ${i + 1}</label><input id="ref${i}" data-i="${i}" type="url" inputmode="url" placeholder="https://" value="${esc(r)}"><button class="icon-btn" type="button" data-del="${i}" aria-label="Remover link ${i + 1}">✕</button></div>`).join('');
  }
  renderRefs();
  $('refs').addEventListener('input', e => { if (e.target.dataset.i) { refs[+e.target.dataset.i] = e.target.value; save(); } });
  $('refs').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; refs.splice(+b.dataset.del, 1); if (!refs.length) refs = ['']; renderRefs(); save(); });
  $('addRef').addEventListener('click', () => { if (refs.length >= 6) return; refs.push(''); renderRefs(); $('ref' + (refs.length - 1)).focus(); SFX.tick(); });
  const msg = () => {
    const links = refs.map(r => r.trim()).filter(Boolean);
    return [`Olá, NT. Gostaria de solicitar um orçamento.`, ``, `Projeto:`, v('fIdeia') || '—', ``,
      `Referências:`, ...(links.length ? links.map(l => `- ${l}`) : ['—']), ...(v('fRefNotes') ? [`Observações: ${v('fRefNotes')}`] : []), ``,
      `Contato: ${v('fNome') || '—'} · ${v('fOnde')}: ${v('fUser') || '—'}`].join('\n');
  };
  function save() { store.set('nt-order2', { fIdeia: $('fIdeia').value, fRefNotes: $('fRefNotes').value, fNome: $('fNome').value, fOnde: $('fOnde').value, fUser: $('fUser').value, refs, step }); }
  let step = Math.min(3, Math.max(0, +draft.step || 0));
  const N = 4;
  function check(s) {
    if (s === 0 && v('fIdeia').length < 10) { $('err0').textContent = 'Descreva o projeto em pelo menos uma frase.'; $('fIdeia').focus(); return false; }
    if (s === 2 && !v('fUser')) { $('err2').textContent = 'Informe um usuário ou endereço para a resposta.'; $('fUser').focus(); return false; }
    $('err0').textContent = $('err2').textContent = ''; return true;
  }
  function go(s, focus = true) {
    step = s;
    document.querySelectorAll('.wiz-step').forEach(f => { f.hidden = +f.dataset.s !== s; });
    document.querySelectorAll('#wizRail li').forEach(li => { const i = +li.dataset.s; li.classList.toggle('on', i === s); li.classList.toggle('done', i < s); li.setAttribute('aria-current', i === s ? 'step' : 'false'); });
    $('wizProg').style.width = ((s + 1) / N * 100) + '%';
    $('wizCount').textContent = `${s + 1} de ${N}`;
    $('wizBack').style.visibility = s === 0 ? 'hidden' : 'visible';
    $('wizNext').hidden = s === N - 1;
    if (s === N - 1) { $('preview').textContent = msg(); $('copied').textContent = ''; }
    if (focus) { const first = document.querySelector(`.wiz-step[data-s="${s}"] textarea, .wiz-step[data-s="${s}"] input, .wiz-step[data-s="${s}"] #copyBtn`); first && first.focus({ preventScroll: true }); }
    save();
  }
  $('wizNext').addEventListener('click', () => { if (!check(step)) return; SFX.tick(); go(step + 1); });
  $('wizBack').addEventListener('click', () => { SFX.tick(); go(step - 1); });
  $('wizRail').addEventListener('click', e => { const li = e.target.closest('li'); if (!li) return; const t = +li.dataset.s; if (t <= step) return go(t); for (let s = step; s < t; s++) if (!check(s)) return go(s); go(t); });
  $('orderForm').addEventListener('input', () => { $('err0').textContent = $('err2').textContent = ''; save(); });
  $('orderForm').addEventListener('submit', e => e.preventDefault());
  $('copyBtn').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(msg()); $('copied').textContent = 'Mensagem copiada. Agora é só colar na DM.'; SFX.click(); }
    catch (e) { $('copied').textContent = 'Não foi possível copiar automaticamente. Selecione o texto acima.'; }
  });
  if (R.x) { $('dmBtn').href = R.x; $('dmBtn').target = '_blank'; $('dmBtn').rel = 'noopener'; }
  go(step, false);

  /* ================= REDES ================= */
  const nets = [['x', 'X / Twitter', 'Abrir perfil ↗'], ['youtube', 'YouTube', 'Abrir canal ↗'], ['instagram', 'Instagram', 'Abrir perfil ↗'], ['tiktok', 'TikTok', 'Abrir perfil ↗'], ['discord', 'Discord', 'Copiar usuário']];
  $('socials').innerHTML = nets.filter(([k]) => R[k]).map(([k, n, a]) => k === 'discord'
    ? `<button class="social reveal" type="button" data-copy="${esc(R[k])}" data-cursor="copiar"><strong>${n}</strong><span>${esc(R[k])} · ${a}</span></button>`
    : `<a class="social reveal" href="${esc(R[k])}" target="_blank" rel="noopener" data-cursor="abrir"><strong>${n}</strong><span>${a}</span></a>`).join('');
  $('socials').addEventListener('click', async e => { const b = e.target.closest('[data-copy]'); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.copy); b.querySelector('span').textContent = 'Copiado'; SFX.tick(); } catch (er) {} });

  /* ================= CAPÍTULOS, MENU E TIMELINE ================= */
  const secs = [...document.querySelectorAll('[data-chapter]')];
  const TOTAL = 180; // a página "dura" 3 minutos na timeline
  $('menuList').innerHTML = secs.map((s, i) => `<li><a href="#${s.id}" data-cursor="ir"><small>${p2(i)}</small>${esc(s.dataset.chapter)}</a></li>`).join('');
  let spans = [];
  function layoutTimeline() {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    spans = secs.map((s, i) => { const a = s.offsetTop, b = i < secs.length - 1 ? secs[i + 1].offsetTop : document.documentElement.scrollHeight; return { a: Math.min(a, max) / max, b: Math.min(b, max) / max }; });
    spans[0].a = 0; spans[spans.length - 1].b = 1;
    $('tlClips').innerHTML = secs.map((s, i) => `<div class="tl-clip" style="flex:${Math.max(0.02, spans[i].b - spans[i].a)}">${esc(s.dataset.chapter)}</div>`).join('');
    onScroll();
  }
  let curChap = -1;
  function onScroll() {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight), k = Math.min(1, Math.max(0, scrollY / max));
    $('tlHead').style.left = (k * 100) + '%'; $('tlTrack').setAttribute('aria-valuenow', Math.round(k * 100));
    const tc = tcFmt(k * TOTAL); $('tlTc').textContent = tc; $('menuTc').textContent = tc;
    let ci = 0; secs.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.45) ci = i; });
    if (ci !== curChap) {
      curChap = ci; const ch = document.querySelector('.chapter'); ch.classList.add('swap');
      setTimeout(() => { $('chapNum').textContent = p2(ci); $('chapName').textContent = secs[ci].dataset.chapter; ch.classList.remove('swap'); }, 180);
      document.querySelectorAll('.tl-clip').forEach((c, i) => c.classList.toggle('on', i === ci));
      document.querySelectorAll('#menuList a').forEach((a, i) => a.classList.toggle('cur', i === ci));
    }
  }
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', layoutTimeline); addEventListener('load', layoutTimeline); setTimeout(layoutTimeline, 50);
  const seek = clientX => { const r = $('tlTrack').getBoundingClientRect(), k = Math.min(1, Math.max(0, (clientX - r.left) / r.width)); scrollTo({ top: k * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }); };
  let scrub = false;
  $('tlTrack').addEventListener('pointerdown', e => { scrub = true; $('tlTrack').setPointerCapture(e.pointerId); seek(e.clientX); SFX.tick(); });
  $('tlTrack').addEventListener('pointermove', e => { if (scrub) seek(e.clientX); });
  $('tlTrack').addEventListener('pointerup', () => { scrub = false; });
  $('tlTrack').addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); const t = secs[Math.min(secs.length - 1, Math.max(0, curChap + d))]; t.scrollIntoView({ behavior: 'smooth' }); } });

  const menu = $('menu'), mb = $('menuBtn');
  function setMenu(o) {
    mb.setAttribute('aria-expanded', String(o)); SFX.whoosh();
    if (o) { menu.hidden = false; requestAnimationFrame(() => menu.classList.add('open')); document.body.classList.add('locked'); }
    else { menu.classList.remove('open'); menu.classList.add('closing'); document.body.classList.remove('locked'); setTimeout(() => { menu.classList.remove('closing'); menu.hidden = true; }, 600); }
  }
  mb.addEventListener('click', () => setMenu(mb.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });

  /* ================= CURSOR ================= */
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine && !reduce) {
    document.body.classList.add('has-cursor');
    const cur = document.querySelector('.cursor'), ring = cur.querySelector('.ring'), dot = cur.querySelector('.cdot'), lab = $('clabel');
    let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
    addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; }, { passive: true });
    addEventListener('pointerdown', () => cur.classList.add('down')); addEventListener('pointerup', () => cur.classList.remove('down'));
    document.addEventListener('pointerover', e => {
      const h = e.target.closest('[data-cursor],a,button,.chip,input,select,textarea');
      cur.classList.toggle('hot', !!h && !h.matches('input,select,textarea'));
      lab.textContent = h ? (h.dataset.cursor || (h.tagName === 'A' ? 'abrir' : '')) : '';
      if (h && h.matches('.chip,.icon-btn,nav a,.btn')) SFX.tick();
    });
    const loop = () => { rx += (mx - rx) * 0.2; ry += (my - ry) * 0.2; ring.style.transform = `translate(${rx}px,${ry}px)`; dot.style.transform = lab.style.transform = `translate(${mx}px,${my}px)`; requestAnimationFrame(loop); };
    loop();
  }

  /* ================= REVELAÇÕES E TEXTO EMBARALHADO ================= */
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=<>/';
  const scramble = el => {
    const final = el.dataset.final || (el.dataset.final = el.textContent); if (reduce) { el.textContent = final; return; }
    const t0 = performance.now(), D = 700;
    const step = now => { const k = Math.min(1, (now - t0) / D), n = Math.floor(k * final.length);
      el.textContent = final.slice(0, n) + [...final.slice(n)].map(ch => ch === ' ' ? ' ' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join('');
      if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  document.querySelectorAll('.inspector,.wiz').forEach(el => el.classList.add('reveal'));
  const revealIO = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; const el = e.target; revealIO.unobserve(el);
    if (el.matches('[data-scramble]')) scramble(el); else el.classList.add('in');
  }), { threshold: 0.15 });
  document.querySelectorAll('.reveal,[data-scramble]').forEach((el, i) => { if (el.classList.contains('reveal')) el.style.transitionDelay = ((i % 4) * 70) + 'ms'; revealIO.observe(el); });

  /* ================= TIMECODES ================= */
  const t0 = performance.now();
  const clocks = () => { const s = (performance.now() - t0) / 1000, tc = tcFmt(s); $('monTc').textContent = tc; $('footTc').textContent = tc; requestAnimationFrame(clocks); };
  requestAnimationFrame(clocks);

  /* ================= REBOBINAR ================= */
  $('rewind').addEventListener('click', () => {
    const y0 = scrollY, D = reduce ? 1 : Math.min(1600, 500 + y0 / 4), st = performance.now(), vhs = $('vhs');
    vhs.classList.add('on'); SFX.rewind(); document.documentElement.style.scrollBehavior = 'auto';
    const step = now => { const k = Math.min(1, (now - st) / D), e = k * k * (3 - 2 * k); scrollTo(0, y0 * (1 - e)); $('vhsTc').textContent = tcFmt((1 - e) * TOTAL);
      if (k < 1) requestAnimationFrame(step); else { vhs.classList.remove('on'); document.documentElement.style.scrollBehavior = ''; SFX.clap(); glitch(); } };
    requestAnimationFrame(step);
  });

  /* ================= GLITCH DO NOME ================= */
  const gEl = document.querySelector('.glitch');
  function glitch() { gEl.classList.remove('on'); void gEl.offsetWidth; gEl.classList.add('on'); setTimeout(() => gEl.classList.remove('on'), 800); }
  if (!reduce) setInterval(() => { if (!document.hidden && scrollY < innerHeight) glitch(); }, 6500);

  /* ================= ANIMAÇÃO DO HERO ================= */
  const box = $('heroBox');
  let heroReady = false;
  const mountHero = () => { if (heroReady) return; heroReady = true;
    if (window.mountNTHero && window.DEAZ_ASSETS) window.mountNTHero(box).catch(() => box.classList.add('hero-failed')); else box.classList.add('hero-failed'); };
  const dataLoaded = () => !!window.DEAZ_ASSETS;
  const waitData = setInterval(() => { if (dataLoaded()) { clearInterval(waitData); mountHero(); } }, 60);
  setTimeout(() => { if (!dataLoaded()) { clearInterval(waitData); box.classList.add('hero-failed'); } }, 30000);

  /* ================= INTRO / CLAQUETE ================= */
  const intro = $('intro');
  let pct = 0, done = false, entered = false;
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  let fontsOk = false; fontsReady.then(() => fontsOk = true); setTimeout(() => fontsOk = true, 2500);
  const scenes = ['Carregando', 'Carregando composições', 'Preparando prévia', 'Finalizando', 'Pronto'];
  const loadTick = () => {
    const ready = (dataLoaded() || performance.now() > 30000) && fontsOk, target = ready ? 100 : 88;
    pct += (target - pct) * (ready ? 0.18 : 0.035) + (ready ? 0.6 : 0);
    pct = Math.min(target, pct);
    $('loadBar').style.width = pct + '%'; $('loadPct').textContent = p2(Math.floor(pct)) + '%';
    $('slateScene').textContent = p2(Math.floor(pct / 25));
    $('slateStatus').textContent = scenes[Math.min(4, Math.floor(pct / 22))];
    if (pct >= 99.5 && !done) { done = true; $('loadPct').textContent = '100%'; $('enterBox').classList.add('ready'); $('slateStatus').textContent = scenes[4]; $('enterSound').focus(); return; }
    if (!done) requestAnimationFrame(loadTick);
  };
  requestAnimationFrame(loadTick);
  function enter(withSound) {
    if (entered) return; entered = true;
    SFX.set(!!withSound);
    const slate = intro.querySelector('.slate');
    slate.classList.add('clap'); setTimeout(() => { slate.classList.add('shut'); SFX.clap(); }, 220);
    setTimeout(() => { intro.classList.add('closing'); SFX.whoosh(); }, 520);
    setTimeout(() => {
      document.body.classList.remove('locked'); intro.classList.add('gone');
      box.classList.add('booting'); glitch(); layoutTimeline();
      setTimeout(() => { intro.remove(); box.classList.remove('booting'); }, 900);
    }, 1000);
  }
  $('enterSound').onclick = () => enter(true);
  $('enterMute').onclick = () => enter(false);

  /* ================= TECLADO ================= */
  addEventListener('keydown', e => {
    if (!entered && document.body.contains(intro)) { if (e.key === 'Escape') enter(false); if (e.key === 'Enter' && done && !e.target.closest('button')) enter(true); return; }
    if (e.key === 'Escape') { if (!$('player').hidden) closePlayer(); else if (mb.getAttribute('aria-expanded') === 'true') setMenu(false); }
    if (!$('player').hidden) { if (e.key === 'ArrowRight') $('pNext').click(); if (e.key === 'ArrowLeft') $('pPrev').click(); }
  });
}
