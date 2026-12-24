/*
 * R.O.S.E. Shield: a small box that says whether the browser's built-in AI can run here, with the
 * one-time download button when it's needed. Used on the settings and welcome pages.
 * The browser is asked first, so the button only shows on a computer it says can run the AI. The
 * browser doesn't always notice too little memory, so that's checked here as well.
 * Needs ai-check.js loaded first.
 */
window.ROSE_AI_STATUS = (function () {
  'use strict';
  const AI = window.ROSE_AI;

  function make(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  const NEEDS = 'It needs Google Chrome, about 16 GB of memory and about 22 GB of free space.';
  // How much memory the browser reports, in GB: rounded, and often never more than 8. So a small
  // number means "not enough", and 8 or more says nothing.
  function lowMemory() { const m = navigator.deviceMemory; return m && m < 8 ? m : 0; }

  function mount(box) {
    let timer = null;
    let last = 0;     // the download's progress so far, kept across status checks
    let shown = '';   // the state on screen
    box.textContent = '';
    // Changes are read out from this line, not from the box: its percentage would never stop talking.
    const say = make('p', 'sr-only');
    say.setAttribute('role', 'status');
    box.before(say);
    box.appendChild(make('p', 'muted', 'Checking whether this computer can run it…'));
    function render(state, progress) {
      if (progress) last = progress;
      if (state === 'downloading' && shown === state) {
        const bar = box.querySelector('progress');
        if (bar && last) { bar.value = last; box.querySelector('.done').textContent = 'Downloaded: ' + Math.round(last * 100) + '%.'; }
        return;
      }
      if (state === shown) return;
      shown = state;
      const low = state === 'downloadable' ? lowMemory() : 0;
      const words = low
        ? { title: 'This computer probably can’t run it.', text: 'It has about ' + low + ' GB of memory. ' + NEEDS + ' Hiding details and Shield’s own flags still work here, and don’t need that much.' }
        : AI.SAYS[state];
      box.className = 'status-box ' + (state === 'available' ? 'ok' : low || state === 'no-api' || state === 'unavailable' ? 'bad' : '');
      box.textContent = '';
      const title = make('p');
      title.appendChild(make('strong', null, words.title));
      box.append(title, make('p', 'muted', words.text));
      say.textContent = 'Second opinion: ' + words.title;
      if (state === 'downloadable') {
        const b = make('button', low ? 'button button-outline' : 'button', low ? 'Try the download anyway' : 'Download the browser’s AI');
        b.type = 'button';
        b.addEventListener('click', function () {
          render('downloading', 0);
          AI.download(function (f) { render('downloading', f); })
            .then(refresh)
            .catch(function () {
              refresh().then(function (st) {
                if (st !== 'downloadable') return;
                const sorry = 'The download didn’t start. Check that you have about 22 GB of free space, then try again.';
                box.appendChild(make('p', 'muted', sorry));
                say.textContent = sorry;
              });
            });
        });
        const row = make('p', 'row');
        row.appendChild(b);
        if (!low) row.appendChild(make('span', 'muted', NEEDS));
        box.appendChild(row);
      }
      if (state === 'downloading') {
        const bar = make('progress');
        bar.max = 1;
        if (last) bar.value = last;
        bar.setAttribute('aria-label', 'Download of the browser’s AI');
        box.append(bar, make('p', 'muted done', last ? 'Downloaded: ' + Math.round(last * 100) + '%.' : 'Download in progress.'));
        if (!timer) timer = setInterval(refresh, 5000);
      } else if (timer) { clearInterval(timer); timer = null; }
    }
    function refresh() {
      return AI.status().then(function (st) { render(st.state); return st.state; });
    }
    refresh();
    // Some browsers have the built-in AI's switch but never answer.
    setTimeout(function () {
      if (shown) return;
      box.textContent = '';
      const title = make('p');
      title.appendChild(make('strong', null, 'Your browser hasn’t answered yet.'));
      box.append(title, make('p', 'muted', 'It may not be able to run the second opinion. ' + NEEDS + ' Hiding details and Shield’s own flags work either way.'));
      say.textContent = 'Second opinion: your browser hasn’t answered yet.';
    }, 10000);
    return { refresh: refresh };
  }

  return { mount: mount };
})();
