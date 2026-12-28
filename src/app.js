/**
 * Folio — Application Controller, View Transitions, Command Palette & Think Timer
 */
(function () {
  const { state } = window.FolioState;
  let timerInterval = null;
  let isRouletting = false;
  let lastHoverTickAt = 0;
  let tiltRaf = null;
  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function withViewTransition(updateFn) {
    if (typeof document.startViewTransition === "function" && !prefersReducedMotion()) {
      return document.startViewTransition(() => updateFn());
    }
    updateFn();
    return null;
  }

  function toggleThemeWithWash(originEvent, targetTheme) {
    const moods = window.FolioState.MOODS || [];
    let next = targetTheme;
    if (!next) {
      const idx = moods.findIndex((m) => m.id === state.theme);
      next = moods[(idx + 1) % moods.length]?.id || "light";
    }
    if (next === state.theme) return;

    const moodMeta = window.FolioState.getMoodMeta(next);
    const apply = () => {
      window.FolioState.setTheme(next);
      window.FolioUI.renderThemeButton();
    };

    if (typeof document.startViewTransition !== "function" || prefersReducedMotion()) {
      apply();
      window.FolioUI.showToast(`Desk Mood · ${moodMeta.label}`);
      return;
    }

    const targetEl =
      originEvent?.target?.closest?.(".mood-swatch") ||
      document.querySelector(`.mood-swatch[data-mood="${CSS.escape(next)}"]`) ||
      document.getElementById("mood-picker");
    const rect = targetEl ? targetEl.getBoundingClientRect() : null;
    const x =
      originEvent && typeof originEvent.clientX === "number" && originEvent.clientX > 0
        ? originEvent.clientX
        : rect
          ? rect.left + rect.width / 2
          : window.innerWidth - 40;
    const y =
      originEvent && typeof originEvent.clientY === "number" && originEvent.clientY > 0
        ? originEvent.clientY
        : rect
          ? rect.top + rect.height / 2
          : 40;

    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    document.documentElement.classList.add("is-theme-transition");
    const transition = document.startViewTransition(apply);

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`
            ]
          },
          {
            duration: 440,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)"
          }
        );
      })
      .catch(() => {});

    transition.finished.finally(() => {
      document.documentElement.classList.remove("is-theme-transition");
    });
    window.FolioUI.showToast(`Desk Mood · ${moodMeta.label}`);
  }

  function celebrateSolve(problemId, originEl) {
    const tier = window.FolioRegistry.getTier(state.activeRating);
    if (!tier || tier.problems.length === 0) return;

    let solved = 0;
    for (const p of tier.problems) {
      if (window.FolioState.isSolved(p.id)) solved++;
    }

    const total = tier.problems.length;
    const isMilestone = solved === 10 || solved === 25 || solved === 50 || solved === 75 || solved === total;
    window.FolioUI.pulseProgressRing(isMilestone);

    const freshBtn = problemId
      ? document.querySelector(`.problem-item[data-id="${CSS.escape(problemId)}"] .check-btn`)
      : null;
    if (freshBtn) freshBtn.classList.add("just-checked");

    window.FolioUI.flashSolvedRow(problemId);
    window.FolioUI.spawnInkFlecks(originEl || freshBtn);

    if (isMilestone) {
      window.FolioUI.pulseAmbientMilestone();
      window.FolioUI.sound.milestone();
      const msg =
        solved === total
          ? `Tier ${tier.label} mastered · All ${total} problems solved!`
          : `Milestone · ${solved} / ${total} solved in Rating ${tier.label}`;
      window.FolioUI.showToast(msg);
    } else {
      window.FolioUI.sound.ac();
    }
  }

  function syncFlowState() {
    document.documentElement.setAttribute("data-flow", state.timerRunning ? "running" : "idle");
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    state.timerRunning = false;
    syncFlowState();
  }

  function resetTimer() {
    stopTimer();
    state.timerSeconds = 0;
    state.timerProblemId = null;
    state.timerRating = null;
  }

  function toggleTimer() {
    if (state.timerRunning) {
      stopTimer();
    } else {
      if (!state.timerProblemId) {
        state.timerProblemId = state.focusProblemId;
        state.timerRating = state.activeRating;
      }
      state.timerRunning = true;
      syncFlowState();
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

    let targetId = problemId;
    if (!targetId) {
      if (state.focusProblemId && pool.some((p) => p.id === state.focusProblemId)) {
        targetId = state.focusProblemId;
      } else {
        const focused = visible[state.focusedIndex];
        const fallback = focused || pool.find((p) => !window.FolioState.isSolved(p.id)) || pool[0];
        targetId = fallback.id;
      }
    }

    if (state.timerProblemId && state.timerProblemId !== targetId) {
      resetTimer();
    }
    state.focusProblemId = targetId;
    state.timerProblemId = targetId;
    state.timerRating = state.activeRating;

    const sourceRow = document.querySelector(`.problem-item[data-id="${CSS.escape(targetId)}"] .problem-row`);
    if (sourceRow) sourceRow.style.viewTransitionName = "study-focus";

    window.FolioUI.sound.focusEnter();
    const transition = withViewTransition(() => {
      state.focusMode = true;
      window.FolioUI.renderProblemList();
    });

    if (sourceRow) {
      if (transition && transition.finished) {
        transition.finished.finally(() => {
          sourceRow.style.viewTransitionName = "";
        });
      } else {
        sourceRow.style.viewTransitionName = "";
      }
    }
  }

  function exitFocusMode() {
    if (!state.focusMode) return;
    window.FolioUI.sound.focusExit();
    withViewTransition(() => {
      state.focusMode = false;
      window.FolioUI.renderProblemList();
    });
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
    state.timerProblemId = state.focusProblemId;
    state.timerRating = state.activeRating;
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

    const prevSolvedCount = state.cfSolved.size;
    state.isSyncing = true;
    window.FolioUI.renderHandleArea();

    try {
      const result = await window.FolioAPI.syncHandle(handle);
      window.FolioState.applySyncResult(result);
      const gained = Math.max(0, result.solvedIds.length - prevSolvedCount);
      if (gained > 0 && prevSolvedCount > 0) {
        window.FolioUI.pulseAmbientMilestone();
        window.FolioUI.sound.milestone();
        window.FolioUI.showToast(`Synced ${result.userInfo.handle} · +${gained} new AC${gained > 1 ? "s" : "" }!`);
      } else {
        window.FolioUI.showToast(`Synced ${result.userInfo.handle} · ${result.solvedIds.length} solved on CF`);
      }
    } catch (err) {
      window.FolioUI.showToast(err.message || "Could not sync handle.");
    } finally {
      state.isSyncing = false;
      window.FolioUI.renderHandleArea();
      window.FolioUI.renderProblemList();
    }
  }

  async function activateRating(rating, { keepFocus = false } = {}) {
    const nextRating = Number(rating);
    const changed = state.activeRating !== nextRating;

    withViewTransition(() => {
      window.FolioState.setActiveRating(nextRating);
      state.selectedTag = "";
      if (!keepFocus) {
        state.focusProblemId = null;
      }

      document.querySelectorAll(".rating-tab").forEach((tab) => {
        const active = Number(tab.dataset.rating) === nextRating;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });

      window.FolioUI.positionRatingIndicator(changed);
      window.FolioUI.renderProblemList();
    });

    const tier = window.FolioRegistry.getTier(nextRating);
    const enriched = await window.FolioAPI.enrichTierProblems(tier);
    if (enriched && state.activeRating === nextRating) {
      window.FolioUI.renderProblemList();
    }
  }

  async function jumpToProblem(rating, problemId, openFocus = false) {
    if (Number(rating) !== state.activeRating) {
      await activateRating(rating, { keepFocus: openFocus });
    }

    const tier = window.FolioRegistry.getTier(state.activeRating);
    if (!tier) return;

    if (openFocus || state.focusMode) {
      enterFocusMode(problemId);
      return;
    }

    let visible = window.FolioUI.getFilteredProblems(tier);
    if (!visible.some((p) => p.id === problemId)) {
      state.filter = "all";
      state.search = "";
      state.selectedTag = "";
      const searchEl = document.getElementById("search-input");
      if (searchEl) searchEl.value = "";
      visible = window.FolioUI.getFilteredProblems(tier);
    }

    state.focusedIndex = visible.findIndex((p) => p.id === problemId);
    window.FolioUI.renderProblemList();
    window.FolioUI.spotlightProblem(problemId);
  }

  function pickRandomUnsolved() {
    if (isRouletting) return;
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

    const finalizePick = (playWinSound = false) => {
      if (playWinSound) window.FolioUI.sound.casinoJackpot();
      if (state.focusMode) {
        resetTimer();
        state.focusProblemId = pick.id;
        state.timerProblemId = pick.id;
        state.timerRating = state.activeRating;
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(`Picked ${pick.id} · ${pick.name || "Ready to solve"}`);
        return;
      }

      const visible = window.FolioUI.getFilteredProblems(tier);
      state.focusedIndex = visible.findIndex((p) => p.id === pick.id);
      window.FolioUI.renderProblemList();
      window.FolioUI.spotlightProblem(pick.id);
      window.FolioUI.showToast(`Picked ${pick.id} · ${pick.name || "Ready to solve"}`);
    };

    // Decelerating Mosaic Roulette when Mosaic is visible in ledger mode
    const canRoulette = !state.focusMode && state.mosaicOpen && unsolved.length >= 2 && !prefersReducedMotion();
    if (!canRoulette) {
      finalizePick(true);
      return;
    }

    isRouletting = true;
    const pickBtn = document.getElementById("pick-random-btn");
    if (pickBtn) {
      pickBtn.textContent = "Spinning…";
      pickBtn.disabled = true;
    }

    const delays = [42, 48, 56, 68, 84, 104, 130, 165, 210];
    const hops = [];
    for (let i = 0; i < delays.length - 1; i++) {
      hops.push(unsolved[Math.floor(Math.random() * unsolved.length)].id);
    }
    hops.push(pick.id);

    let prevCell = null;
    let step = 0;

    const runHop = () => {
      if (prevCell) prevCell.classList.remove("is-roulette");
      const id = hops[step];
      const cell = document.querySelector(`.mosaic-cell[data-mosaic-id="${CSS.escape(id)}"]`);
      const isLast = step === hops.length - 1;

      if (cell) {
        cell.classList.add(isLast ? "is-roulette-win" : "is-roulette");
        prevCell = cell;
      }

      if (isLast) {
        window.FolioUI.sound.casinoJackpot();
        setTimeout(() => {
          if (prevCell) prevCell.classList.remove("is-roulette-win");
          isRouletting = false;
          if (pickBtn) {
            pickBtn.textContent = "Pick One";
            pickBtn.disabled = false;
          }
          finalizePick(false);
        }, 280);
        return;
      }

      window.FolioUI.sound.casinoTick(step, delays.length - 1);
      const wait = delays[step];
      step += 1;
      setTimeout(runHop, wait);
    };

    runHop();
  }

  /* --- Cross-Tier Command Palette (⌘K) --- */
  function openCommandPalette() {
    window.FolioUI.sound.cmdkOpen();
    state.cmdkOpen = true;
    state.cmdkQuery = "";
    state.cmdkIndex = 0;
    window.FolioUI.renderCommandPalette();
    const input = document.getElementById("cmdk-input");
    if (input) {
      input.value = "";
      input.focus();
    }
  }

  function closeCommandPalette() {
    if (!state.cmdkOpen) return;
    state.cmdkOpen = false;
    window.FolioUI.renderCommandPalette();
  }

  function executeCommandItem(item, { openFocus = false } = {}) {
    if (!item) return;
    closeCommandPalette();

    if (item.type === "problem") {
      jumpToProblem(item.rating, item.problem.id, openFocus);
      return;
    }

    if (item.type === "tier") {
      window.FolioUI.sound.tierSlide(item.rating);
      activateRating(item.rating);
      return;
    }

    if (item.type === "action") {
      if (item.action === "pick-random") pickRandomUnsolved();
      else if (item.action === "toggle-focus") {
        if (state.focusMode) exitFocusMode();
        else enterFocusMode();
      } else if (item.action === "toggle-mosaic") {
        window.FolioUI.sound.tap();
        window.FolioState.toggleMosaic();
        window.FolioUI.renderProblemList();
      } else if (item.action === "toggle-tags") {
        const veiled = window.FolioState.toggleTagsVeiled();
        window.FolioUI.sound.tagVeil(veiled);
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(veiled ? "Tags veiled (hover to peek)" : "Tags visible");
      } else if (item.action === "toggle-theme") {
        window.FolioUI.sound.moodWash();
        toggleThemeWithWash();
      } else if (item.action === "set-theme" && item.theme) {
        window.FolioUI.sound.moodWash();
        toggleThemeWithWash(null, item.theme);
      }
    }
  }

  function bindEvents() {
    // Cursor-tracked "Desk Lamp" dot-grid spotlight (rAF-throttled)
    let cursorRaf = null;
    window.addEventListener(
      "pointermove",
      (e) => {
        if (prefersReducedMotion()) return;
        if (cursorRaf) return;
        const x = e.clientX;
        const y = e.clientY;
        cursorRaf = requestAnimationFrame(() => {
          document.documentElement.style.setProperty("--cursor-x", `${x}px`);
          document.documentElement.style.setProperty("--cursor-y", `${y}px`);
          document.documentElement.style.setProperty("--cursor-active", "1");
          cursorRaf = null;
        });
      },
      { passive: true }
    );

    document.documentElement.addEventListener("mouseleave", () => {
      document.documentElement.style.setProperty("--cursor-active", "0");
    });

    // Tactile sound toggle
    document.getElementById("sound-toggle")?.addEventListener("click", () => {
      const enabled = window.FolioState.toggleSound();
      window.FolioUI.renderSoundButton();
      if (enabled) window.FolioUI.sound.tap();
      window.FolioUI.showToast(enabled ? "Tactile sounds on" : "Tactile sounds muted");
    });

    // Desk Mood swatch picker with circular ink-wash transition
    document.getElementById("mood-picker")?.addEventListener("click", (e) => {
      const swatch = e.target.closest(".mood-swatch");
      if (!swatch) return;
      window.FolioUI.sound.moodWash();
      toggleThemeWithWash(e, swatch.dataset.mood);
    });

    // Command Palette trigger & modal events
    document.getElementById("cmdk-trigger")?.addEventListener("click", openCommandPalette);

    const cmdkBackdrop = document.getElementById("cmdk-backdrop");
    cmdkBackdrop?.addEventListener("click", (e) => {
      if (e.target === cmdkBackdrop) {
        closeCommandPalette();
        return;
      }
      const btn = e.target.closest(".cmdk-item");
      if (btn) {
        const items = window.FolioUI.getCommandItems(state.cmdkQuery);
        executeCommandItem(items[Number(btn.dataset.cmdkIdx)], { openFocus: e.shiftKey });
      }
    });

    document.getElementById("cmdk-input")?.addEventListener("input", (e) => {
      state.cmdkQuery = e.target.value;
      state.cmdkIndex = 0;
      window.FolioUI.renderCommandPalette();
    });

    document.getElementById("cmdk-input")?.addEventListener("keydown", (e) => {
      const items = window.FolioUI.getCommandItems(state.cmdkQuery);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (items.length > 0) {
          state.cmdkIndex = (state.cmdkIndex + 1) % items.length;
          window.FolioUI.renderCommandPalette();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (items.length > 0) {
          state.cmdkIndex = (state.cmdkIndex - 1 + items.length) % items.length;
          window.FolioUI.renderCommandPalette();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        executeCommandItem(items[state.cmdkIndex], { openFocus: e.shiftKey });
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCommandPalette();
      }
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
      const rating = Number(tab.dataset.rating);
      window.FolioUI.sound.tierSlide(rating);
      activateRating(rating);
    });

    // Filter pills
    document.getElementById("filter-group")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-btn");
      if (!btn) return;
      window.FolioUI.sound.tick();
      state.filter = btn.dataset.filter;
      state.focusedIndex = -1;
      window.FolioUI.renderProblemList();
    });

    // Collapsible Progress Mosaic toggle
    document.getElementById("toggle-mosaic-btn")?.addEventListener("click", () => {
      window.FolioUI.sound.tap();
      window.FolioState.toggleMosaic();
      window.FolioUI.renderProblemList();
    });

    // Interactive Progress Mosaic hover tooltip, glass sheen & click jump
    const mosaicBar = document.getElementById("mosaic-bar");
    let mosaicSheenRaf = null;
    mosaicBar?.addEventListener(
      "pointermove",
      (e) => {
        if (prefersReducedMotion() || mosaicSheenRaf) return;
        const cx = e.clientX;
        const cy = e.clientY;
        mosaicSheenRaf = requestAnimationFrame(() => {
          const rect = mosaicBar.getBoundingClientRect();
          mosaicBar.style.setProperty("--mmx", `${(cx - rect.left).toFixed(1)}px`);
          mosaicBar.style.setProperty("--mmy", `${(cy - rect.top).toFixed(1)}px`);
          mosaicSheenRaf = null;
        });
      },
      { passive: true }
    );
    let wavedCells = [];
    function clearMosaicWave() {
      for (const el of wavedCells) {
        el.style.removeProperty("--wave");
        el.classList.remove("is-wave");
      }
      wavedCells = [];
    }

    function applyMosaicWave(hoveredCell) {
      clearMosaicWave();
      if (!hoveredCell || prefersReducedMotion()) return;
      const grid = hoveredCell.closest(".mosaic-grid");
      if (!grid) return;
      const idx = Number(hoveredCell.dataset.mosaicIdx);
      if (Number.isNaN(idx)) return;
      const cols = window.innerWidth <= 720 ? 10 : 20;
      const r0 = Math.floor(idx / cols);
      const c0 = idx % cols;
      const allCells = grid.children;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (dr === 0 && dc === 0) continue;
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || c < 0 || c >= cols) continue;
          const targetIdx = r * cols + c;
          const target = allCells[targetIdx];
          if (!target) continue;
          const dist = Math.hypot(dr, dc);
          if (dist <= 2.25) {
            const strength = Math.max(0, 1 - dist / 2.4);
            target.style.setProperty("--wave", strength.toFixed(3));
            target.classList.add("is-wave");
            wavedCells.push(target);
          }
        }
      }
    }

    mosaicBar?.addEventListener("mouseover", (e) => {
      const cell = e.target.closest(".mosaic-cell");
      if (cell) {
        applyMosaicWave(cell);
        window.FolioUI.showMosaicTooltip(cell);
        const now = performance.now();
        if (now - lastHoverTickAt > 55) {
          lastHoverTickAt = now;
          window.FolioUI.sound.mosaicHover(Number(cell.dataset.mosaicNum) || 0);
        }
      }
    });
    mosaicBar?.addEventListener("focusin", (e) => {
      const cell = e.target.closest(".mosaic-cell");
      if (cell) {
        applyMosaicWave(cell);
        window.FolioUI.showMosaicTooltip(cell);
      }
    });
    mosaicBar?.addEventListener("mouseleave", () => {
      clearMosaicWave();
      window.FolioUI.hideMosaicTooltip();
    });
    mosaicBar?.addEventListener("focusout", () => {
      window.FolioUI.hideMosaicTooltip();
    });
    mosaicBar?.addEventListener("click", (e) => {
      const cell = e.target.closest(".mosaic-cell");
      if (!cell) return;
      window.FolioUI.hideMosaicTooltip();
      jumpToProblem(state.activeRating, cell.dataset.mosaicId, e.shiftKey);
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
      window.FolioUI.sound.tagVeil(veiled);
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

    // Persistent Floating Think Timer Pill interactions
    document.getElementById("floating-timer")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-timer-action]");
      if (!btn) return;
      const action = btn.dataset.timerAction;
      if (action === "return-focus" && state.timerProblemId) {
        jumpToProblem(state.timerRating || state.activeRating, state.timerProblemId, true);
      } else if (action === "toggle") {
        toggleTimer();
      } else if (action === "dismiss") {
        resetTimer();
        window.FolioUI.renderFloatingTimer();
      }
    });

    // Search filter
    document.getElementById("search-input")?.addEventListener("input", (e) => {
      state.search = e.target.value;
      state.focusedIndex = -1;
      window.FolioUI.renderProblemList();
    });

    // Zen Study Card interactions + Desk-Lamp Sheen & Subtle 3D Tilt
    const focusStage = document.getElementById("focus-stage");
    focusStage?.addEventListener("pointermove", (e) => {
      if (prefersReducedMotion()) return;
      const card = e.target.closest(".study-card");
      if (!card) return;
      if (tiltRaf) cancelAnimationFrame(tiltRaf);
      tiltRaf = requestAnimationFrame(() => {
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
        card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
        const rx = (0.5 - py) * 4.4;
        const ry = (px - 0.5) * 4.4;
        card.style.transform = `perspective(950px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      });
    });

    focusStage?.addEventListener("pointerleave", () => {
      const card = focusStage.querySelector(".study-card");
      if (card) card.style.transform = "";
    });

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
        window.FolioUI.sound.tick();
        stepFocusProblem(-1);
      } else if (action === "next") {
        window.FolioUI.sound.tick();
        stepFocusProblem(1);
      } else if (action === "shuffle") {
        pickRandomUnsolved();
      } else if (action === "toggle-check") {
        const res = window.FolioState.toggleManualSolved(id);
        if (!res.changed && res.reason === "cf-synced") {
          window.FolioUI.showToast("Verified as solved via your Codeforces handle");
          return;
        }
        if (res.solved) window.FolioUI.markJustStamped(id);
        window.FolioUI.renderProblemList();
        if (res.solved) {
          const freshStudyBtn = document.querySelector('.study-card [data-focus-action="toggle-check"]');
          celebrateSolve(id, freshStudyBtn);
        } else {
          window.FolioUI.sound.uncheck();
        }
      } else if (action === "toggle-bookmark") {
        const saved = window.FolioState.toggleBookmark(id);
        window.FolioUI.sound.bookmark(saved);
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(saved ? `Saved ${id} for revision` : `Removed ${id} from saved`);
      } else if (action === "timer-toggle") {
        const willRun = !state.timerRunning;
        if (willRun) window.FolioUI.sound.timerStart();
        else window.FolioUI.sound.timerPause();
        toggleTimer();
      } else if (action === "timer-reset") {
        window.FolioUI.sound.timerReset();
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
        if (res.solved) celebrateSolve(id);
        else window.FolioUI.sound.uncheck();
      } else if (action === "toggle-bookmark") {
        const saved = window.FolioState.toggleBookmark(id);
        window.FolioUI.sound.bookmark(saved);
        window.FolioUI.renderProblemList();
        window.FolioUI.showToast(saved ? `Saved ${id} for revision` : `Removed ${id} from saved`);
      } else if (action === "toggle-note") {
        if (state.openNotes.has(id)) {
          state.openNotes.delete(id);
          item.classList.remove("is-note-open");
          window.FolioUI.sound.noteToggle(false);
        } else {
          state.openNotes.add(id);
          item.classList.add("is-note-open");
          window.FolioUI.sound.noteToggle(true);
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
      window.FolioUI.hideMosaicTooltip();
    });

    // Keyboard-first navigation
    document.addEventListener("keydown", (e) => {
      // Global ⌘K / Ctrl+K for Command Palette
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (state.cmdkOpen) closeCommandPalette();
        else openCommandPalette();
        return;
      }

      if (state.cmdkOpen) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeCommandPalette();
        }
        return;
      }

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
        window.FolioUI.sound.moodWash();
        toggleThemeWithWash();
        return;
      }

      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        window.FolioUI.sound.tap();
        window.FolioState.toggleMosaic();
        window.FolioUI.renderProblemList();
        return;
      }

      if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        const veiled = window.FolioState.toggleTagsVeiled();
        window.FolioUI.sound.tagVeil(veiled);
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
          window.FolioUI.sound.tick();
          stepFocusProblem(1);
        } else if (e.key === "k" || e.key === "ArrowLeft") {
          e.preventDefault();
          window.FolioUI.sound.tick();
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
            if (res.solved) celebrateSolve(current.id);
            else window.FolioUI.sound.uncheck();
          }
        } else if (e.key === "b" || e.key === "B") {
          e.preventDefault();
          const saved = window.FolioState.toggleBookmark(current.id);
          window.FolioUI.sound.bookmark(saved);
          window.FolioUI.renderProblemList();
        } else if (e.key === "n" || e.key === "N") {
          e.preventDefault();
          const opening = !state.openNotes.has(current.id);
          if (opening) state.openNotes.add(current.id);
          else state.openNotes.delete(current.id);
          window.FolioUI.sound.noteToggle(opening);
          window.FolioUI.renderProblemList();
          if (state.openNotes.has(current.id)) {
            document.querySelector(`.problem-item[data-id="${CSS.escape(current.id)}"] .note-textarea`)?.focus();
          }
        }
      }
    });
  }

  async function init() {
    window.FolioState.applyThemeAttrs(state.theme);
    window.FolioState.applyTierAttr(state.activeRating);
    window.FolioUI.renderThemeButton();
    window.FolioUI.renderSoundButton();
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
