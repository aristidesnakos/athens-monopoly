"""Enrichment for landmark ranking: Wikipedia articles near the extent, OSM tags, Wikidata sitelinks.

Overture buildings keep only names/class/height, so what makes a landmark a landmark is fetched here:

- fetch_wikipedia: every English Wikipedia article with coordinates inside the bbox, with its
  Wikidata id and the number of other language editions. This is the main notability signal.
- fetch_osm_tags: `wikidata` / `tourism` / `historic` / `heritage` tags from Overpass, joined back
  by OSM id, which Overture keeps in `sources[].record_id` ("w910010406@12").
- fetch_sitelinks: language-edition counts from Wikidata for ids that no English article covered.

Everything is cached next to the Overture parquet files. If a host cannot be reached the function
returns nothing and the build continues with the signals it has.
"""
import gzip, json, math, os, re, time, urllib.error, urllib.parse, urllib.request

OVERPASS = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
WIKIDATA = os.environ.get("WIKIDATA_API", "https://www.wikidata.org/w/api.php")
UA = {"User-Agent": "openslice/0.1 (city slice builder)"}
QUERY = """[out:json][timeout:180];
(nwr["wikidata"]({b});nwr["wikipedia"]({b});nwr["historic"]({b});nwr["heritage"]({b});
 nwr["tourism"~"^(attraction|museum|gallery|viewpoint)$"]({b}););
out tags center qt;"""
NOT_ARTICLES = ("commonswiki", "wikidatawiki", "specieswiki", "metawiki", "mediawikiwiki", "sourceswiki", "foundationwiki", "outreachwiki")


WIKIPEDIA = os.environ.get("WIKIPEDIA_API", "https://en.wikipedia.org/w/api.php")


def _wiki(params, tries=7):
    """One MediaWiki API call. The API answers 429 when the calling network is busy, so back off and retry."""
    url = WIKIPEDIA + "?" + urllib.parse.urlencode(dict(params, format="json", formatversion=2))
    for k in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers=dict(UA, **{"Accept-Encoding": "gzip"})), timeout=60)
            b = r.read()
            return json.loads(gzip.decompress(b) if r.headers.get("Content-Encoding") == "gzip" else b)
        except urllib.error.HTTPError as ex:
            if ex.code not in (429, 503) or k == tries - 1:
                raise
            time.sleep(8 + 8 * k)


def fetch_wikipedia(bbox, cache_dir, lang=None, log=print):
    """Articles with coordinates in bbox = (west, south, east, north).

    Returns [{'title', 'qid', 'editions', 'lat', 'lon', 'type', 'local'}]; [] on failure. `editions`
    counts the English article plus its language links; `local` is the title in `lang` if there is one.
    geosearch returns at most 500 pages around a point, so a cell that fills up is split in four."""
    path = os.path.join(cache_dir, "wikipedia.json")
    if os.path.exists(path):
        return json.load(open(path))
    t0, pages, calls = time.time(), {}, 0

    def cell(w, s, e, n, depth=0):
        nonlocal calls
        lat, lon = (s + n) / 2, (w + e) / 2
        rad = int(math.hypot((e - w) * 111320 * math.cos(math.radians(lat)), (n - s) * 110540) / 2) + 30
        prm = dict(action="query", generator="geosearch", ggscoord="%f|%f" % (lat, lon), ggsradius=max(10, min(rad, 10000)), ggslimit=500,
                   prop="pageprops|langlinkscount|coordinates" + ("|langlinks" if lang else ""), ppprop="wikibase_item", colimit="max", coprop="type")
        if lang:
            prm.update(lllang=lang, lllimit="max")
        got, cont = {}, {}
        while True:
            d = _wiki(dict(prm, **cont))
            calls += 1
            for pg in (d.get("query") or {}).get("pages", []):
                g = got.setdefault(pg["pageid"], {"title": pg["title"]})
                if "pageprops" in pg:
                    g["qid"] = pg["pageprops"].get("wikibase_item")
                if "langlinkscount" in pg:
                    g["editions"] = pg["langlinkscount"] + 1
                for c in pg.get("coordinates", []):
                    if c.get("primary", True):
                        g.update(lat=c["lat"], lon=c["lon"], type=c.get("type"))
                for ll in pg.get("langlinks", []):
                    g["local"] = ll["title"]
            if "continue" not in d:
                break
            cont = d["continue"]
        if len(got) >= 500 and depth < 4:
            for a in ((w, s, lon, lat), (lon, s, e, lat), (w, lat, lon, n), (lon, lat, e, n)):
                cell(*a, depth + 1)
        else:
            pages.update(got)

    try:
        cell(*bbox)
    except Exception as ex:
        log("  wikipedia: not available (%s); landmarks ranked without article counts" % ex)
        return []
    w, s, e, n = bbox
    out = [dict({"qid": None, "editions": 1, "type": None, "local": None}, **g) for g in pages.values()
           if "lat" in g and w <= g["lon"] <= e and s <= g["lat"] <= n]
    os.makedirs(cache_dir, exist_ok=True)
    json.dump(out, open(path, "w"), ensure_ascii=False)
    log("  wikipedia        %7d articles  %4.0f s  (%d API calls)" % (len(out), time.time() - t0, calls))
    return out


def _words(s):
    return {x for x in re.split(r"[^a-z0-9]+", re.sub(r"\([^)]*\)", "", s).lower()) if len(x) >= 3 and x not in ("the", "and")}


def lookup_titles(names, city, bbox, cache_dir, log=print, search=25):
    """English Wikipedia articles found by exact name, for features the location search missed
    (some well-known articles carry no coordinates: Erechtheion, Temple of Hephaestus).

    A name is accepted only if the page exists, is not a disambiguation page, has a title made of
    the same words (a redirect to the city's own article does not count), has no coordinates
    outside the bbox, and its introduction mentions `city`; that last test is what stops a church
    called "Saint George" from taking the article of another one. For the first `search` names (the
    caller passes the strongest candidates first) that have no exact match, a full-text search for
    "<name> <city>" is tried and its hits are put through the same tests ("Palace of the Grand
    Master" -> "Palace of the Grand Master of the Knights of Rhodes").
    Returns {name: {'title', 'qid', 'editions'}}; None = no exact title, False = search found nothing either."""
    path = os.path.join(cache_dir, "wikipedia_titles.json")
    known = json.load(open(path)) if os.path.exists(path) else {}
    todo = sorted({n for n in names if n and n not in known and "|" not in n})
    w, s, e, n_ = bbox
    t0, calls = time.time(), 0

    def accept(name, pg):
        if not pg or pg.get("missing") or "disambiguation" in (pg.get("pageprops") or {}):
            return None
        co = [c for c in pg.get("coordinates", []) if c.get("primary", True)]
        far = any(not (w <= c["lon"] <= e and s <= c["lat"] <= n_) for c in co)
        small, big = sorted((_words(name), _words(pg["title"])), key=len)   # same words, compared on their first five letters (Erechtheum -> Erechtheion)
        alike = bool(small) and all(any(x[:5] == y[:5] for y in big) for x in small)
        if far or not alike or not city or city.lower() not in (pg.get("extract") or "").lower():
            return None
        return {"title": pg["title"], "qid": (pg.get("pageprops") or {}).get("wikibase_item"), "editions": pg.get("langlinkscount", 0) + 1}

    try:
        for i in range(0, len(todo), 20):                     # 20 = the API's limit for introductions per call
            part = todo[i:i + 20]
            d = _wiki(dict(action="query", titles="|".join(part), redirects=1, prop="langlinkscount|pageprops|coordinates|extracts",
                           exintro=1, explaintext=1, exlimit=20, colimit="max"), tries=4).get("query") or {}
            calls += 1
            step = {}
            for k in ("normalized", "redirects"):
                for m in d.get(k, []):
                    step[m["from"]] = m["to"]
            pages = {pg["title"]: pg for pg in d.get("pages", [])}
            for name in part:
                t = name
                for _ in range(3):
                    t = step.get(t, t)
                hit = accept(name, pages.get(t))
                known[name] = hit
        tried = 0
        for name in names:                                    # in the caller's order: strongest candidates first
            if tried >= search:
                break
            if name not in known or known[name] is not None or len(_words(name)) < 2:
                continue
            tried += 1
            d = _wiki(dict(action="query", generator="search", gsrsearch="%s %s" % (name, city), gsrlimit=3, prop="langlinkscount|pageprops|coordinates|extracts",
                           exintro=1, explaintext=1, exlimit=3, colimit="max"), tries=4).get("query") or {}
            calls += 1
            hits = [h for h in (accept(name, pg) for pg in sorted(d.get("pages", []), key=lambda pg: pg.get("index", 0))) if h]
            known[name] = hits[0] if hits else False
    except Exception as ex:
        log("  wikipedia titles: not available (%s)" % ex)
    if calls:
        os.makedirs(cache_dir, exist_ok=True)
        json.dump(known, open(path, "w"), ensure_ascii=False)
        log("  wikipedia titles %7d names     %4.0f s  (%d calls, %d names have an article)" % (len(todo), time.time() - t0, calls, sum(1 for k in names if known.get(k))))
    return known


def _get(url, data=None, timeout=200):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def osm_key(record_id):
    """'w910010406@12' -> 'w910010406' (None for non-OSM record ids)."""
    m = re.match(r"^([nwr])(\d+)(@\d+)?$", record_id or "")
    return m.group(1) + m.group(2) if m else None


def osm_keys(row):
    return [k for k in (osm_key(s.get("record_id")) for s in (row.get("sources") or [])) if k]


def fetch_osm_tags(bbox, cache_dir, log=print):
    """bbox = (west, south, east, north). Returns {'w123': {'tags': {...}, 'lon': .., 'lat': ..}}; {} on failure."""
    path = os.path.join(cache_dir, "osm_tags.json")
    if os.path.exists(path):
        return json.load(open(path))
    w, s, e, n = bbox
    t0 = time.time()
    try:
        d = _get(OVERPASS, urllib.parse.urlencode({"data": QUERY.format(b="%f,%f,%f,%f" % (s, w, n, e))}).encode())
    except Exception as ex:
        log("  osm tags: not available (%s); landmarks use Overture signals only" % ex)
        return {}
    out = {}
    for el in d.get("elements", []):
        c = el.get("center") or el
        if "lon" in c and el.get("tags"):
            out[el["type"][0] + str(el["id"])] = {"tags": el["tags"], "lon": c["lon"], "lat": c["lat"]}
    os.makedirs(cache_dir, exist_ok=True)
    json.dump(out, open(path, "w"), ensure_ascii=False)
    log("  osm tags         %7d elements  %4.0f s  (Overpass)" % (len(out), time.time() - t0))
    return out


def fetch_sitelinks(qids, cache_dir, log=print):
    """{qid: number of Wikipedia language editions}. Cached; unknown ids are fetched 50 at a time."""
    path = os.path.join(cache_dir, "wikidata_sitelinks.json")
    known = json.load(open(path)) if os.path.exists(path) else {}
    todo = sorted({q for q in qids if q and re.match(r"^Q\d+$", q) and q not in known})
    t0, got = time.time(), 0
    try:
        for i in range(0, len(todo), 50):
            part = todo[i:i + 50]
            d = _get(WIKIDATA + "?" + urllib.parse.urlencode({"action": "wbgetentities", "ids": "|".join(part), "props": "sitelinks", "format": "json"}), timeout=60)
            for q in part:
                sl = (d.get("entities", {}).get(q) or {}).get("sitelinks") or {}
                known[q] = sum(1 for k in sl if k.endswith("wiki") and k not in NOT_ARTICLES)
            got += len(part)
    except Exception as ex:
        log("  wikidata: not available (%s); %d of %d ids fetched" % (ex, got, len(todo)))
    if got:
        os.makedirs(cache_dir, exist_ok=True)
        json.dump(known, open(path, "w"))
        log("  wikidata         %7d items     %4.0f s  (sitelink counts)" % (got, time.time() - t0))
    return known
