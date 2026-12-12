// Builds a static Stremio / Nuvio addon listing Telugu films that recently started streaming in
// India, newest first, with the app each one is on.
//
// Data: TMDB's "where to watch" (powered by JustWatch). Needs a TMDB API key (v3 key or v4 read
// access token) in the TMDB_API_KEY environment variable, or in a .tmdb_key file next to this
// folder. Writes the addon into docs/ (served by GitHub Pages).
//
//   node scripts/build.mjs
//
// No dependencies; Node 18 or newer.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs");
const REGION = "IN";
const LANGUAGE = "te";
const LOOKBACK_DAYS = 365;   // only films released in the last year
const MAX_PAGES = 10;        // up to 200 candidates from TMDB
const LIMIT = 100;           // films kept in the catalog

// Streaming apps to include, matched against TMDB's provider names for India.
const APPS = [
  { name: "Netflix", match: /^netflix$/i },
  { name: "Prime Video", match: /^amazon prime video$/i },
  { name: "JioHotstar", match: /hotstar/i },
  { name: "Aha", match: /^aha( video)?$/i },
  { name: "ZEE5", match: /^zee5$/i },
  { name: "Sun NXT", match: /^sun ?nxt$/i },
  { name: "ETV Win", match: /^etv ?win$/i },
  { name: "SonyLIV", match: /^sony ?liv$/i },
];

const key = (process.env.TMDB_API_KEY || (await readFile(join(ROOT, ".tmdb_key"), "utf8").catch(() => ""))).trim();
if (!key) {
  console.error("No TMDB key: set TMDB_API_KEY or create .tmdb_key");
  process.exit(1);
}
const bearer = key.length > 40;  // v4 read access tokens are long JWTs; v3 keys are 32 characters

async function tmdb(path, params = {}) {
  const url = new URL("https://api.themoviedb.org/3" + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  if (!bearer) url.searchParams.set("api_key", key);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: bearer ? { Authorization: "Bearer " + key } : {} });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    throw new Error(`TMDB ${path}: ${res.status} ${await res.text()}`);
  }
}

async function mapLimit(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]).catch((e) => (console.warn(String(e)), null));
    }
  }));
  return out;
}

const day = (d) => d.toISOString().slice(0, 10);
const today = new Date();
const since = new Date(today.getTime() - LOOKBACK_DAYS * 864e5);

// 1. Which TMDB provider ids are our apps in India?
const { results: providers } = await tmdb("/watch/providers/movie", { watch_region: REGION });
const appOf = new Map();  // provider id -> our app name
for (const p of providers) {
  const app = APPS.find((a) => a.match.test(p.provider_name.trim()));
  if (app) appOf.set(p.provider_id, app.name);
}
console.log("Apps found:", [...new Set(appOf.values())].join(", "));
const missing = APPS.filter((a) => ![...appOf.values()].includes(a.name)).map((a) => a.name);
if (missing.length) console.log("Not in TMDB's India list:", missing.join(", "));

// 2. Telugu films from the last year that are on one of those apps in India.
const seen = new Set();
const candidates = [];
for (let page = 1; page <= MAX_PAGES; page++) {
  const r = await tmdb("/discover/movie", {
    with_original_language: LANGUAGE,
    watch_region: REGION,
    with_watch_providers: [...appOf.keys()].join("|"),
    with_watch_monetization_types: "flatrate",
    "primary_release_date.gte": day(since),
    "primary_release_date.lte": day(today),
    sort_by: "primary_release_date.desc",
    include_adult: false,
    page,
  });
  for (const m of r.results) if (!seen.has(m.id)) seen.add(m.id), candidates.push(m);
  if (page >= r.total_pages) break;
}
console.log("Candidates:", candidates.length);

// 3. Details: IMDb id (Nuvio and Stremio need it), apps, and the date it reached streaming.
const films = (await mapLimit(candidates, 8, async (c) => {
  const d = await tmdb(`/movie/${c.id}`, { append_to_response: "external_ids,watch/providers,release_dates" });
  const imdb = d.external_ids?.imdb_id;
  if (!imdb) return null;
  const flat = d["watch/providers"]?.results?.[REGION]?.flatrate || [];
  const apps = [...new Set(flat.map((p) => appOf.get(p.provider_id)).filter(Boolean))];
  if (!apps.length) return null;
  const inDates = d.release_dates?.results?.find((r) => r.iso_3166_1 === REGION)?.release_dates || [];
  const digital = inDates.filter((r) => r.type === 4).map((r) => r.release_date.slice(0, 10)).sort()[0];
  const theatrical = inDates.filter((r) => r.type === 3 || r.type === 2).map((r) => r.release_date.slice(0, 10)).sort()[0];
  // Digital release date when TMDB has it; otherwise estimate from the cinema release.
  const ottDate = digital || theatrical || d.release_date;
  return {
    id: imdb,
    type: "movie",
    name: d.title,
    poster: d.poster_path ? "https://image.tmdb.org/t/p/w342" + d.poster_path : undefined,
    background: d.backdrop_path ? "https://image.tmdb.org/t/p/w1280" + d.backdrop_path : undefined,
    description: `Streaming on ${apps.join(", ")}. ${d.overview || ""}`.trim(),
    releaseInfo: (d.release_date || "").slice(0, 4),
    genres: (d.genres || []).map((g) => g.name),
    runtime: d.runtime ? `${d.runtime} min` : undefined,
    imdbRating: d.vote_count >= 5 ? d.vote_average.toFixed(1) : undefined,
    // Extra fields (ignored by Stremio, used by the TV home screen).
    ott: apps,
    ottDate,
    ottDateExact: Boolean(digital),
  };
})).filter(Boolean);

films.sort((a, b) => (b.ottDate || "").localeCompare(a.ottDate || "") || a.name.localeCompare(b.name));
const metas = films.slice(0, LIMIT);
console.log("Films kept:", metas.length);
for (const m of metas.slice(0, 15)) console.log(`  ${m.ottDate}${m.ottDateExact ? " " : "~"} ${m.ott.join("/").padEnd(14)} ${m.name}`);

// 4. Write the addon.
const manifest = {
  id: "community.telugu.ott.new",
  version: "1.0." + today.toISOString().slice(0, 10).replaceAll("-", ""),
  name: "New Telugu on OTT",
  description:
    "Telugu films that recently started streaming in India (Netflix, Prime Video, JioHotstar, Aha, ZEE5, Sun NXT, ETV Win, SonyLIV), newest first. Updated weekly. Streaming data from JustWatch via TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.",
  resources: ["catalog"],
  types: ["movie"],
  idPrefixes: ["tt"],
  catalogs: [{ type: "movie", id: "telugu-ott", name: "New Telugu on OTT" }],
  behaviorHints: { configurable: false },
};
await mkdir(join(OUT, "catalog", "movie"), { recursive: true });
await writeFile(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
await writeFile(join(OUT, "catalog", "movie", "telugu-ott.json"), JSON.stringify({ metas }));
await writeFile(join(OUT, ".nojekyll"), "");
await writeFile(join(OUT, "index.html"),
  `<!doctype html><meta charset="utf-8"><title>New Telugu on OTT</title>
<body style="font:16px system-ui;max-width:40em;margin:3em auto;padding:0 1em">
<h1>New Telugu on OTT</h1><p>${manifest.description}</p>
<p>Install in Stremio or Nuvio with this addon URL:</p>
<p><code id="u"></code></p><p>Last updated ${day(today)}, ${metas.length} films.</p>
<script>document.getElementById("u").textContent=location.href.replace(/[^/]*$/,"")+"manifest.json"</script>`);
console.log("Written to", OUT);
