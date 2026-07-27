/*
 * app.js — Adaptation engine for AdaptivED.
 *
 * Responsibilities:
 *   - Render the workspace tool cards.
 *   - Observe every user interaction at runtime.
 *   - Adapt four things live:
 *       (1) card order      — usage-frequency score (recommender-style)
 *       (2) predicted goal  — via the Naive Bayes IntentClassifier
 *       (3) expertise mode  — novice/expert density from behavior
 *       (4) context theme    — time of day + activity
 *   - Persist learned state to localStorage so adaptation survives reloads.
 *
 * Author: Sudheer Godugu — MSAI-631-M92, University of the Cumberlands.
 * Portions scaffolded with an AI coding assistant (see report disclosure).
 */

(function () {
  "use strict";

  // --- The tools available in the workspace. `advanced` tools count toward
  //     the expertise estimate; `feature` is the classifier vocabulary token.
  const TOOLS = [
    { id: "read", label: "Read lessons", icon: "book", advanced: false, desc: "Work through concept explanations." },
    { id: "flashcards", label: "Flashcards", icon: "cards", advanced: false, desc: "Reinforce terms with spaced cards." },
    { id: "quiz", label: "Practice quiz", icon: "check", advanced: false, desc: "Test recall with graded questions." },
    { id: "notes", label: "My notes", icon: "note", advanced: false, desc: "Capture and revisit your notes." },
    { id: "glossary", label: "Glossary", icon: "list", advanced: false, desc: "Look up definitions fast." },
    { id: "timer", label: "Focus timer", icon: "clock", advanced: false, desc: "Time a focused study block." },
    { id: "progress", label: "Progress", icon: "chart", advanced: true, desc: "See mastery by topic." },
    { id: "history", label: "Activity history", icon: "history", advanced: true, desc: "Review what you did before." },
    { id: "planner", label: "Study planner", icon: "calendar", advanced: true, desc: "Schedule upcoming sessions." },
    { id: "goals", label: "Goals", icon: "target", advanced: true, desc: "Set and track study goals." },
  ];

  const GOAL_LABELS = {
    study: "Studying new material",
    practice: "Practicing recall",
    review: "Reviewing past work",
    plan: "Planning sessions",
  };

  const GOAL_GUIDANCE = {
    study: "Looks like you're studying. Reading, flashcards, and notes are ready up top.",
    practice: "Looks like you're practicing. Your quiz and timer are front and center.",
    review: "Looks like you're reviewing. Progress and history are surfaced for you.",
    plan: "Looks like you're planning. The planner and goals are ready to go.",
  };

  const STORE_KEY = "adaptived.state.v1";
  const WINDOW = 5; // how many recent actions the classifier considers

  // --- Load or initialize persisted state.
  const state = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      /* storage unavailable — fall back to memory only */
    }
    return { usage: {}, recent: [], actions: 0, fastActions: 0, advancedUses: 0, lastTs: 0 };
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      /* ignore persistence errors; app still works in-session */
    }
  }

  // --- DOM refs
  const grid = document.getElementById("cardGrid");
  const rankList = document.getElementById("rankList");
  const modeChip = document.getElementById("modeChip");
  const intentChip = document.getElementById("intentChip");
  const themeChip = document.getElementById("themeChip");
  const predGoal = document.getElementById("predGoal");
  const predConf = document.getElementById("predConf");
  const predNote = document.getElementById("predNote");
  const expValue = document.getElementById("expValue");
  const guidance = document.getElementById("guidance");
  const toast = document.getElementById("toast");

  // --- Simple inline SVG icons keyed by name.
  function icon(name) {
    const p = {
      book: '<path d="M4 5h7v14H6a2 2 0 0 1-2-2V5zm16 0v12a2 2 0 0 1-2 2h-5V5h7z"/>',
      cards: '<rect x="4" y="6" width="12" height="14" rx="2"/><path d="M8 4h12v12"/>',
      check: '<path d="M20 6 9 17l-5-5"/>',
      note: '<path d="M6 3h9l5 5v13H6z"/><path d="M15 3v5h5"/>',
      list: '<path d="M8 6h12M8 12h12M8 18h12M3 6h.01M3 12h.01M3 18h.01"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
      history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l3 2"/>',
      calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/>',
      target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    };
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (p[name] || "") +
      "</svg>"
    );
  }

  // --- (1) USAGE-FREQUENCY RANKING -----------------------------------------
  // Score each tool by how often it's used, with mild recency weighting so
  // the ordering reacts to the current session, not just lifetime totals.
  function usageScore(id) {
    const base = state.usage[id] || 0;
    const recentBoost = state.recent.filter((r) => r === id).length * 0.5;
    return base + recentBoost;
  }

  function rankedTools() {
    return [...TOOLS].sort((a, b) => usageScore(b.id) - usageScore(a.id));
  }

  // --- (3) EXPERTISE INFERENCE ---------------------------------------------
  // Infer novice vs. expert from three behavioral signals: total actions,
  // how many were "fast" (rapid successive clicks), and advanced-tool use.
  function inferExpertise() {
    const { actions, fastActions, advancedUses } = state;
    // A lightweight weighted score; thresholds chosen for a short demo.
    const score = actions * 0.4 + fastActions * 1.2 + advancedUses * 1.5;
    if (score >= 18) return "expert";
    if (score >= 8) return "intermediate";
    return "novice";
  }

  // --- (4) CONTEXT THEME ----------------------------------------------------
  function inferContext() {
    const h = new Date().getHours();
    return h >= 7 && h < 18 ? "day" : "night";
  }

  // --- (2) INTENT PREDICTION via Naive Bayes -------------------------------
  function predictGoal() {
    if (state.recent.length < 2) {
      return { label: null, confidence: 0 };
    }
    const features = state.recent.slice(-WINDOW);
    return window.IntentClassifier.predict(features);
  }

  // --- RENDER ---------------------------------------------------------------
  function render() {
    const mode = inferExpertise();
    const context = inferContext();
    const prediction = predictGoal();

    document.body.dataset.mode = mode;
    document.body.dataset.theme = context;

    // Chips
    modeChip.textContent = "Mode: " + cap(mode);
    themeChip.textContent = "Context: " + cap(context);
    intentChip.textContent = "Goal: " + (prediction.label ? cap(prediction.label) : "—");
    expValue.textContent = cap(mode);

    // Guidance + prediction panel
    if (prediction.label) {
      predGoal.textContent = GOAL_LABELS[prediction.label];
      const pct = Math.round(prediction.confidence * 100);
      predConf.style.width = pct + "%";
      predNote.textContent = "Confidence " + pct + "% · updates every click.";
      // In expert mode we hide chatty guidance (recognition over recall,
      // less hand-holding for experienced users).
      guidance.textContent = mode === "expert" ? "" : GOAL_GUIDANCE[prediction.label];
    } else {
      predGoal.textContent = "Gathering signal…";
      predConf.style.width = "0%";
      predNote.textContent = "A small on-device classifier updates this as you click.";
    }

    // Cards, reordered by usage; emphasize tools tied to the predicted goal.
    const emphasize = new Set(goalTools(prediction.label));
    grid.innerHTML = "";
    rankedTools().forEach((tool) => {
      const li = document.createElement("li");
      li.className = "card" + (emphasize.has(tool.id) ? " card--emphasis" : "");
      li.dataset.tool = tool.id;
      li.tabIndex = 0;
      li.setAttribute("role", "button");
      li.setAttribute("aria-label", tool.label + ". " + tool.desc);
      const showDesc = mode !== "expert"; // expert view is denser: hide descriptions
      li.innerHTML =
        '<span class="card-icon">' + icon(tool.icon) + "</span>" +
        '<span class="card-body"><span class="card-label">' + tool.label + "</span>" +
        (showDesc ? '<span class="card-desc">' + tool.desc + "</span>" : "") +
        "</span>" +
        (usageScore(tool.id) > 0 ? '<span class="card-count">' + (state.usage[tool.id] || 0) + "</span>" : "");
      grid.appendChild(li);
    });

    // Ranked list in the sidebar
    const ranked = rankedTools().filter((t) => usageScore(t.id) > 0).slice(0, 4);
    rankList.innerHTML = ranked.length
      ? ranked.map((t) => "<li>" + t.label + "</li>").join("")
      : "<li>Not enough data yet.</li>";
  }

  function goalTools(label) {
    switch (label) {
      case "study": return ["read", "flashcards", "notes"];
      case "practice": return ["quiz", "timer", "flashcards"];
      case "review": return ["progress", "history", "notes"];
      case "plan": return ["planner", "goals", "timer"];
      default: return [];
    }
  }

  // --- INTERACTION HANDLING -------------------------------------------------
  function useTool(id) {
    const tool = TOOLS.find((t) => t.id === id);
    if (!tool) return;

    const now = Date.now();
    const gap = now - (state.lastTs || now);
    if (state.lastTs && gap < 1500) state.fastActions += 1; // rapid succession = fluency
    state.lastTs = now;

    state.usage[id] = (state.usage[id] || 0) + 1;
    state.recent.push(id);
    if (state.recent.length > 20) state.recent.shift();
    state.actions += 1;
    if (tool.advanced) state.advancedUses += 1;

    // Online learning: teach the classifier from the live action window so it
    // personalizes to THIS user, not just the seed data.
    const features = state.recent.slice(-WINDOW);
    const pred = predictGoal();
    if (pred.label) window.IntentClassifier.learn(features, pred.label);

    save();
    showToast("Opened " + tool.label);
    render();
  }

  let toastTimer = null;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1400);
  }

  function cap(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  // Event delegation for clicks and keyboard activation.
  grid.addEventListener("click", (e) => {
    const card = e.target.closest(".card");
    if (card) useTool(card.dataset.tool);
  });
  grid.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      const card = e.target.closest(".card");
      if (card) {
        e.preventDefault();
        useTool(card.dataset.tool);
      }
    }
  });

  document.getElementById("resetBtn").addEventListener("click", () => {
    Object.assign(state, { usage: {}, recent: [], actions: 0, fastActions: 0, advancedUses: 0, lastTs: 0 });
    save();
    showToast("Learning reset");
    render();
  });

  // First paint.
  render();
})();
