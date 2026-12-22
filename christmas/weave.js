(() => {
  'use strict';

  const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
  const cubic = n => n * n * (3 - 2 * n);
  const smooth = n => n * n * n * (n * (n * 6 - 15) + 10);
  const phase = (value, from, to) => smooth(clamp((value - from) / (to - from)));
  const mix = (from, to, amount) => from + (to - from) * amount;
  const fixed = value => Number(value.toFixed(2));

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 760px)');
  const scenes = [];
  const onscreen = new Set();
  let enabled = !reduce.matches;
  let frame = 0;
  let lastTime = 0;
  let needsTargets = true;
  let geometryChanged = true;
  let vh = window.innerHeight;
  let maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);

  function scene(element, read, draw, still) {
    const item = {element, read, draw, still, docTop: 0, value: NaN, target: 0};
    scenes.push(item);
    return item;
  }

  // While a phone menu link is travelling, the page sits at its destination and is slid into view.
  let travel = null;
  const travelShift = () => travel ? new DOMMatrixReadOnly(getComputedStyle(document.body).transform).m42 : 0;
  const viewY = () => window.scrollY - travelShift();

  function measure() {
    vh = window.innerHeight;
    if (!travel) maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    const y = viewY();
    for (const item of scenes) item.docTop = item.element.getBoundingClientRect().top + y;
  }

  // Exact de Casteljau Bézier trim keeps ribbon tips square-cut while unweaving through crossings.
  function ribbonPath(end, start, cell, low, high) {
    if (end <= 0.05) return '';
    let path = `M0 ${fixed(low)}H${fixed(Math.min(start, end))}`;
    for (let index = 0; index < 3; index++) {
      const x = start + index * cell;
      if (end <= x) break;
      const from = index % 2 ? high : low;
      const to = index % 2 ? low : high;
      const t = clamp((end - x) / cell);
      const a = mix(0, .43, t);
      const b = mix(.43, .57, t);
      const c = mix(.57, 1, t);
      const ab = mix(a, b, t);
      const bc = mix(b, c, t);
      path += `C${fixed(x + a * cell)} ${fixed(from)} ` +
        `${fixed(x + ab * cell)} ${fixed(mix(from, to, t * t))} ` +
        `${fixed(x + mix(ab, bc, t) * cell)} ${fixed(mix(from, to, cubic(t)))}`;
    }
    const weaveEnd = start + 3 * cell;
    if (end > weaveEnd + 0.05) path += `H${fixed(end)}`;
    return path;
  }

  function heroBand(host) {
    host.innerHTML = `<svg class="band-drawing" aria-hidden="true">
      <defs>
        <path id="hero-rose" fill="none"/>
        <path id="hero-green" fill="none"/>
        <clipPath id="hero-over"><rect/><rect/></clipPath>
        <clipPath id="hero-under"><rect/></clipPath>
      </defs>
      <g class="rose">
        <use href="#hero-rose" class="ribbon"/>
        <use href="#hero-rose" class="selvedge"/>
      </g>
      <g class="green green-group"><g class="reverse">
        <g clip-path="url(#hero-under)"><use href="#hero-green" class="crease"/></g>
        <use href="#hero-green" class="ribbon"/>
        <use href="#hero-green" class="selvedge"/>
      </g></g>
      <g class="rose" clip-path="url(#hero-over)">
        <use href="#hero-rose" class="crease"/>
        <use href="#hero-rose" class="ribbon"/>
        <use href="#hero-rose" class="selvedge"/>
      </g>
    </svg>`;
    const svg = host.firstElementChild;
    const roseStrand = svg.querySelector('#hero-rose');
    const greenStrand = svg.querySelector('#hero-green');
    const greenGroup = svg.querySelector('.green-group');
    const reverse = svg.querySelector('.reverse');
    const [outerLeft, outerRight, middle] = svg.querySelectorAll('clipPath rect');
    const ribbons = [...svg.querySelectorAll('.ribbon')];
    const creases = [...svg.querySelectorAll('.crease')];
    const edges = [...svg.querySelectorAll('.selvedge')];
    const offerColumns = document.querySelector('.offers-columns');
    const tutorSwitch = document.querySelector('.portraits');
    let width = 0, height = 0, start = 0, cell = 0, opening = 0, gaps = 48, stacked = false, split = true;
    let lastStroke = '', lastCrease = '', lastCreaseOp = '', lastEdgeOp = '', lastGreenOp = '', lastShift = '';

    function layout() {
      width = host.clientWidth;
      height = host.clientHeight;
      if (!width || !height) return;
      stacked = narrow.matches;
      const isTabbed = document.documentElement.classList.contains('tutor-tabbed');
      split = !stacked || isTabbed;
      const span = Math.min(width * .56, 440);
      start = (width - span) / 2;
      cell = span / 3;
      opening = height * .52;
      if (!stacked && offerColumns) {
        gaps = parseFloat(getComputedStyle(offerColumns).columnGap) || 48;
      } else if (stacked && isTabbed && tutorSwitch) {
        gaps = parseFloat(getComputedStyle(tutorSwitch).columnGap) || 10;
      } else {
        gaps = 0;
      }
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      reverse.setAttribute('transform', `translate(${width} 0) scale(-1 1)`);
      [outerLeft, middle, outerRight].forEach((clip, i) => {
        clip.setAttribute('x', fixed(start + (i + .12) * cell));
        clip.setAttribute('width', fixed(cell * .76));
        clip.setAttribute('height', height);
      });
    }

    function draw(p) {
      if (!width || !height) return;
      const amplitude = opening * (1 - phase(p, .42, .96));
      const thick = mix(clamp(width * .024, 10, 15), 4, phase(p, .40, 1));
      const base = mix((height - amplitude) * .5, height - 2, phase(p, .52, 1));
      const weaveEnd = start + 3 * cell;

      if (stacked && !split) {
        // On stacked mobile columns, green unthreads cleanly rightward while rose unfolds
        // into a full-width rule directly over Computer Science.
        const greenEnd = mix(weaveEnd, 0, phase(p, 0, .74));
        const roseEnd = mix(weaveEnd, width, phase(p, .28, .96));
        roseStrand.setAttribute('d', ribbonPath(roseEnd, start, cell, base, base + amplitude));
        greenStrand.setAttribute('d', ribbonPath(greenEnd, start, cell, base, base + amplitude));
        const gOp = String(fixed(1 - phase(p, .62, .80)));
        if (gOp !== lastGreenOp) { greenGroup.setAttribute('opacity', gOp); lastGreenOp = gOp; }
      } else {
        const end = mix(weaveEnd, (width - gaps) / 2, phase(p, 0, .90));
        const d = ribbonPath(end, start, cell, base, base + amplitude);
        roseStrand.setAttribute('d', d);
        greenStrand.setAttribute('d', d);
        if (lastGreenOp !== '1') { greenGroup.setAttribute('opacity', '1'); lastGreenOp = '1'; }
      }

      const strokeStr = String(fixed(thick));
      if (strokeStr !== lastStroke) {
        for (const r of ribbons) r.setAttribute('stroke-width', strokeStr);
        lastStroke = strokeStr;
      }
      const creaseStr = String(fixed(thick + 2.5));
      if (creaseStr !== lastCrease) {
        for (const c of creases) c.setAttribute('stroke-width', creaseStr);
        lastCrease = creaseStr;
      }
      const creaseOpStr = String(fixed(.24 * (1 - phase(p, .26, .60))));
      if (creaseOpStr !== lastCreaseOp) {
        for (const c of creases) c.setAttribute('opacity', creaseOpStr);
        lastCreaseOp = creaseOpStr;
      }
      const edgeOpStr = String(fixed(mix(.82, .30, phase(p, .52, 1))));
      if (edgeOpStr !== lastEdgeOp) {
        for (const e of edges) e.setAttribute('opacity', edgeOpStr);
        lastEdgeOp = edgeOpStr;
      }
      const shiftStr = `translate(0 ${fixed(thick * -.27)})`;
      if (shiftStr !== lastShift) {
        for (const e of edges) e.setAttribute('transform', shiftStr);
        lastShift = shiftStr;
      }
    }

    layout();
    draw(0);
    const item = scene(host, (rTop, viewH, docTop) => {
      const startAt = Math.min(viewH * .84, docTop);
      const travel = Math.max(210, viewH * .40);
      return clamp((startAt - rTop) / travel);
    }, draw, () => draw(0));

    new ResizeObserver(() => {
      if (width === host.clientWidth && height === host.clientHeight && stacked === narrow.matches) return;
      layout();
      item.value = NaN;
      if (!enabled) item.still();
      geometryChanged = true;
      invalidate();
    }).observe(host);

    return () => {
      layout();
      item.value = NaN;
      if (!enabled) item.still();
      geometryChanged = true;
      invalidate();
    };
  }

  // Phone-only tutor switch (tabs): merges each tutor's offer and profile into one panel.
  const tutorsBand = document.getElementById('subjects');
  const tablist = document.querySelector('.hero .portraits');
  const tutorTabs = tablist ? [...tablist.querySelectorAll('.portrait-jump')] : [];
  const panelsWrap = tutorsBand && tutorsBand.querySelector('.tutor-panels');
  const tutorPointer = panelsWrap && panelsWrap.querySelector('.tutor-pointer');
  const tutorPanels = {
    barney: document.getElementById('panel-barney'),
    eugene: document.getElementById('panel-eugene')
  };
  const offersRow = tutorsBand && tutorsBand.querySelector('.offers-row');
  const offersCols = offersRow && offersRow.querySelector('.offers-columns');
  const profilesRow = tutorsBand && tutorsBand.querySelector('.profiles-row');
  const profilesCols = profilesRow && profilesRow.querySelector('.profiles-columns');
  const offerRose = offersCols && offersCols.querySelector('.offer.rose');
  const offerGreen = offersCols && offersCols.querySelector('.offer.green');
  const profileRose = profilesCols && profilesCols.querySelector('.profile.rose');
  const profileGreen = profilesCols && profilesCols.querySelector('.profile.green');

  const canUseTabs = Boolean(
    tutorsBand && tablist && tutorTabs.length === 2 && panelsWrap &&
    tutorPanels.barney && tutorPanels.eugene && offersRow && offersCols &&
    profilesRow && profilesCols && offerRose && offerGreen && profileRose && profileGreen
  );

  let activeTutor = document.documentElement.dataset.first === 'eugene' ? 'eugene' : 'barney';
  let tabbedMode = false;
  let tutorSwitchAnim = null;
  let pointerAnim = null;
  let refreshHeroBand = null;
  let tutorHintPlayed = false;
  let tutorHintAnim = null;
  let tutorHintTarget = null;
  let tutorHintObserver = null;
  let tutorHintDelay = null;

  function cancelTutorHint({markPlayed = true} = {}) {
    if (markPlayed) tutorHintPlayed = true;
    if (tutorHintDelay) {
      tutorHintDelay.kill();
      tutorHintDelay = null;
    }
    if (tutorHintObserver) {
      tutorHintObserver.disconnect();
      tutorHintObserver = null;
    }
    if (tutorHintAnim) {
      tutorHintAnim.kill();
      tutorHintAnim = null;
    }
    if (tutorHintTarget) {
      const portrait = tutorHintTarget;
      tutorHintTarget = null;
      const nodes = [
        portrait.querySelector('.photo'),
        portrait.querySelector('.photo-ring-active'),
        portrait.querySelector('figcaption'),
        portrait.querySelector('.portrait-caret')
      ].filter(Boolean);
      portrait.classList.remove('is-hinting');
      void portrait.offsetWidth;
      if (typeof gsap !== 'undefined') gsap.set(nodes, {clearProps: 'opacity,transform'});
      else nodes.forEach(el => { el.style.opacity = ''; el.style.transform = ''; });
    }
  }

  function runTutorHint() {
    if (tutorHintPlayed || !tabbedMode || reduce.matches || typeof gsap === 'undefined') return;
    const offPortrait = tablist && tablist.querySelector('.portrait.is-off');
    if (!offPortrait) return;
    const photo = offPortrait.querySelector('.photo');
    const activeRing = offPortrait.querySelector('.photo-ring-active');
    const caption = offPortrait.querySelector('figcaption');
    const caret = offPortrait.querySelector('.portrait-caret');
    if (!photo) return;

    tutorHintPlayed = true;
    if (tutorHintObserver) {
      tutorHintObserver.disconnect();
      tutorHintObserver = null;
    }
    tutorHintTarget = offPortrait;
    offPortrait.classList.add('is-hinting');

    const photoBase = parseFloat(getComputedStyle(photo).opacity) || 0.64;
    const captionBase = caption ? (parseFloat(getComputedStyle(caption).opacity) || 0.84) : 0.84;
    tutorHintAnim = gsap.timeline({
      onComplete() {
        tutorHintAnim = null;
        if (tutorHintTarget) {
          const nodes = [photo, activeRing, caption, caret].filter(Boolean);
          gsap.set(nodes, {clearProps: 'opacity,transform'});
          tutorHintTarget.classList.remove('is-hinting');
          tutorHintTarget = null;
        }
      }
    });
    tutorHintAnim
      .fromTo(photo, {opacity: photoBase}, {opacity: 0.94, duration: 0.40, ease: 'power2.out'}, 0)
      .to(photo, {opacity: photoBase, duration: 0.44, ease: 'power2.out'}, 0.70);
    if (activeRing) {
      tutorHintAnim
        .fromTo(activeRing, {opacity: 0}, {opacity: 0.85, duration: 0.40, ease: 'power2.out'}, 0)
        .to(activeRing, {opacity: 0, duration: 0.44, ease: 'power2.out'}, 0.70);
    }
    if (caption) {
      tutorHintAnim
        .fromTo(caption, {opacity: captionBase}, {opacity: 1, duration: 0.40, ease: 'power2.out'}, 0)
        .to(caption, {opacity: captionBase, duration: 0.44, ease: 'power2.out'}, 0.70);
    }
    if (caret) {
      tutorHintAnim
        .fromTo(caret, {x: 0, rotation: 0}, {x: 3.2, rotation: 0, duration: 0.40, ease: 'power2.out'}, 0)
        .to(caret, {x: 0, rotation: 0, duration: 0.44, ease: 'power2.out'}, 0.70);
    }
  }

  function observeTutorHint() {
    if (!canUseTabs || tutorHintPlayed || !tabbedMode || reduce.matches || typeof gsap === 'undefined') return;
    if (tutorHintObserver) return;
    tutorHintObserver = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      if (tutorHintObserver) {
        tutorHintObserver.disconnect();
        tutorHintObserver = null;
      }
      if (tutorHintPlayed || !tabbedMode || reduce.matches) return;
      tutorHintDelay = gsap.delayedCall(0.85, () => {
        tutorHintDelay = null;
        runTutorHint();
      });
    }, {threshold: 0.45});
    tutorHintObserver.observe(tablist);
  }

  function armTutorHint() {
    if (!canUseTabs || tutorHintPlayed || !tabbedMode || reduce.matches || typeof gsap === 'undefined') return;
    if (document.readyState === 'complete') observeTutorHint();
    else window.addEventListener('load', observeTutorHint, {once: true});
  }

  function pointerCenterX(tutor) {
    if (!tablist || !panelsWrap) return null;
    const tab = tutorTabs.find(t => t.dataset.tutor === tutor);
    const portrait = tab && tab.closest('.portrait');
    const target = (portrait && portrait.querySelector('.photo-frame')) || portrait;
    if (!target) return null;
    const panelRect = panelsWrap.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (!panelRect.width || !targetRect.width) return null;
    return fixed(targetRect.left + targetRect.width / 2 - panelRect.left);
  }

  function positionPointer(tutor, {animate = false} = {}) {
    if (!tutorPointer || !tabbedMode) return;
    const x = pointerCenterX(tutor);
    if (x === null) return;
    if (pointerAnim) {
      pointerAnim.kill();
      pointerAnim = null;
    }
    if (animate && !reduce.matches && typeof gsap !== 'undefined') {
      pointerAnim = gsap.to(tutorPointer, {
        x,
        duration: 0.38,
        ease: 'calm',
        onComplete() { pointerAnim = null; }
      });
    } else if (typeof gsap !== 'undefined') {
      gsap.set(tutorPointer, {x});
    } else {
      tutorPointer.style.transform = `translateX(${x}px)`;
    }
  }

  function settleTutorPanels() {
    if (!canUseTabs) return;
    if (tutorSwitchAnim) {
      tutorSwitchAnim.kill();
      tutorSwitchAnim = null;
    }
    if (pointerAnim) {
      pointerAnim.kill();
      pointerAnim = null;
    }
    const allPanels = [tutorPanels.barney, tutorPanels.eugene];
    const allInners = allPanels.map(p => p.querySelector('.tutor-panel-inner')).filter(Boolean);
    if (typeof gsap !== 'undefined') {
      gsap.set(allPanels, {clearProps: 'position,inset,pointerEvents,zIndex,transform,opacity'});
      gsap.set(allInners, {clearProps: 'transform'});
    } else {
      allPanels.forEach(p => {
        p.style.position = '';
        p.style.inset = '';
        p.style.pointerEvents = '';
        p.style.zIndex = '';
        p.style.transform = '';
        p.style.opacity = '';
      });
      allInners.forEach(inner => { inner.style.transform = ''; });
    }
    panelsWrap.dataset.tutor = activeTutor;
    tutorPanels.barney.hidden = activeTutor !== 'barney';
    tutorPanels.eugene.hidden = activeTutor !== 'eugene';
    if (tabbedMode) positionPointer(activeTutor, {animate: false});
  }

  function syncTabButtons(focusSelected = false) {
    tutorTabs.forEach(tab => {
      const selected = tab.dataset.tutor === activeTutor;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.closest('.portrait').classList.toggle('is-off', !selected);
      if (selected && focusSelected) tab.focus();
    });
  }

  // Phone: Barney's reviews stay below the lesson tree, shown only while Barney is selected.
  const reviewsSection = document.getElementById('reviews');
  function syncReviews() {
    if (reviewsSection) reviewsSection.hidden = tabbedMode && activeTutor !== 'barney';
  }

  function syncTutorLayout(isNarrow) {
    if (!canUseTabs || isNarrow === tabbedMode) return;
    settleTutorPanels();
    tabbedMode = isNarrow;
    if (isNarrow) {
      const barneyInner = tutorPanels.barney.querySelector('.tutor-panel-inner');
      const eugeneInner = tutorPanels.eugene.querySelector('.tutor-panel-inner');
      barneyInner.append(offerRose, profileRose);
      eugeneInner.append(offerGreen, profileGreen);
      offersRow.hidden = true;
      profilesRow.hidden = true;
      tablist.setAttribute('role', 'tablist');
      tablist.setAttribute('aria-label', 'Tutors');
      tutorTabs.forEach(tab => tab.setAttribute('role', 'tab'));
      document.documentElement.classList.add('tutor-tabbed');
      panelsWrap.hidden = false;
      tutorsBand.classList.add('is-tabbed');
      syncTabButtons(false);
      settleTutorPanels();
      requestAnimationFrame(() => {
        if (tabbedMode) document.documentElement.classList.add('tutor-tabbed-ready');
      });
    } else {
      cancelTutorHint({markPlayed: true});
      offersCols.append(offerRose, offerGreen);
      profilesCols.append(profileRose, profileGreen);
      offersRow.hidden = false;
      profilesRow.hidden = false;
      tablist.removeAttribute('role');
      tablist.removeAttribute('aria-label');
      tutorTabs.forEach(tab => {
        tab.removeAttribute('role');
        tab.removeAttribute('aria-selected');
        tab.removeAttribute('tabindex');
        tab.closest('.portrait').classList.remove('is-off', 'is-pressed');
      });
      document.documentElement.classList.remove('tutor-tabbed', 'tutor-tabbed-ready');
      panelsWrap.hidden = true;
      tutorsBand.classList.remove('is-tabbed');
      if (tutorPointer) {
        if (typeof gsap !== 'undefined') gsap.set(tutorPointer, {clearProps: 'transform'});
        else tutorPointer.style.transform = '';
      }
    }
    syncReviews();
    if (refreshHeroBand) refreshHeroBand();
    geometryChanged = true;
    invalidate();
  }

  function selectTutor(tutor, {animate = true, focusTab = false} = {}) {
    if (!canUseTabs || (tutor !== 'barney' && tutor !== 'eugene')) return;
    cancelTutorHint({markPlayed: true});
    if (tutor === activeTutor) {
      syncTabButtons(focusTab);
      return;
    }
    const prevTutor = activeTutor;
    activeTutor = tutor;
    syncTabButtons(focusTab);
    panelsWrap.dataset.tutor = activeTutor;
    syncReviews();
    if (!tabbedMode) return;

    if (tutorSwitchAnim) {
      tutorSwitchAnim.kill();
      tutorSwitchAnim = null;
    }

    const prevPanel = tutorPanels[prevTutor];
    const nextPanel = tutorPanels[tutor];
    const allPanels = [prevPanel, nextPanel];
    const prevInner = prevPanel.querySelector('.tutor-panel-inner');
    const nextInner = nextPanel.querySelector('.tutor-panel-inner');
    const allInners = [prevInner, nextInner].filter(Boolean);

    if (!animate || reduce.matches || typeof gsap === 'undefined') {
      settleTutorPanels();
      geometryChanged = true;
      invalidate();
      return;
    }

    positionPointer(tutor, {animate: true});

    const dir = tutor === 'eugene' ? 1 : -1;
    gsap.set(allPanels, {clearProps: 'position,inset,pointerEvents,zIndex,transform,opacity'});
    gsap.set(allInners, {clearProps: 'transform'});
    prevPanel.hidden = false;
    nextPanel.hidden = false;
    gsap.set(prevPanel, {
      position: 'absolute', inset: '0 0 auto 0',
      pointerEvents: 'none', zIndex: 1, opacity: 1
    });
    gsap.set(nextPanel, {
      position: 'relative', zIndex: 2, opacity: 0
    });
    if (prevInner) gsap.set(prevInner, {x: 0});
    if (nextInner) gsap.set(nextInner, {x: 18 * dir});

    geometryChanged = true;
    invalidate();

    tutorSwitchAnim = gsap.timeline({
      defaults: {ease: 'calm'},
      onComplete() {
        tutorSwitchAnim = null;
        prevPanel.hidden = true;
        gsap.set(allPanels, {clearProps: 'position,inset,pointerEvents,zIndex,transform,opacity'});
        gsap.set(allInners, {clearProps: 'transform'});
        geometryChanged = true;
        invalidate();
      }
    });
    tutorSwitchAnim
      .to(prevPanel, {opacity: 0, duration: 0.25, ease: 'power2.out'}, 0)
      .to(nextPanel, {opacity: 1, duration: 0.29}, 0.10);
    if (prevInner) tutorSwitchAnim.to(prevInner, {x: -16 * dir, duration: 0.25, ease: 'power2.out'}, 0);
    if (nextInner) tutorSwitchAnim.to(nextInner, {x: 0, duration: 0.29}, 0.10);
  }

  if (canUseTabs) {
    tutorTabs.forEach(tab => {
      const portrait = tab.closest('.portrait');
      tab.addEventListener('click', () => selectTutor(tab.dataset.tutor, {animate: true}));
      if (portrait) {
        tab.addEventListener('pointerdown', event => {
          if (event.isPrimary && tabbedMode) portrait.classList.add('is-pressed');
        });
        const release = () => portrait.classList.remove('is-pressed');
        tab.addEventListener('pointerup', release);
        tab.addEventListener('pointercancel', release);
        tab.addEventListener('lostpointercapture', release);
        tab.addEventListener('pointerleave', release);
      }
    });
    tablist.addEventListener('keydown', e => {
      const idx = tutorTabs.indexOf(document.activeElement);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tutorTabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tutorTabs.length) % tutorTabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tutorTabs.length - 1;
      if (nextIdx === -1) return;
      e.preventDefault();
      selectTutor(tutorTabs[nextIdx].dataset.tutor, {animate: true, focusTab: true});
    });
    narrow.addEventListener('change', e => syncTutorLayout(e.matches));
    if (tutorPointer) {
      new ResizeObserver(() => {
        if (tabbedMode) positionPointer(activeTutor, {animate: false});
      }).observe(tablist);
      window.addEventListener('load', () => {
        if (tabbedMode) positionPointer(activeTutor, {animate: false});
      });
    }
    syncTutorLayout(narrow.matches);
  }

  const heroHost = document.querySelector('[data-band="hero"]');
  if (heroHost) refreshHeroBand = heroBand(heroHost);

  const lessonSection = document.getElementById('lessons');
  const stepsEl = document.querySelector('.steps');
  const stepItems = [...stepsEl.children];
  const mainLoomHost = document.querySelector('.main-loom');
  const drawing = mainLoomHost.querySelector('svg');
  const whole = drawing.querySelector('.tree');
  const roots = [...drawing.querySelectorAll('.root')];
  const trunkSage = drawing.querySelector('.trunk-sage');
  const trunkFlare = drawing.querySelector('.trunk-flare');
  const trunkRose = drawing.querySelector('.trunk-rose');
  const branches = [...drawing.querySelectorAll('.branch')];
  const leaves = [...drawing.querySelectorAll('.leaf')];
  const baubles = [...drawing.querySelectorAll('.bauble')].sort((a, b) => b.dataset.origin.split(' ')[1] - a.dataset.origin.split(' ')[1]);
  const star = drawing.querySelector('.tree-star');

  gsap.registerPlugin(CustomEase, DrawSVGPlugin);
  CustomEase.create('calm', 'M0,0 C0.40,0 0.28,1 1,1');
  armTutorHint();

  gsap.set([...roots, trunkSage, trunkRose, ...branches], {drawSVG: 0, visibility: 'hidden'});
  [...leaves, ...baubles, star].forEach(leaf => {
    gsap.set(leaf, {
      svgOrigin: leaf.dataset.origin,
      scale: 0,
      opacity: 0
    });
  });
  gsap.set(whole, {svgOrigin: '150 170'});
  gsap.set(trunkFlare, {svgOrigin: '150 268', scale: 0});

  const tl = gsap.timeline({paused: true, defaults: {ease: 'calm'}});
  tl.addLabel('step1', 0)
    .addLabel('step2', 1)
    .addLabel('step3', 2)
    .addLabel('step4', 3);

  // Recap (0.04 - 0.45): the roots draw outwards from the base, then a tiny sprout appears above them.
  roots.forEach(r => {
    const t0 = Number(r.dataset.t0);
    const dur = Number(r.dataset.dur);
    const ease = r.dataset.ease || 'calm';
    tl.set(r, {visibility: 'visible'}, t0)
      .to(r, {drawSVG: '100%', duration: dur, ease}, t0);
  });
  tl.set([trunkSage, trunkFlare], {visibility: 'visible'}, .28)
    .fromTo(trunkFlare, {scale: 0}, {scale: 1, duration: .17, immediateRender: false}, .28)
    .to(trunkSage, {drawSVG: '15%', duration: .17}, .28);

  // Live Teaching (0.57 - 1.40): the trunk grows straight up from the base while roots stay full colour.
  tl.to(trunkSage, {drawSVG: '100%', duration: .83}, .57)
    .set(trunkRose, {visibility: 'visible'}, .57)
    .to(trunkRose, {drawSVG: '100%', duration: .83}, .57);

  // Practice (1.57 - 2.40): branches grow out of the trunk; each child starts after its parent reaches the fork.
  branches.forEach(b => {
    const t0 = Number(b.dataset.t0);
    const dur = Number(b.dataset.dur);
    tl.set(b, {visibility: 'visible'}, t0)
      .to(b, {drawSVG: '100%', duration: dur}, t0);
  });

  // Wrap Up (2.50 - 3.00): leaves sprout straight out from their bases, filling bottom-up and trunk-out, then the tree settles.
  const leafMeta = leaves.map(leaf => {
    const [x, y] = leaf.dataset.origin.split(' ').map(Number);
    return {leaf, y, dx: Math.abs(x - 150)};
  });
  const minY = Math.min(...leafMeta.map(m => m.y));
  const maxY = Math.max(...leafMeta.map(m => m.y));
  const maxDx = Math.max(...leafMeta.map(m => m.dx)) || 1;
  const spanY = (maxY - minY) || 1;
  leafMeta.sort((a, b) => {
    const sa = .55 * ((maxY - a.y) / spanY) + .45 * (a.dx / maxDx);
    const sb = .55 * ((maxY - b.y) / spanY) + .45 * (b.dx / maxDx);
    return sa - sb;
  });
  const leafSpan = Math.max(1, leafMeta.length - 1);
  leafMeta.forEach(({leaf}, i) => {
    const t0 = 2.50 + (i / leafSpan) * .30;
    tl.to(leaf, {scale: 1, duration: .17}, t0)
      .to(leaf, {opacity: 1, duration: .04}, t0);
  });
  baubles.forEach((bauble, i) => {
    const t0 = 2.60 + (i / Math.max(1, baubles.length - 1)) * .22;
    tl.to(bauble, {scale: 1, duration: .17}, t0)
      .to(bauble, {opacity: 1, duration: .04}, t0);
  });
  tl.to(star, {scale: 1, duration: .16}, 2.84)
    .to(star, {opacity: 1, duration: .04}, 2.84);
  tl.to(whole, {scale: .97, duration: .28}, 2.72)
    .set({}, {}, 'step4');
  let activeStep = -1;
  let pinnedStep = null;
  let pinnedByClick = false;
  let lastScrollY = window.scrollY;

  function stepFromProgress(p) {
    return p < .55 ? 0 : p < 1.55 ? 1 : p < 2.48 ? 2 : 3;
  }

  function setActiveStep(idx) {
    if (idx === activeStep) return;
    activeStep = idx;
    stepItems.forEach((li, i) => li.classList.toggle('is-active', i === idx));
  }

  function renderMain(p) {
    tl.progress(p / 3);
    setActiveStep(stepFromProgress(p));
  }
  renderMain(0);

  const loomScene = scene(lessonSection, (rTop, viewH, _docTop, leftToScroll) => {
    if (pinnedStep !== null) return settled[pinnedStep];
    const startY = viewH * (narrow.matches ? .64 : .60);
    const naturalEndY = viewH * .08;
    const reachableEndY = rTop - Math.max(0, leftToScroll - 36);
    const endY = Math.min(startY - 140, Math.max(naturalEndY, reachableEndY));
    return clamp((startY - rTop) / Math.max(140, startY - endY)) * 3;
  }, renderMain, () => tl.seek('step4'));

  // Each miniature is a snapshot of the same drawing at its settled label.
  const settled = [.52, 1.52, 2.46, 3];
  stepItems.forEach((step, i) => {
    const miniature = step.querySelector('.miniature');
    tl.seek(settled[i]);
    miniature.replaceChildren(drawing.cloneNode(true));
  });
  tl.seek('step1');

  // All input seeks the same progress, including the step highlight.
  function pinStep(i, clicked) {
    if (!enabled) return;
    pinnedStep = i;
    pinnedByClick = clicked;
    invalidate();
  }
  function clearPin() {
    if (pinnedStep === null) return;
    pinnedStep = null;
    pinnedByClick = false;
    if (Number.isFinite(loomScene.value)) setActiveStep(stepFromProgress(loomScene.value));
    invalidate();
  }
  stepItems.forEach((li, i) => {
    li.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse' && !pinnedByClick) pinStep(i, false);
    });
    li.addEventListener('click', () => {
      if (!enabled) return;
      if (pinnedByClick && pinnedStep === i) clearPin();
      else pinStep(i, true);
    });
    li.addEventListener('focus', () => pinStep(i, false));
    li.addEventListener('blur', () => { if (!pinnedByClick) clearPin(); });
    li.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pinStep(i, true);
      }
    });
  });
  stepsEl.addEventListener('pointerleave', () => { if (!pinnedByClick) clearPin(); });

  function syncStepInteractivity() {
    stepItems.forEach(li => {
      if (enabled) li.setAttribute('tabindex', '0');
      else {
        li.removeAttribute('tabindex');
        li.classList.remove('is-active');
      }
    });
    if (!enabled) activeStep = -1;
  }

  const contactSection = document.getElementById('contact');
  const contactArt = contactSection && contactSection.querySelector('.contact-seedling');
  if (contactArt) {
    const contactLine = contactArt.querySelector('.contact-underline');
    const contactStem = contactArt.querySelector('.contact-stem');
    const contactLeaves = [...contactArt.querySelectorAll('.contact-leaf')];

    gsap.set([contactLine, contactStem], {drawSVG: 0, visibility: 'hidden'});
    contactLeaves.forEach(leaf => {
      gsap.set(leaf, {
        svgOrigin: leaf.dataset.origin,
        scale: 0,
        rotation: Number(leaf.dataset.rot) || 0,
        opacity: 0
      });
    });

    const contactTl = gsap.timeline({paused: true, defaults: {ease: 'calm'}});
    contactTl.set(contactLine, {visibility: 'visible'}, .02)
      .to(contactLine, {drawSVG: '100%', duration: .40}, .02)
      .set(contactStem, {visibility: 'visible'}, .36)
      .to(contactStem, {drawSVG: '100%', duration: .38}, .36);

    contactLeaves.forEach((leaf, i) => {
      const t0 = .68 + i * .05;
      contactTl.to(leaf, {scale: 1, rotation: 0, duration: .27}, t0)
        .to(leaf, {opacity: 1, duration: .05}, t0);
    });
    contactTl.progress(0);

    scene(contactSection, (rTop, viewH, _docTop, leftToScroll) => {
      const startY = viewH * .90;
      const naturalEndY = viewH * .45;
      const reachableEndY = rTop - Math.max(0, leftToScroll - 16);
      const endY = Math.min(startY - 1, Math.max(naturalEndY, reachableEndY));
      return clamp((startY - rTop) / Math.max(1, startY - endY));
    }, p => contactTl.progress(p), () => contactTl.progress(1));
  }

  function invalidate() {
    needsTargets = true;
    if (enabled && !document.hidden && !frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    if (!enabled || document.hidden) return;
    const alpha = 1 - Math.exp(-Math.log(10) * (lastTime ? now - lastTime : 16.67) / 180);
    lastTime = now;
    let moving = false;
    if (geometryChanged) measure();
    if (needsTargets) {
      const y = viewY();
      const leftToScroll = maxScroll - y;
      for (const item of onscreen) {
        item.target = item.read(item.docTop - y, vh, item.docTop, leftToScroll);
      }
      needsTargets = false;
    }
    for (const item of onscreen) {
      const gap = item.target - item.value;
      if (!Number.isFinite(item.value) || geometryChanged) {
        item.value = item.target;
      } else if (Math.abs(gap) > .00025) {
        item.value += gap * alpha;
        moving = true;
      } else if (item.target !== item.value) {
        item.value = item.target;
      } else continue;
      item.draw(item.value);
    }
    geometryChanged = false;
    if (moving) frame = requestAnimationFrame(tick);
    else lastTime = 0;
  }

  const visible = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const item = scenes.find(s => s.element === entry.target);
      if (!item) continue;
      item.value = NaN;
      if (entry.isIntersecting) onscreen.add(item);
      else onscreen.delete(item);
    }
    invalidate();
  });
  scenes.forEach(item => visible.observe(item.element));

  function changeMotion(next) {
    enabled = next;
    pinnedStep = null;
    pinnedByClick = false;
    document.documentElement.classList.toggle('still', !enabled);
    syncStepInteractivity();
    cancelAnimationFrame(frame);
    lastTime = frame = 0;
    scenes.forEach(item => { item.value = NaN; if (!enabled) item.still(); });
    geometryChanged = true;
    invalidate();
  }

  measure();
  reduce.addEventListener('change', e => changeMotion(!e.matches));
  changeMotion(enabled);

  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (Math.abs(y - lastScrollY) > 6) {
      lastScrollY = y;
      if (pinnedStep !== null) clearPin();
    }
    invalidate();
  }, {passive: true});
  new ResizeObserver(() => { geometryChanged = true; invalidate(); }).observe(document.body);
  window.addEventListener('resize', () => { geometryChanged = true; invalidate(); });
  window.addEventListener('load', () => { geometryChanged = true; invalidate(); });
  document.querySelectorAll('details.more').forEach(d => {
    d.addEventListener('toggle', () => { geometryChanged = true; invalidate(); });
  });
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame);
    lastTime = frame = 0;
    geometryChanged = true;
    if (!document.hidden) invalidate();
  });

  // Immediate touch/pen feedback on email actions.
  document.querySelectorAll('.email-button').forEach(action => {
    action.addEventListener('pointerdown', event => {
      if (event.isPrimary && event.pointerType !== 'mouse') action.classList.add('is-pressed');
    });
    const release = () => action.classList.remove('is-pressed');
    action.addEventListener('pointerup', release);
    action.addEventListener('pointercancel', release);
    action.addEventListener('lostpointercapture', release);
  });

  const siteHead = document.querySelector('.site-head');
  const menu = document.querySelector('.mobile-nav');
  const menuToggle = menu && menu.querySelector('.menu-toggle');
  const menuOverlay = menu && menu.querySelector('.mobile-menu-overlay');
  const menuVeil = menu && menu.querySelector('.mobile-menu-veil');
  const menuPanel = menu && menu.querySelector('.mobile-menu-panel');
  const barTop = menuToggle && menuToggle.querySelector('.menu-bar-top');
  const barMid = menuToggle && menuToggle.querySelector('.menu-bar-mid');
  const barBot = menuToggle && menuToggle.querySelector('.menu-bar-bot');
  const bgLandmarks = [document.querySelector('main'), document.querySelector('footer')].filter(Boolean);

  let menuOpen = false;
  let menuAnim = null;
  let scrollLocked = false;
  let prevHtmlOverflow = '';
  let prevBodyOverflow = '';
  let prevBodyPadRight = '';

  if (barTop && barMid && barBot) {
    gsap.set(barTop, {svgOrigin: '12 7'});
    gsap.set(barMid, {svgOrigin: '12 12'});
    gsap.set(barBot, {svgOrigin: '12 17'});
  }

  function syncMenuTop() {
    if (!siteHead || !menuOverlay) return;
    const bottom = Math.max(0, siteHead.getBoundingClientRect().bottom);
    menuOverlay.style.setProperty('--menu-top', `${bottom}px`);
  }

  function onMenuTouchMove(e) {
    if (!scrollLocked) return;
    if (menuPanel && menuPanel.contains(e.target) && menuPanel.scrollHeight > menuPanel.clientHeight) return;
    e.preventDefault();
  }

  function lockScroll() {
    if (scrollLocked) return;
    const sbw = window.innerWidth - document.documentElement.clientWidth;
    prevHtmlOverflow = document.documentElement.style.overflow;
    prevBodyOverflow = document.body.style.overflow;
    prevBodyPadRight = document.body.style.paddingRight;
    if (sbw > 0) {
      const currentPad = parseFloat(getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.paddingRight = `${currentPad + sbw}px`;
      if (menuPanel) menuPanel.style.paddingRight = `${sbw}px`;
    }
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.addEventListener('touchmove', onMenuTouchMove, {passive: false});
    bgLandmarks.forEach(el => { el.inert = true; });
    scrollLocked = true;
  }

  function unlockScroll() {
    if (!scrollLocked) return;
    document.documentElement.style.overflow = prevHtmlOverflow;
    document.body.style.overflow = prevBodyOverflow;
    document.body.style.paddingRight = prevBodyPadRight;
    if (menuPanel) menuPanel.style.paddingRight = '';
    document.removeEventListener('touchmove', onMenuTouchMove);
    bgLandmarks.forEach(el => { el.inert = false; });
    scrollLocked = false;
  }

  function menuFocusables() {
    if (!menuToggle || !menuPanel) return [];
    return [menuToggle, ...menuPanel.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  }

  // How the phone menu opens: uncovered from the top, links still. [closed, open, seconds to open, seconds to close]
  const MENU_STYLES = {
    unroll: [{clipPath: 'inset(0% 0% 100% 0%)'}, {clipPath: 'inset(0% 0% 0% 0%)'}, .32, .24]
  };
  let menuStyle = 'unroll';

  // Runs from wherever the element is now, so tapping again midway simply turns it round.
  function menuTween(el, to, seconds, easing) {
    const now = getComputedStyle(el), from = {};
    for (const key in to) from[key] = now[key];
    el.getAnimations().forEach(a => a.cancel());
    Object.assign(el.style, to);
    if (seconds && Object.keys(to).length) el.animate([from, to], {duration: seconds * 1000, easing});
  }

  function moveMenu(open, seconds) {
    const easing = open ? 'cubic-bezier(.25, .7, .2, 1)' : 'cubic-bezier(.4, 0, .6, 1)';
    menuTween(menuPanel, MENU_STYLES[menuStyle][open ? 1 : 0], seconds, easing);
    menuTween(menuVeil, {opacity: open ? '1' : '0'}, seconds, 'ease-out');
  }

  function setMenuClosedProps() {
    moveMenu(false, 0);
    gsap.set(barTop, {svgOrigin: '12 7', y: 0, rotation: 0});
    gsap.set(barMid, {svgOrigin: '12 12', opacity: 1, scaleX: 1});
    gsap.set(barBot, {svgOrigin: '12 17', y: 0, rotation: 0});
  }

  function setMenuOpenProps() {
    moveMenu(true, 0);
    gsap.set(barTop, {svgOrigin: '12 7', y: 5, rotation: 45});
    gsap.set(barMid, {svgOrigin: '12 12', opacity: 0, scaleX: 0.4});
    gsap.set(barBot, {svgOrigin: '12 17', y: -5, rotation: -45});
  }

  function openMenu() {
    if (!menu || !menuToggle || !menuOverlay || menuOpen) return;
    const wasHidden = menuOverlay.hidden;
    if (menuAnim) {
      menuAnim.kill();
      menuAnim = null;
    }
    menuOpen = true;
    menuToggle.setAttribute('aria-expanded', 'true');
    syncMenuTop();
    lockScroll();
    menuOverlay.style.pointerEvents = '';
    menuOverlay.hidden = false;

    if (reduce.matches) {
      setMenuOpenProps();
      return;
    }

    if (wasHidden) setMenuClosedProps();

    const openDur = MENU_STYLES[menuStyle][2];
    moveMenu(true, openDur);
    const iconDur = 0.28;
    menuAnim = gsap.timeline({
      defaults: {ease: 'calm', duration: iconDur},
      onComplete() { menuAnim = null; }
    });
    menuAnim
      .to(barTop, {y: 5, rotation: 45}, 0)
      .to(barBot, {y: -5, rotation: -45}, 0)
      .to(barMid, {opacity: 0, scaleX: 0.4, duration: iconDur * 0.5}, 0);
  }

  function closeMenu({returnFocus = false, immediate = false, swift = false, onClosed = null} = {}) {
    if (!menu || !menuToggle || !menuOverlay) return;
    if (!menuOpen && menuOverlay.hidden) {
      if (onClosed) onClosed();
      return;
    }
    if (menuAnim) {
      menuAnim.kill();
      menuAnim = null;
    }
    menuOpen = false;
    menuToggle.setAttribute('aria-expanded', 'false');
    menuOverlay.style.pointerEvents = 'none';

    if (returnFocus) {
      menuToggle.focus();
    } else if (menuPanel && menuPanel.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    const finish = () => {
      menuOverlay.hidden = true;
      menuOverlay.style.pointerEvents = '';
      unlockScroll();
      if (onClosed) onClosed();
    };

    if (immediate || reduce.matches) {
      setMenuClosedProps();
      finish();
      return;
    }

    const closeDur = MENU_STYLES[menuStyle][3] * (swift ? 0.8 : 1);
    moveMenu(false, closeDur);
    if (swift) unlockScroll();

    menuAnim = gsap.timeline({
      defaults: {ease: 'calm'},
      onComplete() { menuAnim = null; }
    });
    menuAnim
      .to(barTop, {y: 0, rotation: 0, duration: 0.25}, 0)
      .to(barBot, {y: 0, rotation: 0, duration: 0.25}, 0)
      .to(barMid, {opacity: 1, scaleX: 1, duration: 0.18}, 0.07)
      .call(finish, null, closeDur);
  }

  if (menuToggle) {
    menuToggle.addEventListener('click', () => {
      if (menuOpen) closeMenu({returnFocus: true});
      else openMenu();
    });
  }
  if (menuVeil) {
    menuVeil.addEventListener('click', () => closeMenu());
  }
  document.addEventListener('keydown', e => {
    if (!menuOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu({returnFocus: true});
      return;
    }
    if (e.key === 'Tab') {
      const focusables = menuFocusables();
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;
      if (e.shiftKey) {
        if (current === first || !focusables.includes(current)) {
          e.preventDefault();
          last.focus();
        }
      } else if (current === last || !focusables.includes(current)) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  narrow.addEventListener('change', e => {
    if (!e.matches && (menuOpen || (menuOverlay && !menuOverlay.hidden))) {
      closeMenu({immediate: true});
    }
  });
  window.addEventListener('resize', () => {
    if (menuOpen || (menuOverlay && !menuOverlay.hidden)) syncMenuTop();
  });

  // Smooth scroll for same-page navigation links (leaves .skip instant).
  const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar']);
  let glide = null;

  function findHeading(target) {
    if (target.id === 'subjects' && tabbedMode && tablist) {
      return tablist;
    }
    for (const heading of target.querySelectorAll('h1, h2, h3')) {
      if (!heading.classList.contains('sr-only') && !heading.closest('[hidden]')) return heading;
    }
    return target;
  }

  function targetScrollY(target, hash) {
    if (hash === '#top' || target === document.body) return 0;
    const docMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const y = window.scrollY;
    const sectionTop = target.getBoundingClientRect().top + y;
    const headingTop = findHeading(target).getBoundingClientRect().top + y;
    const gap = (target.id === 'subjects' && tabbedMode) ? 14 : (narrow.matches ? 16 : 24);
    let destY = headingTop - gap;
    if (destY < sectionTop && headingTop - sectionTop >= 16) destY = sectionTop;
    return clamp(destY, 0, docMax);
  }

  function onGlideKeydown(e) {
    if (!e.defaultPrevented && scrollKeys.has(e.key)) cancelGlide();
  }

  function bindCancel() {
    window.addEventListener('wheel', cancelGlide, {passive: true});
    window.addEventListener('touchstart', cancelGlide, {passive: true});
    window.addEventListener('touchmove', cancelGlide, {passive: true});
    window.addEventListener('keydown', onGlideKeydown);
  }

  function unbindCancel() {
    window.removeEventListener('wheel', cancelGlide);
    window.removeEventListener('touchstart', cancelGlide);
    window.removeEventListener('touchmove', cancelGlide);
    window.removeEventListener('keydown', onGlideKeydown);
  }

  function cancelGlide() {
    if (!glide) return;
    glide.kill();
    glide = null;
    unbindCancel();
  }

  // Arriving at Contact from a link: the email buttons wiggle once, one just after the other.
  function nudgeContact(target) {
    if (target !== contactSection || reduce.matches || !document.body.animate) return;
    contactSection.querySelectorAll('.email-button').forEach((button, i) => {
      button.animate(
        [0, -1.5, 1.3, -.9, .5, 0].map(turn => ({transform: `rotate(${turn}deg)`})),
        {duration: 560, delay: i * 90, easing: 'ease-in-out'}
      );
    });
  }

  function finishGlide(target, hash, pushHistory) {
    if (pushHistory && hash && location.hash !== hash) {
      try { history.pushState(null, '', hash); } catch (_) {}
    }
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({preventScroll: true});
  }

  function travelTo(target, hash, pushHistory, destY, startY) {
    window.scrollTo({top: destY, behavior: 'instant'});
    const shift = window.scrollY - startY;
    travel = document.body.animate(
      [{transform: `translateY(${shift}px)`}, {transform: 'translateY(0)'}],
      {duration: 420 + 730 * clamp(Math.abs(shift) / 1800), easing: 'cubic-bezier(.36, 0, .14, 1)', fill: 'backwards'}
    );
    const slide = travel;
    const follow = () => {
      if (travel !== slide) return;
      invalidate();
      requestAnimationFrame(follow);
    };
    glide = {kill() {
      const y = viewY();
      travel = null;
      slide.cancel();
      window.scrollTo({top: y, behavior: 'instant'});
      invalidate();
    }};
    bindCancel();
    setTimeout(() => { if (travel === slide) nudgeContact(target); }, slide.effect.getTiming().duration * .93);
    slide.onfinish = () => {
      if (travel !== slide) return;
      travel = null;
      glide = null;
      unbindCancel();
      invalidate();
      finishGlide(target, hash, pushHistory);
    };
    follow();
  }

  function startGlide(target, hash, pushHistory) {
    cancelGlide();
    const startY = window.scrollY;
    const destY = targetScrollY(target, hash);
    const distance = Math.abs(destY - startY);
    if (distance < 2) {
      if (distance > 0) {
        window.scrollTo(0, destY);
        invalidate();
      }
      finishGlide(target, hash, pushHistory);
      if (pushHistory) nudgeContact(target);
      return;
    }
    if (pushHistory && narrow.matches && document.body.animate && window.DOMMatrixReadOnly) {
      travelTo(target, hash, pushHistory, destY, startY);
      return;
    }
    const docMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const duration = 0.6 + 0.7 * clamp(distance / Math.max(docMax, 1200));
    const state = {y: startY};
    let nudged = !pushHistory;
    bindCancel();
    glide = gsap.to(state, {
      y: destY,
      duration,
      ease: 'calm',
      onUpdate() {
        window.scrollTo(0, state.y);
        invalidate();
        if (!nudged && this.progress() > .92) {
          nudged = true;
          nudgeContact(target);
        }
      },
      onComplete() {
        glide = null;
        unbindCancel();
        window.scrollTo(0, destY);
        invalidate();
        finishGlide(target, hash, pushHistory);
      }
    });
  }

  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = e.target.closest('a[href^="#"]');
    if (!link || link.classList.contains('skip')) return;
    const hash = link.getAttribute('href');
    if (!hash || hash === '#' || hash === '#main') return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    const selectKey = link.dataset.selectTutor;
    if (selectKey && tabbedMode) {
      selectTutor(selectKey, {animate: true});
    }
    if (tabbedMode && target === reviewsSection && reviewsSection.hidden) selectTutor('barney', {animate: false});
    if (menuOpen && ((menu && menu.contains(link)) || (siteHead && siteHead.contains(link)))) {
      if (reduce.matches) {
        closeMenu({immediate: true});
        return;
      }
      e.preventDefault();
      closeMenu({swift: true, onClosed: () => startGlide(target, hash, true)});
      return;
    }
    if (reduce.matches) return;
    e.preventDefault();
    startGlide(target, hash, true);
  });

  window.addEventListener('popstate', () => {
    const hash = location.hash;
    if (hash === '#main') return;
    const target = hash ? document.getElementById(hash.slice(1)) : document.body;
    if (!target) return;
    if (menuOpen) closeMenu({immediate: true});
    if (reduce.matches) {
      cancelGlide();
      window.scrollTo(0, targetScrollY(target, hash || '#top'));
      invalidate();
      return;
    }
    startGlide(target, hash || '#top', false);
  });

  reduce.addEventListener('change', e => {
    if (e.matches) {
      cancelGlide();
      cancelTutorHint({markPlayed: true});
      if (menuAnim) menuAnim.progress(1);
      if (tutorSwitchAnim || pointerAnim) settleTutorPanels();
    }
  });
})();
