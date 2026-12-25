/**
 * Folio — Application Controller, Think Timer & Keyboard Navigation
 */
(function () {
  const { state } = window.FolioState;
  let timerInterval = null;

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    state.timerRunning = false;
  }

  function resetTimer() {
    stopTimer();
    state.timerSeconds = 0;
  }

  function toggleTimer() {
    if (state.timerRunning) {
      stopTimer();
    } else {
      state.timerRunning = true;
      timerInterval = setInterval(() => {
        state.timerSeconds += 1;
        window.FolioUI.updateTimerDisplay();
      }, 1000);
    }
    window.FolioUI.renderProblemList();
  }

  function enterFocusMode(problemId) {
    const tier = window.FolioRegistry.getTier(state.activeRating);
    if (!tier || tier.problems.length === 0) {
      window.FolioUI.showToast("No problems in this tier yet.");
      return;
    }

    const visible = window.FolioUI.getFilteredProblems(tier);
    const pool = visible.length > 0 ? visible : tier.problems;

    if (problemId) {
      if (state.focusProblemId !== problemId) resetTimer();
      state.focusProblemId = problemId;
    } else if (!state.focusProblemId || !pool.some((p) => p.id === state.focusProblemId)) {
      const focused = visible[state.focusedIndex];
      const fallback = focused || pool.find((p) => !window.FolioState.isSolved(p.id)) || pool[0];
      resetTimer();
      state.focusProblemId = fallback.id;
    }

    state.focusMode = true;
    window.FolioUI.renderProblemList();
  }

  function exitFocusMode() {
    if (!state.focusMode) return;
    stopTimer();
    state.focusMode = false;
    window.FolioUI.renderProblemList();
  }

  function stepFocusProblem(delta) {
    const tier = window.FolioRegistry.getTier(state.activeRating);
    if (!tier || tier.problems.length === 0) return;

    const visible = window.FolioUI.getFilteredProblems(tier);
    const pool = visible.length > 0 ? visible : tier.problems;
    const currentIdx = Math.max(
      0,
      pool.findIndex((p) => p.id === state.focusProblemId)
    );
    const nextIdx = (currentIdx + delta + pool.length) % pool.length;
    resetTimer();
    state.focusProblemId = pool[nextIdx].id;
    window.FolioUI.renderProblemList();
  }

  function selectTag(tag) {
    state.selectedTag = state.selectedTag === tag ? "" : tag;
    state.focusedIndex = -1;
    window.FolioUI.renderProblemList();
    window.FolioUI.showToast(state.selectedTag ? `Filtered by ${state.selectedTag}` : "Topic filter cleared");
  }

  async function handleSync(handleInput) {
    const handle = (handleInput || state.userInfo?.handle || "").trim();
    if (!handle || state.isSyncing) return;

    state.isSyncing = true;
    window.FolioUI.renderHandleArea();

    try {
      const result = await window.FolioAPI.syncHandle(handle);
      window.FolioState.applySyncResult(result);
      window.FolioUI.showToast(`Synced ${result.userInfo.handle} · ${result.solvedIds.length} solved on CF`);
    } catch (err) {
      window.FolioUI.showToast(err.message || "Could not sync handle.");
    } finally {
      state.isSyncing = false;
      window.FolioUI.renderHandleArea();
      window.FolioUI.renderProblemList();
    }
  }

  async function activateRating(rating) {
    window.FolioState.setActiveRating(rating);
    state.selectedTag = "";
    state.focusProblemId = null;
    resetTimer();

    document.querySelectorAll(".rating-tab").forEach((tab) => {
      const active = Number(tab.dataset.rating) === Number(rating);
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    window.FolioUI.positionRatingIndicator(true);
    window.FolioUI.renderProblemList();

    const tier = window.FolioRegistry.getTier(rating);
    const enriched = await window.FolioAPI.enrichTierProblems(tier);
    if (enriched && state.activeRating === Number(rating)) {
      window.FolioUI.renderProblemList();
    }
  }

  function pickRandomUnsolved() {
    const tier = window.FolioRegistry.getTier(state.activeRating);
    if (!tier || tier.problems.length === 0) {
      window.FolioUI.showToast("No problems in this tier yet.");
      return;
    }

    const unsolved = tier.problems.filter((p) => !window.FolioState.isSolved(p.id));
    if (unsolved.length === 0) {
      window.FolioUI.showToast(`All ${tier.problems.length} problems in ${tier.label} are solved.`);
      return;
    }

    if (state.filter === "solved" || state.search.trim() || state.selectedTag) {
      state.filter = "all";
      state.search = "";
      state.selectedTag = "";
      const searchEl = document.getElementById("search-input");
      if (searchEl) searchEl.value = "";
    }

    const pick = unsolved[Math.floor(Math.random() * unsolved.length)];

    if (state.focusMode) {
      resetTimer();
      state.focusProblemId = pick.id;
      window.FolioUI.renderProblemList();
      window.FolioUI.showToast(`Picked ${pick.id} · ${pick.name || "Ready to solve"}`);
      return;
    }

    const visible = window.FolioUI.getFilteredProblems(tier);
    state.focusedIndex = visible.findIndex((p) => p.id === pick.id);
    window.FolioUI.renderProblemList();
    window.FolioUI.spotlightProblem(pick.id);
    window.FolioUI.showToast(`Picked ${pick.id} · ${pick.name || "Ready to solve"}`);
  }

  function bindEvents() {
    // Theme toggle
    document.getElementById("theme-toggle")?.addEventListener("click", () => {
      const next = state.theme === "dark" ? "light" : "dark";
      window.FolioState.setTheme(next);
      window.FolioUI.renderThemeButton();
    });

    // Handle area (delegated)
    const handleArea = document.getElementById("handle-area");
    handleArea?.addEventListener("submit", (e) => {
      if (e.target.id === "handle-form") {
        e.preventDefault();
        const input = document.getElementById("handle-input");
        handleSync(input?.value);
      }
    });

    handleArea?.addEventListener("click", (e) => {
      if (e.target.closest("#resync-btn")) {
        handleSync();
      } else if (e.target.closest("#clear-handle-btn")) {
        window.FolioState.clearHandle();
        window.FolioUI.renderHandleArea();
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast("Codeforces handle disconnected");
      }
    });

    // Rating rail tabs
    document.getElementById("rating-rail")?.addEventListener("click", (e) => {
      const tab = e.target.closest(".rating-tab");
      if (!tab) return;
      activateRating(Number(tab.dataset.rating));
    });

    // Filter pills
    document.getElementById("filter-group")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-btn");
      if (!btn) return;
      state.filter = btn.dataset.filter;
      state.focusedIndex = -1;
      window.FolioUI.renderProblemList();
    });

    // Collapsible Topics drawer toggle
    document.getElementById("toggle-topics-btn")?.addEventListener("click", () => {
      state.topicsOpen = !state.topicsOpen;
      window.FolioUI.renderProblemList();
    });

    // Topics bar interactions
    document.getElementById("topics-bar")?.addEventListener("click", (e) => {
      const tagBtn = e.target.closest('[data-action="filter-tag"]');
      if (tagBtn) {
        selectTag(tagBtn.dataset.tag);
        return;
      }
      if (e.target.closest('[data-action="clear-tag"]')) {
        state.selectedTag = "";
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast("Topic filter cleared");
      }
    });

    // Spoiler-free tag veil toggle
    document.getElementById("toggle-tags-btn")?.addEventListener("click", () => {
      const veiled = window.FolioState.toggleTagsVeiled();
      window.FolioUI.renderProblemList();
      window.FolioUI.showToast(veiled ? "Tags veiled (hover to peek)" : "Tags visible");
    });

    // Pick random unsolved
    document.getElementById("pick-random-btn")?.addEventListener("click", pickRandomUnsolved);

    // Focus Mode toggle
    document.getElementById("toggle-focus-btn")?.addEventListener("click", () => {
      if (state.focusMode) exitFocusMode();
      else enterFocusMode();
    });

    // Search filter
    document.getElementById("search-input")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      state.focusedIndex = -1;
      window.FolioUI.renderProblemList();
    });

    // Zen Study Card interactions (delegated)
    const focusStage = document.getElementById("focus-stage");
    focusStage?.addEventListener("click", (e) => {
      const card = e.target.closest(".study-card");
      if (!card) return;
      const id = card.dataset.id;

      const tagBtn = e.target.closest('[data-action="filter-tag"]');
      if (tagBtn) {
        selectTag(tagBtn.dataset.tag);
        return;
      }

      const btn = e.target.closest("[data-focus-action]");
      if (!btn) return;
      const action = btn.dataset.focusAction;

      if (action === "prev") {
        stepFocusProblem(-1);
      } else if (action === "next") {
        stepFocusProblem(1);
      } else if (action === "shuffle") {
        pickRandomUnsolved();
      } else if (action === "toggle-check") {
        const res = window.FolioState.toggleManualSolved(id);
        if (!res.changed && res.reason === "cf-synced") {
          window.FolioUI.showToast("Verified as solved via your Codeforces handle");
          return;
        }
        window.FolioUI.renderProblemList();
      } else if (action === "toggle-bookmark") {
        const saved = window.FolioState.toggleBookmark(id);
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(saved ? `Saved ${id} for revision` : `Removed ${id} from saved`);
      } else if (action === "timer-toggle") {
        toggleTimer();
      } else if (action === "timer-reset") {
        resetTimer();
        window.FolioUI.renderProblemList();
      }
    });

    focusStage?.addEventListener("input", (e) => {
      const ta = e.target.closest(".note-textarea");
      if (!ta) return;
      window.FolioState.setNote(ta.dataset.noteFor, ta.value);
    });

    // Problem ledger interactions (delegated)
    const problemList = document.getElementById("problem-list");
    problemList?.addEventListener("click", (e) => {
      const item = e.target.closest(".problem-item");
      if (!item) return;
      const id = item.dataset.id;
      const actionBtn = e.target.closest("[data-action]");
      if (!actionBtn) return;

      const action = actionBtn.dataset.action;

      if (action === "filter-tag") {
        selectTag(actionBtn.dataset.tag);
      } else if (action === "open-focus") {
        enterFocusMode(id);
      } else if (action === "toggle-check") {
        const res = window.FolioState.toggleManualSolved(id);
        if (!res.changed && res.reason === "cf-synced") {
          window.FolioUI.showToast("Verified as solved via your Codeforces handle");
          return;
        }
        window.FolioUI.renderProblemList();
        if (res.solved) {
          const freshBtn = document.querySelector(`.problem-item[data-id="${CSS.escape(id)}"] .check-btn`);
          freshBtn?.classList.add("just-checked");
        }
      } else if (action === "toggle-bookmark") {
        const saved = window.FolioState.toggleBookmark(id);
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(saved ? `Saved ${id} for revision` : `Removed ${id} from saved`);
      } else if (action === "toggle-note") {
        if (state.openNotes.has(id)) {
          state.openNotes.delete(id);
          item.classList.remove("is-note-open");
        } else {
          state.openNotes.add(id);
          item.classList.add("is-note-open");
          const ta = item.querySelector(".note-textarea");
          if (ta) {
            ta.focus();
            ta.setSelectionRange(ta.value.length, ta.value.length);
          }
        }
      }
    });

    // Auto-save inline notes in ledger
    problemList?.addEventListener("input", (e) => {
      const ta = e.target.closest(".note-textarea");
      if (!ta) return;
      const id = ta.dataset.noteFor;
      window.FolioState.setNote(id, ta.value);
      const noteBtn = ta.closest(".problem-item")?.querySelector('[data-action="toggle-note"]');
      if (noteBtn) {
        noteBtn.classList.toggle("has-note", Boolean(ta.value.trim()));
      }
    });

    // Keep sliding rating pill aligned on window resize
    window.addEventListener("resize", () => {
      window.FolioUI.positionRatingIndicator(false);
    });

    // Keyboard-first navigation
    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      const isTyping = tag === "INPUT" || tag === "TEXTAREA";

      if (e.key === "Escape") {
        if (isTyping) {
          document.activeElement.blur();
          const item = e.target.closest?.(".problem-item");
          if (item && state.openNotes.has(item.dataset.id)) {
            state.openNotes.delete(item.dataset.id);
            item.classList.remove("is-note-open");
          }
        } else if (state.focusMode) {
          exitFocusMode();
        }
        return;
      }

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("search-input")?.focus();
        return;
      }

      if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        const next = state.theme === "dark" ? "light" : "dark";
        window.FolioState.setTheme(next);
        window.FolioUI.renderThemeButton();
        return;
      }

      if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        const veiled = window.FolioState.toggleTagsVeiled();
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(veiled ? "Tags veiled (hover to peek)" : "Tags visible");
        return;
      }

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        pickRandomUnsolved();
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        if (state.focusMode) exitFocusMode();
        else enterFocusMode();
        return;
      }

      if (state.focusMode) {
        if (e.key === "j" || e.key === "ArrowRight") {
          e.preventDefault();
          stepFocusProblem(1);
        } else if (e.key === "k" || e.key === "ArrowLeft") {
          e.preventDefault();
          stepFocusProblem(-1);
        }
        return;
      }

      const tier = window.FolioRegistry.getTier(state.activeRating);
      const visible = window.FolioUI.getFilteredProblems(tier);
      if (!visible.length) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        state.focusedIndex = Math.min(visible.length - 1, state.focusedIndex + 1);
        window.FolioUI.renderProblemList();
        document.querySelector(".problem-item.is-focused")?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        state.focusedIndex = Math.max(0, state.focusedIndex - 1);
        window.FolioUI.renderProblemList();
        document.querySelector(".problem-item.is-focused")?.scrollIntoView({ block: "nearest" });
      } else if (state.focusedIndex >= 0 && visible[state.focusedIndex]) {
        const current = visible[state.focusedIndex];
        if (e.key === "Enter") {
          e.preventDefault();
          window.open(current.url, "_blank", "noopener,noreferrer");
        } else if (e.key === " ") {
          e.preventDefault();
          const res = window.FolioState.toggleManualSolved(current.id);
          if (!res.changed && res.reason === "cf-synced") {
            window.FolioUI.showToast("Verified as solved via Codeforces");
          } else {
            window.FolioUI.renderProblemList();
          }
        } else if (e.key === "b" || e.key === "B") {
          e.preventDefault();
          window.FolioState.toggleBookmark(current.id);
          window.FolioUI.renderProblemList();
        } else if (e.key === "n" || e.key === "N") {
          e.preventDefault();
          if (state.openNotes.has(current.id)) state.openNotes.delete(current.id);
          else state.openNotes.add(current.id);
          window.FolioUI.renderProblemList();
          if (state.openNotes.has(current.id)) {
            document.querySelector(`.problem-item[data-id="${CSS.escape(current.id)}"] .note-textarea`)?.focus();
          }
        }
      }
    });
  }

  async function init() {
    document.documentElement.setAttribute("data-theme", state.theme);
    window.FolioUI.renderThemeButton();
    window.FolioUI.renderHandleArea();
    window.FolioUI.renderRatingRail();
    window.FolioUI.renderProblemList();
    bindEvents();

    // Enrich any bare problem IDs in the active tier
    const activeTier = window.FolioRegistry.getTier(state.activeRating);
    const enriched = await window.FolioAPI.enrichTierProblems(activeTier);
    if (enriched) {
      window.FolioUI.renderProblemList();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
