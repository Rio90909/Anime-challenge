/* Aniclipse core fix layer (preview 2026-12-31).
   Pure logic, no DOM, no network. Loaded before script.js.
   Fixes: challenge window, namespace identity, blocked visibility,
   movie counter, dub edition boundaries, backup validation,
   daily totals, time budget, unicode search. */
(function (root) {
  'use strict';

  // ---------- dates ----------
  function parseDay(s) {
    if (typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (d.getFullYear() !== +m[1] || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return null;
    return d;
  }
  function dayKey(d) {
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function diffDays(a, b) { // b - a in calendar days
    var ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((ub - ua) / 86400000);
  }
  // Suggested end for a NEW challenge: Dec 31 of the start year.
  // A Jan 1 2027 start therefore ends 2027-12-31, never in the past.
  function suggestedChallengeEnd(startKey) {
    var s = parseDay(startKey) || new Date();
    return s.getFullYear() + '-12-31';
  }
  // Validate a stored window. Equal start/end = valid single day.
  // Historical (past) windows are preserved, never silently reset.
  // Only a truly inverted/corrupt window is repaired, keeping start.
  function repairChallengeWindow(startKey, endKey, todayKey) {
    var start = parseDay(startKey), end = parseDay(endKey);
    if (!start) start = parseDay(todayKey) || new Date();
    if (!end || diffDays(start, end) < 0) end = parseDay(suggestedChallengeEnd(dayKey(start)));
    if (diffDays(start, end) < 0) end = start; // Dec 31 start edge
    return { challengeStart: dayKey(start), challengeEnd: dayKey(end) };
  }
  // Monthly challenge window containing a day: 1st to last day.
  function monthlyChallengeWindow(todayKey) {
    var t = parseDay(todayKey) || new Date();
    var start = new Date(t.getFullYear(), t.getMonth(), 1);
    var end = new Date(t.getFullYear(), t.getMonth() + 1, 0);
    return { challengeStart: dayKey(start), challengeEnd: dayKey(end) };
  }
  // Auto-roll: a stored window that does not contain today (e.g.
  // 2026-12-23..2026-12-31 opened on 2027-01-01) rolls to the
  // current month. The old window is returned for archiving.
  // A window containing today is kept exactly as stored.
  function rollChallengeWindow(startKey, endKey, todayKey) {
    var fixed = repairChallengeWindow(startKey, endKey, todayKey);
    var start = parseDay(fixed.challengeStart), end = parseDay(fixed.challengeEnd);
    var today = parseDay(todayKey) || new Date();
    if (diffDays(start, today) >= 0 && diffDays(today, end) >= 0) {
      return { challengeStart: fixed.challengeStart, challengeEnd: fixed.challengeEnd, rolled: false, previous: null };
    }
    var m = monthlyChallengeWindow(dayKey(today));
    return { challengeStart: m.challengeStart, challengeEnd: m.challengeEnd, rolled: true,
             previous: { challengeStart: fixed.challengeStart, challengeEnd: fixed.challengeEnd } };
  }
  function challengeStats(startKey, endKey, todayKey, done, goal) {
    var start = parseDay(startKey), end = parseDay(endKey), today = parseDay(todayKey);
    if (!start || !end || !today) return null;
    var totalDays = diffDays(start, end) + 1; // inclusive
    var daysRemaining = diffDays(today, end) + 1; // inclusive of today
    var elapsed = Math.min(totalDays, Math.max(0, diffDays(start, today) + (diffDays(today, end) >= 0 ? 1 : 0)));
    var remaining = Math.max(0, goal - done);
    var paceNeeded = daysRemaining > 0 ? remaining / daysRemaining : null;
    return {
      totalDays: totalDays, daysRemaining: daysRemaining, elapsedDays: elapsed,
      remaining: remaining, paceNeeded: paceNeeded,
      missed: daysRemaining <= 0 && remaining > 0,
      goalReached: remaining === 0,
      // Forecast only from observed pace; no observed pace -> null (deadline only).
      forecastKey: null
    };
  }
  function forecastFinish(todayKey, done, goal, observedPerDay) {
    if (!observedPerDay || observedPerDay <= 0 || done >= goal) return null;
    var today = parseDay(todayKey); if (!today) return null;
    var days = Math.ceil((goal - done) / observedPerDay);
    return dayKey(addDays(today, days)); // today counted once via ceil of remaining work
  }

  // ---------- identity ----------
  // Namespace-safe identity. Bare numbers never join across sources.
  // own/release id wins; then source:number; manual local id;
  // otherwise unresolved (title+year) which must stay unlinked.
  function identityKey(item) {
    if (!item || typeof item !== 'object') return 'unresolved:';
    if (item.release_id) return 'release:' + item.release_id;
    if (item.own_id || item.aniclipse_id) return 'own:' + (item.own_id || item.aniclipse_id);
    if (item.local_id || item.localId) return 'local:' + (item.local_id || item.localId);
    var num = null, ns = null;
    if (item.anilist_id != null) { ns = 'anilist'; num = item.anilist_id; }
    else if (item.mal_id != null && item.mal_id !== '') { ns = String(item.source || 'kitsu').toLowerCase(); num = item.mal_id; }
    else if (item.kitsu_id != null) { ns = 'kitsu'; num = item.kitsu_id; }
    if (num != null) return ns + ':' + num;
    var t = String(item.title || '').trim().toLowerCase();
    return 'unresolved:' + t + '|' + (item.year || '');
  }
  function isUnresolved(item) { return identityKey(item).indexOf('unresolved:') === 0; }
  function sameIdentity(a, b) {
    var ka = identityKey(a), kb = identityKey(b);
    if (ka.indexOf('unresolved:') === 0 || kb.indexOf('unresolved:') === 0) return false; // ambiguous stays unlinked
    return ka === kb;
  }
  function uniqueByIdentity(items) {
    var seen = new Map(), out = [];
    (items || []).forEach(function (it, i) {
      var k = identityKey(it);
      if (k.indexOf('unresolved:') === 0) k = k + '#' + i; // never merge ambiguous
      if (!seen.has(k)) { seen.set(k, 1); out.push(it); }
    });
    return out;
  }

  // ---------- blocked visibility ----------
  // Explicit block family from GPT scope fixtures + project block.
  // IDs only (no titles shown anywhere in UI/export).
  var BLOCKED_OWN_IDS = [
    'tian-guan-cifu', 'tian-guan-cifu-short-films',
    'tian-guan-cifu-tebie-pian-nian-hua-ye-hua',
    'now-that-i-can-control-reality-with-a-mouse-cursor-i-039-m-gonna-click-away-on-the-girls'
  ];
  var BLOCKED_SET = new Set(BLOCKED_OWN_IDS);
  function isBlocked(item) {
    if (!item) return false;
    if (item.blocked === true || item.blocked_policy_candidate === true) return true;
    if (item.format_scope === 'blocked_policy_candidate') return true;
    var ids = [item.own_id, item.aniclipse_id, item.slug].concat(item.legacy_ids || []);
    return ids.some(function (id) { return id && BLOCKED_SET.has(String(id)); });
  }
  function visibleOnly(items) { return (items || []).filter(function (i) { return !isBlocked(i); }); }
  // Strip blocked records from an export payload copy (counts too).
  function scrubExport(payload) {
    var copy = JSON.parse(JSON.stringify(payload || {}));
    function scrubList(list) { return Array.isArray(list) ? list.filter(function (i) { return !isBlocked(i); }) : list; }
    if (copy.challengeData) {
      copy.challengeData.backlog = scrubList(copy.challengeData.backlog || []);
      var days = copy.challengeData.days || {};
      Object.keys(days).forEach(function (k) { if (days[k]) days[k].watched = scrubList(days[k].watched || []); });
    }
    return copy;
  }

  // ---------- counters ----------
  // kind=movies (plural) is the stored value; type=Movie also counts.
  function countKinds(entries) {
    var series = 0, movies = 0;
    (entries || []).forEach(function (e) {
      if (!e || isBlocked(e)) return;
      if (e.kind === 'movies' || e.kind === 'movie' || e.type === 'Movie') movies++;
      else if (e.kind === 'series' || e.type) series++;
    });
    return { series: series, movies: movies, total: series + movies };
  }

  // ---------- search ----------
  function normalizeSearch(text) {
    return String(text || '').normalize('NFKC').toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  function searchMatches(query, titles) {
    var q = normalizeSearch(query);
    if (!q) return false; // nonblank query with no tokens matches nothing; blank handled by caller
    var hay = normalizeSearch((titles || []).join(' '));
    if (!hay) return false;
    return q.split(' ').every(function (w) { return hay.indexOf(w) !== -1; });
  }

  // ---------- dub editions ----------
  // Edition-level exact boundaries. Film has no episode.
  // Isolated verified episode never becomes "through".
  function dubAnswer(editions, language, season, episode, isFilm) {
    var lang = String(language || '').toLowerCase();
    var rel = (editions || []).filter(function (e) {
      return (e.audio_languages || []).some(function (l) { return String(l).toLowerCase() === lang; });
    });
    if (!rel.length) return { state: 'unknown', text: 'Not checked for ' + language };
    if (isFilm) {
      var film = rel.find(function (e) { return e.scope === 'film' || e.episode_numbering === 'film'; });
      return film
        ? { state: 'verified-film', text: language + ' audio verified · film · ' + film.provider + ' ' + film.format, edition: film }
        : { state: 'unknown', text: 'Film audio not checked for ' + language };
    }
    // verified episode set for this season/absolute numbering
    var verified = new Set(), stop = null, stopEdition = null, total = null;
    rel.forEach(function (e) {
      if (e.scope === 'film') return;
      if (e.season_number != null && season != null && e.season_number !== season) return;
      if (e.episode_start != null && e.episode_end != null) {
        for (var n = e.episode_start; n <= e.episode_end; n++) verified.add(n);
      }
      if (e.explicit_stop_episode != null) { stop = e.explicit_stop_episode; stopEdition = e; }
      if (e.total_episodes_in_scope != null) total = e.total_episodes_in_scope;
    });
    if (episode != null) {
      if (verified.has(episode)) return { state: 'verified', text: 'E' + episode + ' ' + language + ' verified on this edition' };
      if (stop != null && episode > stop && (total == null || episode <= total)) {
        return { state: 'stopped', text: 'No ' + language + ' track on this set after E' + stop, edition: stopEdition };
      }
      return { state: 'unknown', text: 'E' + episode + ' ' + language + ' not checked' };
    }
    // through = unbroken prefix from 1; islands listed separately
    var through = 0; while (verified.has(through + 1)) through++;
    var islands = Array.from(verified).filter(function (n) { return n > through; }).sort(function (a, b) { return a - b; });
    var parts = [];
    if (through > 0) parts.push('Through E' + through);
    if (islands.length) parts.push(islands.map(function (n) { return 'E' + n; }).join(', ') + ' also verified');
    if (stop != null) parts.push(language + ' ends at E' + stop + ' on this edition');
    return { state: through || islands.length ? 'verified' : 'unknown', through: through, islands: islands, stop: stop, text: parts.join(' · ') || 'Coverage unknown' };
  }

  // ---------- daily totals / marathon / XP ----------
  function dailyTotals(history, todayKey) {
    var eps = 0, mins = 0;
    (history || []).forEach(function (h) {
      var key = h.day || h.local_day || (h.timestamp ? dayKey(new Date(h.timestamp)) : null);
      if (key === todayKey) { eps += (+h.episodes || 0); mins += (+h.minutes || 0); }
    });
    return { episodes: eps, minutes: mins };
  }
  function bestDayEpisodes(history) {
    var byDay = {};
    (history || []).forEach(function (h) {
      var key = h.day || h.local_day || (h.timestamp ? dayKey(new Date(h.timestamp)) : 'unknown');
      byDay[key] = (byDay[key] || 0) + (+h.episodes || 0);
    });
    return Math.max.apply(null, [0].concat(Object.values(byDay)));
  }
  // One XP contract: episodes x10, playback speed never changes XP.
  function episodeXP(history) {
    return (history || []).reduce(function (s, h) { return s + (+h.episodes || 0) * 10; }, 0);
  }

  // ---------- time budget ----------
  // 48 min at 2x, 24-min episodes: 4 fit; 2-min breaks between: 3 fit.
  function timeBudgetFit(budgetMinutes, episodeMinutes, speed, breakMinutes) {
    if (!budgetMinutes || !episodeMinutes || !speed) return { episodes: 0, guaranteed: false };
    var per = episodeMinutes / speed, brk = breakMinutes || 0, n = 0, used = 0;
    while (used + per + (n > 0 ? brk : 0) <= budgetMinutes + 1e-9) { used += per + (n > 0 ? brk : 0); n++; }
    return { episodes: n, usedMinutes: Math.round(used * 10) / 10, guaranteed: true };
  }

  // ---------- backup validation ----------
  function isPlain(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function validateBackup(parsed, supportedVersion) {
    supportedVersion = supportedVersion || 1;
    if (!isPlain(parsed)) return { ok: false, error: 'Not a valid Aniclipse backup.' };
    if (parsed.app !== undefined && parsed.app !== 'Aniclipse') return { ok: false, error: 'Not an Aniclipse backup.' };
    if (parsed.version != null && (+parsed.version > supportedVersion)) {
      return { ok: false, error: 'Backup version ' + parsed.version + ' is newer than this app supports. Nothing was changed.' };
    }
    var hasC = isPlain(parsed.challengeData), hasA = isPlain(parsed.anipaceData);
    if (!hasC && !hasA) return { ok: false, error: 'Backup has no data to restore.' };
    if (hasC) {
      var c = parsed.challengeData;
      if (c.days !== undefined && !isPlain(c.days)) return { ok: false, error: 'Backup days damaged.' };
      if (isPlain(c.days)) {
        for (var k in c.days) {
          if (!parseDay(k)) return { ok: false, error: 'Backup has an invalid day: ' + k };
          if (!isPlain(c.days[k]) || (c.days[k].watched !== undefined && !Array.isArray(c.days[k].watched))) {
            return { ok: false, error: 'Backup day ' + k + ' damaged.' };
          }
          var bad = (c.days[k].watched || []).some(function (w) {
            return !isPlain(w) || (w.watched_episodes != null && (!isFinite(w.watched_episodes) || w.watched_episodes < 0)) ||
              (w.episodes != null && (!isFinite(w.episodes) || w.episodes < 0));
          });
          if (bad) return { ok: false, error: 'Backup day ' + k + ' has invalid episode counts.' };
        }
      }
      if (c.backlog !== undefined && !Array.isArray(c.backlog)) return { ok: false, error: 'Backup backlog damaged.' };
      if (c.unlockedAchievements !== undefined && !Array.isArray(c.unlockedAchievements)) return { ok: false, error: 'Backup achievements damaged.' };
      if (c.challengeStart !== undefined && !parseDay(c.challengeStart)) return { ok: false, error: 'Backup challenge start invalid.' };
      if (c.challengeEnd !== undefined && !parseDay(c.challengeEnd)) return { ok: false, error: 'Backup challenge end invalid.' };
    }
    if (hasA) {
      var a = parsed.anipaceData;
      if (a.history !== undefined && !Array.isArray(a.history)) return { ok: false, error: 'Backup history damaged.' };
      var ids = new Set();
      var badH = (a.history || []).some(function (h) {
        if (!isPlain(h)) return true;
        if (h.episodes != null && (!isFinite(h.episodes) || h.episodes < 0)) return true;
        if (h.minutes != null && (!isFinite(h.minutes) || h.minutes < 0)) return true;
        if (h.id != null) { if (ids.has(h.id)) return true; ids.add(h.id); }
        return false;
      });
      if (badH) return { ok: false, error: 'Backup history has invalid or duplicate entries.' };
      if (a.playbackSpeed != null && (!isFinite(a.playbackSpeed) || a.playbackSpeed <= 0)) return { ok: false, error: 'Backup playback speed invalid.' };
    }
    return { ok: true, hasChallenge: hasC, hasAnipace: hasA };
  }
  // Stage a restore: returns fresh objects, never merges into live state.
  // Partial backup replaces only its own half; other half untouched.
  function stageRestore(parsed, current) {
    var check = validateBackup(parsed);
    if (!check.ok) return check;
    return {
      ok: true,
      challengeData: check.hasChallenge ? JSON.parse(JSON.stringify(parsed.challengeData)) : current.challengeData,
      anipaceData: check.hasAnipace ? JSON.parse(JSON.stringify(parsed.anipaceData)) : current.anipaceData,
      replacedChallenge: check.hasChallenge, replacedAnipace: check.hasAnipace
    };
  }

  var api = {
    parseDay: parseDay, dayKey: dayKey, addDays: addDays, diffDays: diffDays,
    suggestedChallengeEnd: suggestedChallengeEnd, repairChallengeWindow: repairChallengeWindow,
    monthlyChallengeWindow: monthlyChallengeWindow, rollChallengeWindow: rollChallengeWindow,
    challengeStats: challengeStats, forecastFinish: forecastFinish,
    identityKey: identityKey, isUnresolved: isUnresolved, sameIdentity: sameIdentity, uniqueByIdentity: uniqueByIdentity,
    BLOCKED_OWN_IDS: BLOCKED_OWN_IDS, isBlocked: isBlocked, visibleOnly: visibleOnly, scrubExport: scrubExport,
    countKinds: countKinds, normalizeSearch: normalizeSearch, searchMatches: searchMatches,
    dubAnswer: dubAnswer, dailyTotals: dailyTotals, bestDayEpisodes: bestDayEpisodes, episodeXP: episodeXP,
    timeBudgetFit: timeBudgetFit, validateBackup: validateBackup, stageRestore: stageRestore
  };
  root.AniclipseCore = api; root.AniclipseCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
