// Castaway Cove: First Night
// Mature action-survival 2D island adventure with playable NYC flight crash intro & 360-degree coastal fishing

(function () {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 1120
  const H = canvas.height;  // 660

  const sfx = new window.SoundFX();

  const ui = {
    startScreen: document.getElementById("start-screen"),
    winScreen: document.getElementById("win-screen"),
    btnStart: document.getElementById("btn-start"),
    btnSkipFlight: document.getElementById("btn-skip-flight"),
    btnRestartHud: document.getElementById("btn-restart-hud"),
    btnPlayAgain: document.getElementById("btn-play-again"),
    btnKeepExploring: document.getElementById("btn-keep-exploring"),
    btnSound: document.getElementById("btn-sound"),
    objectiveText: document.getElementById("objective-text"),
    goalPills: document.querySelectorAll(".goal-pill"),
    hungerValue: document.getElementById("hunger-value"),
    hungerBarFill: document.getElementById("hunger-bar-fill"),
    hungerBarRole: document.getElementById("hunger-bar-role"),
    hungerHint: document.getElementById("hunger-hint"),
    toolAxe: document.getElementById("tool-axe"),
    toolRod: document.getElementById("tool-rod"),
    invWood: document.getElementById("inv-wood"),
    invLeaves: document.getElementById("inv-leaves"),
    invRope: document.getElementById("inv-rope"),
    invFish: document.getElementById("inv-fish"),
    invCooked: document.getElementById("inv-cooked"),
    invSnack: document.getElementById("inv-snack"),
    btnEatCooked: document.getElementById("btn-eat-cooked"),
    btnEatSnack: document.getElementById("btn-eat-snack"),
    interactPrompt: document.getElementById("interact-prompt"),
    interactPromptText: document.getElementById("interact-prompt-text"),
    toastContainer: document.getElementById("toast-container"),
  };

  // --- Terrain & World Geometry Helpers ---
  function ellipseVal(x, y, cx, cy, rx, ry) {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy;
  }

  const PIER = { x: 642, y: 316, w: 94, h: 48 };
  const PLANE_WRECK = { x: 328, y: 538, r: 34 };

  function isOnPier(x, y, pad = 0) {
    return (
      x >= PIER.x - pad &&
      x <= PIER.x + PIER.w + pad &&
      y >= PIER.y - pad &&
      y <= PIER.y + PIER.h + pad
    );
  }

  function getTerrainAt(x, y) {
    if (isOnPier(x, y, 2)) return "pier";

    const lag = ellipseVal(x, y, 882, 340, 198, 146);
    if (lag < 0.72) return "deep";

    const main = ellipseVal(x, y, 470, 336, 392, 246);
    const northArm = ellipseVal(x, y, 735, 170, 165, 86);
    const southArm = ellipseVal(x, y, 745, 506, 175, 86);
    const land = Math.min(main, northArm, southArm);

    if (lag < 1.0 && land < 1.15) return "shallow";
    if (lag < 0.92) return "deep";

    if (land < 0.64) return "grass";
    if (land < 0.98) return "sand";
    if (land < 1.10) return "shallow";
    return "deep";
  }

  function isWalkable(x, y) {
    if (x < 35 || x > W - 35 || y < 35 || y > H - 35) return false;
    const t = getTerrainAt(x, y);
    return t === "grass" || t === "sand" || t === "pier" || t === "shallow";
  }

  // 360-degree shoreline fishing detector!
  // Returns { bobberX, bobberY, dirX, dirY, onPier } if player is near any coastal water
  function findWaterCastTarget(px, py, facingX, facingY) {
    const onPier = isOnPier(px, py, 6);
    const faceAngle = Math.atan2(facingY || 0, facingX || 1);

    // Sample angles prioritizing the player's facing direction, then sweeping 360°
    const candidateAngles = [
      faceAngle,
      faceAngle + 0.35,
      faceAngle - 0.35,
      faceAngle + 0.7,
      faceAngle - 0.7,
    ];
    for (let i = 0; i < 16; i++) {
      candidateAngles.push((Math.PI * 2 * i) / 16);
    }

    let best = null;
    let bestScore = Infinity;

    for (let idx = 0; idx < candidateAngles.length; idx++) {
      const a = candidateAngles[idx];
      const dx = Math.cos(a);
      const dy = Math.sin(a);

      // Must have water nearby (within 46px) and open water where bobber lands (68px or 54px near canvas edges)
      const nearX = px + dx * 44;
      const nearY = py + dy * 44;
      const tNear = getTerrainAt(nearX, nearY);
      if (tNear !== "shallow" && tNear !== "deep") continue;

      let chosenX = null;
      let chosenY = null;
      for (const dist of [74, 58]) {
        const fx = px + dx * dist;
        const fy = py + dy * dist;
        if (fx >= 16 && fx <= W - 16 && fy >= 16 && fy <= H - 16) {
          const tFar = getTerrainAt(fx, fy);
          if (tFar === "deep" || (dist === 58 && tFar === "shallow")) {
            chosenX = fx;
            chosenY = fy;
            break;
          }
        }
      }

      if (chosenX !== null) {
        let angleDiff = Math.abs(Math.atan2(Math.sin(a - faceAngle), Math.cos(a - faceAngle)));
        if (onPier && dx > 0.4) angleDiff *= 0.4;
        if (angleDiff < bestScore) {
          bestScore = angleDiff;
          best = {
            bobberX: chosenX,
            bobberY: chosenY,
            dirX: dx,
            dirY: dy,
            onPier,
          };
        }
      }
    }
    return best;
  }

  // --- Static Island Environment Details ---
  const PEBBLES = [
    { x: 375, y: 515, r: 3.5, c: "#6b5d4c" },
    { x: 468, y: 548, r: 4, c: "#7d6d5a" },
    { x: 245, y: 472, r: 3.2, c: "#6b5d4c" },
    { x: 640, y: 532, r: 4.5, c: "#5a6369" },
    { x: 682, y: 492, r: 3.6, c: "#6b5d4c" },
    { x: 660, y: 175, r: 4.2, c: "#5a6369" },
    { x: 168, y: 425, r: 3.8, c: "#7d6d5a" },
    { x: 120, y: 315, r: 4, c: "#5a6369" },
    { x: 408, y: 105, r: 4.2, c: "#5a6369" },
  ];

  const GROUND_FERNS = [
    { x: 285, y: 260, r: 8 },
    { x: 318, y: 225, r: 7 },
    { x: 405, y: 215, r: 9 },
    { x: 488, y: 212, r: 8 },
    { x: 560, y: 315, r: 7 },
    { x: 565, y: 382, r: 9 },
    { x: 268, y: 388, r: 8 },
    { x: 380, y: 418, r: 7 },
    { x: 495, y: 415, r: 8 },
    { x: 600, y: 262, r: 9 },
  ];

  const ROCKS = [
    { x: 148, y: 282, r: 23 },
    { x: 455, y: 118, r: 21 },
    { x: 652, y: 502, r: 20 },
    { x: 205, y: 446, r: 19 },
    { x: 765, y: 138, r: 22 },
  ];

  const SCENIC_PALMS = [
    { x: 132, y: 365, scale: 0.94 },
    { x: 172, y: 180, scale: 0.9 },
    { x: 575, y: 122, scale: 0.92 },
    { x: 805, y: 158, scale: 0.86 },
    { x: 810, y: 525, scale: 0.9 },
  ];

  // NYC Skyline data for the Takeoff sequence
  const NYC_BUILDINGS = [
    { x: 40, w: 48, h: 165, spire: false },
    { x: 96, w: 62, h: 245, spire: true, style: "wtc" },
    { x: 168, w: 44, h: 140, spire: false },
    { x: 220, w: 54, h: 190, spire: false },
    { x: 284, w: 56, h: 268, spire: true, style: "empire" },
    { x: 350, w: 46, h: 155, spire: false },
    { x: 406, w: 50, h: 220, spire: true, style: "chrysler" },
    { x: 466, w: 60, h: 170, spire: false },
    { x: 536, w: 44, h: 130, spire: false },
    { x: 590, w: 54, h: 180, spire: false },
  ];

  // --- Game State Factory ---
  let state = null;
  const keys = {};
  let lastTime = 0;

  function createFlightState() {
    return {
      phase: "takeoff", // "takeoff" | "storm" | "descent" | "crash"
      elapsed: 0,
      scrollX: 0,
      planeX: 165,
      planeY: 468,
      planeVX: 0,
      planeVY: 0,
      pitch: -0.18,
      engineIntegrity: 100,
      engineSmoking: false,
      hitCooldown: 0,
      lightningFlash: 0,
      warningTimer: 0,
      crashTimer: 0,
      islandX: W + 240,
      stormCells: [],
      spawnTimer: 0.9,
      rain: Array.from({ length: 85 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        len: 14 + Math.random() * 14,
        speed: 480 + Math.random() * 240,
      })),
      smokePuffs: [],
      sparks: [],
      statusBanner: "DEPARTING JFK // NEW YORK CITY",
    };
  }

  function createInitialState() {
    return {
      mode: "start", // "start" | "flight" | "playing" | "won"
      time: 0,
      twilightProgress: 0,
      wonOnce: false,
      screenShake: 0,

      flight: createFlightState(),

      player: {
        x: 424,
        y: 520,
        r: 15,
        facingX: 0,
        facingY: -1,
        walkPhase: 0,
        moving: false,
        actionAnim: 0,
        actionType: "none",
        wading: false,
        knockVX: 0,
        knockVY: 0,
        knockTimer: 0,
        sharkSlowTimer: 0,
        sharkImmunity: 0,
        hungerWarned: false,
      },

      hunger: 100,

      inv: {
        wood: 0,
        leaves: 0,
        rope: 0,
        fish: 0,
        cookedFish: 0,
        snack: 0,
      },

      tools: {
        axe: false,
        rod: false,
      },

      goals: {
        crateOpened: false,
        rodCrafted: false,
        fishCookedCount: 0,
        shelterBuilt: false,
      },

      stations: {
        crate: { x: 348, y: 356, r: 22, opened: false },
        craftBench: { x: 352, y: 274, r: 22 },
        campfire: {
          x: 446,
          y: 344,
          r: 22,
          cooking: false,
          cookProgress: 0,
          cookDuration: 3.4,
        },
        shelter: {
          x: 524,
          y: 266,
          r: 30,
          built: false,
          building: false,
          buildProgress: 0,
          buildDuration: 1.5,
        },
      },

      fishing: {
        active: false,
        phase: "idle", // "waiting" | "biting"
        timer: 0,
        biteWindow: 2.6,
        bobberX: 805,
        bobberY: 340,
        dirX: 1,
        dirY: 0,
        ripplePhase: 0,
      },

      trees: [
        { id: "t1", x: 190, y: 340, r: 18, harvested: false, shake: 0 },
        { id: "t2", x: 235, y: 215, r: 18, harvested: false, shake: 0 },
        { id: "t3", x: 365, y: 156, r: 18, harvested: false, shake: 0 },
        { id: "t4", x: 505, y: 154, r: 18, harvested: false, shake: 0 },
        { id: "t5", x: 635, y: 168, r: 18, harvested: false, shake: 0 },
      ],

      driftwood: [
        { id: "d1", x: 236, y: 496, r: 16, rot: -0.25, harvested: false },
        { id: "d2", x: 562, y: 512, r: 16, rot: 0.3, harvested: false },
        { id: "d3", x: 728, y: 472, r: 16, rot: -0.4, harvested: false },
        { id: "d4", x: 714, y: 204, r: 16, rot: 0.45, harvested: false },
      ],

      leafPlants: [
        { id: "l1", x: 258, y: 308, r: 18, harvested: false },
        { id: "l2", x: 298, y: 188, r: 18, harvested: false },
        { id: "l3", x: 446, y: 180, r: 18, harvested: false },
        { id: "l4", x: 598, y: 214, r: 18, harvested: false },
        { id: "l5", x: 604, y: 432, r: 18, harvested: false },
        { id: "l6", x: 316, y: 448, r: 18, harvested: false },
      ],

      // Sleek predator sharks patrolling the lagoon & outer coast
      sharks: [
        { cx: 885, cy: 340, rx: 86, ry: 72, angle: 0.4, speed: 0.68, size: 1.08, x: 960, y: 340, dir: 0 },
        { cx: 812, cy: 250, rx: 78, ry: 34, angle: 2.3, speed: -0.84, size: 0.92, x: 760, y: 250, dir: 0 },
        { cx: 816, cy: 428, rx: 80, ry: 34, angle: 4.5, speed: 0.8, size: 0.95, x: 840, y: 428, dir: 0 },
        { cx: 95, cy: 555, rx: 75, ry: 36, angle: 1.1, speed: 0.62, size: 0.95, x: 110, y: 555, dir: 0 },
      ],

      // Ambient lagoon & coastal fish
      lagoonFish: [
        { cx: 815, cy: 332, rx: 40, ry: 22, angle: 0.0, speed: 1.35, color: "#79c7d9" },
        { cx: 865, cy: 375, rx: 52, ry: 26, angle: 2.1, speed: -1.1, color: "#d9a05b" },
        { cx: 830, cy: 295, rx: 36, ry: 18, angle: 4.2, speed: 1.5, color: "#7ac7a6" },
        { cx: 920, cy: 315, rx: 45, ry: 30, angle: 1.2, speed: 1.0, color: "#79c7d9" },
        { cx: 470, cy: 616, rx: 64, ry: 16, angle: 0.7, speed: 1.15, color: "#7ac7a6" },
        { cx: 340, cy: 58, rx: 58, ry: 14, angle: 3.0, speed: -1.2, color: "#79c7d9" },
      ],

      particles: [],
      floatingTexts: [],
      ripples: [],
      embers: Array.from({ length: 20 }, (_, i) => ({
        x: 190 + ((i * 97) % 520),
        y: 140 + ((i * 73) % 380),
        phase: i * 1.1,
        r: 18 + (i % 4) * 9,
      })),

      nearbyInteractable: null,
    };
  }

  // --- Toast & Visual Feedback Helpers ---
  function showToast(text, kind = "normal", duration = 3600) {
    const el = document.createElement("div");
    el.className = "toast-msg" + (kind === "good" ? " good" : kind === "warn" ? " warn" : "");
    el.textContent = text;
    ui.toastContainer.appendChild(el);
    while (ui.toastContainer.children.length > 3) {
      ui.toastContainer.removeChild(ui.toastContainer.firstChild);
    }
    setTimeout(() => {
      if (el.parentNode) {
        el.style.transition = "opacity 0.3s ease";
        el.style.opacity = "0";
        setTimeout(() => el.remove(), 320);
      }
    }, duration);
  }

  function addFloatingText(x, y, text, color = "#edf4f8") {
    state.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.5,
      maxLife: 1.5,
    });
  }

  function burstParticles(x, y, color, count = 10, speed = 75) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const sp = speed * (0.5 + Math.random() * 0.8);
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 15,
        r: 2.5 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  function addRipple(x, y, maxR = 26) {
    state.ripples.push({ x, y, r: 4, maxR, life: 0.7, maxLife: 0.7 });
  }

  // --- Objective & HUD Sync ---
  function getCurrentObjective() {
    if (state.mode === "flight") {
      if (state.flight.phase === "takeoff") {
        return { key: "flight", text: "Flight 407 departing NYC — Use WASD / Arrows to pilot your plane!" };
      }
      if (state.flight.phase === "storm") {
        return { key: "flight", text: "Atlantic storm ahead! Dodge lightning clouds with WASD / Arrow Keys!" };
      }
      if (state.flight.phase === "descent") {
        return { key: "flight", text: "MAYDAY! Engine hit — guide the plane down onto the island beach!" };
      }
      return { key: "flight", text: "Brace for impact!" };
    }

    const g = state.goals;
    if (!g.crateOpened) {
      return {
        key: "crate",
        text: "You survived the crash. Move north to the campsite and press E to loot the Supply Crate.",
      };
    }
    if (!g.rodCrafted) {
      return {
        key: "rod",
        text: "Craft a Fishing Rod at the Crafting Stump (needs 1 Wood + 1 Rope).",
      };
    }
    if (g.fishCookedCount < 2) {
      const remaining = 2 - g.fishCookedCount;
      if (state.inv.fish > 0) {
        return {
          key: "fish",
          text: `Cook your Fish over the Campfire! (${g.fishCookedCount}/2 cooked)`,
        };
      }
      if (state.stations.campfire.cooking) {
        return {
          key: "fish",
          text: `Fish sizzling over the flames... (${g.fishCookedCount}/2 cooked)`,
        };
      }
      return {
        key: "fish",
        text: `Fish from ANY shoreline around the island (360°) — catch ${remaining === 1 ? "1 more fish" : "2 fish"}!`,
      };
    }
    if (!g.shelterBuilt) {
      const needW = Math.max(0, 4 - state.inv.wood);
      const needL = Math.max(0, 3 - state.inv.leaves);
      if (needW === 0 && needL === 0) {
        return {
          key: "shelter",
          text: "Materials secured! Press E at the Shelter Spot to build your base for the night.",
        };
      }
      const parts = [];
      if (needW > 0) parts.push(`${needW} more Wood`);
      if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
      return {
        key: "shelter",
        text: `Gather ${parts.join(" and ")} to construct your shelter at the campsite.`,
      };
    }
    return {
      key: "done",
      text: "First night survived! Keep exploring, fishing, and patrolling Castaway Cove.",
    };
  }

  function syncHUD() {
    const obj = getCurrentObjective();
    ui.objectiveText.textContent = obj.text;
    ui.btnSkipFlight.classList.toggle("hidden", state.mode !== "flight");

    ui.goalPills.forEach((pill) => {
      const k = pill.dataset.goal;
      pill.classList.remove("active", "done");
      if (k === "crate") {
        if (state.goals.crateOpened) pill.classList.add("done");
        else if (obj.key === "crate") pill.classList.add("active");
      } else if (k === "rod") {
        if (state.goals.rodCrafted) pill.classList.add("done");
        else if (obj.key === "rod") pill.classList.add("active");
      } else if (k === "fish") {
        const c = Math.min(2, state.goals.fishCookedCount);
        pill.textContent = `3. FISH (${c}/2)`;
        if (c >= 2) pill.classList.add("done");
        else if (obj.key === "fish") pill.classList.add("active");
      } else if (k === "shelter") {
        if (state.goals.shelterBuilt) pill.classList.add("done");
        else if (obj.key === "shelter") pill.classList.add("active");
      }
    });

    // Hunger / Energy meter
    const h = Math.round(state.hunger);
    ui.hungerValue.textContent = `${h}%`;
    ui.hungerBarFill.style.width = `${h}%`;
    ui.hungerBarRole.setAttribute("aria-valuenow", String(h));
    ui.hungerBarFill.classList.remove("medium", "low");
    ui.hungerHint.classList.remove("urgent");

    if (h <= 0) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Low energy — slower speed! Eat!";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 35) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Getting hungry — press F to eat";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 65) {
      ui.hungerBarFill.classList.add("medium");
      ui.hungerHint.textContent = "Holding steady";
    } else {
      ui.hungerHint.textContent = "Full speed";
    }

    // Gear badges
    ui.toolAxe.classList.toggle("locked", !state.tools.axe);
    ui.toolRod.classList.toggle("locked", !state.tools.rod);

    // Inventory counts
    ui.invWood.textContent = String(state.inv.wood);
    ui.invLeaves.textContent = String(state.inv.leaves);
    ui.invRope.textContent = String(state.inv.rope);
    ui.invFish.textContent = String(state.inv.fish);
    ui.invCooked.textContent = String(state.inv.cookedFish);
    ui.invSnack.textContent = String(state.inv.snack);

    ui.btnEatCooked.disabled = state.inv.cookedFish <= 0;
    ui.btnEatSnack.disabled = state.inv.snack <= 0;

    // Interaction prompt
    if (state.mode === "playing" && state.fishing.active) {
      ui.interactPrompt.classList.remove("hidden");
      if (state.fishing.phase === "biting") {
        ui.interactPromptText.textContent = "FISH BITING! Press E to Reel In!";
      } else {
        ui.interactPromptText.textContent = "Waiting for a bite... (Move to cancel)";
      }
    } else if (state.mode === "playing" && state.nearbyInteractable) {
      ui.interactPrompt.classList.remove("hidden");
      ui.interactPromptText.textContent = state.nearbyInteractable.prompt;
    } else {
      ui.interactPrompt.classList.add("hidden");
    }
  }

  // --- Transition from Flight Crash to Island Gameplay ---
  function finishFlightToIsland(skipped = false) {
    state.mode = "playing";
    state.screenShake = skipped ? 0 : 0.45;
    ui.btnSkipFlight.classList.add("hidden");
    if (!skipped) {
      burstParticles(PLANE_WRECK.x + 28, PLANE_WRECK.y - 6, "#8c7a62", 22, 110);
      burstParticles(PLANE_WRECK.x + 15, PLANE_WRECK.y - 12, "#ff9f2e", 14, 90);
    }
    showToast("Touchdown on Castaway Cove! Head north to the campsite and open the Supply Crate.", "good", 4600);
    syncHUD();
  }

  // --- Flight Interstitial Update ---
  function updateFlight(dt) {
    const fl = state.flight;
    fl.elapsed += dt;
    fl.scrollX += (fl.phase === "crash" ? 110 : 280) * dt;
    if (fl.hitCooldown > 0) fl.hitCooldown = Math.max(0, fl.hitCooldown - dt);
    if (fl.lightningFlash > 0) fl.lightningFlash = Math.max(0, fl.lightningFlash - dt * 2.4);

    // Update rain streaks
    const rainIntensity = fl.phase === "takeoff" ? 0.35 : 1.0;
    for (const r of fl.rain) {
      r.x -= r.speed * 0.72 * dt;
      r.y += r.speed * dt;
      if (r.y > H + 20 || r.x < -30) {
        r.x = Math.random() * (W + 300);
        r.y = -20 - Math.random() * 80;
      }
    }

    // Update smoke & sparks behind plane
    for (let i = fl.smokePuffs.length - 1; i >= 0; i--) {
      const sp = fl.smokePuffs[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.r += 16 * dt;
      sp.life -= dt;
      if (sp.life <= 0) fl.smokePuffs.splice(i, 1);
    }
    for (let i = fl.sparks.length - 1; i >= 0; i--) {
      const sk = fl.sparks[i];
      sk.x += sk.vx * dt;
      sk.y += sk.vy * dt;
      sk.vy += 190 * dt;
      sk.life -= dt;
      if (sk.life <= 0) fl.sparks.splice(i, 1);
    }

    // Smoke trail when damaged or descending
    if (fl.engineSmoking && fl.phase !== "crash" && Math.random() < dt * 24) {
      fl.smokePuffs.push({
        x: fl.planeX - 24,
        y: fl.planeY + 4,
        vx: -180 - Math.random() * 60,
        vy: -18 + (Math.random() - 0.5) * 28,
        r: 7 + Math.random() * 5,
        life: 0.7,
        maxLife: 0.7,
        dark: true,
      });
      if (Math.random() < 0.45) {
        fl.sparks.push({
          x: fl.planeX - 18,
          y: fl.planeY + 4,
          vx: -190 - Math.random() * 90,
          vy: (Math.random() - 0.5) * 90,
          life: 0.35,
          maxLife: 0.35,
          color: Math.random() < 0.5 ? "#ff9f2e" : "#ffe066",
        });
      }
    }

    // Player flight steering (W/S/Up/Down + A/D/Left/Right)
    let ix = 0;
    let iy = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;

    if (fl.phase === "takeoff") {
      // Smooth takeoff climb out of NYC!
      const targetY = 265;
      fl.planeY += (targetY - fl.planeY) * dt * 0.95 + iy * 195 * dt;
      fl.planeX += ix * 170 * dt;
      fl.planeX = Math.max(120, Math.min(460, fl.planeX));
      fl.planeY = Math.max(85, Math.min(485, fl.planeY));
      fl.pitch = -0.14 + iy * 0.16;
      fl.statusBanner = "FLIGHT 407 // DEPARTING NEW YORK CITY";

      if (fl.elapsed >= 3.8) {
        fl.phase = "storm";
        fl.statusBanner = "ATLANTIC STORM FRONT — DODGE LIGHTNING CELLS!";
        sfx.playThunder();
        fl.lightningFlash = 0.7;
        syncHUD();
      }
    } else if (fl.phase === "storm") {
      // Responsive storm flying
      fl.planeX += ix * 235 * dt;
      fl.planeY += iy * 255 * dt;
      // Gentle storm turbulence
      fl.planeY += Math.sin(fl.elapsed * 5.2) * 28 * dt;
      fl.planeX = Math.max(110, Math.min(540, fl.planeX));
      fl.planeY = Math.max(80, Math.min(520, fl.planeY));
      fl.pitch = iy * 0.22 + Math.sin(fl.elapsed * 6) * 0.03;

      // Spawn dodgeable storm / lightning hazards
      fl.spawnTimer -= dt;
      if (fl.spawnTimer <= 0) {
        fl.spawnTimer = 0.95 + Math.random() * 0.45;
        fl.stormCells.push({
          x: W + 90,
          y: 95 + Math.random() * 390,
          r: 44 + Math.random() * 14,
          vx: -310 - Math.random() * 110,
          boltPhase: Math.random() * 6,
          hit: false,
        });
      }

      // Move & collide storm cells
      for (let i = fl.stormCells.length - 1; i >= 0; i--) {
        const c = fl.stormCells[i];
        c.x += c.vx * dt;
        c.boltPhase += dt * 8;
        if (!c.hit && fl.hitCooldown <= 0) {
          const dist = Math.hypot(fl.planeX - c.x, fl.planeY - c.y);
          if (dist < c.r + 20) {
            c.hit = true;
            fl.hitCooldown = 0.95;
            fl.engineIntegrity = Math.max(0, fl.engineIntegrity - 34);
            fl.engineSmoking = true;
            fl.lightningFlash = 1.0;
            state.screenShake = 0.4;
            sfx.playEngineHit();
            for (let k = 0; k < 14; k++) {
              fl.sparks.push({
                x: fl.planeX,
                y: fl.planeY,
                vx: (Math.random() - 0.5) * 280,
                vy: (Math.random() - 0.5) * 240,
                life: 0.45,
                maxLife: 0.45,
                color: "#ffd166",
              });
            }
          }
        }
        if (c.x < -140) fl.stormCells.splice(i, 1);
      }

      // Transition to final engine-failure descent toward the island
      if (fl.elapsed >= 12.2 || fl.engineIntegrity <= 0) {
        fl.phase = "descent";
        fl.engineIntegrity = 0;
        fl.engineSmoking = true;
        fl.lightningFlash = 1.0;
        state.screenShake = 0.45;
        fl.statusBanner = "⚠ MAYDAY! ENGINE LOST — GUIDE PLANE TO THE ISLAND BEACH!";
        sfx.playThunder();
        sfx.playEngineHit();
        syncHUD();
      }
    } else if (fl.phase === "descent") {
      // Move leftover storm cells away
      for (let i = fl.stormCells.length - 1; i >= 0; i--) {
        fl.stormCells[i].x -= 360 * dt;
        if (fl.stormCells[i].x < -140) fl.stormCells.splice(i, 1);
      }

      // Periodic cockpit warning beep
      fl.warningTimer -= dt;
      if (fl.warningTimer <= 0) {
        fl.warningTimer = 1.1;
        sfx.playWarningBeep();
      }

      // Island rises into view on the right!
      fl.islandX = Math.max(660, fl.islandX - 185 * dt);

      // Gravity pulls plane downward gently; player steers into the glowing beach landing zone!
      fl.planeX += (82 + ix * 160) * dt;
      fl.planeY += (68 + iy * 205) * dt;
      fl.planeX = Math.max(120, Math.min(W - 140, fl.planeX));
      fl.planeY = Math.max(95, Math.min(542, fl.planeY));
      fl.pitch = 0.16 + iy * 0.18;

      // Beach landing zone around x: islandX + 120, y: 508
      const beachY = 504;
      const reachedIsland = fl.planeX >= fl.islandX - 25 && fl.planeY >= beachY - 38;
      const hitWaterOrBeach = fl.planeY >= 522 && fl.islandX <= 740;

      if (reachedIsland || hitWaterOrBeach || fl.planeX > fl.islandX + 165) {
        fl.phase = "crash";
        fl.crashTimer = 0;
        fl.planeY = Math.min(516, Math.max(496, fl.planeY));
        state.screenShake = 0.7;
        fl.statusBanner = "TOUCHDOWN! BRACE FOR IMPACT!";
        sfx.playCrashLanding();
        for (let k = 0; k < 28; k++) {
          fl.sparks.push({
            x: fl.planeX + 12,
            y: fl.planeY + 10,
            vx: -120 + Math.random() * 260,
            vy: -60 - Math.random() * 190,
            life: 0.7 + Math.random() * 0.4,
            maxLife: 1.1,
            color: k % 2 === 0 ? "#d9b982" : "#ff9f2e",
          });
        }
        syncHUD();
      }
    } else if (fl.phase === "crash") {
      fl.crashTimer += dt;
      fl.planeX += Math.max(0, 140 * (1 - fl.crashTimer / 1.1)) * dt;
      fl.pitch = Math.min(0.28, fl.pitch + dt * 0.3);

      if (Math.random() < dt * 30 && fl.crashTimer < 1.0) {
        fl.smokePuffs.push({
          x: fl.planeX + 10,
          y: fl.planeY + 12,
          vx: -90 - Math.random() * 60,
          vy: -45 - Math.random() * 40,
          r: 10 + Math.random() * 8,
          life: 0.75,
          maxLife: 0.75,
          dark: false,
        });
      }

      if (fl.crashTimer >= 2.05) {
        finishFlightToIsland(false);
      }
    }
  }

  // --- Flight Interstitial Renderer ---
  function renderFlight() {
    const fl = state.flight;

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 14;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Dramatic dusk-to-storm sky gradient
    const stormFactor = fl.phase === "takeoff" ? Math.min(1, fl.elapsed / 4) : 1;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0, stormFactor > 0.6 ? "#070f19" : "#101e33");
    skyGrad.addColorStop(0.55, stormFactor > 0.6 ? "#132638" : "#223b57");
    skyGrad.addColorStop(1, stormFactor > 0.6 ? "#1b3647" : "#4d4b59");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Distant horizon amber dusk glow (fading as NYC recedes)
    if (fl.elapsed < 6.5) {
      const glowA = Math.max(0, 1 - fl.elapsed / 6.5) * 0.45;
      const g = ctx.createLinearGradient(0, 320, 0, 540);
      g.addColorStop(0, "rgba(255, 130, 55, 0)");
      g.addColorStop(1, `rgba(255, 130, 55, ${glowA.toFixed(2)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 320, W, 220);
    }

    // 2. NYC Skyline receding to the left during takeoff & early storm
    const nycOffset = -fl.scrollX * 0.42;
    if (nycOffset > -950) {
      ctx.save();
      ctx.translate(nycOffset, 0);

      // Runway strip behind NYC
      ctx.fillStyle = "#121a21";
      ctx.fillRect(0, 500, 760, 26);
      for (let rx = 20; rx < 740; rx += 42) {
        ctx.fillStyle = rx % 84 === 0 ? "#ffbe4f" : "#64d8ff";
        ctx.fillRect(rx, 511, 16, 4);
      }

      // Brooklyn Bridge silhouette on right side of NYC
      ctx.strokeStyle = "#0e1924";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(640, 505);
      ctx.lineTo(640, 412);
      ctx.moveTo(765, 505);
      ctx.lineTo(765, 412);
      ctx.moveTo(600, 488);
      ctx.lineTo(820, 488);
      ctx.stroke();

      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(640, 416);
      ctx.quadraticCurveTo(702, 476, 765, 416);
      ctx.stroke();

      // Skyscrapers
      for (const b of NYC_BUILDINGS) {
        const bx = b.x;
        const by = 505 - b.h;
        ctx.fillStyle = "#0b141e";
        ctx.fillRect(bx, by, b.w, b.h);

        if (b.style === "empire") {
          ctx.fillRect(bx + 10, by - 26, b.w - 20, 26);
          ctx.fillRect(bx + 20, by - 46, b.w - 40, 20);
        } else if (b.style === "chrysler") {
          ctx.beginPath();
          ctx.moveTo(bx + 4, by);
          ctx.lineTo(bx + b.w / 2, by - 36);
          ctx.lineTo(bx + b.w - 4, by);
          ctx.closePath();
          ctx.fill();
        } else if (b.style === "wtc") {
          ctx.fillStyle = "#102030";
          ctx.beginPath();
          ctx.moveTo(bx, by + b.h);
          ctx.lineTo(bx + 8, by);
          ctx.lineTo(bx + b.w - 8, by);
          ctx.lineTo(bx + b.w, by + b.h);
          ctx.closePath();
          ctx.fill();
        }

        if (b.spire) {
          ctx.strokeStyle = "#4c6a80";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx + b.w / 2, by - (b.style === "empire" ? 46 : b.style === "chrysler" ? 36 : 0));
          ctx.lineTo(bx + b.w / 2, by - (b.style === "empire" ? 80 : 62));
          ctx.stroke();
          // Blinking aviation beacon
          if (Math.sin(state.time * 6 + bx) > 0) {
            ctx.fillStyle = "#ff4d4d";
            ctx.beginPath();
            ctx.arc(bx + b.w / 2, by - (b.style === "empire" ? 80 : 62), 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Lit office windows
        ctx.fillStyle = "rgba(255, 214, 130, 0.55)";
        for (let wy = by + 12; wy < 495; wy += 14) {
          for (let wx = bx + 6; wx < bx + b.w - 8; wx += 10) {
            if (((wx * 13 + wy * 7) % 11) > 4) {
              ctx.fillRect(wx, wy, 5, 6);
            }
          }
        }
      }

      // Subtle NYC label on horizon
      ctx.fillStyle = "rgba(255, 210, 140, 0.7)";
      ctx.font = "800 12px 'Segoe UI', sans-serif";
      ctx.fillText("NEW YORK CITY", 275, 535);
      ctx.restore();
    }

    // 3. Dark rolling Atlantic ocean below
    const oceanY = 515;
    const seaGrad = ctx.createLinearGradient(0, oceanY, 0, H);
    seaGrad.addColorStop(0, "#0e2f42");
    seaGrad.addColorStop(1, "#061520");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, oceanY, W, H - oceanY);

    ctx.strokeStyle = "rgba(155, 215, 235, 0.25)";
    ctx.lineWidth = 2.5;
    for (let row = 0; row < 4; row++) {
      const wy = oceanY + 14 + row * 32;
      for (let i = 0; i < 12; i++) {
        const wx = ((i * 120 - fl.scrollX * (0.8 + row * 0.2)) % (W + 140) + (W + 140)) % (W + 140) - 70;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 24, wy - 7, wx + 48, wy);
        ctx.stroke();
      }
    }

    // 4. Castaway Cove Island approaching on right during Descent & Crash
    if (fl.phase === "descent" || fl.phase === "crash") {
      ctx.save();
      ctx.translate(fl.islandX, 518);

      // Dark jungle silhouette ridge
      ctx.fillStyle = "#163322";
      ctx.beginPath();
      ctx.moveTo(-40, 2);
      ctx.quadraticCurveTo(80, -82, 220, -68);
      ctx.quadraticCurveTo(350, -52, 460, 4);
      ctx.closePath();
      ctx.fill();

      // Silhouetted palm trees on the island ridge
      const ridgePalms = [40, 115, 195, 290, 360];
      for (const px of ridgePalms) {
        ctx.strokeStyle = "#0d2216";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(px, -36);
        ctx.quadraticCurveTo(px - 6, -65, px + 4, -84);
        ctx.stroke();
        for (let a = 0; a < 5; a++) {
          const ang = -2.6 + a * 0.62;
          ctx.beginPath();
          ctx.moveTo(px + 4, -84);
          ctx.lineTo(px + 4 + Math.cos(ang) * 20, -84 + Math.sin(ang) * 14);
          ctx.stroke();
        }
      }

      // Sandy crash-landing beach strip
      ctx.fillStyle = "#b59668";
      ctx.beginPath();
      ctx.ellipse(160, 4, 210, 22, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      // Glowing amber emergency landing marker on beach
      if (fl.phase === "descent") {
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 10);
        ctx.strokeStyle = `rgba(255, 165, 45, ${(0.45 + pulse * 0.55).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(90, -2, 85, 16, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "#ffc86b";
        ctx.font = "900 13px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▼ LAND ON BEACH ▼", 90, -28 - pulse * 5);
      }

      ctx.restore();
    }

    // 5. Storm Clouds & Lightning Cells (Obstacles)
    for (const c of fl.stormCells) {
      ctx.save();
      ctx.translate(c.x, c.y);

      // Threat glow ring
      ctx.strokeStyle = "rgba(255, 175, 65, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, c.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Brooding dark thundercloud puffs
      ctx.fillStyle = "#192633";
      ctx.beginPath();
      ctx.arc(-18, 4, c.r * 0.55, 0, Math.PI * 2);
      ctx.arc(16, 6, c.r * 0.52, 0, Math.PI * 2);
      ctx.arc(0, -10, c.r * 0.62, 0, Math.PI * 2);
      ctx.fill();

      // Crackling electric lightning bolt inside cloud
      if (Math.sin(c.boltPhase) > -0.25) {
        ctx.strokeStyle = "#8ce8ff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(4, -20);
        ctx.lineTo(-8, -2);
        ctx.lineTo(5, 2);
        ctx.lineTo(-10, 26);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. Smoke puffs & sparks
    for (const sp of fl.smokePuffs) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, (sp.life / sp.maxLife) * 0.65);
      ctx.fillStyle = sp.dark ? "#202a33" : "#bfa378";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const sk of fl.sparks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sk.life / sk.maxLife);
      ctx.fillStyle = sk.color;
      ctx.beginPath();
      ctx.arc(sk.x, sk.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Player Bush / Cargo Plane
    ctx.save();
    ctx.translate(fl.planeX, fl.planeY);
    ctx.rotate(fl.pitch);

    // Tail fin
    ctx.fillStyle = "#2b3b47";
    ctx.strokeStyle = "#8ca7ba";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-36, -2);
    ctx.lineTo(-46, -22);
    ctx.lineTo(-32, -22);
    ctx.lineTo(-20, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Main fuselage
    ctx.fillStyle = "#485d6e";
    ctx.beginPath();
    ctx.moveTo(-38, -4);
    ctx.lineTo(26, -10);
    ctx.quadraticCurveTo(44, -6, 44, 4);
    ctx.quadraticCurveTo(36, 12, -28, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tactical orange stripe along fuselage
    ctx.fillStyle = "#ff8c2e";
    ctx.fillRect(-28, 0, 58, 4);

    // Cockpit glass
    ctx.fillStyle = "#79d8f5";
    ctx.beginPath();
    ctx.moveTo(8, -8);
    ctx.lineTo(25, -8);
    ctx.lineTo(31, -2);
    ctx.lineTo(8, -2);
    ctx.closePath();
    ctx.fill();

    // Wing + strut
    ctx.fillStyle = "#334756";
    ctx.fillRect(-10, -14, 24, 5);

    // Spinning front propeller blur
    ctx.strokeStyle = "rgba(220, 240, 255, 0.78)";
    ctx.lineWidth = 3;
    const propH = fl.phase === "crash" ? 8 : 16 + Math.sin(state.time * 65) * 6;
    ctx.beginPath();
    ctx.moveTo(45, -propH);
    ctx.lineTo(45, propH);
    ctx.stroke();

    // Blinking red wingtip strobe
    if (Math.sin(state.time * 10) > 0) {
      ctx.fillStyle = "#ff4d4d";
      ctx.beginPath();
      ctx.arc(-2, -13, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 8. Slanting Storm Rain
    ctx.strokeStyle = fl.phase === "takeoff" ? "rgba(180, 220, 245, 0.16)" : "rgba(185, 225, 248, 0.34)";
    ctx.lineWidth = 1.5;
    for (const r of fl.rain) {
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.55, r.y + r.len);
      ctx.stroke();
    }

    // 9. Lightning screen flash
    if (fl.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(215, 240, 255, ${(fl.lightningFlash * 0.45).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 10. Sleek Cockpit Flight Telemetry Overlay
    ctx.fillStyle = "rgba(9, 17, 24, 0.78)";
    ctx.strokeStyle = fl.phase === "descent" ? "#f0544f" : "#3a566b";
    ctx.lineWidth = 2;
    drawRoundedRect(18, 16, 430, 56, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = fl.phase === "descent" ? "#ff7675" : "#ffba52";
    ctx.font = "900 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(fl.statusBanner, 32, 37);

    // Engine Integrity Bar inside flight HUD
    const engPct = Math.round(fl.engineIntegrity);
    ctx.fillStyle = "#9ab3c4";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText(`ENGINE: ${engPct}%`, 32, 57);

    ctx.fillStyle = "#0d1a24";
    drawRoundedRect(118, 47, 150, 11, 5);
    ctx.fill();
    ctx.fillStyle = engPct > 60 ? "#38c97a" : engPct > 25 ? "#ff9f2e" : "#f0544f";
    drawRoundedRect(120, 49, Math.max(0, 146 * (engPct / 100)), 7, 3);
    ctx.fill();

    ctx.fillStyle = "#bfe3f7";
    ctx.fillText("WASD / ARROWS TO FLY", 285, 57);

    // Crash fadeout transition
    if (fl.phase === "crash" && fl.crashTimer > 0.65) {
      const fade = Math.min(1, (fl.crashTimer - 0.65) / 1.25);
      ctx.fillStyle = `rgba(6, 12, 18, ${fade.toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);

      if (fade > 0.35) {
        ctx.fillStyle = `rgba(240, 248, 255, ${Math.min(1, (fade - 0.35) * 2).toFixed(2)})`;
        ctx.font = "900 28px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CASTAWAY COVE — DAY 1", W / 2, H / 2 - 10);
        ctx.fillStyle = `rgba(255, 168, 66, ${Math.min(1, (fade - 0.35) * 2).toFixed(2)})`;
        ctx.font = "700 16px 'Segoe UI', sans-serif";
        ctx.fillText("You made it to shore. Prepare to survive your first night.", W / 2, H / 2 + 22);
      }
    }

    ctx.restore();
  }

  // --- Eating Food ---
  function eatFood(preferred = "auto") {
    if (state.mode !== "playing") return;

    let type = preferred;
    if (type === "auto") {
      if (state.inv.snack > 0) type = "snack";
      else if (state.inv.cookedFish > 0) type = "cooked";
      else type = "none";
    }

    if (type === "snack" && state.inv.snack > 0) {
      state.inv.snack -= 1;
      state.hunger = Math.min(100, state.hunger + 45);
      state.player.hungerWarned = false;
      sfx.playEat();
      burstParticles(state.player.x, state.player.y - 10, "#ffba52", 10, 60);
      addFloatingText(state.player.x, state.player.y - 24, "+45% ENERGY", "#79eba8");
      showToast("Ate ration bar! Energy restored.", "good");
      syncHUD();
      return;
    }

    if (type === "cooked" && state.inv.cookedFish > 0) {
      state.inv.cookedFish -= 1;
      state.hunger = Math.min(100, state.hunger + 65);
      state.player.hungerWarned = false;
      sfx.playEat();
      burstParticles(state.player.x, state.player.y - 10, "#ff9f2e", 12, 65);
      addFloatingText(state.player.x, state.player.y - 24, "+65% ENERGY", "#79eba8");
      showToast("Solid meal! Grilled fish restored your stamina.", "good");
      syncHUD();
      return;
    }

    sfx.playHint();
    showToast("No ready-to-eat food yet! Loot the Supply Crate or cook a fish at the campfire.", "warn");
  }

  // --- Win Condition Check ---
  function checkWinCondition() {
    const g = state.goals;
    if (
      !state.wonOnce &&
      g.crateOpened &&
      g.rodCrafted &&
      g.fishCookedCount >= 2 &&
      g.shelterBuilt
    ) {
      state.wonOnce = true;
      state.mode = "won";
      sfx.playWin();
      burstParticles(state.stations.shelter.x, state.stations.shelter.y - 10, "#ffba52", 24, 120);
      burstParticles(state.stations.campfire.x, state.stations.campfire.y - 10, "#ff7630", 18, 100);
      syncHUD();
      setTimeout(() => {
        if (state.mode === "won") {
          ui.winScreen.classList.remove("hidden");
        }
      }, 650);
    }
  }

  // --- Find Closest Interactable (including 360° Shoreline Fishing!) ---
  function findNearbyInteractable() {
    const px = state.player.x;
    const py = state.player.y;
    const candidates = [];

    function consider(obj, distLimit, type, prompt, priorityBonus = 0) {
      const d = Math.hypot(px - obj.x, py - obj.y);
      if (d <= distLimit) {
        candidates.push({ obj, dist: d - priorityBonus, type, prompt });
      }
    }

    // 1. Supply Crate
    const crate = state.stations.crate;
    if (!crate.opened) {
      consider(crate, 66, "crate", "Open Supply Crate", 15);
    }

    // 2. Crafting Stump (Fishing Rod)
    const bench = state.stations.craftBench;
    if (!state.goals.rodCrafted) {
      const canCraft = state.inv.wood >= 1 && state.inv.rope >= 1;
      consider(
        bench,
        66,
        "craftRod",
        canCraft
          ? "Craft Fishing Rod (1 Wood + 1 Rope)"
          : "Crafting Stump — Need 1 Wood + 1 Rope",
        10
      );
    }

    // 3. Campfire
    const fire = state.stations.campfire;
    if (fire.cooking) {
      consider(fire, 68, "campfireBusy", "Fish is cooking on the fire...", 8);
    } else if (state.inv.fish > 0) {
      consider(fire, 68, "cookFish", "Cook Fish on Campfire", 15);
    } else {
      consider(fire, 60, "campfireIdle", "Campfire — Catch fish anywhere on the shore to cook here");
    }

    // 4. Shelter Spot
    const shelter = state.stations.shelter;
    if (!shelter.built && !shelter.building) {
      const canBuild = state.inv.wood >= 4 && state.inv.leaves >= 3;
      consider(
        shelter,
        78,
        "buildShelter",
        canBuild
          ? "Build Survival Shelter (4 Wood + 3 Palm Leaves)"
          : "Shelter Spot — Need 4 Wood + 3 Palm Leaves",
        10
      );
    }

    // 5. Marked Palm Trees
    for (const tree of state.trees) {
      if (!tree.harvested) {
        consider(
          tree,
          60,
          "tree",
          state.tools.axe ? "Chop Tree (+1 Wood)" : "Marked Tree (Need Axe from Crate)"
        );
      }
    }

    // 6. Driftwood
    for (const dw of state.driftwood) {
      if (!dw.harvested) {
        consider(
          dw,
          56,
          "driftwood",
          state.tools.axe ? "Salvage Driftwood (+1 Wood)" : "Driftwood (Need Axe from Crate)",
          6
        );
      }
    }

    // 7. Leafy Jungle Plants
    for (const lp of state.leafPlants) {
      if (!lp.harvested) {
        consider(lp, 56, "leaf", "Harvest Palm Leaves (+1 Palm Leaf)", 4);
      }
    }

    // 8. 360-Degree Shoreline Fishing! Available anywhere near coastal water
    const castTarget = findWaterCastTarget(px, py, state.player.facingX, state.player.facingY);
    if (castTarget) {
      candidates.push({
        obj: { x: castTarget.bobberX, y: castTarget.bobberY, castTarget },
        dist: 48, // Yields to immediately adjacent driftwood/trees, wins whenever standing on shore/pier!
        type: "fish",
        prompt: state.tools.rod
          ? castTarget.onPier
            ? "Cast Fishing Line from Pier"
            : "Cast Fishing Line into the Ocean"
          : "Shoreline — Craft a Fishing Rod at the campsite to fish here!",
      });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates[0];
  }

  // --- Handle E Interaction ---
  function handleInteract() {
    if (state.mode !== "playing") return;

    if (state.fishing.active) {
      if (state.fishing.phase === "biting") {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        state.inv.fish += 1;
        sfx.playCatch();
        burstParticles(state.fishing.bobberX, state.fishing.bobberY, "#8ce8ff", 16, 95);
        addFloatingText(state.player.x, state.player.y - 26, "+1 RAW FISH!", "#79eba8");
        showToast("Nice catch! Take the fish back to the campfire to cook it.", "good");
        syncHUD();
      } else {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        sfx.playSplash();
        showToast("Reeled too early! Wait for the bobber to plunge and say 'FISH BITING!', then press E.", "normal");
        syncHUD();
      }
      return;
    }

    const target = state.nearbyInteractable;
    if (!target) return;

    const p = state.player;
    const obj = target.obj;
    const dx = obj.x - p.x;
    const dy = obj.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    p.facingX = dx / len;
    p.facingY = dy / len;

    switch (target.type) {
      case "crate": {
        obj.opened = true;
        state.goals.crateOpened = true;
        state.tools.axe = true;
        state.inv.rope += 1;
        state.inv.snack += 1;
        state.inv.wood += 2;
        sfx.playOpenCrate();
        burstParticles(obj.x, obj.y - 6, "#ffba52", 18, 85);
        addFloatingText(obj.x, obj.y - 24, "+AXE, +1 ROPE, +1 SNACK, +2 WOOD", "#ffcf70");
        showToast("Supply Crate looted! Got Survival Axe, 1 Rope, 1 Ration Snack, and 2 Wood.", "good", 4500);
        checkWinCondition();
        syncHUD();
        break;
      }

      case "craftRod": {
        if (state.inv.wood >= 1 && state.inv.rope >= 1) {
          state.inv.wood -= 1;
          state.inv.rope -= 1;
          state.tools.rod = true;
          state.goals.rodCrafted = true;
          p.actionAnim = 0.35;
          p.actionType = "craft";
          sfx.playCraft();
          burstParticles(obj.x, obj.y - 8, "#38c97a", 16, 85);
          addFloatingText(obj.x, obj.y - 24, "CRAFTED FISHING ROD!", "#79eba8");
          showToast("Fishing Rod crafted! Walk to ANY shoreline around the island (360°) and press E to fish!", "good", 4500);
          checkWinCondition();
        } else {
          sfx.playHint();
          const needW = Math.max(0, 1 - state.inv.wood);
          const needR = Math.max(0, 1 - state.inv.rope);
          const bits = [];
          if (needW) bits.push("1 Wood");
          if (needR) bits.push("1 Rope");
          showToast(`Need ${bits.join(" and ")} to craft the Fishing Rod. Check the Supply Crate!`, "warn");
        }
        syncHUD();
        break;
      }

      case "tree": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("You need the Survival Axe first! Open the Supply Crate at the campsite.", "warn");
          return;
        }
        obj.harvested = true;
        obj.shake = 0.35;
        state.inv.wood += 1;
        p.actionAnim = 0.32;
        p.actionType = "chop";
        state.screenShake = 0.12;
        sfx.playChop();
        burstParticles(obj.x, obj.y - 10, "#9c6d3e", 12, 85);
        burstParticles(obj.x, obj.y - 24, "#3b804e", 8, 70);
        addFloatingText(obj.x, obj.y - 26, "+1 WOOD", "#ffcf70");
        showToast(`Chopped timber! Wood: ${state.inv.wood}`, "good", 2400);
        syncHUD();
        break;
      }

      case "driftwood": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("You need the Survival Axe first! Open the Supply Crate at the campsite.", "warn");
          return;
        }
        obj.harvested = true;
        state.inv.wood += 1;
        p.actionAnim = 0.32;
        p.actionType = "chop";
        sfx.playChop();
        burstParticles(obj.x, obj.y - 4, "#a67e52", 12, 75);
        addFloatingText(obj.x, obj.y - 22, "+1 WOOD", "#ffcf70");
        showToast(`Salvaged coastal driftwood! Wood: ${state.inv.wood}`, "good", 2400);
        syncHUD();
        break;
      }

      case "leaf": {
        obj.harvested = true;
        state.inv.leaves += 1;
        p.actionAnim = 0.28;
        p.actionType = "gather";
        sfx.playLeaf();
        burstParticles(obj.x, obj.y - 6, "#3fb868", 12, 70);
        addFloatingText(obj.x, obj.y - 22, "+1 PALM LEAF", "#79eba8");
        showToast(`Harvested palm fronds! Palm Leaves: ${state.inv.leaves}`, "good", 2400);
        syncHUD();
        break;
      }

      case "fish": {
        if (!state.tools.rod) {
          sfx.playHint();
          showToast("Craft a Fishing Rod at the campsite first (1 Wood + 1 Rope)!", "warn");
          return;
        }
        const ct = obj.castTarget;
        p.facingX = ct.dirX;
        p.facingY = ct.dirY;
        state.fishing.active = true;
        state.fishing.phase = "waiting";
        // Slightly quicker bites on the pier as a cool bonus, fast everywhere
        const baseWait = ct.onPier ? 1.3 : 1.65;
        state.fishing.timer = baseWait + Math.random() * 1.5;
        state.fishing.bobberX = ct.bobberX;
        state.fishing.bobberY = ct.bobberY;
        state.fishing.dirX = ct.dirX;
        state.fishing.dirY = ct.dirY;
        sfx.playSplash();
        addRipple(ct.bobberX, ct.bobberY, 30);
        showToast("Line cast! Watch the bobber and press E when a fish bites.", "normal", 2400);
        syncHUD();
        break;
      }

      case "cookFish": {
        if (state.inv.fish > 0 && !obj.cooking) {
          state.inv.fish -= 1;
          obj.cooking = true;
          obj.cookProgress = 0;
          sfx.playCookStart();
          burstParticles(obj.x, obj.y - 10, "#ff8c2e", 10, 55);
          showToast("Grilling fish over the campfire...", "normal", 2400);
          syncHUD();
        }
        break;
      }

      case "campfireIdle": {
        sfx.playHint();
        showToast("Campfire ready. Catch a fish from any shoreline around the island, then bring it here to cook!", "normal");
        break;
      }

      case "campfireBusy": {
        showToast("Your fish is almost done sizzling!", "normal", 1800);
        break;
      }

      case "buildShelter": {
        if (state.inv.wood >= 4 && state.inv.leaves >= 3) {
          state.inv.wood -= 4;
          state.inv.leaves -= 3;
          obj.building = true;
          obj.buildProgress = 0;
          p.actionAnim = 0.5;
          p.actionType = "build";
          sfx.playBuild();
          burstParticles(obj.x, obj.y - 8, "#c99b5e", 16, 85);
          showToast("Constructing island shelter...", "normal", 2200);
        } else {
          sfx.playHint();
          const needW = Math.max(0, 4 - state.inv.wood);
          const needL = Math.max(0, 3 - state.inv.leaves);
          const parts = [];
          if (needW > 0) parts.push(`${needW} more Wood`);
          if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
          showToast(`Shelter requires 4 Wood + 3 Palm Leaves. Need ${parts.join(" and ")}.`, "warn", 3800);
        }
        syncHUD();
        break;
      }
    }
  }

  // --- Collision Obstacles ---
  function getSolidObstacles() {
    const obs = [];
    for (const r of ROCKS) obs.push({ x: r.x, y: r.y, r: r.r * 0.8 });
    for (const sp of SCENIC_PALMS) obs.push({ x: sp.x, y: sp.y, r: 12 });
    for (const t of state.trees) obs.push({ x: t.x, y: t.y, r: 12 });
    obs.push({ x: PLANE_WRECK.x, y: PLANE_WRECK.y, r: 28 });
    obs.push({ x: state.stations.crate.x, y: state.stations.crate.y, r: 17 });
    obs.push({ x: state.stations.craftBench.x, y: state.stations.craftBench.y, r: 16 });
    obs.push({ x: state.stations.campfire.x, y: state.stations.campfire.y, r: 17 });
    if (state.stations.shelter.built) {
      obs.push({ x: state.stations.shelter.x, y: state.stations.shelter.y, r: 28 });
    }
    return obs;
  }

  // --- Main Update Loop ---
  function update(dt) {
    state.time += dt;
    if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.4);

    if (state.mode === "flight") {
      updateFlight(dt);
      return;
    }

    // Nightfall shift after winning
    const targetTwilight = state.wonOnce ? 1 : 0;
    state.twilightProgress += (targetTwilight - state.twilightProgress) * Math.min(1, dt * 1.4);

    // Animate sharks
    for (const s of state.sharks) {
      s.angle += s.speed * dt;
      const nx = s.cx + Math.cos(s.angle) * s.rx;
      const ny = s.cy + Math.sin(s.angle) * s.ry;
      s.dir = Math.atan2(ny - s.y, nx - s.x);
      s.x = nx;
      s.y = ny;
    }

    for (const f of state.lagoonFish) {
      f.angle += f.speed * dt;
    }

    // Rising smoke from crashed plane on South Beach
    if (Math.random() < dt * 4.5) {
      state.particles.push({
        x: PLANE_WRECK.x + 16 + (Math.random() - 0.5) * 8,
        y: PLANE_WRECK.y - 8,
        vx: -10 + (Math.random() - 0.5) * 14,
        vy: -26 - Math.random() * 16,
        r: 4 + Math.random() * 4,
        color: "rgba(35, 42, 48, 0.55)",
        life: 0.9,
        maxLife: 0.9,
      });
    }

    // Update particles, floating text, ripples
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 45 * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) state.floatingTexts.splice(i, 1);
    }

    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.life -= dt;
      const p = 1 - rp.life / rp.maxLife;
      rp.r = 4 + (rp.maxR - 4) * p;
      if (rp.life <= 0) state.ripples.splice(i, 1);
    }

    for (const t of state.trees) {
      if (t.shake > 0) t.shake = Math.max(0, t.shake - dt);
    }

    if (state.mode !== "playing") return;

    const p = state.player;
    if (p.actionAnim > 0) p.actionAnim = Math.max(0, p.actionAnim - dt);
    if (p.sharkSlowTimer > 0) p.sharkSlowTimer = Math.max(0, p.sharkSlowTimer - dt);
    if (p.sharkImmunity > 0) p.sharkImmunity = Math.max(0, p.sharkImmunity - dt);

    // Forgiving energy / hunger drain
    if (!state.wonOnce) {
      state.hunger = Math.max(0, state.hunger - 0.52 * dt);
      if (state.hunger < 30 && !p.hungerWarned) {
        p.hungerWarned = true;
        showToast("Energy running low! Press F or click your Snack / Cooked Fish to eat.", "warn", 4200);
      }
    }

    // Campfire cooking
    const fire = state.stations.campfire;
    if (fire.cooking) {
      fire.cookProgress += dt / fire.cookDuration;
      if (Math.random() < dt * 8) {
        state.particles.push({
          x: fire.x + (Math.random() - 0.5) * 14,
          y: fire.y - 14,
          vx: (Math.random() - 0.5) * 12,
          vy: -36 - Math.random() * 18,
          r: 3 + Math.random() * 2.5,
          color: "rgba(255, 220, 170, 0.78)",
          life: 0.55,
          maxLife: 0.55,
        });
      }
      if (fire.cookProgress >= 1) {
        fire.cooking = false;
        fire.cookProgress = 0;
        state.inv.cookedFish += 1;
        state.goals.fishCookedCount += 1;
        sfx.playCookDone();
        burstParticles(fire.x, fire.y - 12, "#ff9f2e", 14, 75);
        addFloatingText(fire.x, fire.y - 26, "+1 COOKED FISH!", "#ffcf70");
        const c = state.goals.fishCookedCount;
        if (c < 2) {
          showToast(`Grilled fish ready! (${c}/2 cooked — catch & cook 1 more)`, "good", 3800);
        } else if (c === 2) {
          showToast("Both fish cooked! Dinner is locked in.", "good", 3800);
        } else {
          showToast("Extra grilled fish ready!", "good", 2800);
        }
        checkWinCondition();
      }
    }

    // Shelter building
    const shelter = state.stations.shelter;
    if (shelter.building) {
      shelter.buildProgress += dt / shelter.buildDuration;
      if (Math.random() < dt * 10) {
        burstParticles(
          shelter.x + (Math.random() - 0.5) * 34,
          shelter.y + (Math.random() - 0.5) * 20,
          "#bfa071",
          2,
          40
        );
      }
      if (shelter.buildProgress >= 1) {
        shelter.building = false;
        shelter.built = true;
        state.goals.shelterBuilt = true;
        if (Math.hypot(p.x - shelter.x, p.y - shelter.y) < p.r + 34) {
          p.x = shelter.x;
          p.y = shelter.y + 48;
        }
        sfx.playCraft();
        burstParticles(shelter.x, shelter.y - 10, "#38c97a", 20, 95);
        addFloatingText(shelter.x, shelter.y - 32, "SHELTER COMPLETE!", "#79eba8");
        showToast("Survival shelter built! Base is secured for the night.", "good", 4200);
        checkWinCondition();
      }
    }

    // Fishing state machine
    if (state.fishing.active) {
      state.fishing.ripplePhase += dt;
      if (state.fishing.phase === "waiting") {
        state.fishing.timer -= dt;
        if (Math.random() < dt * 1.6) {
          addRipple(state.fishing.bobberX, state.fishing.bobberY, 22);
        }
        if (state.fishing.timer <= 0) {
          state.fishing.phase = "biting";
          state.fishing.timer = state.fishing.biteWindow;
          sfx.playBite();
          addRipple(state.fishing.bobberX, state.fishing.bobberY, 38);
          burstParticles(state.fishing.bobberX, state.fishing.bobberY, "#c2f0ff", 10, 65);
        }
      } else if (state.fishing.phase === "biting") {
        state.fishing.timer -= dt;
        if (Math.random() < dt * 5) {
          addRipple(state.fishing.bobberX, state.fishing.bobberY, 32);
        }
        if (state.fishing.timer <= 0) {
          state.fishing.active = false;
          state.fishing.phase = "idle";
          sfx.playSplash();
          showToast("Fish slipped the hook! Press E to cast again.", "normal", 2800);
        }
      }
    }

    // Movement input
    let ix = 0;
    let iy = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;

    if ((ix !== 0 || iy !== 0) && state.fishing.active) {
      state.fishing.active = false;
      state.fishing.phase = "idle";
    }

    let vx = 0;
    let vy = 0;

    if (p.knockTimer > 0) {
      p.knockTimer = Math.max(0, p.knockTimer - dt);
      vx = p.knockVX;
      vy = p.knockVY;
      p.moving = false;
    } else if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
      p.facingX = ix;
      p.facingY = iy;

      let speed = 200;
      if (state.hunger <= 0) speed *= 0.62;
      if (p.sharkSlowTimer > 0) speed *= 0.58;
      if (p.wading) speed *= 0.85;

      vx = ix * speed;
      vy = iy * speed;
      p.moving = true;
      p.walkPhase += dt * (speed * 0.065);
    } else {
      p.moving = false;
    }

    const obstacles = getSolidObstacles();
    function tryMove(nx, ny) {
      if (!isWalkable(nx, ny)) return false;
      for (const ob of obstacles) {
        if (Math.hypot(nx - ob.x, ny - ob.y) < p.r + ob.r) return false;
      }
      return true;
    }

    const nextX = p.x + vx * dt;
    const nextY = p.y + vy * dt;
    if (tryMove(nextX, p.y)) p.x = nextX;
    if (tryMove(p.x, nextY)) p.y = nextY;

    const terrain = getTerrainAt(p.x, p.y);
    p.wading = terrain === "shallow";
    if (p.wading && p.moving && Math.random() < dt * 7) {
      addRipple(p.x, p.y + 8, 18);
    }

    // Shark bump check (never while safely on the pier)
    if (!isOnPier(p.x, p.y, 4) && p.sharkImmunity <= 0) {
      for (const s of state.sharks) {
        const dist = Math.hypot(p.x - s.x, p.y - s.y);
        if (dist < 44) {
          const toShoreX = 500 - p.x;
          const toShoreY = 340 - p.y;
          const len = Math.hypot(toShoreX, toShoreY) || 1;
          p.knockVX = (toShoreX / len) * 255;
          p.knockVY = (toShoreY / len) * 255;
          p.knockTimer = 0.34;
          p.sharkSlowTimer = 2.6;
          p.sharkImmunity = 2.2;
          state.screenShake = 0.28;
          sfx.playSharkBump();
          burstParticles(p.x, p.y, "#9be8ff", 16, 95);
          addRipple(p.x, p.y, 40);
          addFloatingText(p.x, p.y - 24, "SHARK BUMP!", "#7ee2ff");
          showToast("Whoa! A shark bumped you back toward shore! (Slowed briefly)", "warn", 3400);
          break;
        }
      }
    }

    state.nearbyInteractable = findNearbyInteractable();
    syncHUD();
  }

  // --- Drawing Helpers ---
  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawWorldBackground() {
    // 1. Deep moody slate-navy Atlantic ocean
    const oceanGrad = ctx.createLinearGradient(0, 0, W, H);
    oceanGrad.addColorStop(0, "#0b2738");
    oceanGrad.addColorStop(0.5, "#10384c");
    oceanGrad.addColorStop(1, "#092130");
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, W, H);

    // Animated choppy ocean swell lines
    ctx.strokeStyle = "rgba(155, 215, 235, 0.14)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let row = 0; row < 11; row++) {
      for (let col = 0; col < 10; col++) {
        const wx = ((col * 124 + row * 48 + state.time * 18) % (W + 80)) - 40;
        const wy = 28 + row * 60 + Math.sin(state.time * 1.8 + col) * 4;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 14, wy - 4, wx + 28, wy);
        ctx.stroke();
      }
    }

    // 2. Moody teal coastal shallows
    const foamPulse = Math.sin(state.time * 2.3) * 4;
    ctx.save();
    ctx.fillStyle = "#1d6070";
    ctx.beginPath();
    ctx.ellipse(470, 336, 418 + foamPulse, 266 + foamPulse * 0.7, 0, 0, Math.PI * 2);
    ctx.ellipse(735, 170, 184 + foamPulse * 0.6, 102 + foamPulse * 0.5, 0, 0, Math.PI * 2);
    ctx.ellipse(745, 506, 192 + foamPulse * 0.6, 102 + foamPulse * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp coastal seafoam break
    ctx.fillStyle = "rgba(195, 230, 240, 0.25)";
    ctx.beginPath();
    ctx.ellipse(470, 336, 400 + foamPulse * 0.5, 252 + foamPulse * 0.4, 0, 0, Math.PI * 2);
    ctx.ellipse(735, 170, 172, 92, 0, 0, Math.PI * 2);
    ctx.ellipse(745, 506, 182, 92, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Weathered wet & dry coastal sand
    ctx.fillStyle = "#967d58";
    ctx.beginPath();
    ctx.ellipse(470, 336, 390, 244, 0, 0, Math.PI * 2);
    ctx.ellipse(735, 170, 164, 85, 0, 0, Math.PI * 2);
    ctx.ellipse(745, 506, 174, 85, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#b89b6e";
    ctx.beginPath();
    ctx.ellipse(466, 334, 372, 230, 0, 0, Math.PI * 2);
    ctx.ellipse(732, 170, 150, 74, 0, 0, Math.PI * 2);
    ctx.ellipse(742, 504, 158, 74, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. Deep rugged jungle turf
    ctx.fillStyle = "#244d34";
    ctx.beginPath();
    ctx.ellipse(455, 330, 305, 188, 0, 0, Math.PI * 2);
    ctx.ellipse(690, 172, 110, 50, 0, 0, Math.PI * 2);
    ctx.ellipse(680, 496, 105, 44, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#2f5f40";
    ctx.beginPath();
    ctx.ellipse(395, 285, 180, 110, -0.15, 0, Math.PI * 2);
    ctx.ellipse(530, 380, 130, 82, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // 5. Deep coastal Lagoon cove on East side
    ctx.fillStyle = "#226b7a";
    ctx.beginPath();
    ctx.ellipse(882, 340, 200, 148, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(195, 235, 245, 0.3)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(882, 340, 195 + foamPulse * 0.4, 143 + foamPulse * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#164d5e";
    ctx.beginPath();
    ctx.ellipse(886, 340, 172, 126, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0d3242";
    ctx.beginPath();
    ctx.ellipse(898, 340, 136, 98, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lagoon water glint
    ctx.strokeStyle = "rgba(175, 225, 240, 0.2)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const rx = 775 + ((i * 53) % 190) + Math.sin(state.time * 1.5 + i) * 6;
      const ry = 250 + i * 32;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + 14, ry - 4, rx + 28, ry);
      ctx.stroke();
    }

    // 6. Rugged packed-earth Campsite & trails
    ctx.fillStyle = "#7a6347";
    ctx.beginPath();
    ctx.ellipse(440, 326, 132, 92, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#8a7152";
    ctx.lineWidth = 32;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(426, 515);
    ctx.quadraticCurveTo(436, 455, 442, 405);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(558, 338);
    ctx.lineTo(650, 340);
    ctx.stroke();

    // Crash skid trench in the South Beach sand behind the wrecked plane!
    ctx.fillStyle = "rgba(74, 58, 38, 0.55)";
    ctx.beginPath();
    ctx.ellipse(PLANE_WRECK.x - 42, PLANE_WRECK.y + 10, 56, 14, -0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Ground details (coastal pebbles & dark jungle fern tufts)
    for (const pb of PEBBLES) {
      ctx.fillStyle = pb.c;
      ctx.beginPath();
      ctx.ellipse(pb.x, pb.y, pb.r, pb.r * 0.72, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const fn of GROUND_FERNS) {
      ctx.save();
      ctx.translate(fn.x, fn.y);
      ctx.fillStyle = "#1c402a";
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 * i) / 5;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 4, Math.sin(a) * 4, fn.r * 0.55, 2.4, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPlaneWreck() {
    ctx.save();
    ctx.translate(PLANE_WRECK.x, PLANE_WRECK.y);
    ctx.rotate(-0.18);

    // Shadow in sand
    ctx.fillStyle = "rgba(10, 15, 20, 0.4)";
    ctx.beginPath();
    ctx.ellipse(2, 10, 42, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Snapped wing resting beside fuselage
    ctx.fillStyle = "#344654";
    ctx.strokeStyle = "#17222b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, -4);
    ctx.lineTo(-26, -32);
    ctx.lineTo(-6, -34);
    ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower right wing stub
    ctx.beginPath();
    ctx.moveTo(-4, 6);
    ctx.lineTo(6, 26);
    ctx.lineTo(20, 22);
    ctx.lineTo(12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crashed fuselage hull
    ctx.fillStyle = "#485d6e";
    ctx.strokeStyle = "#1a2733";
    ctx.lineWidth = 2.2;
    drawRoundedRect(-36, -10, 68, 20, 9);
    ctx.fill();
    ctx.stroke();

    // Orange rescue stripe
    ctx.fillStyle = "#e87822";
    ctx.fillRect(-28, -2, 48, 4);

    // Cracked dark cockpit glass
    ctx.fillStyle = "#2c4f63";
    drawRoundedRect(10, -7, 15, 14, 4);
    ctx.fill();

    // Bent propeller blade at nose
    ctx.strokeStyle = "#8ca4b5";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(33, -10);
    ctx.lineTo(38, 12);
    ctx.stroke();

    // Blinking red distress beacon!
    const beaconOn = Math.sin(state.time * 5.2) > 0.1;
    if (beaconOn) {
      const bGrad = ctx.createRadialGradient(-20, -4, 1, -20, -4, 24);
      bGrad.addColorStop(0, "rgba(255, 65, 65, 0.85)");
      bGrad.addColorStop(1, "rgba(255, 65, 65, 0)");
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(-20, -4, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ff4d4d";
      ctx.beginPath();
      ctx.arc(-20, -4, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawLagoonLife() {
    // Ambient coastal fish
    for (const f of state.lagoonFish) {
      const fx = f.cx + Math.cos(f.angle) * f.rx;
      const fy = f.cy + Math.sin(f.angle) * f.ry;
      const dir = Math.atan2(
        Math.cos(f.angle) * f.ry * f.speed,
        -Math.sin(f.angle) * f.rx * f.speed
      );
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(dir);
      ctx.globalAlpha = 0.52;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 3.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-11, -3.5);
      ctx.lineTo(-11, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Sleek dark predator shark silhouettes
    for (const s of state.sharks) {
      const tailWag = Math.sin(state.time * 7.5 + s.angle) * 5.5;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.dir);
      ctx.scale(s.size, s.size);

      // Sharp V-shaped surface wake
      ctx.strokeStyle = "rgba(185, 232, 245, 0.34)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-22, -14);
      ctx.moveTo(8, 0);
      ctx.lineTo(-22, 14);
      ctx.stroke();

      // Sleek dark underwater shark body
      ctx.fillStyle = "rgba(6, 22, 32, 0.72)";
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.quadraticCurveTo(10, -10, -14, -4.5);
      ctx.lineTo(-28, -11 + tailWag * 0.55);
      ctx.lineTo(-21, tailWag * 0.25);
      ctx.lineTo(-28, 11 + tailWag * 0.55);
      ctx.lineTo(-14, 4.5);
      ctx.quadraticCurveTo(10, 10, 26, 0);
      ctx.closePath();
      ctx.fill();

      // Swept pectoral fins
      ctx.beginPath();
      ctx.moveTo(6, -6);
      ctx.lineTo(-7, -19);
      ctx.lineTo(-5, -4);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(6, 6);
      ctx.lineTo(-7, 19);
      ctx.lineTo(-5, 4);
      ctx.closePath();
      ctx.fill();

      // Sharp dorsal fin slicing the surface
      ctx.fillStyle = "#1c3340";
      ctx.strokeStyle = "rgba(195, 235, 248, 0.75)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(7, -1);
      ctx.quadraticCurveTo(-1, -15, -10, -2);
      ctx.quadraticCurveTo(-1, 1, 7, -1);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // Water ripples
    for (const rp of state.ripples) {
      const alpha = (rp.life / rp.maxLife) * 0.6;
      ctx.strokeStyle = `rgba(195, 238, 250, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawPier() {
    ctx.save();
    ctx.fillStyle = "rgba(5, 18, 26, 0.38)";
    drawRoundedRect(PIER.x + 4, PIER.y + 7, PIER.w, PIER.h, 5);
    ctx.fill();

    ctx.fillStyle = "#362417";
    const posts = [
      [PIER.x + 8, PIER.y + 4],
      [PIER.x + 8, PIER.y + PIER.h - 4],
      [PIER.x + PIER.w - 8, PIER.y + 4],
      [PIER.x + PIER.w - 8, PIER.y + PIER.h - 4],
    ];
    for (const [px, py] of posts) {
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#755537";
    ctx.strokeStyle = "#3b2817";
    ctx.lineWidth = 2.2;
    drawRoundedRect(PIER.x, PIER.y, PIER.w, PIER.h, 5);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#4d3621";
    ctx.lineWidth = 2;
    for (let x = PIER.x + 14; x < PIER.x + PIER.w - 6; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, PIER.y + 2);
      ctx.lineTo(x, PIER.y + PIER.h - 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWorldSign(x, y, text, highlight = false) {
    ctx.save();
    ctx.font = "800 11.5px 'Segoe UI', sans-serif";
    const tw = ctx.measureText(text).width;
    const padX = 8;
    const bw = tw + padX * 2;
    const bh = 21;
    const bx = x - bw / 2;
    const by = y - bh / 2;

    ctx.fillStyle = highlight ? "rgba(38, 26, 12, 0.94)" : "rgba(12, 22, 31, 0.88)";
    ctx.strokeStyle = highlight ? "#ff9f2e" : "#405c70";
    ctx.lineWidth = highlight ? 2 : 1.5;
    drawRoundedRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = highlight ? "#ffd591" : "#dbe8f2";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawBeaconRing(x, y, r) {
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 4.5);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 165, 50, ${(0.45 + pulse * 0.5).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r + pulse * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawCrate() {
    const c = state.stations.crate;
    const obj = getCurrentObjective();
    if (!c.opened && obj.key === "crate") {
      drawBeaconRing(c.x, c.y, 26);
    }

    ctx.save();
    ctx.translate(c.x, c.y);

    ctx.fillStyle = "rgba(10, 12, 14, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tactical olive/steel supply crate
    ctx.fillStyle = c.opened ? "#3a4538" : "#4c5c47";
    ctx.strokeStyle = "#1e261d";
    ctx.lineWidth = 2.4;
    drawRoundedRect(-18, -16, 36, 30, 4);
    ctx.fill();
    ctx.stroke();

    // Reinforced metal corner straps
    ctx.strokeStyle = "#2b3629";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.lineTo(14, 10);
    ctx.moveTo(14, -12);
    ctx.lineTo(-14, 10);
    ctx.stroke();

    if (c.opened) {
      ctx.fillStyle = "#1b211b";
      drawRoundedRect(-13, -11, 26, 16, 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#ff9f2e";
      ctx.strokeStyle = "#5c3005";
      ctx.lineWidth = 1.6;
      drawRoundedRect(-7, -5, 14, 9, 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    if (!c.opened) {
      drawWorldSign(c.x, c.y - 30, "SUPPLY CRATE", obj.key === "crate");
    }
  }

  function drawCraftBench() {
    const b = state.stations.craftBench;
    const obj = getCurrentObjective();
    if (!state.goals.rodCrafted && obj.key === "rod") {
      drawBeaconRing(b.x, b.y, 25);
    }

    ctx.save();
    ctx.translate(b.x, b.y);

    ctx.fillStyle = "rgba(10, 12, 14, 0.34)";
    ctx.beginPath();
    ctx.ellipse(0, 11, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#543721";
    ctx.strokeStyle = "#29180c";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(0, 6, 18, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#a67e52";
    ctx.beginPath();
    ctx.ellipse(0, -4, 18, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#7a5834";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, -4, 10, 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (!state.goals.rodCrafted) {
      ctx.strokeStyle = "#472c15";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(8, -1);
      ctx.stroke();
    }
    ctx.restore();

    if (!state.goals.rodCrafted) {
      drawWorldSign(b.x, b.y - 28, "CRAFT ROD: 1🪵 + 1🪢", obj.key === "rod");
    }
  }

  function drawCampfire() {
    const f = state.stations.campfire;
    const obj = getCurrentObjective();
    if (obj.key === "fish" && state.inv.fish > 0 && !f.cooking) {
      drawBeaconRing(f.x, f.y, 26);
    }

    ctx.save();
    ctx.translate(f.x, f.y);

    // Dramatic warm campfire bounce light on the dark ground
    const glowR = 68 + Math.sin(state.time * 9) * 5 + state.twilightProgress * 45;
    const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, glowR);
    grad.addColorStop(0, "rgba(255, 145, 40, 0.52)");
    grad.addColorStop(0.55, "rgba(255, 110, 30, 0.18)");
    grad.addColorStop(1, "rgba(255, 100, 20, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Volcanic stone ring
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      ctx.fillStyle = i % 2 === 0 ? "#5a636b" : "#444c54";
      ctx.strokeStyle = "#22282e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 16, Math.sin(a) * 12, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Charred logs
    ctx.strokeStyle = "#3d2312";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(10, 5);
    ctx.moveTo(10, -5);
    ctx.lineTo(-10, 5);
    ctx.stroke();

    // Animated intense flame
    const flick = Math.sin(state.time * 14) * 2.8;
    ctx.fillStyle = "#ff5a1f";
    ctx.beginPath();
    ctx.moveTo(-9, 3);
    ctx.quadraticCurveTo(-7, -15, flick * 0.4, -20 - flick);
    ctx.quadraticCurveTo(8, -15, 9, 3);
    ctx.quadraticCurveTo(0, 7, -9, 3);
    ctx.fill();

    ctx.fillStyle = "#ffcc47";
    ctx.beginPath();
    ctx.moveTo(-5, 2);
    ctx.quadraticCurveTo(-3, -9, -flick * 0.3, -12 - flick * 0.6);
    ctx.quadraticCurveTo(4, -9, 5, 2);
    ctx.closePath();
    ctx.fill();

    if (f.cooking) {
      ctx.strokeStyle = "#633f22";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-18, -14);
      ctx.lineTo(18, -14);
      ctx.stroke();

      ctx.fillStyle = f.cookProgress > 0.65 ? "#e08134" : "#6bbad4";
      ctx.beginPath();
      ctx.ellipse(0, -14, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, -14);
      ctx.lineTo(-15, -18);
      ctx.lineTo(-15, -10);
      ctx.closePath();
      ctx.fill();

      const bw = 66;
      const bh = 10;
      ctx.fillStyle = "rgba(10, 18, 25, 0.9)";
      drawRoundedRect(-bw / 2, -39, bw, bh, 5);
      ctx.fill();

      ctx.fillStyle = "#38c97a";
      drawRoundedRect(-bw / 2 + 2, -37, (bw - 4) * Math.min(1, f.cookProgress), bh - 4, 3);
      ctx.fill();
    }

    ctx.restore();

    if (f.cooking) {
      drawWorldSign(f.x, f.y - 52, "COOKING FISH...", true);
    } else if (state.inv.fish > 0) {
      drawWorldSign(f.x, f.y - 30, "CAMPFIRE: COOK FISH", true);
    } else {
      drawWorldSign(f.x, f.y - 28, "CAMPFIRE", false);
    }
  }

  function drawShelter() {
    const s = state.stations.shelter;
    const obj = getCurrentObjective();

    ctx.save();
    ctx.translate(s.x, s.y);

    if (!s.built) {
      if (obj.key === "shelter" && state.inv.wood >= 4 && state.inv.leaves >= 3) {
        drawBeaconRing(0, 0, 36);
      }

      ctx.fillStyle = "rgba(255, 165, 55, 0.12)";
      ctx.strokeStyle = "#d9923b";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 5]);
      drawRoundedRect(-30, -22, 60, 44, 8);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      const corners = [
        [-28, -20],
        [28, -20],
        [-28, 20],
        [28, 20],
      ];
      ctx.fillStyle = "#5e3c1f";
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (s.building) {
        const bw = 68;
        ctx.fillStyle = "rgba(10, 18, 25, 0.9)";
        drawRoundedRect(-bw / 2, -4, bw, 10, 5);
        ctx.fill();
        ctx.fillStyle = "#ff9f2e";
        drawRoundedRect(-bw / 2 + 2, -2, (bw - 4) * Math.min(1, s.buildProgress), 6, 3);
        ctx.fill();
      }
      ctx.restore();

      const ready = state.inv.wood >= 4 && state.inv.leaves >= 3;
      drawWorldSign(s.x, s.y - 35, "SHELTER: 4🪵 + 3🌿", obj.key === "shelter" || ready);
      return;
    }

    // Rugged Built Survival Lean-To Shelter!
    ctx.fillStyle = "rgba(8, 12, 15, 0.42)";
    ctx.beginPath();
    ctx.ellipse(2, 16, 40, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sleeping mat & supply tarp inside
    ctx.fillStyle = "#4d5948";
    ctx.strokeStyle = "#262e23";
    ctx.lineWidth = 2;
    drawRoundedRect(-24, 6, 48, 18, 4);
    ctx.fill();
    ctx.stroke();

    // Heavy timber A-frame poles
    ctx.strokeStyle = "#4f3119";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, 12);
    ctx.lineTo(-22, -26);
    ctx.moveTo(30, 12);
    ctx.lineTo(22, -26);
    ctx.stroke();

    // Deep jungle palm-thatch roof
    ctx.fillStyle = "#215935";
    ctx.strokeStyle = "#12361f";
    ctx.lineWidth = 2.5;
    drawRoundedRect(-35, -26, 70, 36, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#2f7848";
    for (let i = -24; i <= 24; i += 12) {
      ctx.beginPath();
      ctx.ellipse(i, -12, 8, 14, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ridge beam
    ctx.strokeStyle = "#664021";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-36, -23);
    ctx.lineTo(36, -23);
    ctx.stroke();

    // Glowing camp lantern at shelter entrance
    const lanternGlow = ctx.createRadialGradient(22, 10, 2, 22, 10, 34 + state.twilightProgress * 30);
    lanternGlow.addColorStop(0, "rgba(255, 195, 75, 0.78)");
    lanternGlow.addColorStop(1, "rgba(255, 160, 40, 0)");
    ctx.fillStyle = lanternGlow;
    ctx.beginPath();
    ctx.arc(22, 10, 34 + state.twilightProgress * 30, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffd166";
    ctx.strokeStyle = "#6e4212";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(22, 10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    drawWorldSign(s.x, s.y - 38, "BASE SHELTER ✓", false);
  }

  function drawRock(r) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.fillStyle = "rgba(8, 12, 16, 0.35)";
    ctx.beginPath();
    ctx.ellipse(3, r.r * 0.45, r.r * 1.05, r.r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#485259";
    ctx.strokeStyle = "#22292e";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r.r, r.r * 0.75, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#66747d";
    ctx.beginPath();
    ctx.ellipse(-r.r * 0.25, -r.r * 0.22, r.r * 0.4, r.r * 0.22, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDriftwood(d) {
    if (d.harvested) return;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);

    if (state.tools.axe) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 4 + d.x);
      ctx.strokeStyle = `rgba(255, 175, 60, ${(0.35 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(12, 15, 18, 0.32)";
    drawRoundedRect(-17, -2, 34, 10, 5);
    ctx.fill();

    ctx.fillStyle = "#7d5d3d";
    ctx.strokeStyle = "#362514";
    ctx.lineWidth = 2;
    drawRoundedRect(-18, -6, 36, 11, 5);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#5c4228";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, -4);
    ctx.lineTo(11, -11);
    ctx.stroke();
    ctx.restore();
  }

  function drawLeafPlant(lp) {
    if (lp.harvested) {
      ctx.save();
      ctx.translate(lp.x, lp.y);
      ctx.fillStyle = "#2b6b3e";
      ctx.beginPath();
      ctx.ellipse(-4, 0, 5, 2.5, -0.4, 0, Math.PI * 2);
      ctx.ellipse(4, 0, 5, 2.5, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(lp.x, lp.y);
    const sway = Math.sin(state.time * 2.4 + lp.x * 0.05) * 0.06;

    if (state.goals.crateOpened && !state.goals.shelterBuilt && state.inv.leaves < 3) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 4 + lp.y);
      ctx.strokeStyle = `rgba(70, 220, 125, ${(0.3 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(8, 22, 14, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#1f6b3a" : "#2e8a4e";
      ctx.strokeStyle = "#103b1f";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(11, 0, 12, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = "#52b36d";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPalmTree(x, y, opts = {}) {
    const scale = opts.scale || 1;
    const harvested = !!opts.harvested;
    const marked = !!opts.marked;
    const shake = opts.shake || 0;

    ctx.save();
    ctx.translate(x + (shake > 0 ? Math.sin(shake * 55) * 4 : 0), y);
    ctx.scale(scale, scale);

    ctx.fillStyle = "rgba(8, 16, 12, 0.34)";
    ctx.beginPath();
    ctx.ellipse(6, 9, harvested ? 14 : 28, harvested ? 7 : 13, 0, 0, Math.PI * 2);
    ctx.fill();

    if (harvested) {
      ctx.fillStyle = "#5e3e22";
      ctx.strokeStyle = "#2b1a0c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 2, 12, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#a88255";
      ctx.beginPath();
      ctx.ellipse(0, -3, 11, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.strokeStyle = "#6b4728";
    ctx.lineWidth = 11;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(-5, -14, 2, -32);
    ctx.stroke();

    ctx.strokeStyle = "#422a15";
    ctx.lineWidth = 2;
    for (let ty = -4; ty >= -26; ty -= 7) {
      ctx.beginPath();
      ctx.moveTo(-4, ty);
      ctx.lineTo(4, ty);
      ctx.stroke();
    }

    // Signal-orange tactical tape around harvestable trees
    if (marked) {
      ctx.strokeStyle = state.tools.axe ? "#ff9f2e" : "#b87a3d";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-5, -12);
      ctx.lineTo(5, -12);
      ctx.stroke();
    }

    const sway = Math.sin(state.time * 2.1 + x * 0.03) * 0.07;
    ctx.translate(2, -34);

    ctx.fillStyle = "#4a2c14";
    ctx.beginPath();
    ctx.arc(-4, 4, 4, 0, Math.PI * 2);
    ctx.arc(4, 5, 4, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#1a5932" : "#287544";
      ctx.strokeStyle = "#0e331c";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(17, 0, 19, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawPlayer() {
    const p = state.player;
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3.2 : Math.sin(state.time * 3) * 0.6;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle directional headlamp / flashlight beam at nightfall!
    if (state.twilightProgress > 0.1) {
      const ang = Math.atan2(p.facingY, p.facingX);
      ctx.save();
      ctx.rotate(ang);
      const cone = ctx.createRadialGradient(8, 0, 6, 65, 0, 95);
      cone.addColorStop(0, `rgba(255, 238, 190, ${(state.twilightProgress * 0.34).toFixed(2)})`);
      cone.addColorStop(1, "rgba(255, 238, 190, 0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(6, -6);
      ctx.lineTo(105, -42);
      ctx.lineTo(105, 42);
      ctx.lineTo(6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Ground shadow / wading splash ring
    if (p.wading) {
      ctx.strokeStyle = "rgba(185, 235, 250, 0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 10, 16, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(6, 10, 14, 0.38)";
      ctx.beginPath();
      ctx.ellipse(0, 11, 14, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tactical olive field pack + radio antenna
    ctx.fillStyle = "#3e4d3a";
    ctx.strokeStyle = "#1c241a";
    ctx.lineWidth = 2;
    drawRoundedRect(-9 - p.facingX * 4, -8 - bob - p.facingY * 3, 18, 13, 4);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#95a8b5";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-5 - p.facingX * 4, -9 - bob);
    ctx.lineTo(-7 - p.facingX * 4, -22 - bob);
    ctx.stroke();

    // Boots
    const step = p.moving ? Math.sin(p.walkPhase) * 4.5 : 0;
    ctx.fillStyle = "#22272c";
    ctx.beginPath();
    ctx.ellipse(-5, 9 + step * 0.5, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(5, 9 - step * 0.5, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark charcoal tactical survivor jacket with amber trim
    ctx.fillStyle = "#2b3945";
    ctx.strokeStyle = "#121a21";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0 - bob, 12, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#e87822";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -6 - bob);
    ctx.lineTo(-6, 5 - bob);
    ctx.moveTo(6, -6 - bob);
    ctx.lineTo(6, 5 - bob);
    ctx.stroke();

    // Head + dark tactical cap
    ctx.fillStyle = "#e6be94";
    ctx.strokeStyle = "#5c3f26";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -10 - bob, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#1d2830";
    ctx.strokeStyle = "#0e151a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -13 - bob, 9.2, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cap visor pointing toward facing direction
    ctx.fillStyle = "#2a3945";
    ctx.beginPath();
    ctx.ellipse(p.facingX * 5, -12 - bob + p.facingY * 2.5, 7.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Axe swing animation
    if (p.actionAnim > 0 && p.actionType === "chop") {
      const swing = Math.sin((p.actionAnim / 0.32) * Math.PI) * 1.15;
      ctx.save();
      ctx.translate(p.facingX * 10, -4 - bob + p.facingY * 6);
      ctx.rotate(Math.atan2(p.facingY, p.facingX) - 0.6 + swing);
      ctx.strokeStyle = "#6e4626";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(17, 0);
      ctx.stroke();
      ctx.fillStyle = "#c8d4dc";
      ctx.strokeStyle = "#3f4c54";
      ctx.lineWidth = 1.5;
      ctx.fillRect(12, -6, 6, 8);
      ctx.strokeRect(12, -6, 6, 8);
      ctx.restore();
    }

    // Slowed splash droplets when bumped by shark
    if (p.sharkSlowTimer > 0) {
      ctx.fillStyle = "#7ee2ff";
      const sp = state.time * 8;
      ctx.beginPath();
      ctx.arc(Math.cos(sp) * 16, -18 + Math.sin(sp) * 4, 3, 0, Math.PI * 2);
      ctx.arc(Math.cos(sp + 2.5) * 16, -16 + Math.sin(sp + 2.5) * 4, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (state.hunger <= 0 && state.mode === "playing") {
      drawWorldSign(p.x, p.y - 38, "LOW ENERGY — PRESS F TO EAT", true);
    }
  }

  function drawFishingLineAndBobber() {
    if (!state.fishing.active) return;

    const p = state.player;
    const rodTipX = p.x + state.fishing.dirX * 26;
    const rodTipY = p.y - 16 + state.fishing.dirY * 18;

    ctx.save();
    // Sleek dark fishing rod pointing 360° toward cast target
    ctx.strokeStyle = "#6e4926";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x + state.fishing.dirX * 6, p.y - 6 + state.fishing.dirY * 4);
    ctx.lineTo(rodTipX, rodTipY);
    ctx.stroke();

    const isBiting = state.fishing.phase === "biting";
    const bx = state.fishing.bobberX + (isBiting ? Math.sin(state.time * 28) * 3 : 0);
    const by =
      state.fishing.bobberY +
      (isBiting ? 6 + Math.sin(state.time * 22) * 3 : Math.sin(state.time * 4) * 2.5);

    ctx.strokeStyle = "rgba(215, 240, 255, 0.8)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rodTipX, rodTipY);
    ctx.quadraticCurveTo((rodTipX + bx) / 2, Math.min(rodTipY, by) + 22, bx, by);
    ctx.stroke();

    // High-visibility tactical bobber
    ctx.fillStyle = "#ff4d3d";
    ctx.strokeStyle = "#4d0e09";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(bx, by, 6.5, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#eef7fc";
    ctx.beginPath();
    ctx.arc(bx, by, 6.5, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    if (isBiting) {
      const pop = 1 + Math.sin(state.time * 16) * 0.06;
      // Keep callout safely inside canvas bounds even when fishing on extreme edges!
      const callX = Math.max(92, Math.min(W - 92, bx));
      const callY = Math.max(46, Math.min(H - 46, by - 36));
      ctx.save();
      ctx.translate(callX, callY);
      ctx.scale(pop, pop);

      ctx.fillStyle = "#ff9f2e";
      ctx.strokeStyle = "#fff1cf";
      ctx.lineWidth = 2.5;
      drawRoundedRect(-78, -17, 156, 33, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#170b02";
      ctx.font = "900 14px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🐟 FISH BITING! [E]", 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawParticlesAndFloatingText() {
    for (const pt of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.font = "900 14px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(8, 14, 20, 0.9)";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function drawAtmosphereAndNightfall() {
    ctx.save();

    // Moody dusk vignette (always active for mature cinematic depth!)
    const vig = ctx.createRadialGradient(W * 0.48, H * 0.5, 240, W * 0.5, H * 0.5, W * 0.68);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(4, 10, 18, 0.44)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Deeper nightfall after winning
    if (state.twilightProgress > 0.01) {
      const a = state.twilightProgress;
      ctx.fillStyle = `rgba(8, 14, 30, ${(a * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);

      const fire = state.stations.campfire;
      const fGrad = ctx.createRadialGradient(fire.x, fire.y, 12, fire.x, fire.y, 185);
      fGrad.addColorStop(0, `rgba(255, 155, 50, ${(a * 0.42).toFixed(3)})`);
      fGrad.addColorStop(1, "rgba(255, 120, 30, 0)");
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(fire.x, fire.y, 185, 0, Math.PI * 2);
      ctx.fill();

      // Drifting glowing embers / fireflies in the night air
      for (const ff of state.embers) {
        const fx = ff.x + Math.cos(state.time * 0.9 + ff.phase) * ff.r;
        const fy = ff.y + Math.sin(state.time * 1.2 + ff.phase) * (ff.r * 0.6);
        const glow = 0.4 + 0.6 * Math.sin(state.time * 4.2 + ff.phase * 2);
        ctx.fillStyle = `rgba(255, 200, 95, ${(a * glow).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function renderIsland() {
    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 10;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    drawWorldBackground();
    drawLagoonLife();
    drawPier();

    // Subtle 360° shore hint when player needs fish
    const obj = getCurrentObjective();
    if (obj.key === "fish" && state.inv.fish === 0 && !state.stations.campfire.cooking) {
      drawWorldSign(PIER.x + PIER.w / 2, PIER.y - 14, "PIER (OR FISH ANY SHORE!)", true);
    } else {
      drawWorldSign(PIER.x + PIER.w / 2, PIER.y - 14, "WOODEN PIER", false);
    }

    for (const dw of state.driftwood) drawDriftwood(dw);
    for (const lp of state.leafPlants) drawLeafPlant(lp);

    const drawList = [];
    for (const r of ROCKS) {
      drawList.push({ y: r.y, fn: () => drawRock(r) });
    }
    drawList.push({ y: PLANE_WRECK.y, fn: drawPlaneWreck });
    drawList.push({ y: state.stations.crate.y, fn: drawCrate });
    drawList.push({ y: state.stations.craftBench.y, fn: drawCraftBench });
    drawList.push({ y: state.stations.campfire.y, fn: drawCampfire });
    drawList.push({ y: state.stations.shelter.y, fn: drawShelter });

    for (const sp of SCENIC_PALMS) {
      drawList.push({ y: sp.y, fn: () => drawPalmTree(sp.x, sp.y, { scale: sp.scale }) });
    }
    for (const t of state.trees) {
      drawList.push({
        y: t.y,
        fn: () => drawPalmTree(t.x, t.y, { marked: true, harvested: t.harvested, shake: t.shake }),
      });
    }
    drawList.push({ y: state.player.y, fn: drawPlayer });

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.fn();

    drawFishingLineAndBobber();
    drawAtmosphereAndNightfall();
    drawParticlesAndFloatingText();

    ctx.restore();
  }

  function render() {
    if (state.mode === "flight") {
      renderFlight();
    } else {
      renderIsland();
    }
  }

  // --- Game Lifecycle ---
  function startNewGame(startWithFlight = true) {
    state = createInitialState();
    ui.toastContainer.innerHTML = "";
    ui.winScreen.classList.add("hidden");
    ui.startScreen.classList.add("hidden");

    if (startWithFlight) {
      state.mode = "flight";
      sfx.playTakeoff();
      showToast("Flight 407 departing NYC! Use WASD / Arrows to pilot through the storm!", "normal", 4200);
    } else {
      state.mode = "playing";
      showToast("Back on Castaway Cove! Loot the Supply Crate at the campsite.", "good", 3800);
    }
    syncHUD();
  }

  function resetToStartScreen() {
    state = createInitialState();
    ui.toastContainer.innerHTML = "";
    ui.winScreen.classList.add("hidden");
    ui.startScreen.classList.remove("hidden");
    syncHUD();
  }

  // --- Event Listeners ---
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys[e.code] = true;

    if (e.repeat) return;

    if (e.code === "KeyE") {
      handleInteract();
    } else if (e.code === "KeyF") {
      eatFood("auto");
    } else if (e.code === "Enter" && state.mode === "start") {
      sfx.ensureContext();
      startNewGame(true);
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  window.addEventListener("blur", () => {
    Object.keys(keys).forEach((k) => {
      keys[k] = false;
    });
  });

  ui.btnStart.addEventListener("click", () => {
    sfx.ensureContext();
    startNewGame(true);
    ui.btnStart.blur();
  });

  ui.btnSkipFlight.addEventListener("click", () => {
    if (state.mode === "flight") {
      finishFlightToIsland(true);
    }
    ui.btnSkipFlight.blur();
  });

  ui.btnRestartHud.addEventListener("click", () => {
    sfx.ensureContext();
    startNewGame(true);
    ui.btnRestartHud.blur();
  });

  ui.btnPlayAgain.addEventListener("click", () => {
    sfx.ensureContext();
    startNewGame(true);
    ui.btnPlayAgain.blur();
  });

  ui.btnKeepExploring.addEventListener("click", () => {
    state.mode = "playing";
    ui.winScreen.classList.add("hidden");
    showToast("Keep exploring Castaway Cove under the stars!", "good", 3600);
    syncHUD();
    ui.btnKeepExploring.blur();
  });

  ui.btnSound.addEventListener("click", () => {
    const muted = sfx.toggleMute();
    ui.btnSound.textContent = muted ? "🔇" : "🔊";
    ui.btnSound.blur();
  });

  ui.btnEatSnack.addEventListener("click", () => {
    eatFood("snack");
    ui.btnEatSnack.blur();
  });

  ui.btnEatCooked.addEventListener("click", () => {
    eatFood("cooked");
    ui.btnEatCooked.blur();
  });

  // --- Main Loop ---
  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  resetToStartScreen();
  requestAnimationFrame(loop);
})();
