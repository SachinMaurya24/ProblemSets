# Folio — Curated Codeforces Practice

A calm, lightweight, zero-dependency Codeforces problem ladder organized by rating with live Codeforces API progress syncing.

## Opening Locally

Double-click `index.html` in Finder or serve the folder with any static server:

```bash
python3 -m http.server 8000
```

## Adding Problems & New Ratings

Each rating lives in its own file inside `src/data/ratings/` (for example, `src/data/ratings/800.js`).

You can add problems as bare IDs, Codeforces URLs, or full objects:

```js
problems: [
  "1903A",
  "https://codeforces.com/problemset/problem/1901/A",
  { id: "1900A", name: "Cover in Water", tags: ["greedy", "implementation"] }
]
```

If a problem is added as a bare ID or URL without a title, Folio automatically fetches and caches its title and tags from the Codeforces API.

To add a new rating tier (e.g., `600` or `1100`):
1. Create `src/data/ratings/1100.js` following the same format as `900.js`.
2. Add `<script src="src/data/ratings/1100.js"></script>` in `index.html` right before `src/data/registry.js`.

## Deploying

Deploy directly to Vercel, Netlify, or GitHub Pages with zero build step (publish root directory `.`).
