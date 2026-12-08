/*
 * "Why it matters" page (P5): the "See it happen" chat example.
 * When the example scrolls into view: the AI "types", its reply appears,
 * the flagged parts light up, then a mouse pointer glides to each flag
 * and its explanation ("Take a closer look because…" or "Worth checking because…") pops up underneath.
 * Afterwards visitors can hover over (or tap) the flags themselves.
 * Speeds: CURSOR_MOVE and TIP_HOLD below. Other timings are in play().
 */
(function () {
  const stage = document.getElementById('agree-stage');
  if (!stage) return;

  const typing = document.getElementById('agree-typing');
  const reply = document.getElementById('agree-reply');
  const tip = document.getElementById('agree-tip');
  const hint = document.getElementById('agree-hint');
  const cursor = document.getElementById('agree-cursor');
  const replayBtn = document.getElementById('agree-replay');
  const marks = Array.from(stage.querySelectorAll('.flag-mark'));

  const CURSOR_MOVE = 1000; // ms the pointer takes to glide to the next flag
  const TIP_HOLD = 3000;    // ms each explanation stays open (reading time)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let timers = [];
  let touring = false;
  let pinned = null;

  function at(fn, ms) { timers.push(setTimeout(fn, ms)); }
  function stopAll() { timers.forEach(clearTimeout); timers = []; }

  /* ---------- Explanation pop-up ---------- */

  function placeTip(mark) {
    const box = stage.getBoundingClientRect();
    const lines = mark.getClientRects();
    const last = lines[lines.length - 1];
    let left = last.left - box.left;
    left = Math.max(8, Math.min(left, box.width - tip.offsetWidth - 8));
    tip.style.left = left + 'px';
    tip.style.top = (last.bottom - box.top + 8) + 'px';
  }

  function showTip(mark) {
    marks.forEach(function (m) { m.classList.toggle('active', m === mark); });
    window.ROSE_FLAGS.fillTip(tip, mark.dataset.flag, mark.dataset.reason);
    tip.hidden = false;
    placeTip(mark);
  }

  function hideTip() {
    tip.hidden = true;
    pinned = null;
    marks.forEach(function (m) { m.classList.remove('active'); });
  }

  marks.forEach(function (mark) {
    mark.addEventListener('mouseenter', function () { if (!touring && !pinned) showTip(mark); });
    mark.addEventListener('mouseleave', function () { if (!touring && !pinned) hideTip(); });
    mark.addEventListener('focus', function () { if (!touring) showTip(mark); });
    mark.addEventListener('blur', function () { if (!touring && pinned !== mark) hideTip(); });
    mark.addEventListener('click', function (e) {
      e.stopPropagation();
      if (touring) return;
      if (pinned === mark) { hideTip(); return; }
      pinned = mark;
      showTip(mark);
    });
    mark.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mark.click(); }
    });
  });
  document.addEventListener('click', function () { if (pinned) hideTip(); });
  window.addEventListener('resize', function () {
    const open = stage.querySelector('.flag-mark.active');
    if (open && !tip.hidden) placeTip(open);
  });

  /* ---------- Mouse pointer ---------- */

  function moveCursor(x, y, ms) {
    cursor.style.transitionDuration = ms + 'ms, 300ms';
    cursor.style.transform = 'translate(' + Math.round(x) + 'px, ' + Math.round(y) + 'px)';
  }

  // Rest a little way into the flag's last line, so the explanation opens right underneath.
  function cursorSpot(mark) {
    const box = stage.getBoundingClientRect();
    const lines = mark.getClientRects();
    const line = lines[lines.length - 1];
    return {
      x: line.left - box.left + Math.min(48, line.width / 2),
      y: line.top - box.top + line.height * 0.15,
    };
  }

  function homeSpot() { return { x: stage.clientWidth - 48, y: stage.clientHeight - 36 }; }

  /* ---------- The sequence ---------- */

  function reset() {
    stopAll();
    hideTip();
    touring = false;
    typing.classList.remove('show');
    reply.classList.remove('show');
    marks.forEach(function (m) { m.classList.remove('on'); });
    cursor.classList.remove('show');
    const home = homeSpot();
    moveCursor(home.x, home.y, 0);
    hint.textContent = 'Watch R.O.S.E. Shield explain each flag.';
  }

  function play() {
    reset();
    touring = true;
    // 1. The AI "types", then its reply appears.
    at(function () { typing.classList.add('show'); }, 300);
    at(function () { typing.classList.remove('show'); reply.classList.add('show'); }, reduceMotion ? 300 : 1800);
    // 2. The flagged parts light up one by one.
    let t = reduceMotion ? 400 : 2400;
    marks.forEach(function (m, i) { at(function () { m.classList.add('on'); }, t + i * 500); });
    t += marks.length * 500 + 400;
    // 3. The pointer visits each flag and its explanation opens.
    at(function () { cursor.classList.add('show'); }, t);
    t += 350;
    marks.forEach(function (mark) {
      at(function () {
        hideTip();
        const spot = cursorSpot(mark);
        moveCursor(spot.x, spot.y, CURSOR_MOVE);
      }, t);
      at(function () { showTip(mark); }, t + CURSOR_MOVE);
      t += CURSOR_MOVE + TIP_HOLD;
    });
    // 4. The pointer leaves; visitors can explore the flags themselves.
    at(function () {
      hideTip();
      const home = homeSpot();
      moveCursor(home.x, home.y, CURSOR_MOVE);
      cursor.classList.remove('show');
      touring = false;
      hint.textContent = 'Move your mouse over a highlighted part to see its reason again.';
    }, t);
  }

  replayBtn.addEventListener('click', function (e) { e.stopPropagation(); play(); });

  // Start the first time the example is mostly on screen.
  reset();
  if ('IntersectionObserver' in window) {
    const watcher = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { watcher.disconnect(); play(); }
    }, { threshold: 0.6 });
    watcher.observe(stage);
  } else {
    play();
  }
})();
