/**
 * Folio — DOM Renderer & Tactile Micro-Interactions
 * Uses DocumentFragment batching and pure CSS transitions for 60fps performance
 * even on low-end hardware.
 */
(function () {
  const RING_CIRCUMFERENCE = 2 * Math.PI * 14; // r = 14 -> ~87.96

  const ICONS = {
    check: `<svg class="check-svg" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 6.3 4.8 8.9 9.8 3.3"/></svg>`,
    attempted: `<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><circle cx="5" cy="5" r="2.6"/></svg>`,
    arrow: `<svg class="ext-arrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 10.5 11 5M6.5 5H11v4.5"/></svg>`,
    bookmark: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5h8a.5.5 0 0 1 .5.5v10.5L8 10.6l-4.5 2.9V3a.5.5 0 0 1 .5-.5Z"/></svg>`,
    bookmarkFilled: `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.5h8a.5.5 0 0 1 .5.5v10.5L8 10.6l-4.5 2.9V3a.5.5 0 0 1 .5-.5Z"/></svg>`,
    note: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"/><path d="M5.5 6h5M5.5 8.5h5M5.5 11h3"/></svg>`,
    focus: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 2.5H3a.5.5 0 0 0-.5.5v2.5M10.5 2.5H13a.5.5 0 0 1 .5.5v2.5M5.5 13.5H3a.5.5 0 0 1-.5-.5v-2.5M10.5 13.5H13a.5.5 0 0 0 .5-.5v-2.5"/></svg>`,
    refresh: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7M13.5 2.5v2.8h-2.8"/></svg>`,
    close: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>`,
    sun: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/></svg>`,
    moon: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 9.9A5.5 5.5 0 0 1 6.1 2.8a5.5 5.5 0 1 0 7.1 7.1Z"/></svg>`
  };

  let toastTimer = null;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatRelativeTime(ts) {
    if (!ts) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return "Synced just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Synced ${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `Synced ${diffHr}h ago`;
    return `Synced ${Math.floor(diffHr / 24)}d ago`;
  }

  function formatTimer(totalSec) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function showToast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove("is-visible");
    }, 2400);
  }

  function getTierStats(tier) {
    const total = tier ? tier.problems.length : 0;
    let solved = 0;
    let attempted = 0;

    if (tier) {
      for (const p of tier.problems) {
        const st = window.FolioState.getProblemStatus(p.id);
        if (st === "cf-solved" || st === "manual-solved") solved++;
        else if (st === "attempted") attempted++;
      }
    }

    return { total, solved, attempted, pct: total > 0 ? (solved / total) * 100 : 0 };
  }

  function renderThemeButton() {
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    const isDark = window.FolioState.state.theme === "dark";
    btn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    btn.title = isDark ? "Switch to Washi Light (D)" : "Switch to Sumi Dark (D)";
    btn.setAttribute("aria-label", btn.title);
  }

  function renderHandleArea() {
    const container = document.getElementById("handle-area");
    const syncMeta = document.getElementById("sync-meta");
    if (!container) return;

    const { userInfo, isSyncing, lastSyncedAt } = window.FolioState.state;

    if (userInfo) {
      const ratingLabel = userInfo.rating ? `${userInfo.rating}` : "unrated";
      container.innerHTML = `
        <div class="handle-badge">
          <span class="handle-dot" aria-hidden="true"></span>
          <a class="handle-name" href="https://codeforces.com/profile/${encodeURIComponent(userInfo.handle)}" target="_blank" rel="noopener noreferrer">${escapeHtml(userInfo.handle)}</a>
          <span class="handle-rating mono">${escapeHtml(ratingLabel)}</span>
          <button type="button" class="icon-btn icon-btn--ghost ${isSyncing ? "is-spinning" : ""}" id="resync-btn" title="Refresh Codeforces submissions" aria-label="Refresh Codeforces submissions">
            ${ICONS.refresh}
          </button>
          <button type="button" class="icon-btn icon-btn--ghost" id="clear-handle-btn" title="Disconnect handle" aria-label="Disconnect handle">
            ${ICONS.close}
          </button>
        </div>
      `;
      if (syncMeta) {
        syncMeta.textContent = isSyncing ? "Syncing with Codeforces..." : formatRelativeTime(lastSyncedAt);
      }
    } else {
      container.innerHTML = `
        <form class="handle-form" id="handle-form" autocomplete="off">
          <input
            type="text"
            class="handle-input"
            id="handle-input"
            placeholder="CF handle..."
            aria-label="Codeforces handle"
            ${isSyncing ? "disabled" : ""}
          />
          <button type="submit" class="handle-submit" ${isSyncing ? "disabled" : ""}>
            ${isSyncing ? "Syncing..." : "Sync"}
          </button>
        </form>
      `;
      if (syncMeta) {
        syncMeta.textContent = "Connect handle to auto-track solved problems";
      }
    }
  }

  function renderRatingRail() {
    const rail = document.getElementById("rating-rail");
    if (!rail) return;

    const { tiers } = window.FolioRegistry;
    const { activeRating } = window.FolioState.state;

    const frag = document.createDocumentFragment();
    const indicator = document.createElement("div");
    indicator.className = "rating-indicator";
    indicator.id = "rating-indicator";
    frag.appendChild(indicator);

    for (const tier of tiers) {
      const stats = getTierStats(tier);
      const isMastered = stats.total > 0 && stats.solved === stats.total;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `rating-tab mono${tier.rating === activeRating ? " is-active" : ""}${stats.total === 0 ? " is-empty" : ""}`;
      btn.dataset.rating = String(tier.rating);
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(tier.rating === activeRating));

      const countText = stats.total > 0 ? String(stats.total) : "soon";
      const masteryDot = isMastered ? `<span class="rating-tab-mastery" title="Tier completed"></span>` : "";
      const progressBar =
        stats.total > 0
          ? `<span class="rating-tab-progress" aria-hidden="true"><span class="rating-tab-progress-fill" style="width:${stats.pct.toFixed(1)}%"></span></span>`
          : "";

      btn.innerHTML = `${masteryDot}<span>${escapeHtml(tier.label)}</span><span class="rating-tab-count">${countText}</span>${progressBar}`;
      frag.appendChild(btn);
    }

    rail.innerHTML = "";
    rail.appendChild(frag);
    positionRatingIndicator(false);
  }

  function updateRatingProgressBars() {
    const rail = document.getElementById("rating-rail");
    if (!rail) return;

    for (const tier of window.FolioRegistry.tiers) {
      const tab = rail.querySelector(`.rating-tab[data-rating="${tier.rating}"]`);
      if (!tab) continue;

      const stats = getTierStats(tier);
      const fill = tab.querySelector(".rating-tab-progress-fill");
      if (fill) {
        fill.style.width = `${stats.pct.toFixed(1)}%`;
      }

      const isMastered = stats.total > 0 && stats.solved === stats.total;
      const existingDot = tab.querySelector(".rating-tab-mastery");
      if (isMastered && !existingDot) {
        const dot = document.createElement("span");
        dot.className = "rating-tab-mastery";
        dot.title = "Tier completed";
        tab.prepend(dot);
      } else if (!isMastered && existingDot) {
        existingDot.remove();
      }
    }

    positionRatingIndicator(false);
  }

  function positionRatingIndicator(animate = true) {
    const rail = document.getElementById("rating-rail");
    const indicator = document.getElementById("rating-indicator");
    if (!rail || !indicator) return;

    const activeTab = rail.querySelector(".rating-tab.is-active");
    if (!activeTab) return;

    if (!animate) {
      indicator.style.transition = "none";
    }
    indicator.style.width = `${activeTab.offsetWidth}px`;
    indicator.style.transform = `translateX(${activeTab.offsetLeft}px)`;

    if (!animate) {
      void indicator.offsetWidth;
      indicator.style.transition = "";
    }
  }

  function getFilteredProblems(tier) {
    if (!tier) return [];
    const { filter, selectedTag, search, bookmarks } = window.FolioState.state;
    const { isSolved } = window.FolioState;
    const query = search.trim().toLowerCase();

    return tier.problems.filter((p) => {
      if (filter === "solved" && !isSolved(p.id)) return false;
      if (filter === "unsolved" && isSolved(p.id)) return false;
      if (filter === "saved" && !bookmarks.has(p.id)) return false;

      if (selectedTag && !(p.tags || []).includes(selectedTag)) {
        return false;
      }

      if (query) {
        const hay = `${p.id} ${p.name} ${(p.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }

  function renderProgress(tier) {
    const stats = getTierStats(tier);
    const ratio = stats.total > 0 ? stats.solved / stats.total : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);

    const ringFill = document.getElementById("progress-ring-fill");
    const ribbonFill = document.getElementById("progress-ribbon-fill");
    const fractionEl = document.getElementById("progress-fraction");
    const subEl = document.getElementById("progress-sub");

    if (ringFill) {
      ringFill.style.strokeDasharray = String(RING_CIRCUMFERENCE);
      ringFill.style.strokeDashoffset = String(offset);
    }
    if (ribbonFill) {
      ribbonFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
    if (fractionEl) {
      fractionEl.textContent = stats.total > 0 ? `${stats.solved} / ${stats.total} solved` : `Rating ${tier?.label || ""}`;
    }
    if (subEl) {
      if (stats.total === 0) {
        subEl.textContent = tier?.subtitle || "Ready for curated problems";
      } else if (stats.attempted > 0) {
        subEl.textContent = `${stats.attempted} attempted · ${tier.subtitle}`;
      } else {
        subEl.textContent = tier.subtitle || `${Math.round(ratio * 100)}% complete`;
      }
    }
  }

  function renderTopicsBar(tier) {
    const bar = document.getElementById("topics-bar");
    if (!bar) return;

    const { topicsOpen, selectedTag } = window.FolioState.state;

    if (!tier || tier.problems.length === 0 || (!topicsOpen && !selectedTag)) {
      bar.hidden = true;
      return;
    }

    bar.hidden = false;

    // Collapsed mode but an active tag filter is applied: show sleek 1-line pill
    if (!topicsOpen && selectedTag) {
      bar.innerHTML = `
        <div class="active-topic-strip">
          <div>
            <span>Filtered by topic:</span>
            <span class="active-topic-pill">${escapeHtml(selectedTag)}</span>
          </div>
          <button type="button" class="topics-clear-btn" data-action="clear-tag">Clear filter</button>
        </div>
      `;
      return;
    }

    // Expanded Topic Strip: count tags in this tier sorted by frequency
    const counts = new Map();
    for (const p of tier.problems) {
      for (const tag of p.tags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }

    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    if (sorted.length === 0) {
      bar.innerHTML = `<div class="active-topic-strip"><span>No topic tags available for this tier yet.</span></div>`;
      return;
    }

    const chipsHtml = sorted
      .map(
        ([tag, count]) => `
        <button
          type="button"
          class="topic-chip${selectedTag === tag ? " is-selected" : ""}"
          data-action="filter-tag"
          data-tag="${escapeHtml(tag)}"
        >
          <span>${escapeHtml(tag)}</span>
          <span class="topic-chip-count">${count}</span>
        </button>
      `
      )
      .join("");

    bar.innerHTML = `
      <div class="topics-bar-head">
        <span class="section-label">Topics in Rating ${escapeHtml(tier.label)}</span>
        ${selectedTag ? `<button type="button" class="topics-clear-btn" data-action="clear-tag">Show all topics</button>` : ""}
      </div>
      <div class="topics-list">${chipsHtml}</div>
    `;
  }

  function renderToolbarState() {
    const { filter, tagsVeiled, topicsOpen, selectedTag, focusMode } = window.FolioState.state;

    document.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.filter === filter);
    });

    const topicsBtn = document.getElementById("toggle-topics-btn");
    if (topicsBtn) {
      topicsBtn.classList.toggle("is-active", topicsOpen || Boolean(selectedTag));
      topicsBtn.textContent = selectedTag ? `Topic: ${selectedTag}` : "Topics";
    }

    const tagBtn = document.getElementById("toggle-tags-btn");
    if (tagBtn) {
      tagBtn.classList.toggle("is-active", !tagsVeiled);
      tagBtn.textContent = tagsVeiled ? "Tags: Hidden" : "Tags: Visible";
    }

    const focusBtn = document.getElementById("toggle-focus-btn");
    if (focusBtn) {
      focusBtn.classList.toggle("is-active", focusMode);
      focusBtn.textContent = focusMode ? "Exit Focus" : "Focus";
    }

    const ledger = document.getElementById("ledger");
    if (ledger) {
      ledger.classList.toggle("tags-veiled", tagsVeiled);
    }
  }

  function renderFocusCard(tier) {
    const stage = document.getElementById("focus-stage");
    const ledger = document.getElementById("ledger");
    if (!stage || !ledger) return;

    const { focusMode, focusProblemId, tagsVeiled, bookmarks, notes, timerSeconds, timerRunning, selectedTag } =
      window.FolioState.state;

    if (!focusMode || !tier || tier.problems.length === 0) {
      stage.hidden = true;
      ledger.hidden = false;
      return;
    }

    const visible = getFilteredProblems(tier);
    const pool = visible.length > 0 ? visible : tier.problems;
    let problem = pool.find((p) => p.id === focusProblemId);
    if (!problem) {
      problem = pool.find((p) => !window.FolioState.isSolved(p.id)) || pool[0];
      window.FolioState.state.focusProblemId = problem.id;
    }

    const originalIndex = tier.problems.indexOf(problem) + 1;
    const status = window.FolioState.getProblemStatus(problem.id);
    const solved = status === "cf-solved" || status === "manual-solved";
    const attempted = status === "attempted";
    const isBookmarked = bookmarks.has(problem.id);
    const noteText = notes[problem.id] || "";

    const statusLabel =
      status === "cf-solved"
        ? "Solved on Codeforces"
        : status === "manual-solved"
          ? "Marked solved"
          : status === "attempted"
            ? "Attempted on Codeforces"
            : "Unsolved";

    const statusClass = solved ? "is-solved" : attempted ? "is-attempted" : "";

    const tagsHtml = (problem.tags || []).length
      ? problem.tags
          .map(
            (t) =>
              `<button type="button" class="tag-chip${selectedTag === t ? " is-selected" : ""}" data-action="filter-tag" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`
          )
          .join("")
      : `<span class="progress-sub">No tags listed</span>`;

    ledger.hidden = true;
    stage.hidden = false;

    stage.innerHTML = `
      <article class="study-card${tagsVeiled ? " tags-veiled" : ""}" data-id="${escapeHtml(problem.id)}">
        <div class="study-card-top">
          <div class="study-meta mono">
            <span>#${String(originalIndex).padStart(2, "0")}</span>
            <span>·</span>
            <span>${escapeHtml(problem.id)}</span>
            <span>·</span>
            <span>Rating ${escapeHtml(tier.label)}</span>
          </div>
          <div class="study-nav">
            <button type="button" class="pill-btn" data-focus-action="prev" title="Previous problem">Prev</button>
            <button type="button" class="pill-btn" data-focus-action="next" title="Next problem">Next</button>
            <button type="button" class="pill-btn" data-focus-action="shuffle" title="Random unsolved (R)">Shuffle</button>
          </div>
        </div>

        <div class="study-body">
          <span class="study-status-pill ${statusClass}">${statusLabel}</span>
          <h2 class="study-title">${escapeHtml(problem.name || `Problem ${problem.id}`)}</h2>

          <div class="study-primary-row">
            <a
              class="study-open-btn"
              href="${escapeHtml(problem.url)}"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>Open on Codeforces</span>
              ${ICONS.arrow}
            </a>

            <button type="button" class="pill-btn${solved ? " is-active" : ""}" data-focus-action="toggle-check">
              ${solved ? "Solved" : "Mark Solved"}
            </button>

            <button type="button" class="pill-btn${isBookmarked ? " is-active" : ""}" data-focus-action="toggle-bookmark">
              ${isBookmarked ? "Saved" : "Save"}
            </button>
          </div>

          <div class="study-timer-row">
            <div class="study-timer-left">
              <span class="study-timer-label">Think Timer</span>
              <span class="study-timer-value mono" id="study-timer-display">${formatTimer(timerSeconds)}</span>
            </div>
            <div class="study-timer-controls">
              <button type="button" class="pill-btn${timerRunning ? " is-active" : ""}" data-focus-action="timer-toggle">
                ${timerRunning ? "Pause" : timerSeconds > 0 ? "Resume" : "Start"}
              </button>
              <button type="button" class="pill-btn" data-focus-action="timer-reset">Reset</button>
            </div>
          </div>

          <div class="study-tags-row">
            <span class="section-label">${tagsVeiled ? "Tags (hover to peek)" : "Tags"}</span>
            <div class="study-tags-list">${tagsHtml}</div>
          </div>

          <div class="study-note-section">
            <label class="study-note-label" for="study-note-input">Margin Notes</label>
            <textarea
              id="study-note-input"
              class="note-textarea"
              data-note-for="${escapeHtml(problem.id)}"
              placeholder="Write down the invariant, edge case, or proof sketch..."
            >${escapeHtml(noteText)}</textarea>
          </div>
        </div>
      </article>
    `;
  }

  function updateTimerDisplay() {
    const el = document.getElementById("study-timer-display");
    if (el) {
      el.textContent = formatTimer(window.FolioState.state.timerSeconds);
    }
  }

  function renderProblemList() {
    const listEl = document.getElementById("problem-list");
    const emptyEl = document.getElementById("empty-state");
    const headEl = document.getElementById("ledger-head");
    if (!listEl || !emptyEl) return;

    const tier = window.FolioRegistry.getTier(window.FolioState.state.activeRating);
    renderProgress(tier);
    updateRatingProgressBars();
    renderToolbarState();
    renderTopicsBar(tier);
    renderFocusCard(tier);

    if (window.FolioState.state.focusMode && tier && tier.problems.length > 0) {
      return;
    }

    if (!tier || tier.problems.length === 0) {
      listEl.innerHTML = "";
      if (headEl) headEl.style.display = "none";
      emptyEl.hidden = false;
      emptyEl.innerHTML = `
        <h2 class="empty-title">Rating ${escapeHtml(tier?.label || "")} is ready</h2>
        <p class="empty-desc">
          Drop your curated problem IDs or Codeforces links into this tier's data file and they'll appear here with automatic titles, tags, and live solve tracking.
        </p>
        <span class="empty-code mono">src/data/ratings/${escapeHtml(tier?.label || "900")}.js</span>
      `;
      return;
    }

    const visible = getFilteredProblems(tier);
    if (headEl) headEl.style.display = "";

    if (visible.length === 0) {
      listEl.innerHTML = "";
      emptyEl.hidden = false;
      emptyEl.innerHTML = `
        <h2 class="empty-title">Nothing matches this filter</h2>
        <p class="empty-desc">Try switching back to All or clearing your topic or search filter.</p>
      `;
      return;
    }

    emptyEl.hidden = true;

    const { bookmarks, notes, openNotes, focusedIndex, selectedTag } = window.FolioState.state;
    const frag = document.createDocumentFragment();

    visible.forEach((problem, idx) => {
      const originalIndex = tier.problems.indexOf(problem) + 1;
      const status = window.FolioState.getProblemStatus(problem.id);
      const solved = status === "cf-solved" || status === "manual-solved";
      const attempted = status === "attempted";
      const isBookmarked = bookmarks.has(problem.id);
      const noteText = notes[problem.id] || "";
      const isNoteOpen = openNotes.has(problem.id);

      const li = document.createElement("li");
      li.className = `problem-item${solved ? " is-solved" : ""}${idx === focusedIndex ? " is-focused" : ""}${isNoteOpen ? " is-note-open" : ""}`;
      li.dataset.id = problem.id;
      li.dataset.idx = String(idx);

      const checkTitle =
        status === "cf-solved"
          ? "Solved on Codeforces"
          : status === "manual-solved"
            ? "Marked solved manually (click to uncheck)"
            : status === "attempted"
              ? "Attempted on Codeforces (click to mark solved)"
              : "Mark as solved";

      const checkIcon = solved ? ICONS.check : attempted ? ICONS.attempted : "";
      const displayTitle = problem.name || `Problem ${problem.id}`;
      const tagsHtml = (problem.tags || [])
        .slice(0, 3)
        .map(
          (t) =>
            `<button type="button" class="tag-chip${selectedTag === t ? " is-selected" : ""}" data-action="filter-tag" data-tag="${escapeHtml(t)}" title="Filter by ${escapeHtml(t)}">${escapeHtml(t)}</button>`
        )
        .join("");

      li.innerHTML = `
        <div class="problem-row">
          <div class="status-cell">
            <button
              type="button"
              class="check-btn${solved ? " is-solved" : ""}${attempted ? " is-attempted" : ""}"
              data-action="toggle-check"
              title="${escapeHtml(checkTitle)}"
              aria-label="${escapeHtml(checkTitle)}"
            >${checkIcon}</button>
          </div>

          <div class="problem-id-cell mono">
            <span class="problem-num">${String(originalIndex).padStart(2, "0")}</span>
            <span class="problem-code">${escapeHtml(problem.id)}</span>
          </div>

          <a
            class="problem-title-link"
            href="${escapeHtml(problem.url)}"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="problem-title-text">${escapeHtml(displayTitle)}</span>
            ${ICONS.arrow}
          </a>

          <div class="problem-tags" aria-label="Problem tags">${tagsHtml}</div>

          <div class="row-actions">
            <button
              type="button"
              class="row-icon-btn"
              data-action="open-focus"
              title="Open in Zen Study Card (F)"
              aria-label="Open in Focus Mode"
            >${ICONS.focus}</button>
            <button
              type="button"
              class="row-icon-btn${isBookmarked ? " is-bookmarked" : ""}"
              data-action="toggle-bookmark"
              title="${isBookmarked ? "Remove bookmark" : "Bookmark for revision (B)"}"
              aria-label="Bookmark problem"
            >${isBookmarked ? ICONS.bookmarkFilled : ICONS.bookmark}</button>
            <button
              type="button"
              class="row-icon-btn${noteText ? " has-note" : ""}"
              data-action="toggle-note"
              title="Personal note (N)"
              aria-label="Toggle personal note"
            >${ICONS.note}</button>
          </div>
        </div>

        <div class="note-drawer">
          <textarea
            class="note-textarea"
            data-note-for="${escapeHtml(problem.id)}"
            placeholder="Jot down the key observation, edge case, or proof idea..."
          >${escapeHtml(noteText)}</textarea>
          <div class="note-hint">
            <span>Saved automatically in your browser</span>
            <span class="mono">Esc to close</span>
          </div>
        </div>
      `;

      frag.appendChild(li);
    });

    listEl.innerHTML = "";
    listEl.appendChild(frag);
  }

  function spotlightProblem(problemId) {
    const item = document.querySelector(`.problem-item[data-id="${CSS.escape(problemId)}"]`);
    if (!item) return;

    item.scrollIntoView({ behavior: "smooth", block: "center" });
    item.classList.remove("is-spotlight");
    void item.offsetWidth;
    item.classList.add("is-spotlight");
  }

  window.FolioUI = {
    renderThemeButton,
    renderHandleArea,
    renderRatingRail,
    updateRatingProgressBars,
    positionRatingIndicator,
    renderProblemList,
    updateTimerDisplay,
    getFilteredProblems,
    spotlightProblem,
    showToast
  };
})();
