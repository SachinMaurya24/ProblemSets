/**
 * Folio — Rating Registry & Problem Normalizer
 * Automatically collects every rating file loaded into window.FolioData
 * and normalizes bare IDs, Codeforces URLs, or full problem objects.
 */
(function () {
  const PROBLEM_URL_RE = /(?:problemset\/problem|contest)\/(\d+)\/(?:problem\/)?([A-Za-z]\d*)/i;
  const PROBLEM_ID_RE = /^(\d+)\s*[-_/]?\s*([A-Za-z]\d*)$/;

  function parseProblemRef(raw) {
    const str = String(raw || "").trim();
    let match = str.match(PROBLEM_URL_RE);
    if (!match) match = str.match(PROBLEM_ID_RE);
    if (!match) return null;

    const contestId = match[1];
    const index = match[2].toUpperCase();
    return {
      id: `${contestId}${index}`,
      contestId,
      index,
      url: `https://codeforces.com/problemset/problem/${contestId}/${index}`
    };
  }

  function normalizeProblem(entry) {
    if (typeof entry === "string") {
      const parsed = parseProblemRef(entry);
      if (!parsed) return null;
      return {
        ...parsed,
        name: "",
        tags: []
      };
    }

    if (entry && typeof entry === "object") {
      const parsed = parseProblemRef(entry.id || entry.url);
      if (!parsed) return null;
      return {
        ...parsed,
        name: entry.name ? String(entry.name).trim() : "",
        tags: Array.isArray(entry.tags) ? entry.tags : [],
        url: entry.url || parsed.url
      };
    }

    return null;
  }

  function buildRegistry() {
    const rawMap = window.FolioData || {};
    const tiers = Object.keys(rawMap)
      .map((key) => {
        const tier = rawMap[key];
        const problems = (tier.problems || [])
          .map(normalizeProblem)
          .filter(Boolean);
        return {
          rating: Number(tier.rating ?? key),
          label: String(tier.label ?? key),
          subtitle: tier.subtitle || "",
          problems
        };
      })
      .sort((a, b) => a.rating - b.rating);

    const byRating = new Map(tiers.map((t) => [t.rating, t]));

    return {
      tiers,
      getTier(rating) {
        return byRating.get(Number(rating)) || tiers[0] || null;
      },
      getAllProblemIds() {
        const ids = new Set();
        for (const t of tiers) {
          for (const p of t.problems) ids.add(p.id);
        }
        return ids;
      },
      parseProblemRef
    };
  }

  window.FolioRegistry = buildRegistry();
})();
