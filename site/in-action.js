/*
 * R.O.S.E. Shield in action: a one-screen, click-through tutorial.
 *
 * Slides, in order:
 *   0  Intro (Meet Sam)
 *   1–5 The five steps
 *   6  Summary
 *
 *  - One slide shows at a time. Back / Next (or the arrow keys) move between them.
 *  - Each slide has reset() (back to its starting look) and play() (its small animation).
 *  - If the visitor's device asks for reduced motion, animations jump to their end state.
 *  - Step 5: an animated mouse pointer glides to each flagged part and "hovers" over it,
 *    which shows why it was flagged. After the tour, visitors can hover over the parts themselves.
 *
 * To change animation speed, edit the numbers (milliseconds) in the play() functions.
 */
(function () {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slides = Array.from(document.querySelectorAll('.step'));
  const STEP_COUNT = 5;          // slides 1–5 are numbered steps
  const LAST = slides.length - 1; // the summary slide
  const CHOICE_SLIDE = 3;        // step 3 needs a choice before Next works
  const dots = Array.from(document.querySelectorAll('.progress .dot'));
  const counter = document.getElementById('counter');
  const backBtn = document.getElementById('back');
  const nextBtn = document.getElementById('next');

  let current = 0;
  let timers = [];
  let choice = null; // 'hide' or 'send', picked in step 3

  function later(fn, ms) {
    if (reduceMotion) { fn(); return; }
    timers.push(setTimeout(fn, ms));
  }
  function stopAnimations() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  // Fade a token out, change its text, fade it back in.
  function swapToken(el, toPlaceholder, delay) {
    later(function () {
      el.classList.add('fading');
      later(function () {
        el.textContent = toPlaceholder ? el.dataset.ph : el.dataset.real;
        el.classList.toggle('ph', toPlaceholder);
        el.classList.toggle('real', !toPlaceholder);
        el.classList.remove('fading');
      }, 250);
    }, delay);
  }

  // Show items one after another (adds the "show" class).
  function revealInTurn(items, start, gap) {
    items.forEach(function (el) { el.classList.remove('show'); });
    items.forEach(function (el, i) { later(function () { el.classList.add('show'); }, start + i * gap); });
  }

  /* ---------- Step 5: flag explanations ---------- */

  const stage5 = document.getElementById('stage-5');
  const tip = document.getElementById('flag-tip');
  const slidesArea = document.querySelector('.slides');
  let pinned = null; // a flag opened by tap/click stays open until tapped again

  function placeTip(mark) {
    const stageBox = stage5.getBoundingClientRect();
    const lines = mark.getClientRects();
    const first = lines[0];
    const last = lines[lines.length - 1];
    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;
    let left = last.left - stageBox.left; // line up with the line it sits under
    left = Math.max(8, Math.min(left, stageBox.width - tipW - 8));
    // Prefer just below the flagged line; if the slide area has no room there, show it above.
    const roomBottom = slidesArea.getBoundingClientRect().bottom - stageBox.top;
    let top = last.bottom - stageBox.top + 8;
    if (top + tipH > roomBottom - 4) top = first.top - stageBox.top - tipH - 8;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  function showTip(mark) {
    stage5.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.toggle('active', m === mark); });
    window.ROSE_FLAGS.fillTip(tip, mark.dataset.flag, mark.dataset.reason);
    tip.hidden = false;
    placeTip(mark);
  }

  function hideTip() {
    tip.hidden = true;
    pinned = null;
    stage5.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.remove('active'); });
  }

  // Visitors can hover over the flags themselves, but only once the automatic tour has finished.
  stage5.querySelectorAll('.flag-mark').forEach(function (mark) {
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
    const open = stage5.querySelector('.flag-mark.active');
    if (open && !tip.hidden) placeTip(open);
  });

  /* ---------- Step 5: the automatic mouse tour ---------- */

  const cursor = document.getElementById('fake-cursor');
  const hint5 = document.getElementById('hint-5');
  const CURSOR_MOVE = 1000; // ms the pointer takes to glide to the next flag
  const TIP_HOLD = 3000;    // ms each explanation stays open (reading time)
  let touring = false;

  // Tour timing runs in real time even with reduced motion (the pointer just jumps instead of gliding).
  function tourAt(fn, ms) { timers.push(setTimeout(fn, ms)); }

  function moveCursor(x, y, ms) {
    cursor.style.transitionDuration = ms + 'ms, 300ms';
    cursor.style.transform = 'translate(' + Math.round(x) + 'px, ' + Math.round(y) + 'px)';
  }

  // Where the pointer should rest on a flag: a little way into its last line,
  // so the explanation opens right underneath it.
  function cursorSpot(mark) {
    const stageBox = stage5.getBoundingClientRect();
    const lines = mark.getClientRects();
    const line = lines[lines.length - 1];
    return {
      x: line.left - stageBox.left + Math.min(48, line.width / 2),
      y: line.top - stageBox.top + line.height * 0.15,
    };
  }

  function resetTour() {
    touring = false;
    cursor.classList.remove('show');
    moveCursor(stage5.clientWidth - 48, stage5.clientHeight - 36, 0); // start near the bottom right
    hint5.textContent = 'Watch R.O.S.E. Shield explain each flag.';
  }

  function runTour(marks, start) {
    tourAt(function () { touring = true; cursor.classList.add('show'); }, start);
    let t = start + 350;
    marks.forEach(function (mark) {
      tourAt(function () {
        hideTip();
        const spot = cursorSpot(mark);
        moveCursor(spot.x, spot.y, CURSOR_MOVE);
      }, t);
      tourAt(function () { showTip(mark); }, t + CURSOR_MOVE);
      t += CURSOR_MOVE + TIP_HOLD;
    });
    tourAt(function () {
      hideTip();
      moveCursor(stage5.clientWidth - 48, stage5.clientHeight - 36, CURSOR_MOVE);
      cursor.classList.remove('show');
      touring = false;
      hint5.textContent = 'Move your mouse over a highlighted part to see its reason again.';
    }, t);
  }

  /* ---------- The slides ---------- */

  const slideScripts = [
    // 0 Intro: the five steps appear one by one.
    {
      reset: function () {},
      play: function (s) { revealInTurn(Array.from(s.querySelectorAll('.intro-item')), 200, 250); },
    },
    // 1 Rules appear one by one, each with its read-back.
    {
      reset: function () {},
      play: function (s) { revealInTurn(Array.from(s.querySelectorAll('.rule-item')), 300, 800); },
    },
    // 2 Sensitive details turn into placeholders, one at a time.
    {
      reset: function (s) {
        s.querySelectorAll('.token[data-ph]').forEach(function (t) {
          t.textContent = t.dataset.real;
          t.className = 'token real';
        });
        s.querySelector('#note-2').classList.remove('show');
      },
      play: function (s) {
        const tokens = s.querySelectorAll('.token[data-ph]');
        tokens.forEach(function (t, i) { swapToken(t, true, 700 + i * 650); });
        later(function () { s.querySelector('#note-2').classList.add('show'); }, 700 + tokens.length * 650 + 300);
      },
    },
    // 3 The warning card pops in. The visitor picks Hide ticked and continue, or Send as written.
    {
      reset: function (s) {
        const card = s.querySelector('#warn-3');
        card.classList.remove('pop');
        void card.offsetWidth; // restart the pop animation
      },
      play: function (s) { s.querySelector('#warn-3').classList.add('pop'); },
    },
    // 4 "AI is writing" dots, then the answer appears and real details swap back in.
    {
      reset: function (s) {
        s.querySelector('#typing-4').classList.add('show');
        s.querySelector('#reply-4').classList.remove('show');
        s.querySelector('#note-4').classList.remove('show');
        s.querySelectorAll('.token[data-ph]').forEach(function (t) {
          const sentAsIs = t.id === 'amount-4' && choice === 'send';
          t.textContent = sentAsIs ? t.dataset.real : t.dataset.ph;
          t.className = 'token ' + (sentAsIs ? 'real' : 'ph');
        });
      },
      play: function (s) {
        later(function () {
          s.querySelector('#typing-4').classList.remove('show');
          s.querySelector('#reply-4').classList.add('show');
        }, 1400);
        const tokens = Array.from(s.querySelectorAll('.token.ph'));
        tokens.forEach(function (t, i) { swapToken(t, false, 2200 + i * 650); });
        later(function () { s.querySelector('#note-4').classList.add('show'); }, 2200 + tokens.length * 650 + 300);
      },
    },
    // 5 Flags light up one at a time, then the mouse pointer visits each one and shows its reason.
    {
      reset: function (s) {
        hideTip();
        resetTour();
        s.querySelectorAll('.flag-mark').forEach(function (m) { m.classList.remove('on'); });
        hint5.classList.remove('show');
      },
      play: function (s) {
        const marks = Array.from(s.querySelectorAll('.flag-mark'));
        marks.forEach(function (m, i) { later(function () { m.classList.add('on'); }, 500 + i * 700); });
        later(function () { hint5.classList.add('show'); }, 500 + marks.length * 700);
        runTour(marks, 500 + marks.length * 700 + 400);
      },
    },
    // 6 Summary: lines appear one by one.
    {
      reset: function (s) {
        s.querySelector('#recap-amount').textContent = choice === 'send'
          ? 'Sam chose to send the settlement amount as written'
          : 'the settlement amount was hidden after Sam said so';
      },
      play: function (s) { revealInTurn(Array.from(s.querySelectorAll('.recap-item')), 200, 500); },
    },
  ];

  /* ---------- Showing a slide ---------- */

  function show(index, moveFocus) {
    stopAnimations();
    if (current === 5 && index !== 5) { hideTip(); resetTour(); }
    current = index;

    slides.forEach(function (s, i) { s.classList.toggle('active', i === index); });
    dots.forEach(function (d, i) {
      d.classList.toggle('done', i < index - 1 || index === LAST);
      d.classList.toggle('current', i === index - 1);
    });
    if (index === 0) counter.textContent = 'Before you start';
    else if (index === LAST) counter.textContent = 'Summary';
    else counter.textContent = 'Step ' + index + ' of ' + STEP_COUNT;

    backBtn.disabled = index === 0;
    nextBtn.hidden = index === LAST;
    nextBtn.textContent = index === 0 ? 'Start the tutorial' : (index === STEP_COUNT ? 'See the summary' : 'Next');
    nextBtn.disabled = index === CHOICE_SLIDE && choice === null;

    const slide = slides[index];
    slideScripts[index].reset(slide);
    slideScripts[index].play(slide);

    if (moveFocus) slide.querySelector('h2').focus();
  }

  backBtn.addEventListener('click', function () { if (current > 0) show(current - 1, true); });
  nextBtn.addEventListener('click', function () { if (current < LAST) show(current + 1, true); });

  document.addEventListener('keydown', function (e) {
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'Escape') hideTip();
    if (e.key === 'ArrowRight' && !nextBtn.hidden && !nextBtn.disabled) show(current + 1, true);
    if (e.key === 'ArrowLeft' && current > 0) show(current - 1, true);
  });

  // Step 3 choice buttons
  const result = document.getElementById('result-3');
  document.querySelectorAll('.choice').forEach(function (btn) {
    btn.addEventListener('click', function () {
      choice = btn.dataset.choice;
      document.querySelectorAll('.choice').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      result.textContent = choice === 'hide'
        ? 'Hidden as [AMOUNT_1]. The AI won\'t see the real figure.'
        : 'Sent as written. R.O.S.E. Shield noted that Sam chose to send it.';
      nextBtn.disabled = false;
    });
  });

  document.getElementById('replay').addEventListener('click', function () {
    choice = null;
    document.querySelectorAll('.choice').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    result.textContent = 'Pick an option to continue.';
    show(0, true);
  });

  show(0, false);
})();
