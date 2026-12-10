/* WORKS — 스크롤 한 번에 프로젝트 하나씩 활성화하는 레일 모션
 *
 * 크기는 Figma px 그대로 고정(화면 배율 스케일 없음). 세로 위치는 뷰포트 중앙 기준.
 *  - step 0      : 인트로 (밝은 배경, 활성 없음)
 *  - step 1..11  : 프로젝트 1개씩 활성 (리스트가 110px씩 위로 이동)
 *  - step 12     : and 섹션 (밝은 배경 + 헤더 축소) — 하단 2004·2026은 디자인처럼 절반만 노출
 *  - step 13     : 작업 이미지 스트립 — Figma 2357:49473 (1080에서 연도 top 118, 이미지 top 500). 이미지는 무한 흐름
 * 휠·터치 스와이프·키보드 입력 1회 = 1 step 이동.
 * 프로젝트명/버튼에 마우스를 올리면 해당 프로젝트의 배경과 버튼을 미리 보여준다.
 */
(function () {
  'use strict';

  var ITEM_STEP = 110;          // 리스트 아이템 간격 (90 + gap 20)
  var SCROLL_PER_STEP = 420;    // step 하나가 차지하는 스크롤 길이 (스크롤바 드래그용)
  var MAX_OFFSET = 1820;        // Figma 마지막 프레임 오프셋 (높이 1080 기준, 낮은 화면의 상한 계산에 사용)
  var LIGHT_AFTER = 200;        // 레일 종료 후 이만큼 지나면 밝은 화면으로 전환
  var COMPACT_AFTER = 300;      // 헤더 축소 시점

  // 한 번의 제스처를 하나로 묶는 기준
  var STEP_COOLDOWN = 650;      // step 이동 후 최소 대기(ms)
  var GESTURE_GAP = 140;        // 휠 이벤트가 이만큼 끊겨야 새 제스처로 인정(ms) — 트랙패드 관성 무시
  var SWIPE_MIN = 40;           // 터치 스와이프 최소 거리(px)

  var root = document.documentElement;
  var spacer = document.querySelector('.scroll-spacer');
  var track = document.getElementById('track');
  var years = document.querySelector('.more__years');
  var btnTop = document.getElementById('btn-top');
  var btnPdf = document.getElementById('btn-pdf');
  var items = Array.prototype.slice.call(document.querySelectorAll('.item'));
  var bgs = Array.prototype.slice.call(document.querySelectorAll('.bg > *'));
  var COUNT = items.length;
  var AND_STEP = COUNT + 1;                           // and 섹션
  var LAST_STEP = COUNT + 2;                          // 작업 이미지 스트립 (페이지 끝)
  var MORE_TOP = 1290;                                // 리스트 시작점 → and 섹션 (Figma)
  var MORE_END = 1799;                                // Figma 2357:49473 마지막 화면: 연도 top 118 → .more top -719 (1080 기준)
  var STRIP_TOP = 1219;                               // and 섹션 시작 → 작업 이미지 상단 (Figma 마지막 화면 500 + 719)
  var STRIP_MIN_TOP = 270;                            // 마지막 화면에서 이미지 상단의 최소 화면 위치
  var STRIP_SHOW = 80;                                // and → 스트립 이동이 이만큼 진행되면 연도 위치 복귀
  var YEARS_GAP = 40;                                 // 프로젝트 목록과 연도 숫자 사이 최소 여백
  var COLS_MIN_TOP = 220;                             // 낮은 화면: 프로젝트 목록이 헤더 아래에 오도록
  var RAIL_END = (COUNT + 1) * SCROLL_PER_STEP;
  var RAIL_OFFSET = ITEM_STEP * (COUNT - 1);

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var dpr = window.devicePixelRatio || 1;
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var z = 1, vh = 1080;          // z: 스크롤 배율 (크기 고정이므로 항상 1)
  var endOffset = MAX_OFFSET, END_SCROLL = RAIL_END + (MAX_OFFSET - RAIL_OFFSET);
  var stripOffset = MAX_OFFSET, STRIP_SCROLL = END_SCROLL + 2;
  var current = 0, target = 0;
  var rafId = null;

  var scrollActive = -1;        // 스크롤로 정해진 활성 프로젝트
  var hoverIndex = -1;          // 마우스를 올린 프로젝트
  var shownIndex = -2;          // 실제로 화면에 보이는 프로젝트
  var leaveTimer = null;

  /* ---------- 레이아웃 ---------- */
  function layout() {
    vh = window.innerHeight;
    root.style.setProperty('--vh', vh + 'px');
    // 마지막 화면: 2004·2026 글자의 세로 중앙이 화면 하단에 오도록 (해상도와 무관하게 절반 노출)
    var base = listBase();
    var g = yearsGlyph();
    var half = Math.round(base + MORE_TOP + g.center - vh);
    // 낮은 화면에서는 프로젝트 목록(cols)이 헤더에 가리지 않는 선까지만
    var cols = document.querySelector('.more__cols');
    var colsTop = MORE_TOP + cols.offsetTop;
    endOffset = Math.min(half, Math.round(base + colsTop - COLS_MIN_TOP));
    END_SCROLL = RAIL_END + Math.max(0, endOffset - RAIL_OFFSET);

    // 그래도 부족하면(1920 모니터의 브라우저 높이 ~940 등) 연도 텍스트만 따로 올려 절반 노출.
    // 단, 숫자 윗부분이 프로젝트 목록 아래 여백(YEARS_GAP)을 침범하지 않게.
    var shift = 0;
    var endTop = base - endOffset + MORE_TOP;             // 마지막 화면에서 .more 의 top
    var centerOnScreen = endTop + g.center;
    if (centerOnScreen > vh) {
      var colsBottom = endTop + cols.offsetTop + cols.offsetHeight;
      var minShift = (colsBottom + YEARS_GAP) - (centerOnScreen - g.half);
      shift = Math.min(0, Math.max(vh - centerOnScreen, minShift));
    }
    root.style.setProperty('--years-shift', Math.round(shift) + 'px');

    // 마지막 화면: Figma 2357:49473(1920×1080) — .more 시작 + 1799 가 화면 하단 (연도 top 118, 이미지 top 500).
    // 1080보다 높은 화면은 Figma 2361:56604(2560×1480) 비율로 콘텐츠를 가운데 쪽으로 내림
    //   (높이 400 증가 → 연도 +100, 이미지 +128 → 연도 top 218, 이미지 top 628)
    var extra = Math.max(0, vh - 1080);
    var stripTop = STRIP_TOP + Math.round(extra * .07);
    root.style.setProperty('--strip-top', stripTop + 'px');
    var moreTopOnScreen = extra > 0 ? -719 + extra * .25 : vh - MORE_END;
    // 낮은 화면에서는 이미지 상단이 축소된 헤더(하단 ~235px) 아래에 머물도록 STRIP_MIN_TOP 까지만 올림
    stripOffset = Math.min(Math.round(base + MORE_TOP - moreTopOnScreen), Math.round(base + MORE_TOP + stripTop - STRIP_MIN_TOP));
    stripOffset = Math.max(endOffset, stripOffset);
    STRIP_SCROLL = END_SCROLL + Math.max(2, stripOffset - endOffset);
    spacer.style.height = (STRIP_SCROLL + vh) * z + 'px';
    update();
  }

  // 연도 텍스트의 실제 글자(숫자) 세로 중앙과 절반 높이 — .more 기준 px
  function yearsGlyph() {
    var cs = getComputedStyle(years);
    var size = parseFloat(cs.fontSize);
    var box = years.offsetHeight;
    try {
      var ctx = document.createElement('canvas').getContext('2d');
      ctx.font = cs.fontWeight + ' ' + size + 'px ' + cs.fontFamily;
      var m = ctx.measureText('2004');
      if (m.fontBoundingBoxAscent && m.actualBoundingBoxAscent) {
        var fa = m.fontBoundingBoxAscent, fd = m.fontBoundingBoxDescent;
        var baseline = (box - (fa + fd)) / 2 + fa;        // line-height 박스 안 baseline
        var h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        var center = baseline - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
        return { center: years.offsetTop + center, half: h / 2 };
      }
    } catch (e) {}
    return { center: years.offsetTop + box * .4, half: size * .3 };
  }

  // 활성 행 위치: 뷰포트 중앙 (1080 높이에서 Figma와 동일한 486px).
  // 낮은 화면에서는 헤더(하단 366px)와 겹치지 않도록 최소 420px.
  var MIN_BASE = 420;
  function listBase() { return Math.max(vh / 2 - 54, MIN_BASE); }

  /* ---------- step ↔ 스크롤 위치 ---------- */
  function stepPos(k) {
    if (k <= 0) return 0;
    if (k >= LAST_STEP) return STRIP_SCROLL;
    if (k === AND_STEP) return END_SCROLL;
    return k * SCROLL_PER_STEP + SCROLL_PER_STEP / 2;
  }

  function currentStep() {
    var s = window.scrollY / z;
    if (s >= STRIP_SCROLL - 1) return LAST_STEP;
    if (s >= RAIL_END) return AND_STEP;
    return Math.min(COUNT, Math.max(0, Math.floor(s / SCROLL_PER_STEP)));
  }

  function goTo(k) {
    k = Math.max(0, Math.min(LAST_STEP, k));
    window.scrollTo(0, Math.round(stepPos(k) * z));   // 이동은 즉시, 모션은 tick()이 담당
  }

  /* ---------- 스크롤 위치 → 상태 ---------- */
  function read() {
    var s = window.scrollY / z;
    var step = Math.min(COUNT, Math.max(0, Math.floor(s / SCROLL_PER_STEP)));
    var after = s - RAIL_END;
    var offset, active;

    if (after < 0) {
      // 인트로(step 0)는 리스트를 한 칸 아래(-110)에 두어,
      // 첫 스크롤에도 KB국민은행이 다른 프로젝트처럼 위로 올라오며 활성화되도록 함
      offset = ITEM_STEP * (step - 1);
      active = step - 1;                // -1 = 인트로
    } else {
      offset = RAIL_OFFSET + after;
      // and 섹션까지는 기존 그대로, 그 뒤(END_SCROLL ~ STRIP_SCROLL)는 스트립 위치까지 이어서 이동
      offset = offset <= endOffset ? offset
        : endOffset + (stripOffset - endOffset) * Math.min(1, (window.scrollY / z - END_SCROLL) / (STRIP_SCROLL - END_SCROLL));
      active = COUNT - 1;
    }
    return { offset: offset, active: active };
  }

  /* ---------- 화면에 보일 프로젝트 (호버 > 스크롤) ---------- */
  function show(i) {
    if (i === shownIndex) return;
    shownIndex = i;
    items.forEach(function (el, k) { el.classList.toggle('is-active', k === i); });
    bgs.forEach(function (el, k) {
      el.classList.toggle('is-on', k === i);
      // 영상 배경은 보일 때만 재생 (모션 최소화 설정이면 포스터만 표시)
      var v = el.querySelector('video');
      if (!v) return;
      if (k === i && !reduceMotion) {
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      } else {
        v.pause();
      }
    });
    root.classList.toggle('is-dark', i >= 0);
  }

  function refresh() {
    show(hoverIndex >= 0 ? hoverIndex : scrollActive);
  }

  /* ---------- 렌더 루프 ---------- */
  function render() {
    // 리스트 시작점: 뷰포트 중앙 기준 (1080 높이에서 Figma와 동일한 486px)
    var base = listBase();
    // 정지 상태에서 기기 픽셀에 맞춰 이미지·글자가 흐려지지 않게 반올림
    var y = base - current;
    if (!rafId || current === target) y = Math.round(y * dpr) / dpr;
    track.style.transform = 'translate3d(0,' + y.toFixed(2) + 'px,0)';
  }

  // 시간 기반 트윈: 프로젝트 간(110px)은 짧게, 개인작업 ↔ and 섹션(720px)은 길고 부드럽게
  var SHORT_MS = 750, LONG_MS = 1600;
  var tween = null;
  var railActive = -1;
  function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
  function easeInOutCubic(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // 밝은 화면 전환·헤더 축소는 실제 움직이는 위치(current)에 맞춰 진행
  function applyPhase() {
    var past = current - RAIL_OFFSET;
    scrollActive = past > LIGHT_AFTER ? -1 : railActive;
    refresh();
    root.classList.toggle('is-compact', past > COMPACT_AFTER);
    if (typeof stripRun === 'function') stripRun(past > COMPACT_AFTER);
    root.classList.toggle('is-strip', current > endOffset + STRIP_SHOW);
    // 탑 버튼: 인트로(offset -110)에서는 숨김, KB국민은행 활성화(offset 0)부터 계속 노출
    var hasTop = current > -ITEM_STEP / 2;
    root.classList.toggle('has-top', hasTop);
    btnTop.tabIndex = hasTop ? 0 : -1;
    btnPdf.tabIndex = hasTop ? 0 : -1;
  }

  function tick(now) {
    var p = tween.dur ? Math.min(1, (now - tween.t0) / tween.dur) : 1;
    current = tween.from + (tween.to - tween.from) * tween.ease(p);
    render();
    applyPhase();
    rafId = p < 1 ? requestAnimationFrame(tick) : null;
  }

  function setTarget(t) {
    if (t === target) return;
    target = t;
    var long = Math.abs(t - current) > 300;
    tween = {
      from: current, to: t, t0: performance.now(),
      dur: reduceMotion ? 0 : (long ? LONG_MS : SHORT_MS),
      ease: long ? easeInOutCubic : easeOutQuart
    };
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  function update() {
    var st = read();
    railActive = st.active;
    setTarget(st.offset);
    applyPhase();
  }

  /* ---------- 입력: 한 번에 한 step ---------- */
  var lastStepAt = -Infinity;
  var lastWheelAt = -Infinity;

  function stepBy(dir) {
    var now = performance.now();
    if (now < busyUntil) return;                  // 긴 전환(개인작업 ↔ and)이 끝날 때까지 대기
    var from = currentStep();
    var to = Math.max(0, Math.min(LAST_STEP, from + dir));
    if (to === from) return;
    lastStepAt = now;
    if (from >= AND_STEP || to >= AND_STEP) busyUntil = now + LONG_MS - 200;
    goTo(to);
  }
  var busyUntil = -Infinity;

  window.addEventListener('wheel', function (e) {
    if (e.ctrlKey) return;                       // 브라우저 확대/축소는 그대로
    e.preventDefault();
    var now = performance.now();
    var gap = now - lastWheelAt;
    lastWheelAt = now;
    if (Math.abs(e.deltaY) < 2) return;
    // 직전 step 이후 충분히 지났고, 이전 휠 흐름(관성)이 끊긴 뒤의 새 입력만 인정
    if (now - lastStepAt < STEP_COOLDOWN || gap < GESTURE_GAP) return;
    stepBy(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });

  var touchY = null;
  window.addEventListener('touchstart', function (e) {
    touchY = e.touches.length === 1 ? e.touches[0].clientY : null;
  }, { passive: true });
  window.addEventListener('touchmove', function (e) {
    if (touchY !== null) e.preventDefault();     // 네이티브 스크롤 대신 step 이동
  }, { passive: false });
  window.addEventListener('touchend', function (e) {
    if (touchY === null) return;
    var dy = touchY - e.changedTouches[0].clientY;
    touchY = null;
    if (stripSwiped) { stripSwiped = false; return; }   // 작업 이미지를 가로로 끌었으면 step 이동 안 함
    if (Math.abs(dy) >= SWIPE_MIN) stepBy(dy > 0 ? 1 : -1);
  });

  window.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var k = e.key;
    if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) stepBy(1);
    else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) stepBy(-1);
    else if (k === 'Home') goTo(0);
    else if (k === 'End') goTo(LAST_STEP);
    else return;
    e.preventDefault();
  });

  /* ---------- 프로젝트명: 호버 미리보기 + 클릭 이동 ---------- */
  function hoverOn(i) {
    clearTimeout(leaveTimer);
    hoverIndex = i;
    refresh();
  }
  function hoverOff() {
    clearTimeout(leaveTimer);
    // 이름 → 버튼으로 옮겨가는 사이 깜빡이지 않도록 약간 지연
    leaveTimer = setTimeout(function () { hoverIndex = -1; refresh(); }, 120);
  }

  items.forEach(function (el, i) {
    var name = el.querySelector('.item__name');
    var pills = Array.prototype.slice.call(el.querySelectorAll('.pill'));

    name.addEventListener('click', function () { goTo(i + 1); });

    if (canHover) {
      [name].concat(pills).forEach(function (t) {
        t.addEventListener('mouseenter', function () { hoverOn(i); });
        t.addEventListener('mouseleave', hoverOff);
      });
    }
    // 키보드 포커스도 호버와 동일하게 미리보기
    pills.forEach(function (pill) {
      pill.addEventListener('focus', function () { hoverOn(i); });
      pill.addEventListener('blur', hoverOff);
    });
  });

  /* ---------- 작업 이미지 무한 흐름 ----------
   * 항목마다 translate3d 로 위치를 옮기고, 왼쪽으로 완전히 나간 항목은 띠의 맨 끝(오른쪽)으로 되돌린다.
   * 화면이 아주 넓으면 목록을 복제해 빈틈이 생기지 않게 한다. and·마지막 화면에서만 움직임. */
  var stripTrack = document.getElementById('strip-track');
  var STRIP_GAP = 28, STRIP_SPEED = 30;           // px/s
  var stripItems = [], stripLen = 0, stripMaxW = 600, stripX = 0, stripLast = 0, stripRaf = null;
  function buildStrip() {
    var base = Array.prototype.slice.call(stripTrack.querySelectorAll('.strip__item:not([data-clone])'));
    var setW = base.reduce(function (a, el) { return a + el.offsetWidth + STRIP_GAP; }, 0);
    var need = window.innerWidth + 2000;          // 왼쪽 여유(최대 항목 폭) + 화면 + 오른쪽 대기 구간
    var sets = Math.max(1, Math.ceil(need / setW));
    stripTrack.querySelectorAll('[data-clone]').forEach(function (el) { el.remove(); });
    for (var k = 1; k < sets; k++) {
      base.forEach(function (el) {
        var c = el.cloneNode(true);
        c.setAttribute('data-clone', '');
        c.setAttribute('aria-hidden', 'true');
        stripTrack.appendChild(c);
      });
    }
    stripItems = []; var x = 0;
    Array.prototype.forEach.call(stripTrack.children, function (el) {
      stripItems.push({ el: el, x: x, w: el.offsetWidth, on: null });
      x += el.offsetWidth + STRIP_GAP;
    });
    stripLen = x;
    stripMaxW = stripItems.reduce(function (m, it) { return Math.max(m, it.w); }, 0);
    placeStrip();
    // 화면에 처음 들어올 때 디코딩 지연으로 빈칸이 보이지 않도록 미리 디코딩
    stripTrack.querySelectorAll('img').forEach(function (img) {
      if (img.decode) img.decode().catch(function () {});
    });
  }
  function placeStrip() {
    var L = stripLen, lead = stripMaxW + 100;     // 가장 넓은 항목이 화면 왼쪽 밖으로 완전히 나간 뒤에 되돌림
    // 화면 밖 항목은 그리지 않음 (큰 그림자 합성 비용 절감).
    // 다시 보이게 될 때 미리 그려 둘 시간을 주려고 화면 오른쪽 800px 앞에서부터 켠다 (들어오는 순간 멈칫 방지)
    var right = window.innerWidth + 800;
    for (var i = 0; i < stripItems.length; i++) {
      var it = stripItems[i];
      var p = it.x - stripX;
      p = ((p + lead) % L + L) % L - lead;
      // 소수점 위치 그대로 이동 — 기기 픽셀로 반올림하면 30px/s 처럼 느린 흐름이 0px·1px 계단식으로 움직여 끊겨 보임
      // (항목마다 GPU 레이어라 소수점 이동도 매끄럽게 합성됨)
      p = Math.round(p * 1000) / 1000;
      var on = p < right && p + it.w > -lead;
      if (on !== it.on) { it.on = on; it.el.style.visibility = on ? '' : 'hidden'; }
      if (on) it.el.style.transform = 'translate3d(' + p + 'px,0,0)';
    }
  }
  function stripTick(now) {
    var dt = Math.min(100, now - stripLast);      // 탭 전환 등으로 멈췄다 돌아와도 튀지 않게
    stripLast = now;
    if (!stripDrag) {
      stripX += STRIP_SPEED * dt / 1000;
      // 드래그를 놓은 뒤 관성: 속도가 서서히 줄며 자동 흐름으로 돌아감
      if (stripVel) {
        stripX += stripVel * dt;
        stripVel *= Math.pow(.94, dt / 16.7);
        if (Math.abs(stripVel) < .01) stripVel = 0;
      }
      stripX = wrapX(stripX);
      placeStrip();
    }
    stripRaf = requestAnimationFrame(stripTick);
  }
  function wrapX(x) { return stripLen ? ((x % stripLen) + stripLen) % stripLen : x; }

  /* ---------- 작업 이미지 드래그 (마우스·터치) ----------
   * 가로로 끌면 이미지가 손을 따라 움직이고, 놓으면 관성으로 미끄러진 뒤 다시 천천히 흐른다.
   * 터치에서 세로로 쓸면 기존처럼 화면(step) 이동. */
  var stripDrag = null, stripVel = 0, stripSwiped = false;
  var DRAG_START = 6;                             // 이만큼 움직여야 드래그로 판단(px)
  stripTrack.addEventListener('dragstart', function (e) { e.preventDefault(); });
  stripTrack.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stripSwiped = false;
    stripVel = 0;
    stripDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, sx0: stripX, axis: null, lx: e.clientX, lt: e.timeStamp };
    if (e.pointerType === 'mouse') e.preventDefault();   // 텍스트 선택 방지
  });
  window.addEventListener('pointermove', function (e) {
    var d = stripDrag;
    if (!d || e.pointerId !== d.id) return;
    var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.axis) {
      if (Math.abs(dx) < DRAG_START && Math.abs(dy) < DRAG_START) return;
      d.axis = Math.abs(dx) >= Math.abs(dy) || e.pointerType === 'mouse' ? 'x' : 'y';
      if (d.axis === 'y') { stripDrag = null; return; }     // 세로 스와이프는 step 이동에 맡김
      stripSwiped = true;
      root.classList.add('is-strip-drag');
      try { stripTrack.setPointerCapture(d.id); } catch (err) {}
    }
    var dt = Math.max(1, e.timeStamp - d.lt);
    var v = -(e.clientX - d.lx) / dt;             // px/ms (왼쪽으로 끌면 +)
    stripVel = stripVel * .6 + v * .4;
    d.lx = e.clientX; d.lt = e.timeStamp;
    stripX = wrapX(d.sx0 - dx);
    placeStrip();
  });
  function endDrag(e) {
    var d = stripDrag;
    if (!d || e.pointerId !== d.id) return;
    stripDrag = null;
    root.classList.remove('is-strip-drag');
    if (d.axis !== 'x' || e.timeStamp - d.lt > 80 || reduceMotion) stripVel = 0;   // 멈췄다 놓으면 관성 없음
    stripVel = Math.max(-4, Math.min(4, stripVel));
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  function stripRun(on) {
    on = on && !reduceMotion && !document.hidden;
    if (on && !stripRaf) { stripLast = performance.now(); stripRaf = requestAnimationFrame(stripTick); }
    else if (!on && stripRaf) { cancelAnimationFrame(stripRaf); stripRaf = null; }
  }
  document.addEventListener('visibilitychange', function () { stripRun(root.classList.contains('is-compact')); });
  window.addEventListener('resize', function () { dpr = window.devicePixelRatio || 1; buildStrip(); });
  buildStrip();

  // 탑 버튼: 마지막 화면 → 인트로(step 0)로 한 번에 이동
  btnTop.addEventListener('click', function () {
    busyUntil = performance.now() + LONG_MS - 200;
    goTo(0);
    btnTop.blur();
  });

  // 링크가 아직 없는 프로젝트 버튼은 이동하지 않음
  document.querySelectorAll('.pill[aria-disabled="true"]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); });
  });

  // overflow: clip 미지원 브라우저 대비 — 고정 화면이 내부 스크롤되면 되돌림
  var stage = document.getElementById('stage');
  stage.addEventListener('scroll', function () { stage.scrollTop = 0; stage.scrollLeft = 0; });

  /* ---------- 상세페이지에서 돌아오면 해당 프로젝트를 활성화 ----------
   * 상세페이지는 같은 도메인(cyimn2.github.io)이므로 referrer 경로로 어느 프로젝트에서 왔는지 판별.
   * referrer가 비어 있는 환경을 위해, 버튼 클릭 시 sessionStorage에도 인덱스를 남겨 둔다(1회용). */
  var RETURN_KEY = 'pw-return';
  items.forEach(function (el, i) {
    el.querySelectorAll('.pill').forEach(function (pill) {
      pill.addEventListener('click', function () {
        try { sessionStorage.setItem(RETURN_KEY, String(i)); } catch (e) {}
      });
    });
  });

  function returnIndex() {
    var saved = null;
    try { saved = sessionStorage.getItem(RETURN_KEY); sessionStorage.removeItem(RETURN_KEY); } catch (e) {}
    // 새로고침·뒤로가기는 브라우저의 스크롤 복원을 그대로 따름
    var nav = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    if (nav && nav.type !== 'navigate') return -1;

    var path = '';
    try {
      var ref = new URL(document.referrer);
      if (ref.origin === location.origin) path = ref.pathname;
    } catch (e) {}
    if (path) {
      for (var i = 0; i < COUNT; i++) {
        var pills = items[i].querySelectorAll('.pill');
        for (var j = 0; j < pills.length; j++) {
          if (path.indexOf(new URL(pills[j].href).pathname) === 0) return i;
        }
      }
      return -1;
    }
    var n = saved === null ? -1 : parseInt(saved, 10);
    return n >= 0 && n < COUNT ? n : -1;
  }

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', layout);
  layout();
  var back = returnIndex();
  if (back >= 0) {
    window.scrollTo(0, Math.round(stepPos(back + 1) * z));
    update();
  }
  // 웹폰트(Ogg) 로드 후 연도 텍스트 크기로 하단 위치 재계산
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  // 첫 진입(새로고침 위치 복원 포함)은 애니메이션 없이 바로 배치
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  tween = null;
  current = target;
  render();
  applyPhase();
})();
