/* WORKS — 스크롤 시 프로젝트를 하나씩 활성화하는 레일 모션
 *
 * 좌표는 모두 Figma 1920 캔버스 기준(px). 실제 스크롤 = 캔버스 px × z.
 *  - step 0      : 인트로 (밝은 배경, 활성 없음)
 *  - step 1..11  : 프로젝트 1개씩 활성 (리스트가 110px씩 위로 이동)
 *  - 레일 이후   : and 섹션이 자연 스크롤로 올라오고, 밝은 배경 + 헤더 축소
 */
(function () {
  'use strict';

  var ITEM_STEP = 110;          // 리스트 아이템 간격 (90 + gap 20)
  var SCROLL_PER_STEP = 420;    // 프로젝트 하나당 스크롤 거리
  var MAX_OFFSET = 1820;        // Figma 마지막 프레임: and 섹션 top -44 (= 486 + 1290 - 1820)
  var LIGHT_AFTER = 200;        // 레일 종료 후 이만큼 지나면 밝은 화면으로 전환
  var COMPACT_AFTER = 300;      // 헤더 축소 시점

  var root = document.documentElement;
  var spacer = document.querySelector('.scroll-spacer');
  var track = document.getElementById('track');
  var items = Array.prototype.slice.call(document.querySelectorAll('.item'));
  var bgs = Array.prototype.slice.call(document.querySelectorAll('.bg > *'));
  var COUNT = items.length;
  var RAIL_END = (COUNT + 1) * SCROLL_PER_STEP;
  var RAIL_OFFSET = ITEM_STEP * (COUNT - 1);

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var z = 1, vh = 1080;
  var current = 0, target = 0;
  var activeIndex = -2;
  var rafId = null;

  function layout() {
    z = window.innerWidth / 1920;
    vh = window.innerHeight / z;
    root.style.setProperty('--z', z);
    root.style.setProperty('--vh', vh + 'px');
    // 전체 스크롤 높이 = 레일 + 이후 자연 스크롤 구간 + 뷰포트
    spacer.style.height = (RAIL_END + (MAX_OFFSET - RAIL_OFFSET) + vh) * z + 'px';
    update();
  }

  // 스크롤 위치(캔버스 px) → 단계/오프셋
  function read() {
    var s = window.scrollY / z;
    var step = Math.min(COUNT, Math.max(0, Math.floor(s / SCROLL_PER_STEP)));
    var after = s - RAIL_END;
    var offset, active;

    if (after <= 0) {
      offset = ITEM_STEP * Math.max(0, step - 1);
      active = step - 1;                // -1 = 인트로
    } else {
      offset = Math.min(MAX_OFFSET, RAIL_OFFSET + after);
      active = after > LIGHT_AFTER ? -1 : COUNT - 1;
    }
    return { offset: offset, active: active, compact: after > COMPACT_AFTER };
  }

  function setActive(i) {
    if (i === activeIndex) return;
    activeIndex = i;
    items.forEach(function (el, k) { el.classList.toggle('is-active', k === i); });
    bgs.forEach(function (el, k) {
      el.classList.toggle('is-on', k === i);
      // 영상 배경은 활성일 때만 재생 (모션 최소화 설정이면 포스터만 표시)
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

  function render() {
    // 리스트 시작점: 뷰포트 중앙 기준 (1080 높이에서 Figma와 동일한 486px)
    var base = vh / 2 - 54;
    track.style.transform = 'translate3d(0,' + (base - current).toFixed(2) + 'px,0)';
  }

  function tick() {
    var diff = target - current;
    if (Math.abs(diff) < 0.1 || reduceMotion) {
      current = target;
      rafId = null;
    } else {
      current += diff * 0.12;
      rafId = requestAnimationFrame(tick);
    }
    render();
  }

  function update() {
    var st = read();
    target = st.offset;
    setActive(st.active);
    root.classList.toggle('is-compact', st.compact);
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  // 프로젝트명 클릭 → 해당 프로젝트 단계로 스크롤
  items.forEach(function (el, i) {
    el.querySelector('.item__name').addEventListener('click', function () {
      var y = ((i + 1) * SCROLL_PER_STEP + SCROLL_PER_STEP / 2) * z;
      window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  });

  // 링크가 아직 없는 프로젝트 버튼은 이동하지 않음
  document.querySelectorAll('.pill[aria-disabled="true"]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); });
  });

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', layout);
  layout();
  current = target;
  render();
})();
