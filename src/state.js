/**
 * Folio — Persistent State Store
 * Keeps user progress, synced Codeforces verdicts, bookmarks, notes,
 * and UI preferences cleanly in localStorage.
 */
(function () {
  const STORAGE_KEY = "folio_state_v1";

  function loadRaw() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  const saved = loadRaw();
  const defaultTier = window.FolioRegistry.tiers[0]?.rating ?? 800;

  const state = {
    theme: saved.theme || "light",
    activeRating: saved.activeRating ?? defaultTier,
    filter: "all",
    selectedTag: "",
    topicsOpen: false,
    mosaicOpen: saved.mosaicOpen !== undefined ? Boolean(saved.mosaicOpen) : true,
    soundEnabled: saved.soundEnabled !== undefined ? Boolean(saved.soundEnabled) : true,
    search: "",
    tagsVeiled: saved.tagsVeiled !== undefined ? Boolean(saved.tagsVeiled) : true,
    focusedIndex: -1,
    openNotes: new Set(),

    // Command Palette
    cmdkOpen: false,
    cmdkQuery: "",
    cmdkIndex: 0,

    // Zen Study Card (Focus Mode) & Persistent Think Timer
    focusMode: false,
    focusProblemId: null,
    timerProblemId: null,
    timerRating: null,
    timerSeconds: 0,
    timerRunning: false,

    // Codeforces Sync State
    userInfo: saved.userInfo || null,
    cfSolved: new Set(saved.cfSolved || []),
    cfAttempted: new Set(saved.cfAttempted || []),
    cfSolveHistory: saved.cfSolveHistory || {},
    lastSyncedAt: saved.lastSyncedAt || null,
    isSyncing: false,

    // Local Personalization
    manualSolved: new Set(saved.manualSolved || []),
    manualSolveHistory: saved.manualSolveHistory || {},
    bookmarks: new Set(saved.bookmarks || []),
    notes: saved.notes || {}
  };

  function toLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function persist() {
    const payload = {
      theme: state.theme,
      activeRating: state.activeRating,
      tagsVeiled: state.tagsVeiled,
      mosaicOpen: state.mosaicOpen,
      soundEnabled: state.soundEnabled,
      userInfo: state.userInfo,
      cfSolved: Array.from(state.cfSolved),
      cfAttempted: Array.from(state.cfAttempted),
      cfSolveHistory: state.cfSolveHistory,
      lastSyncedAt: state.lastSyncedAt,
      manualSolved: Array.from(state.manualSolved),
      manualSolveHistory: state.manualSolveHistory,
      bookmarks: Array.from(state.bookmarks),
      notes: state.notes
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota issues
    }
  }

  function getProblemStatus(id) {
    if (state.cfSolved.has(id)) return "cf-solved";
    if (state.manualSolved.has(id)) return "manual-solved";
    if (state.cfAttempted.has(id)) return "attempted";
    return "unsolved";
  }

  function isSolved(id) {
    return state.cfSolved.has(id) || state.manualSolved.has(id);
  }

  function toggleManualSolved(id) {
    if (state.cfSolved.has(id)) {
      return { changed: false, reason: "cf-synced" };
    }
    const todayKey = toLocalDateKey();
    if (state.manualSolved.has(id)) {
      state.manualSolved.delete(id);
      if (state.manualSolveHistory[todayKey] > 0) {
        state.manualSolveHistory[todayKey] -= 1;
        if (state.manualSolveHistory[todayKey] === 0) {
          delete state.manualSolveHistory[todayKey];
        }
      }
      persist();
      return { changed: true, solved: false };
    }
    state.manualSolved.add(id);
    state.manualSolveHistory[todayKey] = (state.manualSolveHistory[todayKey] || 0) + 1;
    persist();
    return { changed: true, solved: true };
  }

  function getLast7DaysPulse() {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const today = new Date();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = toLocalDateKey(d);
      const cfCount = Number(state.cfSolveHistory?.[key] || 0);
      const manualCount = Number(state.manualSolveHistory?.[key] || 0);
      days.push({
        key,
        label: i === 0 ? "Today" : dayNames[d.getDay()],
        count: cfCount + manualCount,
        isToday: i === 0
      });
    }
    return days;
  }

  function toggleBookmark(id) {
    if (state.bookmarks.has(id)) {
      state.bookmarks.delete(id);
    } else {
      state.bookmarks.add(id);
    }
    persist();
    return state.bookmarks.has(id);
  }

  function setNote(id, text) {
    const clean = text.trim();
    if (clean) {
      state.notes[id] = text;
    } else {
      delete state.notes[id];
    }
    persist();
  }

  function applySyncResult(result) {
    state.userInfo = result.userInfo;
    state.cfSolved = new Set(result.solvedIds);
    state.cfAttempted = new Set(result.attemptedIds);
    state.cfSolveHistory = result.solvedByDay || {};
    state.lastSyncedAt = result.syncedAt;
    persist();
  }

  function clearHandle() {
    state.userInfo = null;
    state.cfSolved = new Set();
    state.cfAttempted = new Set();
    state.cfSolveHistory = {};
    state.lastSyncedAt = null;
    persist();
  }

  const MOODS = [
    { id: "light", label: "Washi", surface: "light", bg: "#f5f2eb", accent: "#365647" },
    { id: "matcha", label: "Matcha", surface: "light", bg: "#e6efe3", accent: "#2c5c43" },
    { id: "dark", label: "Sumi", surface: "dark", bg: "#1c1c19", accent: "#7da691" },
    { id: "blueprint", label: "Blueprint", surface: "dark", bg: "#152033", accent: "#6eb5e5" },
    { id: "espresso", label: "Espresso", surface: "dark", bg: "#261d18", accent: "#d49a6a" }
  ];

  function getMoodMeta(themeId) {
    return MOODS.find((m) => m.id === themeId) || MOODS[0];
  }

  function applyThemeAttrs(themeId) {
    const mood = getMoodMeta(themeId);
    document.documentElement.setAttribute("data-theme", mood.id);
    document.documentElement.setAttribute("data-surface", mood.surface);
  }

  function applyTierAttr(rating) {
    document.documentElement.setAttribute("data-tier", String(Number(rating) || 800));
  }

  function setTheme(theme) {
    const mood = getMoodMeta(theme);
    state.theme = mood.id;
    applyThemeAttrs(mood.id);
    persist();
  }

  function setActiveRating(rating) {
    state.activeRating = Number(rating);
    state.focusedIndex = -1;
    applyTierAttr(state.activeRating);
    persist();
  }

  function toggleTagsVeiled() {
    state.tagsVeiled = !state.tagsVeiled;
    persist();
    return state.tagsVeiled;
  }

  function toggleMosaic() {
    state.mosaicOpen = !state.mosaicOpen;
    persist();
    return state.mosaicOpen;
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;
    persist();
    return state.soundEnabled;
  }

  window.FolioState = {
    MOODS,
    getMoodMeta,
    applyThemeAttrs,
    applyTierAttr,
    state,
    persist,
    getProblemStatus,
    isSolved,
    toggleManualSolved,
    getLast7DaysPulse,
    toggleBookmark,
    setNote,
    applySyncResult,
    clearHandle,
    setTheme,
    setActiveRating,
    toggleTagsVeiled,
    toggleMosaic,
    toggleSound
  };
})();
