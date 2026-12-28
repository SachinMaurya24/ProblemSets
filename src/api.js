/**
 * Folio — Codeforces API Client
 * Uses official public CORS-enabled Codeforces endpoints:
 *   - user.info
 *   - user.status
 *   - problemset.problems (lazy, cached only for curated IDs)
 */
(function () {
  const BASE = "https://codeforces.com/api";
  const META_CACHE_KEY = "folio_problem_meta_v1";
  let sessionMetaFetched = false;

  async function cfGet(endpoint) {
    let response;
    try {
      response = await fetch(`${BASE}/${endpoint}`, { method: "GET" });
    } catch {
      throw new Error("Could not reach Codeforces. Check your connection and try again.");
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Codeforces returned an unexpected response.");
    }

    if (data.status !== "OK") {
      throw new Error(data.comment || "Codeforces API request failed.");
    }

    return data.result;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Fetch user profile + solved/attempted problem sets for a Codeforces handle.
   */
  async function syncHandle(rawHandle) {
    const handle = String(rawHandle || "").trim();
    if (!handle) {
      throw new Error("Enter a Codeforces handle first.");
    }

    const users = await cfGet(`user.info?handles=${encodeURIComponent(handle)}`);
    const user = users && users[0];
    if (!user) {
      throw new Error(`Handle "${handle}" was not found.`);
    }

    // Respect Codeforces rate limit gently
    await sleep(220);

    const submissions = await cfGet(`user.status?handle=${encodeURIComponent(user.handle)}`);

    const solved = new Set();
    const attempted = new Set();
    const solvedByDaySets = Object.create(null);

    function toLocalDateKey(ms) {
      const d = new Date(ms);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }

    const cutoffMs = Date.now() - 14 * 24 * 60 * 60 * 1000;

    for (const sub of submissions) {
      if (!sub.problem || !sub.problem.contestId || !sub.problem.index) continue;
      const pid = `${sub.problem.contestId}${String(sub.problem.index).toUpperCase()}`;
      if (sub.verdict === "OK") {
        solved.add(pid);
        if (sub.creationTimeSeconds) {
          const tsMs = sub.creationTimeSeconds * 1000;
          if (tsMs >= cutoffMs) {
            const key = toLocalDateKey(tsMs);
            if (!solvedByDaySets[key]) solvedByDaySets[key] = new Set();
            solvedByDaySets[key].add(pid);
          }
        }
      } else if (sub.verdict) {
        attempted.add(pid);
      }
    }

    // Remove solved from attempted so states stay mutually exclusive
    for (const pid of solved) {
      attempted.delete(pid);
    }

    const solvedByDay = {};
    for (const [key, set] of Object.entries(solvedByDaySets)) {
      solvedByDay[key] = set.size;
    }

    return {
      userInfo: {
        handle: user.handle,
        rating: user.rating || null,
        maxRating: user.maxRating || null,
        rank: user.rank || "unrated"
      },
      solvedIds: Array.from(solved),
      attemptedIds: Array.from(attempted),
      solvedByDay,
      syncedAt: Date.now()
    };
  }

  /**
   * Load cached metadata (titles/tags) for bare problem IDs.
   */
  function loadMetaCache() {
    try {
      return JSON.parse(localStorage.getItem(META_CACHE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveMetaCache(cache) {
    try {
      localStorage.setItem(META_CACHE_KEY, JSON.stringify(cache));
    } catch {
      // Ignore storage quota errors
    }
  }

  /**
   * Apply cached metadata to a tier's problems, and if any problem is still
   * missing a title, fetch Codeforces problemset.problems once and cache only
   * the IDs present in our registry.
   */
  async function enrichTierProblems(tier) {
    if (!tier || !tier.problems.length) return false;

    const cache = loadMetaCache();
    let updated = false;
    let needsFetch = false;

    for (const p of tier.problems) {
      if (!p.name && cache[p.id]) {
        p.name = cache[p.id].name || p.id;
        if (!p.tags.length && Array.isArray(cache[p.id].tags)) {
          p.tags = cache[p.id].tags;
        }
        updated = true;
      }
      if (!p.name) needsFetch = true;
    }

    if (!needsFetch || sessionMetaFetched) return updated;

    sessionMetaFetched = true;
    try {
      const result = await cfGet("problemset.problems");
      const wanted = window.FolioRegistry.getAllProblemIds();

      for (const prob of result.problems || []) {
        if (!prob.contestId || !prob.index) continue;
        const pid = `${prob.contestId}${String(prob.index).toUpperCase()}`;
        if (!wanted.has(pid)) continue;
        cache[pid] = {
          name: prob.name || pid,
          tags: Array.isArray(prob.tags) ? prob.tags : []
        };
      }

      saveMetaCache(cache);

      for (const p of tier.problems) {
        if (!p.name && cache[p.id]) {
          p.name = cache[p.id].name;
          if (!p.tags.length) p.tags = cache[p.id].tags;
          updated = true;
        }
      }
    } catch {
      // Non-fatal: problems remain clickable by ID even if offline
    }

    return updated;
  }

  window.FolioAPI = {
    syncHandle,
    enrichTierProblems
  };
})();
