/* Dub-Only pilot (preview): exact edition boundaries from v2833.
   OG style only, plain BACK/NEXT, language remembered per device. */
(function () {
  'use strict';
  var core = window.AniclipseCore;
  var state = { lang: localStorage.getItem('aniclipse_dub_lang') || 'English', kind: 'all', page: 0, entries: [], ep: null };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function filtered() {
    return core.visibleOnly(state.entries).filter(function (e) {
      if (state.kind !== 'all' && e.kind !== state.kind) return false;
      return (e.dub_editions || []).some(function (ed) {
        return (ed.audio_languages || []).some(function (l) { return l.toLowerCase() === state.lang.toLowerCase(); });
      });
    });
  }
  function render() {
    var grid = document.getElementById('dub-only-grid'); if (!grid) return;
    var list = filtered(), per = 4, pages = Math.max(1, Math.ceil(list.length / per));
    state.page = Math.min(state.page, pages - 1);
    var slice = list.slice(state.page * per, state.page * per + per);
    if (!slice.length) {
      grid.innerHTML = '<div class="empty-state-message">No verified matches for these filters. <button type="button" id="dub-clear">Clear filters</button></div>';
      var c = document.getElementById('dub-clear');
      if (c) c.onclick = function () { state.kind = 'all'; state.page = 0; syncTabs(); render(); };
    } else {
      grid.innerHTML = slice.map(function (e) {
        var isFilm = e.kind === 'movies';
        var ans = core.dubAnswer(e.dub_editions, state.lang, null, state.ep, isFilm);
        var eds = e.dub_editions.filter(function (ed) {
          return (ed.audio_languages || []).some(function (l) { return l.toLowerCase() === state.lang.toLowerCase(); });
        }).map(function (ed) {
          var range = ed.scope === 'film' ? 'Film' :
            ((ed.season_number ? 'S' + ed.season_number + ' ' : '') + 'E' + ed.episode_start + '–E' + ed.episode_end);
          return '<div style="font-size:12px;">' + esc(range) + ' · ' + esc(ed.provider) + ' ' + esc(ed.format) +
            ' · <a href="' + esc(ed.source_url) + '" target="_blank" rel="noopener">Source</a></div>';
        }).join('');
        return '<article class="schedule-card" style="padding:14px;">' +
          '<h3 style="margin:0 0 6px;">' + esc(e.title) + '</h3>' +
          '<div style="font-size:12px;color:var(--text-secondary);">' + esc(isFilm ? 'Movie' : 'Series') + (e.year ? ' · ' + esc(e.year) : '') + '</div>' +
          '<p style="font-size:13px;">' + esc(ans.text) + '</p>' + eds +
          '<div style="font-size:11px;color:var(--text-secondary);">Pakistan availability: unknown</div></article>';
      }).join('');
    }
    document.getElementById('dub-back-btn').disabled = state.page === 0;
    document.getElementById('dub-next-btn').disabled = state.page >= pages - 1;
  }
  function syncTabs() {
    document.querySelectorAll('[data-dub-lang]').forEach(function (b) { b.classList.toggle('active', b.dataset.dubLang === state.lang); });
    document.querySelectorAll('[data-dub-kind]').forEach(function (b) { b.classList.toggle('active', b.dataset.dubKind === state.kind); });
  }
  function show(on) {
    var panel = document.getElementById('dub-only-panel');
    var trend = document.getElementById('trend-content');
    if (panel) panel.classList.toggle('hidden', !on);
    if (trend) trend.classList.toggle('hidden', on);
    if (on) render();
  }
  document.addEventListener('click', function (ev) {
    var tab = ev.target.closest && ev.target.closest('.trend-tab-btn[data-trend]');
    if (tab) show(tab.dataset.trend === 'dub-only');
    var lang = ev.target.closest && ev.target.closest('[data-dub-lang]');
    if (lang) { state.lang = lang.dataset.dubLang; localStorage.setItem('aniclipse_dub_lang', state.lang); state.page = 0; syncTabs(); render(); }
    var kind = ev.target.closest && ev.target.closest('[data-dub-kind]');
    if (kind) { state.kind = kind.dataset.dubKind; state.page = 0; syncTabs(); render(); }
  });
  var back = document.getElementById('dub-back-btn'), next = document.getElementById('dub-next-btn'), ep = document.getElementById('dub-next-episode');
  if (back) back.onclick = function () { if (state.page > 0) { state.page--; render(); } };
  if (next) next.onclick = function () { state.page++; render(); };
  if (ep) ep.oninput = function () { state.ep = ep.value ? parseInt(ep.value, 10) : null; render(); };
  syncTabs();
  fetch('dub-pilot.json').then(function (r) { return r.json(); }).then(function (d) {
    state.entries = d.entries || []; render();
  }).catch(function () {
    var grid = document.getElementById('dub-only-grid');
    if (grid) grid.innerHTML = '<div class="empty-state-message">Dub-Only pilot data could not load offline yet.</div>';
  });
  window.AniclipseDubOnly = { render: render, state: state };
})();
