/* main.js — simplified sketchbook shell: spacious 12-face (or 24-face) grid,
   hover highlight, swatch controls, and 3D spin focus card with prev/next + PNG/SVG export. */
(function () {
  'use strict';
  const Rng = window.DoodlyRandom.Rng;
  const hashSeed = window.DoodlyRandom.hashSeed;
  const hashString = window.DoodlyRandom.hashString;
  const Face = window.DoodlyFace;

  const canvas = document.getElementById('sheet');
  const ctx = canvas.getContext('2d');
  const modal = document.getElementById('modal');
  const modalCanvas = document.getElementById('modal-canvas');
  const modalCaption = document.getElementById('modal-caption');
  const modalPrevBtn = document.getElementById('modal-prev-btn');
  const modalNextBtn = document.getElementById('modal-next-btn');
  const modalShareBtn = document.getElementById('modal-share-btn');
  const modalGifBtn = document.getElementById('modal-gif-btn');
  const modalHint = document.getElementById('modal-hint');
  const animBtns = document.querySelectorAll('[data-anim]');
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');
  const pageLabel = document.getElementById('page-label');
  const densityBtn = document.getElementById('density-btn');
  const nameForm = document.getElementById('name-form');
  const nameInput = document.getElementById('name-input');
  const inkButtons = document.querySelectorAll('.swatch.ink');
  const paperButtons = document.querySelectorAll('.swatch.paper');

  const state = {
    masterSeed: (Math.random() * 0xffffffff) >>> 0,
    page: 0,
    count: 12,
    ink: 'graphite',
    paper: 'cream',
    hoverIndex: -1,
    gaze: null,
    faces: []
  };

  // ---------- seed, name & page <-> URL hash --------------------------

  let pendingName = null;

  function seedFromHash() {
    const raw = location.hash || '';
    const nameMatch = raw.match(/^#name\/(.+)$/i);
    if (nameMatch) {
      try {
        pendingName = decodeURIComponent(nameMatch[1]).trim();
      } catch (e) {
        pendingName = nameMatch[1].trim();
      }
      return;
    }
    const m = raw.match(/(\d+)(?:[\/:](\d+))?/);
    if (m) {
      state.masterSeed = parseInt(m[1], 10) >>> 0;
      if (m[2]) state.page = Math.max(0, parseInt(m[2], 10) - 1);
    }
  }

  function updateHash() {
    try {
      history.replaceState(null, '', '#' + state.masterSeed + '/' + (state.page + 1));
    } catch (e) { /* file:// */ }
  }

  function setNameHash(name) {
    try {
      history.replaceState(null, '', '#name/' + encodeURIComponent(name));
    } catch (e) { /* file:// */ }
  }

  // ---------- paper & grid --------------------------------------------

  function drawPaper(w, h) {
    ctx.fillStyle = Face.PAPERS[state.paper];
    ctx.fillRect(0, 0, w, h);

    const rng = new Rng((state.masterSeed ^ 0x51ED270B) >>> 0);
    const ink = Face.INKS[state.ink];
    ctx.fillStyle = ink;
    const dots = Math.floor((w * h) / 2600);
    for (let i = 0; i < dots; i++) {
      ctx.globalAlpha = 0.018 + rng.next() * 0.032;
      ctx.fillRect(rng.next() * w, rng.next() * h, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function layout(w, h) {
    const pad = 16;
    const innerW = w - pad * 2;
    const innerH = h - pad * 2;
    const cols = state.count === 12
      ? (w < 640 ? 3 : 4)
      : (w < 640 ? 4 : 6);
    const rows = Math.ceil(state.count / cols);
    const cellW = innerW / cols;
    const cellH = innerH / rows;
    const scale = Math.min(cellW / (Face.BOX_W + 22), cellH / (Face.BOX_H + 22));
    const faces = [];
    const base = state.page * state.count;

    for (let i = 0; i < state.count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const bw = Face.BOX_W * scale;
      const bh = Face.BOX_H * scale;
      faces.push({
        seed: hashSeed(state.masterSeed, base + i),
        cellX: pad + col * cellW,
        cellY: pad + row * cellH,
        cellW: cellW,
        cellH: cellH,
        x: pad + col * cellW + (cellW - bw) / 2,
        y: pad + row * cellH + (cellH - bh) / 2,
        w: bw,
        h: bh,
        scale: scale,
        recipe: null
      });
    }
    return faces;
  }

  function render() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    if (w < 10 || h < 10) return;

    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    drawPaper(w, h);
    state.faces = layout(w, h);

    for (let i = 0; i < state.faces.length; i++) {
      const f = state.faces[i];
      f.recipe = Face.makeRecipe(new Rng(f.seed), f.seed);

      if (i === state.hoverIndex) {
        ctx.save();
        ctx.strokeStyle = Face.INKS[state.ink];
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.roundRect(f.cellX + 6, f.cellY + 6, f.cellW - 12, f.cellH - 12, 10);
        ctx.stroke();
        ctx.restore();
      }

      Face.drawFace(ctx, f.recipe, f.seed, {
        x: f.x, y: f.y, scale: f.scale,
        ink: Face.INKS[state.ink], paper: Face.PAPERS[state.paper]
      });
    }
  }

  function regenerate(newSeed) {
    state.masterSeed = (newSeed != null ? newSeed : Math.random() * 0xffffffff) >>> 0;
    state.page = 0;
    state.hoverIndex = -1;
    updateHash();
    updatePager();
    render();
  }

  // ---------- pagination ----------------------------------------------

  function updatePager() {
    pageLabel.textContent = 'page ' + (state.page + 1);
    prevBtn.disabled = state.page === 0;
  }

  function goToPage(p) {
    if (!isFinite(p)) return;
    const target = Math.max(0, Math.floor(p));
    if (target === state.page) return;
    state.page = target;
    state.hoverIndex = -1;
    updateHash();
    updatePager();
    render();
  }

  // ---------- focus card modal ----------------------------------------

  let modalIndex = -1;
  let modalFace = null; // { seed, recipe, label, slug }
  let modalPose = null;
  let dragInfo = null;
  let animMode = 'still'; // 'still' | 'wiggle' | 'turn'
  let animStep = 0;
  let animTimer = null;

  function stopAnimLoop() {
    if (animTimer != null) {
      clearInterval(animTimer);
      animTimer = null;
    }
    animStep = 0;
  }

  function setAnimMode(mode) {
    animMode = mode;
    animBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.anim === mode); });
    stopAnimLoop();
    if (mode === 'still') {
      modalHint.textContent = 'drag to turn head \u00B7 double-click resets';
      renderModal();
      return;
    }
    if (mode === 'wiggle') {
      modalHint.textContent = 'drag to pick angle \u00B7 exports as 3-frame wiggle gif';
      animTimer = setInterval(function () {
        animStep = (animStep + 1) % 3;
        if (modalFace) renderModal();
      }, 160);
    } else {
      modalHint.textContent = 'live 3D loop \u00B7 exports as 12-frame turn gif';
      animTimer = setInterval(function () {
        animStep = (animStep + 1) % 12;
        if (modalFace) renderModal();
      }, 100);
    }
    renderModal();
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function renderModal() {
    const f = modalFace;
    if (!f || !f.recipe) return;
    const w = modalCanvas.width;
    const h = modalCanvas.height;
    const mctx = modalCanvas.getContext('2d');
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.fillStyle = Face.PAPERS[state.paper];
    mctx.fillRect(0, 0, w, h);

    const scale = Math.min((w - 40) / Face.BOX_W, (h - 40) / Face.BOX_H);
    let drawSeed = f.seed;
    let pose = modalPose;
    let gaze = state.gaze;

    if (animMode === 'wiggle') {
      drawSeed = (f.seed + (animStep % 3) * 997) >>> 0;
    } else if (animMode === 'turn') {
      const a = (animStep / 12) * Math.PI * 2;
      const baseYaw = modalPose ? modalPose.yaw : f.recipe.pose.yaw;
      const basePitch = modalPose ? modalPose.pitch : f.recipe.pose.pitch;
      drawSeed = (f.seed + (animStep % 3) * 997) >>> 0;
      pose = {
        yaw: clamp(baseYaw + Math.sin(a) * 20, -68, 68),
        pitch: clamp(basePitch + Math.cos(a) * 5, -30, 30)
      };
      gaze = {
        x: w / 2 + Math.sin(a) * 160,
        y: h * 0.42 - Math.cos(a) * 50
      };
    }

    Face.drawFace(mctx, f.recipe, drawSeed, {
      x: (w - Face.BOX_W * scale) / 2,
      y: (h - Face.BOX_H * scale) / 2,
      scale: scale,
      ink: Face.INKS[state.ink], paper: Face.PAPERS[state.paper],
      poseOverride: pose,
      gaze: gaze
    });
  }

  function openModal(index) {
    const f = state.faces[index];
    if (!f || !f.recipe) return;
    modalIndex = index;
    const n = state.page * state.count + index + 1;
    modalFace = {
      seed: f.seed,
      recipe: f.recipe,
      label: 'face #' + n + ' \u00B7 seed ' + f.seed,
      slug: state.masterSeed + '-face' + n
    };
    modalPose = null;
    state.gaze = { x: modalCanvas.width / 2, y: modalCanvas.height * 0.35 };
    modalCaption.textContent = modalFace.label;
    modalPrevBtn.disabled = false;
    modalNextBtn.disabled = false;
    modalShareBtn.textContent = 'copy link';
    setAnimMode(animMode);
    modal.classList.remove('hidden');
  }

  function openNamedFace(rawName) {
    const clean = String(rawName || '').trim();
    if (!clean) return;
    const seed = hashString(clean);
    const recipe = Face.makeRecipe(new Rng(seed), seed);
    modalIndex = -1;
    modalFace = {
      seed: seed,
      recipe: recipe,
      label: clean + ' \u00B7 seed ' + seed,
      slug: clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'name'
    };
    modalPose = null;
    state.gaze = { x: modalCanvas.width / 2, y: modalCanvas.height * 0.35 };
    modalCaption.textContent = modalFace.label;
    modalPrevBtn.disabled = true;
    modalNextBtn.disabled = true;
    modalShareBtn.textContent = 'copy link';
    nameInput.value = clean;
    setNameHash(clean);
    setAnimMode(animMode);
    modal.classList.remove('hidden');
  }

  function closeModal() {
    stopAnimLoop();
    modal.classList.add('hidden');
    const wasNamed = modalFace && modalIndex < 0;
    modalIndex = -1;
    modalFace = null;
    modalPose = null;
    dragInfo = null;
    if (wasNamed) updateHash();
  }

  function stepModal(delta) {
    if (modalIndex < 0 || state.faces.length === 0) return;
    const next = (modalIndex + delta + state.faces.length) % state.faces.length;
    openModal(next);
  }

  // ---------- hit testing & sheet hover -------------------------------

  function faceAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let i = 0; i < state.faces.length; i++) {
      const f = state.faces[i];
      if (x >= f.cellX && x <= f.cellX + f.cellW && y >= f.cellY && y <= f.cellY + f.cellH) {
        return i;
      }
    }
    return -1;
  }

  canvas.addEventListener('mousemove', function (e) {
    if (modalFace) return;
    const hit = faceAt(e.clientX, e.clientY);
    if (hit !== state.hoverIndex) {
      state.hoverIndex = hit;
      render();
    }
  });

  canvas.addEventListener('mouseleave', function () {
    if (state.hoverIndex !== -1) {
      state.hoverIndex = -1;
      render();
    }
  });

  canvas.addEventListener('click', function (e) {
    const hit = faceAt(e.clientX, e.clientY);
    if (hit >= 0) openModal(hit);
  });

  modal.addEventListener('click', function (e) {
    if (e.target === modal) closeModal();
  });

  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-prev-btn').addEventListener('click', function () { stepModal(-1); });
  document.getElementById('modal-next-btn').addEventListener('click', function () { stepModal(1); });

  // ---------- drag-to-rotate + cursor gaze ----------------------------

  function dragStart(x, y) {
    const f = modalFace;
    if (!f || !f.recipe) return;
    dragInfo = {
      mx: x, my: y,
      base: modalPose || { yaw: f.recipe.pose.yaw, pitch: f.recipe.pose.pitch }
    };
    modalCanvas.classList.add('rotating');
  }

  function dragMove(x, y) {
    if (!dragInfo) return;
    const dx = x - dragInfo.mx, dy = y - dragInfo.my;
    modalPose = {
      yaw: clamp(dragInfo.base.yaw + dx * 0.45, -75, 75),
      pitch: clamp(dragInfo.base.pitch - dy * 0.35, -35, 35)
    };
    renderModal();
  }

  function dragEnd() {
    dragInfo = null;
    modalCanvas.classList.remove('rotating');
  }

  let gazeRAF = null;
  function setGaze(clientX, clientY) {
    const rect = modalCanvas.getBoundingClientRect();
    state.gaze = { x: clientX - rect.left, y: clientY - rect.top };
  }

  modalCanvas.addEventListener('mousedown', function (e) {
    dragStart(e.clientX, e.clientY);
    e.preventDefault();
  });

  window.addEventListener('mousemove', function (e) {
    if (dragInfo) {
      setGaze(e.clientX, e.clientY);
      dragMove(e.clientX, e.clientY);
      return;
    }
    if (modalFace) {
      setGaze(e.clientX, e.clientY);
      if (gazeRAF == null) {
        gazeRAF = requestAnimationFrame(function () {
          gazeRAF = null;
          if (modalFace) renderModal();
        });
      }
    }
  });
  window.addEventListener('mouseup', dragEnd);

  modalCanvas.addEventListener('touchstart', function (e) {
    dragStart(e.touches[0].clientX, e.touches[0].clientY);
    e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', function (e) {
    if (!dragInfo) return;
    setGaze(e.touches[0].clientX, e.touches[0].clientY);
    dragMove(e.touches[0].clientX, e.touches[0].clientY);
    e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchend', dragEnd);

  modalCanvas.addEventListener('dblclick', function () {
    modalPose = null;
    renderModal();
  });

  // ---------- exports -------------------------------------------------

  function saveBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  document.getElementById('modal-svg-btn').addEventListener('click', function () {
    const f = modalFace;
    if (!f || !f.recipe || !window.DoodlySVG) return;
    const w = modalCanvas.width;
    const h = modalCanvas.height;
    const sctx = window.DoodlySVG.makeContext(w, h);
    sctx.fillStyle = Face.PAPERS[state.paper];
    sctx.fillRect(0, 0, w, h);
    const scale = Math.min((w - 40) / Face.BOX_W, (h - 40) / Face.BOX_H);
    Face.drawFace(sctx, f.recipe, f.seed, {
      x: (w - Face.BOX_W * scale) / 2,
      y: (h - Face.BOX_H * scale) / 2,
      scale: scale,
      ink: Face.INKS[state.ink], paper: Face.PAPERS[state.paper],
      poseOverride: modalPose,
      gaze: state.gaze
    });
    saveBlob(new Blob([sctx.toSVG()], { type: 'image/svg+xml' }), 'doodly-' + f.slug + '.svg');
  });

  document.getElementById('modal-png-btn').addEventListener('click', function () {
    if (!modalFace) return;
    const slug = modalFace.slug;
    modalCanvas.toBlob(function (blob) {
      if (blob) saveBlob(blob, 'doodly-' + slug + '.png');
    });
  });

  animBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setAnimMode(btn.dataset.anim);
    });
  });

  modalGifBtn.addEventListener('click', function () {
    const f = modalFace;
    if (!f || !f.recipe || !window.DoodlyGIF) return;
    const exportMode = animMode === 'still' ? 'wiggle' : animMode;
    modalGifBtn.disabled = true;
    modalGifBtn.textContent = 'saving...';

    setTimeout(function () {
      try {
        const w = 360;
        const h = 400;
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const octx = off.getContext('2d', { willReadFrequently: true });
        const scale = Math.min((w - 36) / Face.BOX_W, (h - 36) / Face.BOX_H);
        const ox = (w - Face.BOX_W * scale) / 2;
        const oy = (h - Face.BOX_H * scale) / 2;
        const baseYaw = modalPose ? modalPose.yaw : f.recipe.pose.yaw;
        const basePitch = modalPose ? modalPose.pitch : f.recipe.pose.pitch;
        const isWiggle = exportMode === 'wiggle';
        const frameCount = isWiggle ? 3 : 12;
        const delayCs = isWiggle ? 16 : 10;
        const frames = [];

        for (let i = 0; i < frameCount; i++) {
          const a = (i / frameCount) * Math.PI * 2;
          const yaw = isWiggle ? baseYaw : clamp(baseYaw + Math.sin(a) * 20, -68, 68);
          const pitch = isWiggle ? basePitch : clamp(basePitch + Math.cos(a) * 5, -30, 30);
          const boilSeed = (f.seed + (i % 3) * 997) >>> 0;
          const gazePt = isWiggle
            ? state.gaze
            : { x: w / 2 + Math.sin(a) * 140, y: h * 0.42 - Math.cos(a) * 45 };

          octx.fillStyle = Face.PAPERS[state.paper];
          octx.fillRect(0, 0, w, h);
          Face.drawFace(octx, f.recipe, boilSeed, {
            x: ox,
            y: oy,
            scale: scale,
            ink: Face.INKS[state.ink],
            paper: Face.PAPERS[state.paper],
            poseOverride: { yaw: yaw, pitch: pitch },
            gaze: gazePt
          });
          frames.push(octx.getImageData(0, 0, w, h));
        }

        const blob = window.DoodlyGIF.encode(frames, delayCs);
        saveBlob(blob, 'doodly-' + f.slug + '-' + exportMode + '.gif');
      } finally {
        modalGifBtn.disabled = false;
        modalGifBtn.innerHTML = '&darr; gif';
      }
    }, 20);
  });

  modalShareBtn.addEventListener('click', function () {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(location.href).then(function () {
      modalShareBtn.textContent = 'copied!';
      setTimeout(function () { modalShareBtn.textContent = 'copy link'; }, 1500);
    }).catch(function () {});
  });

  document.getElementById('download-btn').addEventListener('click', function () {
    state.hoverIndex = -1;
    render();
    canvas.toBlob(function (blob) {
      if (blob) saveBlob(blob, 'doodly-' + state.masterSeed + '-p' + (state.page + 1) + '.png');
    });
  });

  // ---------- toolbar controls ----------------------------------------

  document.getElementById('regen-btn').addEventListener('click', function () { regenerate(); });

  densityBtn.addEventListener('click', function () {
    state.count = state.count === 12 ? 24 : 12;
    densityBtn.textContent = state.count + ' / page';
    state.hoverIndex = -1;
    render();
  });

  nameForm.addEventListener('submit', function (e) {
    e.preventDefault();
    openNamedFace(nameInput.value);
  });

  inkButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.ink = btn.dataset.ink;
      inkButtons.forEach(function (b) { b.classList.toggle('active', b === btn); });
      render();
      if (modalFace) renderModal();
    });
  });

  paperButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.paper = btn.dataset.paper;
      paperButtons.forEach(function (b) { b.classList.toggle('active', b === btn); });
      render();
      if (modalFace) renderModal();
    });
  });

  prevBtn.addEventListener('click', function () { goToPage(state.page - 1); });
  nextBtn.addEventListener('click', function () { goToPage(state.page + 1); });

  window.addEventListener('keydown', function (e) {
    const typing = document.activeElement &&
      (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT');
    if (e.key === 'Escape' && modalFace) { closeModal(); return; }
    if (typing) return;
    if (modalFace) {
      if (e.key === 'ArrowLeft') stepModal(-1);
      if (e.key === 'ArrowRight') stepModal(1);
      return;
    }
    if (e.key === 'r' || e.key === 'R') regenerate();
    if (e.key === 'ArrowLeft') goToPage(state.page - 1);
    if (e.key === 'ArrowRight') goToPage(state.page + 1);
  });

  let resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 120);
  });

  // ---------- boot ----------------------------------------------------

  seedFromHash();
  updatePager();
  render();
  if (pendingName) openNamedFace(pendingName);
})();
