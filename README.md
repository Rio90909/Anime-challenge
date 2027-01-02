# Aniclipse

Rio's personal anime tracker — clean rebuild (2027-01-02).

## Current clean build
- **Only Firebase is connected**: Auth (Google / email, no anonymous guest accounts),
  Realtime Database for your own saved list sync (`users/{uid}`) and the leaderboard
  (public read, own entry write). Guest mode is local-only.
- All outside APIs were removed: AniList, Kitsu, AnimeThemes, AniSongDB, Catbox,
  DiceBear, placeholder images, SoundJay, Chart.js CDN, Google Fonts, YouTube embeds.
- My List, manual add, backup export/import and leaderboard work now.
  Add Anime search, Discover and Music open with honest blank/no-results states
  until our own Aniclipse database API is connected in the redesign
  (blue/black/white, seasons inside detail, trailers, where-to-watch,
  characters/voice actors, OP/ED songs).
- Saved-list storage keys and backup format are unchanged, so existing lists
  load exactly as before. Download a backup copy in Settings anytime.

## Files
- `index.html` — clean shell UI
- `styles.css` — OG dark design, system font
- `script.js` — list, auth, sync, leaderboard, backup (Firebase only)
- `sw.js` — network-first service worker, offline shell fallback
- `manifest.json`, `favicon.png` — PWA install
