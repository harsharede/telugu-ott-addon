# New Telugu on OTT

A Stremio / Nuvio addon listing every Telugu film streaming in India (Netflix, Prime Video,
JioHotstar, Aha, ZEE5, Sun NXT, SonyLIV), newest OTT arrivals first, with the app each film is on,
100 per page. It's a static addon: `scripts/build.mjs` writes it into `docs/`, GitHub Pages
serves it, and a GitHub Action rebuilds it every day. Film details are kept in `data/films.json`
between runs, so a daily run only looks up what's new or changed.

Streaming data from JustWatch via TMDB. This product uses the TMDB API but is not endorsed or
certified by TMDB.

## Install

Add `https://harsharede.github.io/telugu-ott-addon/manifest.json` as an addon in Stremio or Nuvio.

## Build locally

Put a TMDB API key (v3 key or v4 read access token) in `.tmdb_key` (it's git-ignored), then:

```
node scripts/build.mjs
```

## Daily updates

Repository settings: add the key as the Actions secret `TMDB_API_KEY`, and set Pages to serve
from the `main` branch, `/docs` folder. The **Daily update** workflow can also be run by hand
from the Actions tab.
