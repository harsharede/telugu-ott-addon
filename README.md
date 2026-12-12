# New Telugu on OTT

A Stremio / Nuvio addon listing Telugu films that recently started streaming in India
(Netflix, Prime Video, JioHotstar, Aha, ZEE5, Sun NXT, ETV Win, SonyLIV), newest first, with the
app each film is on. It's a static addon: `scripts/build.mjs` writes it into `docs/`, GitHub Pages
serves it, and a GitHub Action rebuilds it every Monday.

Streaming data from JustWatch via TMDB. This product uses the TMDB API but is not endorsed or
certified by TMDB.

## Install

Add `https://<github user>.github.io/<repo>/manifest.json` as an addon in Stremio or Nuvio.

## Build locally

Put a TMDB API key (v3 key or v4 read access token) in `.tmdb_key` (it's git-ignored), then:

```
node scripts/build.mjs
```

## Weekly updates

Repository settings: add the key as the Actions secret `TMDB_API_KEY`, and set Pages to serve
from the `main` branch, `/docs` folder. The **Weekly update** workflow can also be run by hand
from the Actions tab.
