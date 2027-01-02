'use strict';
/* Aniclipse clean build (2027-01-02)
   Only Firebase is connected: Auth + Realtime Database
   (users/{uid} own data, leaderboard public read / own write).
   All outside anime/song/avatar/font/chart APIs were removed.
   Discover / Music / Add-search show honest blank states until
   our own Aniclipse API is connected in the redesign.
   Saved-list format and storage keys are unchanged, so Rio's
   existing list loads exactly as before. */

const STORAGE_KEY = 'animeDashboard_v6_combined';
const ANIPACE_STORAGE_KEY = 'anipace_separate_data';

let firebaseUser = null;
let leaderboardRef = null;
let challengeData = loadJSON(STORAGE_KEY, { days: {}, backlog: [], unlockedAchievements: [] });
let anipaceData = loadJSON(ANIPACE_STORAGE_KEY, { episodesToday: 0, minutesToday: 0, playbackSpeed: 1.0, totalXP: 0, history: [] });
if (!challengeData.days || typeof challengeData.days !== 'object') challengeData.days = {};
if (!Array.isArray(challengeData.backlog)) challengeData.backlog = [];
if (!Array.isArray(anipaceData.history)) anipaceData.history = [];

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return JSON.parse(JSON.stringify(fallback));
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : JSON.parse(JSON.stringify(fallback));
  } catch (e) {
    try { const raw = localStorage.getItem(key); if (raw) localStorage.setItem(key + '_corrupt_backup', raw); } catch (_) {}
    return JSON.parse(JSON.stringify(fallback));
  }
}
function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let toastTimer = null;
function setSyncStatus(t){const a=$('sync-status');if(a)a.textContent=t;const b=$('rank-badge');if(b)b.textContent=t;}
function toast(msg, isError) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

/* ---------- Saved list (preserved format) ---------- */
function uniqueAnime() {
  const map = new Map();
  const add = (item, source) => {
    if (!item || typeof item !== 'object') return;
    const title = item.title || item.name || item.englishTitle || item.romajiTitle;
    if (!title) return;
    const key = String(item.mal_id || item.anilist_id || item.id || title).toLowerCase();
    if (!map.has(key)) map.set(key, Object.assign({}, item, { title: String(title), _source: source }));
  };
  Object.values(challengeData.days || {}).forEach(day => (day && day.watched || []).forEach(i => add(i, 'watched')));
  (challengeData.backlog || []).forEach(i => add(i, 'backlog'));
  return Array.from(map.values());
}
function renderList() {
  const q = ($('list-search').value || '').trim().toLowerCase();
  const filter = $('list-filter').value;
  let items = uniqueAnime();
  const total = items.length;
  if (filter !== 'all') items = items.filter(i => i._source === filter);
  if (q) items = items.filter(i => i.title.toLowerCase().includes(q));
  items.sort((a, b) => a.title.localeCompare(b.title));

  $('stat-total').textContent = total;
  $('stat-backlog').textContent = (challengeData.backlog || []).length;
  $('stat-episodes').textContent = (anipaceData.history || []).reduce((s, h) => s + (Number(h && h.episodes) || 0), 0);
  $('stat-xp').textContent = Number(anipaceData.totalXP) || 0;

  $('list-grid').innerHTML = items.map(i => {
    const initial = esc(i.title.trim().charAt(0).toUpperCase() || 'A');
    const meta = [i.type, i.user_score ? '★ ' + i.user_score : '', i.episodes_watched != null ? i.episodes_watched + ' ep' : '']
      .filter(Boolean).map(esc).join(' · ');
    return '<article class="anime-card"><div class="title-card" aria-hidden="true">' + initial + '</div>' +
      '<div class="anime-body"><h3>' + esc(i.title) + '</h3>' +
      (meta ? '<p class="meta">' + meta + '</p>' : '') +
      '<span class="badge">' + (i._source === 'backlog' ? 'Backlog' : 'Watched') + '</span></div></article>';
  }).join('');
  $('list-empty').classList.toggle('hidden', items.length > 0);
  if (items.length === 0 && total > 0) {
    $('list-empty').querySelector('h2').textContent = 'No matches in your list';
    $('list-empty').querySelector('p').textContent = 'Try a different search or filter. Your saved anime are still safe.';
  }
}
function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(challengeData));
    localStorage.setItem(ANIPACE_STORAGE_KEY, JSON.stringify(anipaceData));
  } catch (e) { toast('Could not save on this device: ' + e.message, true); }
}
function saveAll() {
  saveLocal();
  renderList();
  if (!firebaseUser || typeof firebase === 'undefined') return;
  const uid = firebaseUser.uid;
  firebase.database().ref('users/' + uid + '/challengeData').set(challengeData).catch(err => console.error('Sync error:', err));
  firebase.database().ref('users/' + uid + '/anipaceData').set(anipaceData).catch(err => console.error('Sync error:', err));
  syncProfile();
}
function syncProfile() {
  if (!firebaseUser || typeof firebase === 'undefined') return;
  const uid = firebaseUser.uid;
  const total = uniqueAnime().length;
  const profile = {
    displayName: String(firebaseUser.displayName || firebaseUser.email || 'Otaku').slice(0, 50),
    completedCount: total,
    totalCount: total,
    xp: Number(anipaceData.totalXP) || 0,
    episodesWatched: (anipaceData.history || []).reduce((s, h) => s + (Number(h && h.episodes) || 0), 0)
  };
  firebase.database().ref('users/' + uid + '/profile').update(profile).catch(err => console.error('Profile sync error:', err));
  firebase.database().ref('leaderboard/' + uid).update(profile).catch(err => console.error('Leaderboard sync error:', err));
}

/* ---------- Navigation ---------- */
function showScreen(name) {
  ['list', 'discover', 'music', 'leaderboard', 'settings'].forEach(s => {
    $('screen-' + s).classList.toggle('hidden', s !== name);
  });
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.screen === name));
  if (name === 'leaderboard') loadLeaderboard();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { showScreen(t.dataset.screen); document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===t)); if (t.dataset.filterJump) { $('list-filter').value = t.dataset.filterJump; renderList(); } else if (t.dataset.screen==='list') { $('list-filter').value='all'; renderList(); } }));
document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => showScreen(b.dataset.goto)));
$('settings-btn').addEventListener('click', () => showScreen('settings'));

/* ---------- List controls / Add Anime (blank search, no API) ---------- */
$('list-search').addEventListener('input', renderList);
$('list-filter').addEventListener('change', renderList);
$('add-anime-btn').addEventListener('click', () => {
  const panel = $('add-anime-panel');
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) $('add-search').focus();
});
function blankSearch(inputId, boxId, label) {
  $(inputId).addEventListener('input', e => {
    const q = e.target.value.trim();
    $(boxId).innerHTML = q
      ? '<p>No results for “' + esc(q) + '” yet — ' + label + ' search is blank until our own Aniclipse API is connected. No outside API was called.</p>'
      : '<p>Start typing to search. Results will appear here when our own Aniclipse API is connected — blank for now.</p>';
  });
}
blankSearch('add-search', 'add-results', 'anime');
blankSearch('discover-search', 'discover-results', 'anime');
blankSearch('music-search', 'music-results', 'song');
$('manual-add-form').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('manual-title').value.trim();
  if (!title) { toast('Type an anime title first.', true); return; }
  if (uniqueAnime().some(i => i.title.toLowerCase() === title.toLowerCase())) { toast('Already in your list.'); return; }
  challengeData.backlog.push({ title: title, type: 'TV', isManual: true, addedAt: new Date().toISOString() });
  $('manual-title').value = '';
  saveAll();
  toast('Added to backlog: ' + title);
});

/* ---------- Leaderboard (Firebase public read) ---------- */
function loadLeaderboard() {
  const box = $('leaderboard-box');
  if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) {
    box.innerHTML = '<p class="muted">Leaderboard needs Firebase and an internet connection. In local-only mode rankings are unavailable — your list still works.</p>';
    return;
  }
  box.innerHTML = '<p class="muted">Loading rankings…</p>';
  if (leaderboardRef) leaderboardRef.off();
  leaderboardRef = firebase.database().ref('leaderboard');
  const timeout = setTimeout(() => {
    box.innerHTML = '<p class="muted">Could not load the leaderboard. Check your connection and open this tab again.</p>';
  }, 10000);
  leaderboardRef.on('value', snap => {
    clearTimeout(timeout);
    const data = snap.val() || {};
    const rows = Object.keys(data).map(uid => Object.assign({ uid: uid }, data[uid]))
      .sort((a, b) => (Number(b.xp) || 0) - (Number(a.xp) || 0) || (Number(b.totalCount) || 0) - (Number(a.totalCount) || 0));
    if (!rows.length) { box.innerHTML = '<p class="muted">No rankings yet.</p>'; return; }
    box.innerHTML = rows.map((r, idx) => {
      const name = String(r.displayName || r.username || 'Otaku');
      const you = firebaseUser && r.uid === firebaseUser.uid ? ' · You' : '';
      return '<div class="lb-row"><strong>' + (idx + 1) + '</strong>' +
        '<span class="avatar" aria-hidden="true">' + esc(name.trim().charAt(0).toUpperCase() || 'A') + '</span>' +
        '<div class="lb-main"><strong>' + esc(name) + esc(you) + '</strong>' +
        '<span>' + (Number(r.totalCount) || 0) + ' anime · ' + (Number(r.episodesWatched) || 0) + ' episodes</span></div>' +
        '<strong>' + (Number(r.xp) || 0) + ' XP</strong></div>';
    }).join('');
  }, err => {
    clearTimeout(timeout);
    box.innerHTML = '<p class="muted">Could not load the leaderboard: ' + esc(err.message) + '</p>';
  });
}

/* ---------- Backup export / import ---------- */
$('export-btn').addEventListener('click', () => {
  const payload = {
    app: 'Aniclipse', version: 'clean-firebase-only',
    exportedAt: new Date().toISOString(),
    storageKeys: { challengeData: STORAGE_KEY, anipaceData: ANIPACE_STORAGE_KEY },
    challengeData: challengeData, anipaceData: anipaceData
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'aniclipse-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  $('backup-status').textContent = 'Backup downloaded: ' + uniqueAnime().length + ' anime in your list.';
  toast('Backup downloaded.');
});
$('import-btn').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  file.text().then(text => {
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { toast('That file is not a valid backup.', true); return; }
    const cd = parsed && parsed.challengeData, ad = parsed && parsed.anipaceData;
    if ((!cd || typeof cd !== 'object') && (!ad || typeof ad !== 'object')) { toast('No Aniclipse list data found in that file.', true); return; }
    if (!window.confirm('Restore this backup? Your current list is kept as a pre-restore copy on this device first.')) return;
    try {
      const c = localStorage.getItem(STORAGE_KEY), a = localStorage.getItem(ANIPACE_STORAGE_KEY);
      if (c) localStorage.setItem(STORAGE_KEY + '_pre_restore_backup', c);
      if (a) localStorage.setItem(ANIPACE_STORAGE_KEY + '_pre_restore_backup', a);
    } catch (_) {}
    if (cd && typeof cd === 'object') {
      challengeData = cd;
      if (!challengeData.days || typeof challengeData.days !== 'object') challengeData.days = {};
      if (!Array.isArray(challengeData.backlog)) challengeData.backlog = [];
    }
    if (ad && typeof ad === 'object') {
      anipaceData = ad;
      if (!Array.isArray(anipaceData.history)) anipaceData.history = [];
    }
    saveAll();
    $('backup-status').textContent = 'Restored: ' + uniqueAnime().length + ' anime in your list.';
    toast('Backup restored.');
    showScreen('list');
  }).catch(err => toast('Import failed: ' + err.message, true));
});

/* ---------- Install prompt ---------- */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installPrompt = e; $('install-btn').classList.remove('hidden');
});
$('install-btn').addEventListener('click', () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  installPrompt.userChoice.finally(() => { installPrompt = null; $('install-btn').classList.add('hidden'); });
});

/* ---------- Firebase (only external service) ---------- */
function setAuthUI(user) {
  setSyncStatus(user ? 'Account Synced ☁️' : 'Guest Mode (Local Only)');
  $('auth-form').classList.toggle('hidden', !!user);
  $('account-box').classList.toggle('hidden', !user);
  if (user) {
    $('account-email').textContent = user.email || user.displayName || 'Google Account';
    $('account-info').textContent = 'Your list syncs to your Firebase account. Download a backup copy anytime below.';
  } else {
    $('account-info').textContent = 'Guest mode: your list stays on this device until you sign in. Guests never create a Firebase account.';
  }
}
function initFirebase() {
  if (typeof firebase === 'undefined' || !firebase.initializeApp) { setAuthUI(null); return; }
  const firebaseConfig = {
        apiKey: "AIzaSyDNOVz7Q0jL0FYs_LIb8gyil_7widhEwPE",
        authDomain: "anime-challenge-2ed29.firebaseapp.com",
        databaseURL: "https://anime-challenge-2ed29-default-rtdb.firebaseio.com",
        projectId: "anime-challenge-2ed29",
        storageBucket: "anime-challenge-2ed29.firebasestorage.app",
        messagingSenderId: "278845737524",
        appId: "1:278845737524:web:91a3bc97aca5ae3fc31861",
        measurementId: "G-P3WVXCZTLL"
      };
  if (String(firebaseConfig.apiKey).indexOf('REDACTED') !== -1) { setAuthUI(null); return; }
  firebase.initializeApp(firebaseConfig);

  firebase.auth().onAuthStateChanged(user => {
    if (user && user.isAnonymous) { firebase.auth().signOut().catch(() => {}); return; }
    firebaseUser = user || null;
    setAuthUI(firebaseUser);
    if (!user) { renderList(); return; }
    firebase.database().ref('users/' + user.uid).once('value').then(snap => {
      const cloud = snap.val();
      if (cloud && (cloud.challengeData || cloud.anipaceData)) {
        const localCount = uniqueAnime().length;
        const cloudCd = cloud.challengeData || {};
        const cloudCount = (() => {
          const s = new Set();
          Object.values(cloudCd.days || {}).forEach(d => (d && d.watched || []).forEach(i => i && s.add(String(i.mal_id || i.id || i.title || '').toLowerCase())));
          (cloudCd.backlog || []).forEach(i => i && s.add(String(i.mal_id || i.id || i.title || '').toLowerCase()));
          return s.size;
        })();
        if (cloudCount >= localCount) {
          if (cloud.challengeData) challengeData = cloud.challengeData;
          if (cloud.anipaceData) anipaceData = cloud.anipaceData;
          if (!challengeData.days || typeof challengeData.days !== 'object') challengeData.days = {};
          if (!Array.isArray(challengeData.backlog)) challengeData.backlog = [];
          if (!Array.isArray(anipaceData.history)) anipaceData.history = [];
          saveLocal(); renderList(); syncProfile();
          toast('Your saved list loaded: ' + uniqueAnime().length + ' anime.');
        } else {
          saveAll(); /* local list is bigger: upload it, never shrink Rio's list */
        }
      } else {
        saveAll(); /* first sync: upload existing local list */
      }
    }).catch(err => {
      console.error('Firebase read error:', err);
      setSyncStatus('Sync unavailable — local list safe');
      renderList();
    });
  });

}

function firebaseReady() {
  return typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0;
}
function bindAuthButtons() {
  const guard = () => { if (!firebaseReady()) { toast('Firebase is still loading or unavailable. Your local list is safe.', true); return false; } return true; };
  $('google-btn').addEventListener('click', () => {
      if (!guard()) return;
    firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider())
      .then(() => toast('Signed in with Google.'))
      .catch(err => toast(err.message, true));
  });
  $('login-btn').addEventListener('click', () => {
      if (!guard()) return;
    const email = $('auth-email').value.trim(), pw = $('auth-password').value;
    if (!email || !pw) { toast('Fill in email and password.', true); return; }
    firebase.auth().signInWithEmailAndPassword(email, pw)
      .then(() => { $('auth-password').value = ''; toast('Signed in.'); })
      .catch(err => toast(err.message, true));
  });
  $('register-btn').addEventListener('click', () => {
      if (!guard()) return;
    const email = $('auth-email').value.trim(), pw = $('auth-password').value;
    if (!email || !pw) { toast('Fill in email and password.', true); return; }
    if (pw.length < 6) { toast('Password must be at least 6 characters.', true); return; }
    firebase.auth().createUserWithEmailAndPassword(email, pw)
      .then(() => { $('auth-password').value = ''; toast('Account created. Your local list will sync.'); })
      .catch(err => toast(err.message, true));
  });
  $('logout-btn').addEventListener('click', () => {
      if (!guard()) return;
    firebase.auth().signOut()
      .then(() => toast('Logged out. Your local list stays on this device.'))
      .catch(err => toast(err.message, true));
  });
}

/* ---------- Boot ---------- */
renderList();
bindAuthButtons();
try {
  if (new URLSearchParams(location.search).has('local')) setAuthUI(null);
  else initFirebase();
} catch (e) { console.warn('Cloud sync unavailable, continuing locally.', e); setAuthUI(null); }
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
