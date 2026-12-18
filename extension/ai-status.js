/*
 * R.O.S.E. Shield: a small box that says whether the browser's built-in AI can run here, with the
 * one-time download button when it's needed. Used on the settings and welcome pages.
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

  function mount(box) {
    let timer = null;
    let last = 0; // the download's progress so far, kept across status checks
    function render(state, progress) {
      if (progress) last = progress;
      const say = AI.SAYS[state];
      box.className = 'status-box ' + (state === 'available' ? 'ok' : state === 'no-api' || state === 'unavailable' ? 'bad' : '');
      box.textContent = '';
      const title = make('p');
      title.appendChild(make('strong', null, say.title));
      box.append(title, make('p', 'muted', say.text));
      if (state === 'downloadable') {
        const b = make('button', 'button', 'Download the browser’s AI');
        b.type = 'button';
        b.addEventListener('click', function () {
          render('downloading', 0);
          AI.download(function (f) { render('downloading', f); })
            .then(refresh)
            .catch(function () {
              refresh().then(function (st) {
                if (st === 'downloadable') box.appendChild(make('p', 'muted', 'The download didn’t start. Check that you have about 22 GB of free space, then try again.'));
              });
            });
        });
        const row = make('p', 'row');
        row.appendChild(b);
        box.appendChild(row);
      }
      if (state === 'downloading') {
        box.appendChild(make('p', 'muted', last ? 'Downloaded: ' + Math.round(last * 100) + '%.' : 'Download in progress.'));
        if (!timer) timer = setInterval(refresh, 5000);
      } else if (timer) { clearInterval(timer); timer = null; }
    }
    function refresh() {
      return AI.status().then(function (st) { render(st.state); return st.state; });
    }
    refresh();
    return { refresh: refresh };
  }

  return { mount: mount };
})();
