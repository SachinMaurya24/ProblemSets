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
    lastSyncedAt: saved.lastSyncedAt || null,
    isSyncing: false,

    // Local Personalization
    manualSolved: new Set(saved.manualSolved || []),
    bookmarks: new Set(saved.bookmarks || []),
    notes: saved.notes || {}
  };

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
      lastSyncedAt: state.lastSyncedAt,
      manualSolved: Array.from(state.manualSolved),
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
    if (state.manualSolved.has(id)) {
      state.manualSolved.delete(id);
      persist();
      return { changed: true, solved: false };
    }
    state.manualSolved.add(id);
    persist();
    return { changed: true, solved: true };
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
    state.lastSyncedAt = result.syncedAt;
    persist();
  }

  function clearHandle() {
    state.userInfo = null;
    state.cfSolved = new Set();
    state.cfAttempted = new Set();
    state.lastSyncedAt = null;
    persist();
  }

  function setTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    persist();
  }

  function setActiveRating(rating) {
    state.activeRating = Number(rating);
    state.focusedIndex = -1;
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
    state,
    persist,
    getProblemStatus,
    isSolved,
    toggleManualSolved,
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
