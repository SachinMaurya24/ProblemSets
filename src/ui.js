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
    moon: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 9.9A5.5 5.5 0 0 1 6.1 2.8a5.5 5.5 0 1 0 7.1 7.1Z"/></svg>`,
    play: `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M4.5 3.2 12.8 8l-8.3 4.8V3.2Z"/></svg>`,
    pause: `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><rect x="4" y="3" width="2.8" height="10" rx="1"/><rect x="9.2" y="3" width="2.8" height="10" rx="1"/></svg>`,
    soundOn: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2h2.6l3.4-2.8v9.2L5.1 9.8H2.5V6.2Z"/><path d="M11 5.6a3.4 3.4 0 0 1 0 4.8M12.9 3.9a5.8 5.8 0 0 1 0 8.2"/></svg>`,
    soundOff: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2h2.6l3.4-2.8v9.2L5.1 9.8H2.5V6.2Z"/><path d="m10.8 6 3.2 4M14 6l-3.2 4"/></svg>`
  };

  let toastTimer = null;
  let justStampedId = null;
  let lastSolvedShown = null;
  let audioCtx = null;
  let noiseBuffer = null;

  /* --- Synthesized Zero-File Web Audio Expressive Soundscape --- */
  function getAudioCtx() {
    if (!window.FolioState?.state?.soundEnabled) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  }

  function playTone(freq, endFreq, duration, gainPeak, type = "sine", delay = 0, attack = 0.005) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  function playNoise(duration, startFreq, endFreq, q, gainPeak, delay = 0, filterType = "bandpass") {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, now);
      filter.frequency.setValueAtTime(Math.max(40, startFreq), now);
      if (endFreq !== startFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.015, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + duration + 0.02);
    } catch {
      // Ignore audio errors
    }
  }

  const sound = {
    // 1. Accepted! Joyful "Yippee!" rising chime + crisp hanko stamp thump
    ac() {
      playTone(150, 68, 0.08, 0.05, "triangle", 0, 0.003); // tactile stamp thump
      playTone(523.25, 587.33, 0.085, 0.042, "triangle", 0.02, 0.004); // "yip-"
      playTone(659.25, 783.99, 0.095, 0.044, "triangle", 0.095, 0.004);
      playTone(783.99, 1046.5, 0.22, 0.052, "sine", 0.17, 0.006); // "-peee!"
      playTone(1567.98, 2093.0, 0.19, 0.02, "sine", 0.19, 0.008); // sparkle overtone
    },

    // Undo / uncheck solve: gentle downward bloop
    uncheck() {
      playTone(440, 255, 0.095, 0.032, "sine", 0, 0.004);
      playTone(255, 196, 0.08, 0.022, "triangle", 0.055, 0.004);
    },

    // 2. Casino Slot / Wheel-of-Fortune ratchet tick (climbs slightly with suspense)
    casinoTick(step = 0, total = 9) {
      const progress = Math.min(1, step / Math.max(1, total));
      const pegPitch = 680 + progress * 420;
      playNoise(0.022, 2600, 1400, 3.2, 0.048, 0, "bandpass"); // crisp wheel peg clack
      playTone(pegPitch, pegPitch * 0.62, 0.036, 0.034, "square", 0, 0.002); // slot reel ping
    },

    // Casino Jackpot bell + shimmering coin cascade when random problem lands
    casinoJackpot() {
      const notes = [783.99, 987.77, 1174.66, 1567.98]; // G5 B5 D6 G6
      notes.forEach((f, idx) => {
        const t = idx * 0.055;
        playTone(f, f, 0.22, 0.038, "triangle", t, 0.003);
        playTone(f * 2, f * 2, 0.16, 0.016, "sine", t + 0.01, 0.003); // metallic bell overtone
      });
      // Tiny coin clinks at the tail
      playTone(2637, 2793, 0.09, 0.018, "sine", 0.22, 0.002);
      playTone(3136, 3322, 0.11, 0.016, "sine", 0.275, 0.002);
    },

    // 3. Milestone / Tier Mastered / Fresh CF ACs: celebratory fanfare chord
    milestone() {
      const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
      chord.forEach((f, i) => {
        playTone(f, f, 0.34, 0.034, "sine", i * 0.06, 0.006);
        playTone(f * 1.5, f * 1.5, 0.24, 0.012, "triangle", i * 0.06 + 0.015, 0.006);
      });
      playTone(2093, 2093, 0.36, 0.018, "sine", 0.28, 0.01);
    },

    // 4. Desk Mood ink-wash whoosh + water-drop chime
    moodWash() {
      playNoise(0.28, 280, 1250, 1.4, 0.035, 0, "bandpass");
      playTone(460, 720, 0.14, 0.026, "sine", 0.05, 0.01);
    },

    // 5. Rating Tier switch: magnetic ladder marimba pitched by rating
    tierSlide(rating = 800) {
      const steps = Math.max(0, Math.min(12, Math.round((Number(rating) - 800) / 100)));
      const scale = [329.63, 369.99, 415.3, 440, 493.88, 554.37, 587.33, 659.25, 739.99, 783.99, 880, 987.77, 1046.5];
      const base = scale[steps] || 440;
      playTone(base, base * 0.99, 0.11, 0.036, "triangle", 0, 0.004);
      playTone(base * 2, base * 1.98, 0.07, 0.012, "sine", 0.005, 0.003);
    },

    // 6. Bookmark save / unsave: crisp paper-clip pin
    bookmark(saved = true) {
      if (saved) {
        playNoise(0.035, 3200, 1800, 2.0, 0.022, 0, "highpass");
        playTone(620, 880, 0.07, 0.028, "sine", 0.01, 0.003);
      } else {
        playTone(540, 360, 0.065, 0.022, "sine", 0, 0.003);
      }
    },

    // 7. Margin Note drawer: soft paper flip / pencil brush
    noteToggle(opening = true) {
      playNoise(0.065, opening ? 1400 : 2200, opening ? 2800 : 900, 1.6, 0.026, 0, "bandpass");
      playTone(opening ? 380 : 300, opening ? 460 : 240, 0.05, 0.016, "sine", 0.01, 0.004);
    },

    // 8. Zen Focus Mode: calm singing-bowl resonance on enter, soft exhale on exit
    focusEnter() {
      playTone(396, 396, 0.45, 0.032, "sine", 0, 0.018);
      playTone(396 * 2.0, 396 * 2.0, 0.36, 0.012, "sine", 0.01, 0.02);
      playTone(396 * 3.0, 396 * 3.0, 0.22, 0.006, "sine", 0.02, 0.015);
    },

    focusExit() {
      playTone(494, 330, 0.16, 0.024, "sine", 0, 0.008);
      playNoise(0.11, 1600, 500, 1.5, 0.016, 0, "bandpass");
    },

    // 9. Think Timer: mechanical stopwatch clicks & spring rewind
    timerStart() {
      playNoise(0.016, 3800, 2400, 4.0, 0.036, 0, "bandpass");
      playTone(1100, 1320, 0.04, 0.024, "triangle", 0.008, 0.002);
    },

    timerPause() {
      playNoise(0.016, 2600, 1400, 3.5, 0.03, 0, "bandpass");
      playTone(680, 520, 0.045, 0.022, "triangle", 0.006, 0.002);
    },

    timerReset() {
      playTone(760, 280, 0.11, 0.026, "sawtooth", 0, 0.004);
      playNoise(0.05, 2200, 900, 2.5, 0.02, 0.02, "bandpass");
    },

    // 10. Spoiler Tag Veil: soft shimmer reveal / hush veil
    tagVeil(veiled = true) {
      if (veiled) {
        playNoise(0.09, 2400, 700, 1.8, 0.022, 0, "bandpass");
        playTone(580, 380, 0.08, 0.018, "sine", 0, 0.006);
      } else {
        playNoise(0.09, 800, 3200, 1.8, 0.022, 0, "bandpass");
        playTone(480, 740, 0.09, 0.022, "sine", 0.01, 0.006);
      }
    },

    // 11. Command Palette pop
    cmdkOpen() {
      playTone(260, 620, 0.055, 0.028, "sine", 0, 0.003);
      playNoise(0.018, 3000, 1800, 3.0, 0.018, 0, "bandpass");
    },

    // 12. Delicate mosaic tile hover & generic micro-clicks
    mosaicHover(index = 0) {
      const pitch = 780 + (index % 12) * 32;
      playTone(pitch, pitch * 0.72, 0.02, 0.013, "triangle", 0, 0.002);
    },

    tick() {
      playTone(860, 440, 0.022, 0.018, "triangle", 0, 0.002);
    },

    tap() {
      playTone(340, 195, 0.04, 0.026, "sine", 0, 0.003);
    },

    // Alias kept for backwards compatibility
    stamp() {
      this.ac();
    }
  };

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
    const picker = document.getElementById("mood-picker");
    if (!picker) return;
    const current = window.FolioState.state.theme;
    const moods = window.FolioState.MOODS || [];
    picker.innerHTML = moods
      .map((m) => {
        const active = m.id === current;
        return `<button
          type="button"
          class="mood-swatch${active ? " is-active" : ""}"
          data-mood="${escapeHtml(m.id)}"
          style="--swatch-bg:${m.bg};--swatch-accent:${m.accent}"
          title="${escapeHtml(m.label)} mood (D to cycle)"
          aria-label="Switch to ${escapeHtml(m.label)} mood"
          aria-pressed="${active}"
        ></button>`;
      })
      .join("");
  }

  function renderSoundButton() {
    const btn = document.getElementById("sound-toggle");
    if (!btn) return;
    const enabled = Boolean(window.FolioState.state.soundEnabled);
    btn.innerHTML = enabled ? ICONS.soundOn : ICONS.soundOff;
    btn.classList.toggle("is-muted", !enabled);
    btn.title = enabled ? "Mute tactile sounds" : "Enable tactile sounds";
    btn.setAttribute("aria-label", btn.title);
  }

  function markJustStamped(problemId) {
    justStampedId = problemId;
  }

  function flashSolvedRow(problemId) {
    if (!problemId) return;
    const item = document.querySelector(`.problem-item[data-id="${CSS.escape(problemId)}"]`);
    if (!item) return;
    item.classList.remove("just-solved-row");
    void item.offsetWidth;
    item.classList.add("just-solved-row");

    const link = item.querySelector(".problem-title-link");
    if (link && !link.querySelector(".row-ac-stamp")) {
      const stamp = document.createElement("span");
      stamp.className = "row-ac-stamp";
      stamp.textContent = "AC";
      link.appendChild(stamp);
    }
    setTimeout(() => item.classList.remove("just-solved-row"), 920);
  }

  function pulseAmbientMilestone() {
    const stage = document.getElementById("ambient-stage");
    if (!stage) return;
    stage.classList.remove("is-milestone-pulse");
    void stage.offsetWidth;
    stage.classList.add("is-milestone-pulse");
    setTimeout(() => stage.classList.remove("is-milestone-pulse"), 1200);
  }

  function spawnInkFlecks(originEl) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = originEl?.getBoundingClientRect?.();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;

    const layer = document.createElement("div");
    layer.className = "ink-fleck-layer";
    const cs = getComputedStyle(document.documentElement);
    const colors = [
      cs.getPropertyValue("--accent").trim() || "#365647",
      cs.getPropertyValue("--attempted").trim() || "#9c6a2e",
      cs.getPropertyValue("--hanko").trim() || "#b34233",
      cs.getPropertyValue("--accent-ink").trim() || "#5c7d6c"
    ];

    const count = 10;
    for (let i = 0; i < count; i++) {
      const fleck = document.createElement("span");
      fleck.className = "ink-fleck";
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const dist = 24 + Math.random() * 28;
      const tx = Math.cos(angle) * dist;
      const ty = Math.sin(angle) * dist - 8;
      const rot = Math.round((Math.random() - 0.5) * 260);
      const size = 4 + Math.round(Math.random() * 2.5);

      fleck.style.left = `${cx}px`;
      fleck.style.top = `${cy}px`;
      fleck.style.width = `${size}px`;
      fleck.style.height = `${size}px`;
      fleck.style.background = colors[i % colors.length];
      fleck.style.setProperty("--tx", `${tx.toFixed(1)}px`);
      fleck.style.setProperty("--ty", `${ty.toFixed(1)}px`);
      fleck.style.setProperty("--rot", `${rot}deg`);
      layer.appendChild(fleck);
    }

    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 580);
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

  function renderOdometerValue(container, nextNum, suffixText) {
    const prevStr = lastSolvedShown !== null ? String(lastSolvedShown) : String(nextNum);
    const nextStr = String(nextNum);
    const paddedPrev = prevStr.padStart(nextStr.length, "0");
    const changed = lastSolvedShown !== null && lastSolvedShown !== nextNum;

    const digitsHtml = nextStr
      .split("")
      .map((ch, idx) => {
        const prevCh = paddedPrev[idx] ?? ch;
        const startDigit = changed ? Number(prevCh) : Number(ch);
        return `<span class="odo-digit" data-target-digit="${ch}"><span class="odo-strip" style="--digit:${startDigit}"><span>0</span><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span></span></span>`;
      })
      .join("");

    container.innerHTML = `<span class="odo-number" aria-label="${nextStr}">${digitsHtml}</span><span class="odo-suffix">${escapeHtml(suffixText)}</span>`;

    if (changed) {
      requestAnimationFrame(() => {
        container.querySelectorAll(".odo-digit").forEach((el) => {
          const strip = el.querySelector(".odo-strip");
          if (strip) strip.style.setProperty("--digit", el.dataset.targetDigit);
        });
      });
    }
    lastSolvedShown = nextNum;
  }

  function renderInkPulse() {
    const el = document.getElementById("ink-pulse");
    if (!el || !window.FolioState.getLast7DaysPulse) return;
    const days = window.FolioState.getLast7DaysPulse();
    const maxCount = Math.max(3, ...days.map((d) => d.count));
    const totalWeek = days.reduce((sum, d) => sum + d.count, 0);

    const barsHtml = days
      .map((d) => {
        const h = d.count === 0 ? 3 : Math.max(6, Math.round((d.count / maxCount) * 20));
        const activeCls = d.count > 0 ? " is-active" : "";
        const todayCls = d.isToday ? " is-today" : "";
        const tip = `${d.label}: ${d.count} solved`;
        return `<span class="ink-pulse-bar${activeCls}${todayCls}" style="--bar-h:${h}px" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}"></span>`;
      })
      .join("");

    el.innerHTML = `<div class="ink-pulse-bars" title="7-day rhythm · ${totalWeek} solved">${barsHtml}</div>`;
  }

  function renderProgress(tier) {
    const stats = getTierStats(tier);
    const ratio = stats.total > 0 ? stats.solved / stats.total : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    document.documentElement.style.setProperty("--tier-progress", ratio.toFixed(3));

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
      if (stats.total > 0) {
        renderOdometerValue(fractionEl, stats.solved, ` / ${stats.total} solved`);
      } else {
        lastSolvedShown = null;
        fractionEl.textContent = `Rating ${tier?.label || ""}`;
      }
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
    renderInkPulse();
  }

  function renderTopicsBar(tier) {
    const panel = document.getElementById("topics-panel");
    const bar = document.getElementById("topics-bar");
    if (!panel || !bar) return;

    const { topicsOpen, selectedTag } = window.FolioState.state;
    const isVisible = Boolean(tier && tier.problems.length > 0 && (topicsOpen || selectedTag));

    panel.classList.toggle("is-open", isVisible);
    panel.setAttribute("aria-hidden", String(!isVisible));
    if (!isVisible) return;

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

    // Expanded Topic Strip: count total + solved per tag for mastery bars
    const counts = new Map();
    for (const p of tier.problems) {
      const solved = window.FolioState.isSolved(p.id);
      for (const tag of p.tags || []) {
        const entry = counts.get(tag) || { total: 0, solved: 0 };
        entry.total += 1;
        if (solved) entry.solved += 1;
        counts.set(tag, entry);
      }
    }

    const sorted = Array.from(counts.entries()).sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));

    if (sorted.length === 0) {
      bar.innerHTML = `<div class="active-topic-strip"><span>No topic tags available for this tier yet.</span></div>`;
      return;
    }

    const chipsHtml = sorted
      .map(([tag, info]) => {
        const pct = info.total > 0 ? Math.round((info.solved / info.total) * 100) : 0;
        const mastered = info.total > 0 && info.solved === info.total;
        return `
        <button
          type="button"
          class="topic-chip${selectedTag === tag ? " is-selected" : ""}${mastered ? " is-mastered" : ""}"
          data-action="filter-tag"
          data-tag="${escapeHtml(tag)}"
          title="${escapeHtml(tag)}: ${info.solved} of ${info.total} solved (${pct}%)"
        >
          <span class="topic-chip-fill" style="width:${pct}%" aria-hidden="true"></span>
          <span>${escapeHtml(tag)}</span>
          <span class="topic-chip-count">${info.solved}/${info.total}</span>
        </button>
      `;
      })
      .join("");

    bar.innerHTML = `
      <div class="topics-bar-head">
        <span class="section-label">Topics &amp; Mastery · Rating ${escapeHtml(tier.label)}</span>
        ${selectedTag ? `<button type="button" class="topics-clear-btn" data-action="clear-tag">Show all topics</button>` : ""}
      </div>
      <div class="topics-list">${chipsHtml}</div>
    `;
  }

  function renderMosaicBar(tier) {
    const panel = document.getElementById("mosaic-panel");
    const bar = document.getElementById("mosaic-bar");
    if (!panel || !bar) return;

    const { mosaicOpen, focusMode, focusProblemId, bookmarks, focusedIndex } = window.FolioState.state;
    const isVisible = Boolean(mosaicOpen && tier && tier.problems.length > 0);

    panel.classList.toggle("is-open", isVisible);
    panel.setAttribute("aria-hidden", String(!isVisible));
    if (!isVisible) {
      hideMosaicTooltip();
      return;
    }

    const visible = getFilteredProblems(tier);
    const activeId = focusMode
      ? focusProblemId
      : focusedIndex >= 0 && visible[focusedIndex]
        ? visible[focusedIndex].id
        : null;

    const stats = getTierStats(tier);
    const remaining = Math.max(0, stats.total - stats.solved);
    const pctRounded = Math.round(stats.pct);

    const cellsHtml = tier.problems
      .map((p, idx) => {
        const st = window.FolioState.getProblemStatus(p.id);
        const solved = st === "cf-solved" || st === "manual-solved";
        const attempted = st === "attempted";
        const saved = bookmarks.has(p.id);
        const focused = p.id === activeId;
        const num = String(idx + 1).padStart(2, "0");
        const statusKey = solved ? "solved" : attempted ? "attempted" : "unsolved";
        return `<button
          type="button"
          class="mosaic-cell${solved ? " is-solved" : ""}${attempted ? " is-attempted" : ""}${saved ? " is-bookmarked" : ""}${focused ? " is-focused" : ""}"
          data-mosaic-idx="${idx}"
          data-mosaic-id="${escapeHtml(p.id)}"
          data-mosaic-num="${num}"
          data-mosaic-title="${escapeHtml(p.name || `Problem ${p.id}`)}"
          data-mosaic-status="${solved ? "Solved" : attempted ? "Tried" : "Unsolved"}"
          data-mosaic-key="${statusKey}"
          aria-label="#${num} ${escapeHtml(p.id)} ${escapeHtml(p.name || "")}"
        ><span class="mosaic-cell-num">${num}</span></button>`;
      })
      .join("");

    bar.innerHTML = `
      <div class="mosaic-head">
        <div class="mosaic-title-cluster">
          <span class="mosaic-live-dot" aria-hidden="true"></span>
          <span class="mosaic-title">Progress Mosaic</span>
          <span class="mosaic-stat-pill">${stats.solved}/${stats.total} · ${pctRounded}%</span>
          <span class="mosaic-remaining">${remaining === 0 ? "★ Tier Mastered" : `${remaining} remaining`}</span>
        </div>
        <div class="mosaic-legend" aria-hidden="true">
          <span class="mosaic-legend-item"><span class="mosaic-swatch mosaic-swatch--solved"></span>Solved</span>
          <span class="mosaic-legend-item"><span class="mosaic-swatch mosaic-swatch--attempted"></span>Tried</span>
          <span class="mosaic-legend-item"><span class="mosaic-swatch mosaic-swatch--saved"></span>Saved</span>
        </div>
      </div>
      <div class="mosaic-grid">${cellsHtml}</div>
      <div class="mosaic-foot">
        <div class="mosaic-mini-bar" aria-hidden="true">
          <div class="mosaic-mini-fill" style="width:${stats.pct.toFixed(1)}%"></div>
        </div>
        <span>Click any tile to jump · <span class="mono">Shift+Click</span> for Zen Focus</span>
      </div>
    `;
  }

  function showMosaicTooltip(cell) {
    const tip = document.getElementById("mosaic-tooltip");
    if (!tip || !cell) return;

    const rect = cell.getBoundingClientRect();
    const num = cell.dataset.mosaicNum || "";
    const id = cell.dataset.mosaicId || "";
    const title = cell.dataset.mosaicTitle || "";
    const status = cell.dataset.mosaicStatus || "";
    const key = cell.dataset.mosaicKey || "unsolved";
    const stateCls = key === "solved" ? " is-solved" : key === "attempted" ? " is-attempted" : "";

    tip.innerHTML = `
      <span class="mosaic-tooltip-dot${stateCls}" aria-hidden="true"></span>
      <span class="mosaic-tooltip-meta">#${escapeHtml(num)} · ${escapeHtml(id)}</span>
      <span class="mosaic-tooltip-title">${escapeHtml(title)}</span>
      <span class="mosaic-tooltip-badge${stateCls}">${escapeHtml(status)}</span>
    `;

    const centerX = rect.left + rect.width / 2;
    const clampedX = Math.max(165, Math.min(window.innerWidth - 165, centerX));
    tip.style.left = `${clampedX}px`;
    tip.style.top = `${rect.top}px`;
    tip.classList.add("is-visible");
    tip.setAttribute("aria-hidden", "false");
  }

  function hideMosaicTooltip() {
    const tip = document.getElementById("mosaic-tooltip");
    if (!tip) return;
    tip.classList.remove("is-visible");
    tip.setAttribute("aria-hidden", "true");
  }

  function pulseProgressRing(isMilestone = false) {
    const ring = document.querySelector(".progress-ring");
    if (ring) {
      ring.classList.remove("just-pulsed");
      void ring.offsetWidth;
      ring.classList.add("just-pulsed");
    }
    if (isMilestone) {
      const ribbon = document.querySelector(".progress-ribbon");
      if (ribbon) {
        ribbon.classList.remove("is-milestone");
        void ribbon.offsetWidth;
        ribbon.classList.add("is-milestone");
      }
    }
  }

  function renderToolbarState() {
    const { filter, tagsVeiled, topicsOpen, mosaicOpen, selectedTag, focusMode } = window.FolioState.state;

    document.querySelectorAll(".filter-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.filter === filter);
    });

    const mosaicBtn = document.getElementById("toggle-mosaic-btn");
    if (mosaicBtn) {
      mosaicBtn.classList.toggle("is-active", mosaicOpen);
    }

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

    const isJustStamped = solved && justStampedId === problem.id;
    if (isJustStamped) justStampedId = null;
    const hankoHtml = solved
      ? `<div class="hanko-stamp${isJustStamped ? " just-stamped" : ""}" aria-label="Solved stamp"><span class="hanko-kanji">済</span><span class="hanko-sub">AC</span></div>`
      : "";

    ledger.hidden = true;
    stage.hidden = false;

    stage.innerHTML = `
      <article class="study-card${tagsVeiled ? " tags-veiled" : ""}" data-id="${escapeHtml(problem.id)}">
        ${hankoHtml}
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

  function renderFloatingTimer() {
    const pill = document.getElementById("floating-timer");
    if (!pill) return;

    const { focusMode, timerSeconds, timerRunning, timerProblemId } = window.FolioState.state;
    const shouldShow = !focusMode && (timerRunning || timerSeconds > 0) && Boolean(timerProblemId);

    pill.hidden = !shouldShow;
    pill.classList.toggle("is-running", timerRunning);
    if (!shouldShow) return;

    pill.innerHTML = `
      <button type="button" class="floating-timer-jump" data-timer-action="return-focus" title="Return to Zen Study Card">
        <span class="floating-timer-dot" aria-hidden="true"></span>
        <span class="floating-timer-id">${escapeHtml(timerProblemId)}</span>
        <span class="floating-timer-clock" id="floating-timer-clock">${formatTimer(timerSeconds)}</span>
      </button>
      <div class="floating-timer-actions">
        <button type="button" class="icon-btn icon-btn--ghost" data-timer-action="toggle" title="${timerRunning ? "Pause timer" : "Resume timer"}" aria-label="${timerRunning ? "Pause timer" : "Resume timer"}">
          ${timerRunning ? ICONS.pause : ICONS.play}
        </button>
        <button type="button" class="icon-btn icon-btn--ghost" data-timer-action="dismiss" title="Reset and close timer" aria-label="Reset and close timer">
          ${ICONS.close}
        </button>
      </div>
    `;
  }

  function updateTimerDisplay() {
    const formatted = formatTimer(window.FolioState.state.timerSeconds);
    const studyEl = document.getElementById("study-timer-display");
    if (studyEl) studyEl.textContent = formatted;
    const floatEl = document.getElementById("floating-timer-clock");
    if (floatEl) floatEl.textContent = formatted;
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
    renderMosaicBar(tier);
    renderFocusCard(tier);
    renderFloatingTimer();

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
            <span class="problem-title-wrap">
              <span class="problem-title-text">${escapeHtml(displayTitle)}</span>
              ${solved ? `<svg class="ink-strike" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true"><path d="M2 7.2 Q 52 4.4, 102 6.8 T 198 5.2"/></svg>` : ""}
            </span>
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
          <div class="note-drawer-inner">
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

  function getCommandItems(rawQuery) {
    const q = (rawQuery || "").trim().toLowerCase();
    const { tiers } = window.FolioRegistry;
    const { state } = window.FolioState;

    const actions = [
      {
        type: "action",
        action: "pick-random",
        title: "Pick random unsolved problem",
        badge: "R",
        keywords: "random shuffle pick unsolved"
      },
      {
        type: "action",
        action: "toggle-focus",
        title: state.focusMode ? "Exit Zen Study Card (Focus Mode)" : "Enter Zen Study Card (Focus Mode)",
        badge: "F",
        keywords: "focus zen study card timer"
      },
      {
        type: "action",
        action: "toggle-mosaic",
        title: state.mosaicOpen ? "Hide Progress Mosaic" : "Show Progress Mosaic",
        badge: "M",
        keywords: "mosaic grid map progress"
      },
      {
        type: "action",
        action: "toggle-tags",
        title: state.tagsVeiled ? "Reveal problem tags" : "Hide spoiler tags",
        badge: "T",
        keywords: "tags spoiler veil reveal hide"
      },
      {
        type: "action",
        action: "toggle-theme",
        title: "Cycle Desk Mood theme",
        badge: "D",
        keywords: "theme mood dark light washi sumi matcha blueprint espresso"
      },
      ...(window.FolioState.MOODS || []).map((m) => ({
        type: "action",
        action: "set-theme",
        theme: m.id,
        title: `Desk Mood: ${m.label}`,
        badge: state.theme === m.id ? "Active" : "Mood",
        keywords: `theme mood ${m.label.toLowerCase()} ${m.id} ${m.surface}`
      }))
    ];

    for (const tier of tiers) {
      actions.push({
        type: "tier",
        rating: tier.rating,
        title: `Switch to Rating ${tier.label}`,
        badge: `${tier.problems.length} probs`,
        keywords: `tier rating ${tier.label}`
      });
    }

    const matchedActions = q
      ? actions.filter((a) => `${a.title} ${a.keywords}`.toLowerCase().includes(q))
      : actions.slice(0, 6);

    const matchedProblems = [];
    for (const tier of tiers) {
      for (const p of tier.problems) {
        if (!q) {
          if (tier.rating === state.activeRating && !window.FolioState.isSolved(p.id) && matchedProblems.length < 6) {
            matchedProblems.push({ type: "problem", rating: tier.rating, tierLabel: tier.label, problem: p });
          }
        } else {
          const hay = `${p.id} ${p.name} ${(p.tags || []).join(" ")} ${tier.label}`.toLowerCase();
          if (hay.includes(q)) {
            matchedProblems.push({ type: "problem", rating: tier.rating, tierLabel: tier.label, problem: p });
            if (matchedProblems.length >= 18) break;
          }
        }
      }
      if (matchedProblems.length >= 18) break;
    }

    return [...matchedProblems, ...matchedActions];
  }

  function renderCommandPalette() {
    const backdrop = document.getElementById("cmdk-backdrop");
    const listEl = document.getElementById("cmdk-list");
    if (!backdrop || !listEl) return [];

    const { cmdkOpen, cmdkQuery, cmdkIndex } = window.FolioState.state;
    backdrop.hidden = !cmdkOpen;
    if (!cmdkOpen) return [];

    const items = getCommandItems(cmdkQuery);
    if (items.length === 0) {
      listEl.innerHTML = `<div class="cmdk-empty">No matching problems or actions across any tier.</div>`;
      return items;
    }

    const clampedIdx = Math.max(0, Math.min(cmdkIndex, items.length - 1));
    window.FolioState.state.cmdkIndex = clampedIdx;

    let html = "";
    let shownProblemsHeader = false;
    let shownActionsHeader = false;

    items.forEach((item, idx) => {
      const isActive = idx === clampedIdx;
      if (item.type === "problem") {
        if (!shownProblemsHeader) {
          html += `<div class="cmdk-group-label">${cmdkQuery.trim() ? "Problems (All Tiers)" : "Up Next in Current Tier"}</div>`;
          shownProblemsHeader = true;
        }
        const st = window.FolioState.getProblemStatus(item.problem.id);
        const dotCls = st === "cf-solved" || st === "manual-solved" ? " is-solved" : st === "attempted" ? " is-attempted" : "";
        html += `
          <button type="button" class="cmdk-item${isActive ? " is-active" : ""}" data-cmdk-idx="${idx}" role="option" aria-selected="${isActive}">
            <span class="cmdk-item-left">
              <span class="cmdk-dot${dotCls}" aria-hidden="true"></span>
              <span class="cmdk-item-code">${escapeHtml(item.problem.id)}</span>
              <span class="cmdk-item-title">${escapeHtml(item.problem.name || `Problem ${item.problem.id}`)}</span>
            </span>
            <span class="cmdk-item-right">
              <span class="cmdk-badge">${escapeHtml(item.tierLabel)}</span>
            </span>
          </button>
        `;
      } else {
        if (!shownActionsHeader) {
          html += `<div class="cmdk-group-label">Quick Actions</div>`;
          shownActionsHeader = true;
        }
        html += `
          <button type="button" class="cmdk-item${isActive ? " is-active" : ""}" data-cmdk-idx="${idx}" role="option" aria-selected="${isActive}">
            <span class="cmdk-item-left">
              <span class="cmdk-item-title">${escapeHtml(item.title)}</span>
            </span>
            <span class="cmdk-item-right">
              <span class="cmdk-badge">${escapeHtml(item.badge)}</span>
            </span>
          </button>
        `;
      }
    });

    listEl.innerHTML = html;
    listEl.querySelector(".cmdk-item.is-active")?.scrollIntoView({ block: "nearest" });
    return items;
  }

  window.FolioUI = {
    sound,
    renderThemeButton,
    renderSoundButton,
    renderHandleArea,
    renderRatingRail,
    updateRatingProgressBars,
    positionRatingIndicator,
    renderProblemList,
    renderFloatingTimer,
    renderCommandPalette,
    getCommandItems,
    updateTimerDisplay,
    getFilteredProblems,
    spotlightProblem,
    pulseProgressRing,
    pulseAmbientMilestone,
    flashSolvedRow,
    spawnInkFlecks,
    markJustStamped,
    showMosaicTooltip,
    hideMosaicTooltip,
    showToast
  };
})();
