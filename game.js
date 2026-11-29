// Castaway Cove: First Night — Graphic Novel / Comic Survival Edition
// Hand-inked island & NYC art assets, pixel-calibrated 360° shoreline fishing, playable NYC flight crash intro

(function () {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 1120
  const H = canvas.height;  // 625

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
    phaseLabel: document.getElementById("phase-label"),
    phaseDialSvg: document.querySelector(".phase-dial-svg"),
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

  // --- Graphic Novel Image Assets ---
  const assets = {
    island: new Image(),
    islandReady: false,
    nyc: new Image(),
    nycReady: false,
  };

  // Pixel-calibrated terrain grid sampled directly from assets/island_map.jpg (1/4 scale = 280x156)
  const GRID_SCALE = 4;
  const GW = Math.ceil(W / GRID_SCALE);
  const GH = Math.ceil(H / GRID_SCALE);
  let terrainGrid = null; // Uint8Array: 0=deep, 1=shallow, 2=land

  function buildTerrainMaskFromImage(img) {
    const off = document.createElement("canvas");
    off.width = GW;
    off.height = GH;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.drawImage(img, 0, 0, GW, GH);
    const data = octx.getImageData(0, 0, GW, GH).data;

    const rawWater = new Uint8Array(GW * GH); // 1 = water/foam, 0 = land
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const idx = (y * GW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // Painted ocean & turquoise lagoon are distinctly blue/teal-dominant; surf foam is bright white
        const isBlueTealWater = b > r + 14 && g > r + 8;
        const isWhiteSurf = r > 218 && g > 224 && b > 224;
        // Outside edges are always ocean
        const isOuterBorder = x < 8 || x > GW - 8 || y < 6 || y > GH - 6;

        if (isOuterBorder || isBlueTealWater || isWhiteSurf) {
          rawWater[y * GW + x] = 1;
        }
      }
    }

    // Classify shallow wading rim: water pixels within 3 cells (~12px) of land
    const grid = new Uint8Array(GW * GH);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const i = y * GW + x;
        if (rawWater[i] === 0) {
          grid[i] = 2; // land
          continue;
        }
        let nearLand = false;
        for (let dy = -3; dy <= 3 && !nearLand; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= GH) continue;
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= GW) continue;
            if (rawWater[ny * GW + nx] === 0) {
              nearLand = true;
              break;
            }
          }
        }
        grid[i] = nearLand ? 1 : 0; // 1 = shallow wading edge, 0 = deep water
      }
    }
    terrainGrid = grid;
  }

  assets.island.onload = () => {
    assets.islandReady = true;
    try {
      buildTerrainMaskFromImage(assets.island);
    } catch (_) {
      terrainGrid = null;
    }
  };
  assets.island.src = "assets/island_map.jpg";

  assets.nyc.onload = () => {
    assets.nycReady = true;
  };
  assets.nyc.src = "assets/nyc_backdrop.jpg";

  // --- World Landmarks Calibrated Directly to assets/island_map.jpg (1120x625) ---
  const PIER = { x: 646, y: 292, w: 98, h: 42 };
  const PLANE_WRECK = { x: 332, y: 472, r: 34 };
  const DISTRESS_FLARE = { x: 410, y: 502 };

  // Steep volcanic mountain peaks & jagged coastal cliffs painted on island_map.jpg
  const CLIFF_BARRIERS = [
    { x: 200, y: 315, r: 44 },
    { x: 268, y: 235, r: 52 },
    { x: 368, y: 138, r: 64 },
    { x: 478, y: 136, r: 56 },
    { x: 545, y: 128, r: 44 },
    { x: 858, y: 178, r: 46 },
    { x: 850, y: 442, r: 42 },
  ];

  function ellipseVal(x, y, cx, cy, rx, ry) {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy;
  }

  function isOnPier(x, y, pad = 0) {
    return (
      x >= PIER.x - pad &&
      x <= PIER.x + PIER.w + pad &&
      y >= PIER.y - pad &&
      y <= PIER.y + PIER.h + pad
    );
  }

  // Fallback analytic terrain if image hasn't loaded yet
  function getFallbackTerrainAt(x, y) {
    if (isOnPier(x, y, 2)) return "pier";
    const lag = ellipseVal(x, y, 830, 315, 168, 122);
    if (lag < 0.72) return "deep";
    const main = ellipseVal(x, y, 470, 330, 360, 230);
    if (lag < 1.0 && main < 1.15) return "shallow";
    if (main < 0.96) return "land";
    if (main < 1.08) return "shallow";
    return "deep";
  }

  function getTerrainAt(x, y) {
    if (isOnPier(x, y, 2)) return "pier";
    if (!terrainGrid) return getFallbackTerrainAt(x, y);

    const gx = Math.max(0, Math.min(GW - 1, Math.floor(x / GRID_SCALE)));
    const gy = Math.max(0, Math.min(GH - 1, Math.floor(y / GRID_SCALE)));
    const val = terrainGrid[gy * GW + gx];
    if (val === 2) return "land";
    if (val === 1) return "shallow";
    return "deep";
  }

  function isWalkable(x, y) {
    if (x < 30 || x > W - 30 || y < 30 || y > H - 30) return false;
    const t = getTerrainAt(x, y);
    return t === "land" || t === "pier" || t === "shallow";
  }

  // 360-degree shoreline fishing detector calibrated directly to the painted coastline!
  function findWaterCastTarget(px, py, facingX, facingY) {
    const onPier = isOnPier(px, py, 6);
    const faceAngle = Math.atan2(facingY || 0, facingX || 1);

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

      const nearX = px + dx * 42;
      const nearY = py + dy * 42;
      const tNear = getTerrainAt(nearX, nearY);
      if (tNear !== "shallow" && tNear !== "deep") continue;

      let chosenX = null;
      let chosenY = null;
      for (const dist of [74, 56]) {
        const fx = px + dx * dist;
        const fy = py + dy * dist;
        if (fx >= 16 && fx <= W - 16 && fy >= 16 && fy <= H - 16) {
          const tFar = getTerrainAt(fx, fy);
          if (tFar === "deep" || (dist === 56 && tFar === "shallow")) {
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

  // --- Game State Factory ---
  let state = null;
  const keys = {};
  let lastTime = 0;

  function createFlightState() {
    return {
      phase: "takeoff", // "takeoff" | "storm" | "descent" | "crash"
      elapsed: 0,
      scrollX: 0,
      planeX: 170,
      planeY: 425,
      pitch: -0.15,
      engineIntegrity: 100,
      engineSmoking: false,
      hitCooldown: 0,
      lightningFlash: 0,
      warningTimer: 0,
      crashTimer: 0,
      islandX: W + 240,
      stormCells: [],
      spawnTimer: 0.9,
      rain: Array.from({ length: 90 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        len: 14 + Math.random() * 14,
        speed: 490 + Math.random() * 230,
      })),
      smokePuffs: [],
      sparks: [],
      statusBanner: "FLIGHT 407 // DEPARTING NEW YORK CITY",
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
        x: 454,
        y: 456,
        r: 14,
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
        crate: { x: 446, y: 274, r: 22, opened: false },
        craftBench: { x: 594, y: 344, r: 22 },
        campfire: {
          x: 520,
          y: 308,
          r: 22,
          cooking: false,
          cookProgress: 0,
          cookDuration: 3.4,
        },
        shelter: {
          x: 598,
          y: 248,
          r: 30,
          built: false,
          building: false,
          buildProgress: 0,
          buildDuration: 1.5,
        },
      },

      fishing: {
        active: false,
        phase: "idle",
        timer: 0,
        biteWindow: 2.6,
        bobberX: 790,
        bobberY: 312,
        dirX: 1,
        dirY: 0,
        ripplePhase: 0,
      },

      // Harvestable inked palm trees placed cleanly around clearing perimeter
      trees: [
        { id: "t1", x: 356, y: 354, r: 17, harvested: false, shake: 0 },
        { id: "t2", x: 404, y: 228, r: 17, harvested: false, shake: 0 },
        { id: "t3", x: 514, y: 210, r: 17, harvested: false, shake: 0 },
        { id: "t4", x: 642, y: 196, r: 17, harvested: false, shake: 0 },
        { id: "t5", x: 716, y: 162, r: 17, harvested: false, shake: 0 },
      ],

      // Weathered hand-inked driftwood logs along beaches
      driftwood: [
        { id: "d1", x: 258, y: 426, r: 16, rot: -0.3, harvested: false },
        { id: "d2", x: 522, y: 504, r: 16, rot: 0.2, harvested: false },
        { id: "d3", x: 670, y: 446, r: 16, rot: -0.35, harvested: false },
        { id: "d4", x: 676, y: 228, r: 16, rot: 0.4, harvested: false },
      ],

      // Lush hand-inked palm fern clusters
      leafPlants: [
        { id: "l1", x: 368, y: 294, r: 17, harvested: false },
        { id: "l2", x: 458, y: 218, r: 17, harvested: false },
        { id: "l3", x: 576, y: 204, r: 17, harvested: false },
        { id: "l4", x: 626, y: 392, r: 17, harvested: false },
        { id: "l5", x: 468, y: 406, r: 17, harvested: false },
        { id: "l6", x: 704, y: 402, r: 17, harvested: false },
      ],

      // Bold hand-inked sharks patrolling the turquoise lagoon & outer twilight ocean
      sharks: [
        { cx: 815, cy: 316, rx: 68, ry: 56, angle: 0.4, speed: 0.68, size: 1.05, x: 870, y: 316, dir: 0 },
        { cx: 778, cy: 256, rx: 56, ry: 25, angle: 2.3, speed: -0.82, size: 0.9, x: 740, y: 256, dir: 0 },
        { cx: 786, cy: 374, rx: 58, ry: 25, angle: 4.4, speed: 0.78, size: 0.92, x: 800, y: 374, dir: 0 },
        { cx: 145, cy: 486, rx: 56, ry: 28, angle: 1.1, speed: 0.64, size: 0.94, x: 160, y: 486, dir: 0 },
      ],

      lagoonFish: [
        { cx: 785, cy: 310, rx: 38, ry: 20, angle: 0.0, speed: 1.35, color: "#9ee8f0" },
        { cx: 830, cy: 348, rx: 44, ry: 24, angle: 2.1, speed: -1.1, color: "#f0b468" },
        { cx: 798, cy: 274, rx: 32, ry: 16, angle: 4.2, speed: 1.5, color: "#9ee8f0" },
        { cx: 475, cy: 584, rx: 56, ry: 14, angle: 0.8, speed: 1.15, color: "#9ee8f0" },
      ],

      particles: [],
      floatingTexts: [],
      ripples: [],
      embers: Array.from({ length: 22 }, (_, i) => ({
        x: 240 + ((i * 97) % 520),
        y: 160 + ((i * 73) % 340),
        phase: i * 1.1,
        r: 18 + (i % 4) * 9,
      })),

      nearbyInteractable: null,
    };
  }

  // --- Toast & Floating Feedback ---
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

  function addFloatingText(x, y, text, color = "#f4ead6") {
    state.floatingTexts.push({ x, y, text, color, life: 1.5, maxLife: 1.5 });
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
        r: 2.6 + Math.random() * 3.4,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  function addRipple(x, y, maxR = 26) {
    state.ripples.push({ x, y, r: 4, maxR, life: 0.7, maxLife: 0.7 });
  }

  // --- Objectives & HUD Sync ---
  function getCurrentObjective() {
    if (state.mode === "flight") {
      if (state.flight.phase === "takeoff") {
        return { key: "flight", text: "Flight 407 departing NYC — Use WASD / Arrows to pilot your plane!" };
      }
      if (state.flight.phase === "storm") {
        return { key: "flight", text: "Storm front ahead! Dodge the lightning cells with WASD / Arrow Keys!" };
      }
      if (state.flight.phase === "descent") {
        return { key: "flight", text: "MAYDAY! Engine down — guide the plane onto the island beach!" };
      }
      return { key: "flight", text: "Brace for impact!" };
    }

    const g = state.goals;
    if (!g.crateOpened) {
      return {
        key: "crate",
        text: "You survived the crash. Head north to the clearing and press E to open the Supply Crate.",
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
          text: `Fish grilling over the fire... (${g.fishCookedCount}/2 cooked)`,
        };
      }
      return {
        key: "fish",
        text: `Fish 360° from ANY shoreline or the pier — catch ${remaining === 1 ? "1 more fish" : "2 fish"}!`,
      };
    }
    if (!g.shelterBuilt) {
      const needW = Math.max(0, 4 - state.inv.wood);
      const needL = Math.max(0, 3 - state.inv.leaves);
      if (needW === 0 && needL === 0) {
        return {
          key: "shelter",
          text: "Materials ready! Press E on the glowing Shelter Blueprint to build your base!",
        };
      }
      const parts = [];
      if (needW > 0) parts.push(`${needW} more Wood`);
      if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
      return {
        key: "shelter",
        text: `Gather ${parts.join(" and ")} to build your shelter at the campsite.`,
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

    let doneCount = 0;
    if (state.goals.crateOpened) doneCount++;
    if (state.goals.rodCrafted) doneCount++;
    if (state.goals.fishCookedCount >= 2) doneCount++;
    if (state.goals.shelterBuilt) doneCount++;

    // Rotate Dusk/Night dial smoothly with quest progress
    if (ui.phaseDialSvg && ui.phaseLabel) {
      const deg = state.wonOnce ? 180 : doneCount * 35;
      ui.phaseDialSvg.style.transform = `rotate(${deg}deg)`;
      ui.phaseLabel.textContent = state.wonOnce ? "NIGHT" : doneCount >= 3 ? "TWILIGHT" : "DUSK";
    }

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

    const h = Math.round(state.hunger);
    ui.hungerValue.textContent = `${h}%`;
    ui.hungerBarFill.style.width = `${h}%`;
    ui.hungerBarRole.setAttribute("aria-valuenow", String(h));
    ui.hungerBarFill.classList.remove("medium", "low");
    ui.hungerHint.classList.remove("urgent");

    if (h <= 0) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Low energy — slower! Eat!";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 35) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Getting hungry — press F";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 65) {
      ui.hungerBarFill.classList.add("medium");
      ui.hungerHint.textContent = "Holding steady";
    } else {
      ui.hungerHint.textContent = "Full speed";
    }

    ui.toolAxe.classList.toggle("locked", !state.tools.axe);
    ui.toolRod.classList.toggle("locked", !state.tools.rod);

    ui.invWood.textContent = String(state.inv.wood);
    ui.invLeaves.textContent = String(state.inv.leaves);
    ui.invRope.textContent = String(state.inv.rope);
    ui.invFish.textContent = String(state.inv.fish);
    ui.invCooked.textContent = String(state.inv.cookedFish);
    ui.invSnack.textContent = String(state.inv.snack);

    ui.btnEatCooked.disabled = state.inv.cookedFish <= 0;
    ui.btnEatSnack.disabled = state.inv.snack <= 0;

    if (state.mode === "playing" && state.fishing.active) {
      ui.interactPrompt.classList.remove("hidden");
      if (state.fishing.phase === "biting") {
        ui.interactPromptText.textContent = "FISH BITING! Press E to Reel In!";
      } else {
        ui.interactPromptText.textContent = "Watching the bobber... (Move to cancel)";
      }
    } else if (state.mode === "playing" && state.nearbyInteractable) {
      ui.interactPrompt.classList.remove("hidden");
      ui.interactPromptText.textContent = state.nearbyInteractable.prompt;
    } else {
      ui.interactPrompt.classList.add("hidden");
    }
  }

  // --- Finish Flight Transition ---
  function finishFlightToIsland(skipped = false) {
    state.mode = "playing";
    state.screenShake = skipped ? 0 : 0.45;
    ui.btnSkipFlight.classList.add("hidden");
    if (!skipped) {
      burstParticles(PLANE_WRECK.x + 28, PLANE_WRECK.y - 6, "#d9b073", 22, 110);
      burstParticles(PLANE_WRECK.x + 15, PLANE_WRECK.y - 12, "#f0a43b", 14, 90);
    }
    showToast("Touchdown on Castaway Cove! Move north to the clearing and loot the Supply Crate.", "good", 4600);
    syncHUD();
  }

  // --- Playable Flight Interstitial Update ---
  function updateFlight(dt) {
    const fl = state.flight;
    fl.elapsed += dt;
    fl.scrollX += (fl.phase === "crash" ? 110 : 270) * dt;
    if (fl.hitCooldown > 0) fl.hitCooldown = Math.max(0, fl.hitCooldown - dt);
    if (fl.lightningFlash > 0) fl.lightningFlash = Math.max(0, fl.lightningFlash - dt * 2.4);

    for (const r of fl.rain) {
      r.x -= r.speed * 0.72 * dt;
      r.y += r.speed * dt;
      if (r.y > H + 20 || r.x < -30) {
        r.x = Math.random() * (W + 300);
        r.y = -20 - Math.random() * 80;
      }
    }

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
          color: Math.random() < 0.5 ? "#f0a43b" : "#ffe07d",
        });
      }
    }

    let ix = 0;
    let iy = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;

    if (fl.phase === "takeoff") {
      const targetY = 240;
      fl.planeY += (targetY - fl.planeY) * dt * 0.95 + iy * 195 * dt;
      fl.planeX += ix * 170 * dt;
      fl.planeX = Math.max(120, Math.min(460, fl.planeX));
      fl.planeY = Math.max(80, Math.min(455, fl.planeY));
      fl.pitch = -0.14 + iy * 0.16;
      fl.statusBanner = "FLIGHT 407 // DEPARTING NEW YORK CITY";

      if (fl.elapsed >= 4.0) {
        fl.phase = "storm";
        fl.statusBanner = "ATLANTIC STORM FRONT — DODGE LIGHTNING CELLS!";
        sfx.playThunder();
        fl.lightningFlash = 0.7;
        syncHUD();
      }
    } else if (fl.phase === "storm") {
      fl.planeX += ix * 235 * dt;
      fl.planeY += iy * 255 * dt;
      fl.planeY += Math.sin(fl.elapsed * 5.2) * 26 * dt;
      fl.planeX = Math.max(110, Math.min(540, fl.planeX));
      fl.planeY = Math.max(76, Math.min(490, fl.planeY));
      fl.pitch = iy * 0.22 + Math.sin(fl.elapsed * 6) * 0.03;

      fl.spawnTimer -= dt;
      if (fl.spawnTimer <= 0) {
        fl.spawnTimer = 0.95 + Math.random() * 0.45;
        fl.stormCells.push({
          x: W + 90,
          y: 90 + Math.random() * 365,
          r: 44 + Math.random() * 14,
          vx: -310 - Math.random() * 110,
          boltPhase: Math.random() * 6,
          hit: false,
        });
      }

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
                color: "#ffe07d",
              });
            }
          }
        }
        if (c.x < -140) fl.stormCells.splice(i, 1);
      }

      if (fl.elapsed >= 12.2 || fl.engineIntegrity <= 0) {
        fl.phase = "descent";
        fl.engineIntegrity = 0;
        fl.engineSmoking = true;
        fl.lightningFlash = 1.0;
        state.screenShake = 0.45;
        fl.statusBanner = "MAYDAY! ENGINE LOST — GUIDE PLANE ONTO THE BEACH!";
        sfx.playThunder();
        sfx.playEngineHit();
        syncHUD();
      }
    } else if (fl.phase === "descent") {
      for (let i = fl.stormCells.length - 1; i >= 0; i--) {
        fl.stormCells[i].x -= 360 * dt;
        if (fl.stormCells[i].x < -140) fl.stormCells.splice(i, 1);
      }

      fl.warningTimer -= dt;
      if (fl.warningTimer <= 0) {
        fl.warningTimer = 1.1;
        sfx.playWarningBeep();
      }

      fl.islandX = Math.max(660, fl.islandX - 185 * dt);
      fl.planeX += (82 + ix * 160) * dt;
      fl.planeY += (66 + iy * 200) * dt;
      fl.planeX = Math.max(120, Math.min(W - 140, fl.planeX));
      fl.planeY = Math.max(90, Math.min(505, fl.planeY));
      fl.pitch = 0.16 + iy * 0.18;

      const beachY = 478;
      const reachedIsland = fl.planeX >= fl.islandX - 25 && fl.planeY >= beachY - 38;
      const hitWaterOrBeach = fl.planeY >= 492 && fl.islandX <= 740;

      if (reachedIsland || hitWaterOrBeach || fl.planeX > fl.islandX + 165) {
        fl.phase = "crash";
        fl.crashTimer = 0;
        fl.planeY = Math.min(486, Math.max(468, fl.planeY));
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
            color: k % 2 === 0 ? "#d9b073" : "#f0a43b",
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

  // --- Graphic Novel Flight Interstitial Renderer ---
  function renderFlight() {
    const fl = state.flight;

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 14;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Stormy Graphic Novel Deep Indigo Sky & Ocean base (seamless behind scrolling NYC painting)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0, "#121a28");
    skyGrad.addColorStop(0.65, "#233245");
    skyGrad.addColorStop(1, "#182836");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Painted Graphic Novel NYC Stormy Dusk Backdrop scrolling smoothly left!
    const nycScroll = -fl.scrollX * 0.34;
    if (assets.nycReady && nycScroll > -W - 60) {
      ctx.save();
      ctx.drawImage(assets.nyc, nycScroll, 0, W, H);
      // Soft gradient fade on right edge of NYC image into stormy Atlantic sky
      const edgeX = nycScroll + W;
      const blendGrad = ctx.createLinearGradient(edgeX - 180, 0, edgeX + 20, 0);
      blendGrad.addColorStop(0, "rgba(24, 38, 52, 0)");
      blendGrad.addColorStop(1, "rgba(24, 38, 52, 1)");
      ctx.fillStyle = blendGrad;
      ctx.fillRect(edgeX - 180, 0, 210, H);
      ctx.restore();
    }

    // Animated hand-inked dark ocean waves across the bottom once past NYC
    const oceanY = Math.round(H * 0.76);
    const seaAlpha = Math.min(1, Math.max(0, (fl.elapsed - 2.6) / 2.2));
    if (seaAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = seaAlpha;
      const seaGrad = ctx.createLinearGradient(0, oceanY, 0, H);
      seaGrad.addColorStop(0, "#183747");
      seaGrad.addColorStop(1, "#0d1f2b");
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, oceanY, W, H - oceanY);

      // Bold comic ink horizon line
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, oceanY);
      ctx.lineTo(W, oceanY);
      ctx.stroke();

      // Stylized hand-inked wave crests
      ctx.strokeStyle = "#8bc2cf";
      ctx.lineWidth = 2.2;
      for (let row = 0; row < 4; row++) {
        const wy = oceanY + 18 + row * 32;
        for (let i = 0; i < 12; i++) {
          const wx = ((i * 124 - fl.scrollX * (0.85 + row * 0.2)) % (W + 150) + (W + 150)) % (W + 150) - 75;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.quadraticCurveTo(wx + 24, wy - 8, wx + 48, wy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2. Hand-Inked Castaway Cove Island Silhouette rising on the right during Descent & Crash!
    if (fl.phase === "descent" || fl.phase === "crash") {
      ctx.save();
      ctx.translate(fl.islandX, oceanY + 8);

      // Volcanic mountain peak silhouette with bold ink & amber dusk rim
      ctx.fillStyle = "#2b2528";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-45, 2);
      ctx.lineTo(45, -88);
      ctx.lineTo(95, -108);
      ctx.lineTo(155, -62);
      ctx.quadraticCurveTo(280, -76, 460, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Warm dusk rim highlight along left slope of volcano
      ctx.strokeStyle = "#d97b34";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, -16);
      ctx.lineTo(45, -86);
      ctx.lineTo(92, -105);
      ctx.stroke();

      // Silhouetted hand-inked palm trees
      const ridgePalms = [175, 240, 315, 375];
      for (const px of ridgePalms) {
        ctx.strokeStyle = "#0a0d12";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(px, -28);
        ctx.quadraticCurveTo(px - 6, -58, px + 4, -76);
        ctx.stroke();
        for (let a = 0; a < 5; a++) {
          const ang = -2.6 + a * 0.62;
          ctx.beginPath();
          ctx.moveTo(px + 4, -76);
          ctx.lineTo(px + 4 + Math.cos(ang) * 20, -76 + Math.sin(ang) * 14);
          ctx.stroke();
        }
      }

      // Warm sandy crash beach strip with bold comic ink contour
      ctx.fillStyle = "#d9ae72";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(155, 6, 205, 22, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (fl.phase === "descent") {
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 10);
        ctx.strokeStyle = `rgba(240, 164, 59, ${(0.5 + pulse * 0.5).toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(88, 0, 86, 16, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        drawComicCallout(88, -32 - pulse * 5, "LAND ON BEACH!", "#f0a43b", "#140b02");
      }

      ctx.restore();
    }

    // 3. Hand-Inked Storm Clouds & Jagged Comic Lightning Cells
    for (const c of fl.stormCells) {
      ctx.save();
      ctx.translate(c.x, c.y);

      ctx.strokeStyle = "rgba(240, 164, 59, 0.45)";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, c.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bold comic-inked thundercloud cluster
      ctx.fillStyle = "#202b38";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-18, 5, c.r * 0.54, 0, Math.PI * 2);
      ctx.arc(17, 6, c.r * 0.5, 0, Math.PI * 2);
      ctx.arc(0, -10, c.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Stark white/cyan comic lightning bolt
      if (Math.sin(c.boltPhase) > -0.25) {
        ctx.strokeStyle = "#0a0d12";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(4, -22);
        ctx.lineTo(-9, -2);
        ctx.lineTo(5, 2);
        ctx.lineTo(-11, 28);
        ctx.stroke();

        ctx.strokeStyle = "#9ef0ff";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Stylized Comic Smoke Rings & Sparks
    for (const sp of fl.smokePuffs) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, (sp.life / sp.maxLife) * 0.78);
      ctx.fillStyle = sp.dark ? "#222932" : "#d9b47c";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const sk of fl.sparks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sk.life / sk.maxLife);
      ctx.fillStyle = sk.color;
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sk.x, sk.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 5. Hand-Inked Graphic Novel Bush Plane
    ctx.save();
    ctx.translate(fl.planeX, fl.planeY);
    ctx.rotate(fl.pitch);

    // Tail fin
    ctx.fillStyle = "#546878";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-36, -2);
    ctx.lineTo(-47, -23);
    ctx.lineTo(-32, -23);
    ctx.lineTo(-20, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fuselage with bold ink outline
    ctx.fillStyle = "#8a9aa6";
    ctx.beginPath();
    ctx.moveTo(-38, -4);
    ctx.lineTo(26, -11);
    ctx.quadraticCurveTo(45, -7, 45, 4);
    ctx.quadraticCurveTo(36, 12, -28, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm graphic-novel orange-red livery stripe
    ctx.fillStyle = "#e3503b";
    ctx.fillRect(-29, 0, 60, 4.5);

    // Inked cockpit canopy
    ctx.fillStyle = "#6bcce0";
    ctx.beginPath();
    ctx.moveTo(8, -9);
    ctx.lineTo(25, -9);
    ctx.lineTo(31, -2);
    ctx.lineTo(8, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Wing + cross-hatch line
    ctx.fillStyle = "#5c6f7e";
    ctx.fillRect(-10, -15, 25, 5.5);
    ctx.strokeRect(-10, -15, 25, 5.5);

    // Spinning prop
    ctx.strokeStyle = "#f4ead6";
    ctx.lineWidth = 3;
    const propH = fl.phase === "crash" ? 8 : 16 + Math.sin(state.time * 65) * 6;
    ctx.beginPath();
    ctx.moveTo(46, -propH);
    ctx.lineTo(46, propH);
    ctx.stroke();

    if (Math.sin(state.time * 10) > 0) {
      ctx.fillStyle = "#ff4d4d";
      ctx.beginPath();
      ctx.arc(-2, -14, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 6. Slanting Comic Rain Streaks
    ctx.strokeStyle = fl.phase === "takeoff" ? "rgba(215, 232, 245, 0.14)" : "rgba(210, 234, 248, 0.36)";
    ctx.lineWidth = 1.6;
    for (const r of fl.rain) {
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.55, r.y + r.len);
      ctx.stroke();
    }

    if (fl.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(235, 248, 255, ${(fl.lightningFlash * 0.48).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 7. Graphic Novel Comic Telemetry Box (Top-Left)
    ctx.fillStyle = "rgba(19, 25, 32, 0.92)";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 3.5;
    drawRoundedRect(18, 16, 446, 58, 8);
    ctx.fill();
    ctx.stroke();

    // Hard comic accent bar
    ctx.fillStyle = fl.phase === "descent" ? "#e3503b" : "#f0a43b";
    ctx.fillRect(21, 19, 6, 52);

    ctx.fillStyle = fl.phase === "descent" ? "#ff7d6b" : "#ffc864";
    ctx.font = "900 13.5px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(fl.statusBanner, 36, 38);

    const engPct = Math.round(fl.engineIntegrity);
    ctx.fillStyle = "#c8d6e0";
    ctx.font = "800 11.5px 'Trebuchet MS', sans-serif";
    ctx.fillText(`ENGINE: ${engPct}%`, 36, 59);

    ctx.fillStyle = "#0b1016";
    drawRoundedRect(122, 48, 150, 12, 4);
    ctx.fill();
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = engPct > 60 ? "#44b86c" : engPct > 25 ? "#f0a43b" : "#e3503b";
    drawRoundedRect(124, 50, Math.max(0, 146 * (engPct / 100)), 8, 2);
    ctx.fill();

    ctx.fillStyle = "#f4ead6";
    ctx.fillText("WASD / ARROWS TO FLY", 288, 59);

    // 8. Dramatic Comic Chapter Fadeout after Crash
    if (fl.phase === "crash" && fl.crashTimer > 0.65) {
      const fade = Math.min(1, (fl.crashTimer - 0.65) / 1.25);
      ctx.fillStyle = `rgba(10, 14, 19, ${fade.toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);

      if (fade > 0.35) {
        const a = Math.min(1, (fade - 0.35) * 2);
        ctx.fillStyle = `rgba(244, 234, 214, ${a.toFixed(2)})`;
        ctx.font = "900 30px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CASTAWAY COVE — NIGHT ONE", W / 2, H / 2 - 12);
        ctx.fillStyle = `rgba(240, 164, 59, ${a.toFixed(2)})`;
        ctx.font = "800 16px 'Trebuchet MS', sans-serif";
        ctx.fillText("You made it to shore. Survive your first night.", W / 2, H / 2 + 22);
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
      burstParticles(state.player.x, state.player.y - 10, "#ffc864", 10, 60);
      addFloatingText(state.player.x, state.player.y - 24, "+45% ENERGY", "#8df0b1");
      showToast("Ate ration bar! Energy restored.", "good");
      syncHUD();
      return;
    }

    if (type === "cooked" && state.inv.cookedFish > 0) {
      state.inv.cookedFish -= 1;
      state.hunger = Math.min(100, state.hunger + 65);
      state.player.hungerWarned = false;
      sfx.playEat();
      burstParticles(state.player.x, state.player.y - 10, "#f0a43b", 12, 65);
      addFloatingText(state.player.x, state.player.y - 24, "+65% ENERGY", "#8df0b1");
      showToast("Hot grilled fish! Stamina restored.", "good");
      syncHUD();
      return;
    }

    sfx.playHint();
    showToast("No ready-to-eat food yet! Loot the Supply Crate or cook a fish at the campfire.", "warn");
  }

  // --- Win Check ---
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
      burstParticles(state.stations.shelter.x, state.stations.shelter.y - 10, "#ffc864", 24, 120);
      burstParticles(state.stations.campfire.x, state.stations.campfire.y - 10, "#e3503b", 18, 100);
      syncHUD();
      setTimeout(() => {
        if (state.mode === "won") {
          ui.winScreen.classList.remove("hidden");
        }
      }, 650);
    }
  }

  // --- Find Closest Interactable (including 360° Shoreline Fishing) ---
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

    const crate = state.stations.crate;
    if (!crate.opened) {
      consider(crate, 66, "crate", "Open Supply Crate", 15);
    }

    const bench = state.stations.craftBench;
    if (!state.goals.rodCrafted) {
      const canCraft = state.inv.wood >= 1 && state.inv.rope >= 1;
      consider(
        bench,
        66,
        "craftRod",
        canCraft ? "Craft Fishing Rod (1 Wood + 1 Rope)" : "Crafting Stump — Need 1 Wood + 1 Rope",
        10
      );
    }

    const fire = state.stations.campfire;
    if (fire.cooking) {
      consider(fire, 68, "campfireBusy", "Fish is sizzling over the fire...", 8);
    } else if (state.inv.fish > 0) {
      consider(fire, 68, "cookFish", "Cook Fish on Campfire", 15);
    } else {
      consider(fire, 60, "campfireIdle", "Campfire — Catch fish from any shoreline to cook here");
    }

    const shelter = state.stations.shelter;
    if (!shelter.built && !shelter.building) {
      const canBuild = state.inv.wood >= 4 && state.inv.leaves >= 3;
      consider(
        shelter,
        78,
        "buildShelter",
        canBuild
          ? "Build Survival Shelter (4 Wood + 3 Palm Leaves)"
          : "Shelter Blueprint — Need 4 Wood + 3 Palm Leaves",
        10
      );
    }

    for (const tree of state.trees) {
      if (!tree.harvested) {
        consider(
          tree,
          60,
          "tree",
          state.tools.axe ? "Chop Palm Tree (+1 Wood)" : "Marked Tree (Need Axe from Crate)"
        );
      }
    }

    for (const dw of state.driftwood) {
      if (!dw.harvested) {
        consider(
          dw,
          56,
          "driftwood",
          state.tools.axe ? "Chop Driftwood (+1 Wood)" : "Driftwood (Need Axe from Crate)",
          6
        );
      }
    }

    for (const lp of state.leafPlants) {
      if (!lp.harvested) {
        consider(lp, 56, "leaf", "Gather Palm Leaves (+1 Palm Leaf)", 4);
      }
    }

    // 360° Shoreline Fishing anywhere along the island's coast or pier!
    const castTarget = findWaterCastTarget(px, py, state.player.facingX, state.player.facingY);
    if (castTarget) {
      candidates.push({
        obj: { x: castTarget.bobberX, y: castTarget.bobberY, castTarget },
        dist: 48,
        type: "fish",
        prompt: state.tools.rod
          ? castTarget.onPier
            ? "Cast Fishing Line from Pier"
            : "Cast Fishing Line into the Sea"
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
        burstParticles(state.fishing.bobberX, state.fishing.bobberY, "#9ef0ff", 16, 95);
        addFloatingText(state.player.x, state.player.y - 26, "+1 RAW FISH!", "#8df0b1");
        showToast("Caught a fresh fish! Take it to the campfire to grill.", "good");
        syncHUD();
      } else {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        sfx.playSplash();
        showToast("Too early! Wait for the bobber to plunge and flash 'FISH BITING!', then press E.", "normal");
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
        burstParticles(obj.x, obj.y - 6, "#ffc864", 18, 85);
        addFloatingText(obj.x, obj.y - 24, "+AXE, +1 ROPE, +1 RATION, +2 WOOD", "#ffc864");
        showToast("Supply Crate opened! Got Camp Axe, 1 Rope, 1 Ration Snack, and 2 Wood.", "good", 4500);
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
          burstParticles(obj.x, obj.y - 8, "#44b86c", 16, 85);
          addFloatingText(obj.x, obj.y - 24, "FISHING ROD CRAFTED!", "#8df0b1");
          showToast("Fishing Rod crafted! Walk to ANY shoreline around the island (360°) and press E to cast!", "good", 4500);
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
          showToast("You need the Camp Axe first! Open the Supply Crate in the clearing.", "warn");
          return;
        }
        obj.harvested = true;
        obj.shake = 0.35;
        state.inv.wood += 1;
        p.actionAnim = 0.32;
        p.actionType = "chop";
        state.screenShake = 0.12;
        sfx.playChop();
        burstParticles(obj.x, obj.y - 10, "#9c6638", 12, 85);
        burstParticles(obj.x, obj.y - 24, "#3a8f4d", 8, 70);
        addFloatingText(obj.x, obj.y - 26, "+1 WOOD", "#ffc864");
        showToast(`Chopped palm timber! Wood: ${state.inv.wood}`, "good", 2400);
        syncHUD();
        break;
      }

      case "driftwood": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("You need the Camp Axe first! Open the Supply Crate in the clearing.", "warn");
          return;
        }
        obj.harvested = true;
        state.inv.wood += 1;
        p.actionAnim = 0.32;
        p.actionType = "chop";
        sfx.playChop();
        burstParticles(obj.x, obj.y - 4, "#b58552", 12, 75);
        addFloatingText(obj.x, obj.y - 22, "+1 WOOD", "#ffc864");
        showToast(`Salvaged driftwood! Wood: ${state.inv.wood}`, "good", 2400);
        syncHUD();
        break;
      }

      case "leaf": {
        obj.harvested = true;
        state.inv.leaves += 1;
        p.actionAnim = 0.28;
        p.actionType = "gather";
        sfx.playLeaf();
        burstParticles(obj.x, obj.y - 6, "#44b86c", 12, 70);
        addFloatingText(obj.x, obj.y - 22, "+1 PALM LEAF", "#8df0b1");
        showToast(`Gathered palm fronds! Leaves: ${state.inv.leaves}`, "good", 2400);
        syncHUD();
        break;
      }

      case "fish": {
        if (!state.tools.rod) {
          sfx.playHint();
          showToast("Craft a Fishing Rod at the Crafting Stump first (1 Wood + 1 Rope)!", "warn");
          return;
        }
        const ct = obj.castTarget;
        p.facingX = ct.dirX;
        p.facingY = ct.dirY;
        state.fishing.active = true;
        state.fishing.phase = "waiting";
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
          burstParticles(obj.x, obj.y - 10, "#f0a43b", 10, 55);
          showToast("Grilling fish over the campfire...", "normal", 2400);
          syncHUD();
        }
        break;
      }

      case "campfireIdle": {
        sfx.playHint();
        showToast("Campfire ready. Catch a fish from any shoreline around the island, then grill it here!", "normal");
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
          burstParticles(obj.x, obj.y - 8, "#d9a86c", 16, 85);
          showToast("Building your survival shelter...", "normal", 2200);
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

  // --- Solid Obstacles ---
  function getSolidObstacles() {
    const obs = [];
    for (const cb of CLIFF_BARRIERS) obs.push(cb);
    for (const t of state.trees) obs.push({ x: t.x, y: t.y, r: 12 });
    obs.push({ x: PLANE_WRECK.x, y: PLANE_WRECK.y, r: 30 });
    obs.push({ x: state.stations.crate.x, y: state.stations.crate.y, r: 17 });
    obs.push({ x: state.stations.craftBench.x, y: state.stations.craftBench.y, r: 16 });
    obs.push({ x: state.stations.campfire.x, y: state.stations.campfire.y, r: 17 });
    if (state.stations.shelter.built) {
      obs.push({ x: state.stations.shelter.x, y: state.stations.shelter.y, r: 28 });
    }
    return obs;
  }

  // --- Update Loop ---
  function update(dt) {
    state.time += dt;
    if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.4);

    if (state.mode === "flight") {
      updateFlight(dt);
      return;
    }

    const targetTwilight = state.wonOnce ? 1 : 0;
    state.twilightProgress += (targetTwilight - state.twilightProgress) * Math.min(1, dt * 1.4);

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

    // Stylized rising dark comic smoke from crashed plane & crimson flare
    if (Math.random() < dt * 5) {
      state.particles.push({
        x: PLANE_WRECK.x + 12 + (Math.random() - 0.5) * 8,
        y: PLANE_WRECK.y - 10,
        vx: -12 + (Math.random() - 0.5) * 14,
        vy: -28 - Math.random() * 14,
        r: 4.5 + Math.random() * 4.5,
        color: "rgba(30, 34, 42, 0.7)",
        inked: true,
        life: 0.95,
        maxLife: 0.95,
      });
    }
    if (Math.random() < dt * 4) {
      state.particles.push({
        x: DISTRESS_FLARE.x + (Math.random() - 0.5) * 4,
        y: DISTRESS_FLARE.y - 4,
        vx: -6 + (Math.random() - 0.5) * 10,
        vy: -24 - Math.random() * 14,
        r: 2.5 + Math.random() * 2.5,
        color: Math.random() < 0.5 ? "rgba(255, 110, 95, 0.8)" : "rgba(55, 45, 55, 0.55)",
        life: 0.75,
        maxLife: 0.75,
      });
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (!pt.inked) pt.vy += 40 * dt;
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

    if (!state.wonOnce) {
      state.hunger = Math.max(0, state.hunger - 0.52 * dt);
      if (state.hunger < 30 && !p.hungerWarned) {
        p.hungerWarned = true;
        showToast("Energy running low! Press F or click your Ration / Cooked Fish to eat.", "warn", 4200);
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
          color: "rgba(255, 224, 175, 0.82)",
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
        burstParticles(fire.x, fire.y - 12, "#ffc864", 14, 75);
        addFloatingText(fire.x, fire.y - 26, "+1 COOKED FISH!", "#ffc864");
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
          "#d9a86c",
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
        burstParticles(shelter.x, shelter.y - 10, "#44b86c", 20, 95);
        addFloatingText(shelter.x, shelter.y - 32, "SHELTER COMPLETE!", "#8df0b1");
        showToast("Survival shelter built! Base is ready for nightfall.", "good", 4200);
        checkWinCondition();
      }
    }

    // Fishing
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
          burstParticles(state.fishing.bobberX, state.fishing.bobberY, "#c2f5ff", 10, 65);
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

    // Player Movement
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

      let speed = 198;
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
          const toShoreX = 520 - p.x;
          const toShoreY = 315 - p.y;
          const len = Math.hypot(toShoreX, toShoreY) || 1;
          p.knockVX = (toShoreX / len) * 250;
          p.knockVY = (toShoreY / len) * 250;
          p.knockTimer = 0.34;
          p.sharkSlowTimer = 2.6;
          p.sharkImmunity = 2.2;
          state.screenShake = 0.28;
          sfx.playSharkBump();
          burstParticles(p.x, p.y, "#9ee8f0", 16, 95);
          addRipple(p.x, p.y, 40);
          addFloatingText(p.x, p.y - 24, "SHARK BUMP!", "#9ef0ff");
          showToast("Whoa! A shark bumped you back toward shore! (Slowed briefly)", "warn", 3400);
          break;
        }
      }
    }

    state.nearbyInteractable = findNearbyInteractable();
    syncHUD();
  }

  // --- Graphic Novel Drawing Helpers ---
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

  function drawComicCallout(x, y, text, bgColor = "#171e26", textColor = "#f4ead6") {
    ctx.save();
    ctx.font = "900 11.5px 'Trebuchet MS', sans-serif";
    const tw = ctx.measureText(text).width;
    const bw = tw + 16;
    const bh = 22;
    const bx = x - bw / 2;
    const by = y - bh / 2;

    // Hard comic offset shadow
    ctx.fillStyle = "#090c10";
    drawRoundedRect(bx + 2.5, by + 2.5, bw, bh, 5);
    ctx.fill();

    ctx.fillStyle = bgColor;
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.2;
    drawRoundedRect(bx, by, bw, bh, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawWorldSign(x, y, text, highlight = false) {
    drawComicCallout(
      x,
      y,
      text,
      highlight ? "#f0a43b" : "rgba(22, 29, 37, 0.94)",
      highlight ? "#140a02" : "#f4ead6"
    );
  }

  function drawBeaconRing(x, y, r) {
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 4.5);
    ctx.save();
    ctx.strokeStyle = `rgba(240, 164, 59, ${(0.5 + pulse * 0.45).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(x, y, r + pulse * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawPaintedIslandBackdrop() {
    if (assets.islandReady) {
      ctx.drawImage(assets.island, 0, 0, W, H);
    } else {
      ctx.fillStyle = "#183946";
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle animated hand-inked wave glints over the painted water so the sea feels alive!
    ctx.save();
    ctx.strokeStyle = "rgba(185, 232, 238, 0.28)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    const shimmerSpots = [
      [88, 92], [965, 110], [990, 290], [985, 480], [95, 540], [785, 295], [820, 345], [755, 360],
    ];
    for (let i = 0; i < shimmerSpots.length; i++) {
      const [sx, sy] = shimmerSpots[i];
      const ox = Math.sin(state.time * 1.4 + i * 1.7) * 8;
      ctx.beginPath();
      ctx.moveTo(sx + ox, sy);
      ctx.quadraticCurveTo(sx + ox + 12, sy - 4, sx + ox + 24, sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlaneWreckAndFlare() {
    // Sand skid trench behind crashed plane
    ctx.save();
    ctx.translate(PLANE_WRECK.x, PLANE_WRECK.y);
    ctx.rotate(-0.24);

    ctx.fillStyle = "rgba(84, 58, 34, 0.42)";
    ctx.beginPath();
    ctx.ellipse(-42, 10, 52, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Comic drop shadow
    ctx.fillStyle = "rgba(10, 14, 18, 0.45)";
    ctx.beginPath();
    ctx.ellipse(3, 12, 46, 17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Twin wings (bold hand-inked graphic novel style matching Option 3!)
    ctx.fillStyle = "#798c99";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.6;

    // Upper left wing + engine nacelle
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.lineTo(-26, -42);
    ctx.lineTo(-8, -44);
    ctx.lineTo(10, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower right wing + engine nacelle
    ctx.beginPath();
    ctx.moveTo(-6, 8);
    ctx.lineTo(8, 42);
    ctx.lineTo(24, 38);
    ctx.lineTo(14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin engine pods on wings
    ctx.fillStyle = "#485866";
    drawRoundedRect(-20, -26, 16, 9, 3);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(2, 18, 16, 9, 3);
    ctx.fill();
    ctx.stroke();

    // Tail stabilizer
    ctx.fillStyle = "#6c7f8c";
    ctx.beginPath();
    ctx.moveTo(-30, -2);
    ctx.lineTo(-42, -16);
    ctx.lineTo(-32, -17);
    ctx.lineTo(-22, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Main twin-prop fuselage
    ctx.fillStyle = "#96a8b5";
    drawRoundedRect(-36, -11, 74, 22, 10);
    ctx.fill();
    ctx.stroke();

    // Graphic-novel crimson stripe along fuselage
    ctx.fillStyle = "#d94a38";
    ctx.fillRect(-30, -2, 54, 4.5);

    // Inked cockpit windows
    ctx.fillStyle = "#3c697a";
    drawRoundedRect(14, -7.5, 14, 15, 4);
    ctx.fill();
    ctx.stroke();

    // Cross-hatching damage cracks near smoking engine bay
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -9);
    ctx.lineTo(9, -2);
    ctx.lineTo(15, -8);
    ctx.stroke();

    // Warm rim highlight on top edge facing campfire
    ctx.strokeStyle = "rgba(255, 185, 85, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-26, -10);
    ctx.lineTo(24, -10);
    ctx.stroke();

    ctx.restore();

    // Burning Crimson Distress Flare beside the wreck (just like Option 3's mockup!)
    ctx.save();
    ctx.translate(DISTRESS_FLARE.x, DISTRESS_FLARE.y);
    const pulse = 0.85 + Math.sin(state.time * 12) * 0.15;
    const fGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 48 * pulse);
    fGrad.addColorStop(0, "rgba(255, 72, 62, 0.72)");
    fGrad.addColorStop(0.5, "rgba(235, 50, 50, 0.25)");
    fGrad.addColorStop(1, "rgba(235, 50, 50, 0)");
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 48 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Flare cylinder
    ctx.fillStyle = "#b82e24";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2;
    drawRoundedRect(-7, -3, 14, 6, 2);
    ctx.fill();
    ctx.stroke();

    // Bright white-crimson spark core
    ctx.fillStyle = "#fff1e6";
    ctx.beginPath();
    ctx.arc(6, -1, 4.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLagoonLife() {
    // Little inked fish silhouettes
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
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = f.color;
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-11, -3.5);
      ctx.lineTo(-11, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Bold hand-inked comic shark silhouettes
    for (const s of state.sharks) {
      const tailWag = Math.sin(state.time * 7.5 + s.angle) * 5.5;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.dir);
      ctx.scale(s.size, s.size);

      // Stylized comic white surface wake lines
      ctx.strokeStyle = "rgba(235, 248, 252, 0.58)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-22, -13);
      ctx.moveTo(9, 0);
      ctx.lineTo(-22, 13);
      ctx.stroke();

      // Deep dark ink shark body silhouette
      ctx.fillStyle = "rgba(10, 18, 24, 0.84)";
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.quadraticCurveTo(10, -9.5, -13, -4.5);
      ctx.lineTo(-26, -11 + tailWag * 0.55);
      ctx.lineTo(-19, tailWag * 0.25);
      ctx.lineTo(-26, 11 + tailWag * 0.55);
      ctx.lineTo(-13, 4.5);
      ctx.quadraticCurveTo(10, 9.5, 24, 0);
      ctx.closePath();
      ctx.fill();

      // Pectoral fins
      ctx.beginPath();
      ctx.moveTo(5, -6);
      ctx.lineTo(-6, -18);
      ctx.lineTo(-4, -4);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(5, 6);
      ctx.lineTo(-6, 18);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();

      // Crisp curved dorsal fin cutting water with comic white rim
      ctx.fillStyle = "#141d26";
      ctx.strokeStyle = "#e8f8fc";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(6, -1);
      ctx.quadraticCurveTo(-1, -15, -10, -2);
      ctx.quadraticCurveTo(-1, 1, 6, -1);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Water ripples
    for (const rp of state.ripples) {
      const alpha = (rp.life / rp.maxLife) * 0.65;
      ctx.strokeStyle = `rgba(235, 248, 252, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawPier() {
    ctx.save();
    // Comic drop shadow in turquoise cove
    ctx.fillStyle = "rgba(8, 20, 26, 0.4)";
    drawRoundedRect(PIER.x + 5, PIER.y + 8, PIER.w, PIER.h, 4);
    ctx.fill();

    // Wooden pilings with ink outlines
    const posts = [
      [PIER.x + 8, PIER.y + 3],
      [PIER.x + 8, PIER.y + PIER.h - 3],
      [PIER.x + PIER.w - 8, PIER.y + 3],
      [PIER.x + PIER.w - 8, PIER.y + PIER.h - 3],
    ];
    for (const [px, py] of posts) {
      ctx.fillStyle = "#593b21";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Inked plank deck
    ctx.fillStyle = "#8a603b";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.8;
    drawRoundedRect(PIER.x, PIER.y, PIER.w, PIER.h, 4);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#2b1a0c";
    ctx.lineWidth = 2;
    for (let x = PIER.x + 14; x < PIER.x + PIER.w - 6; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, PIER.y + 2);
      ctx.lineTo(x, PIER.y + PIER.h - 2);
      ctx.stroke();
    }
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

    // Hard comic cast shadow away from campfire
    ctx.fillStyle = "rgba(10, 12, 16, 0.4)";
    ctx.beginPath();
    ctx.ellipse(-4, 12, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hand-inked wooden supply crate (matching Option 3 mockup!)
    ctx.fillStyle = c.opened ? "#6b4a2a" : "#9c6a3b";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.8;
    drawRoundedRect(-18, -16, 36, 30, 3);
    ctx.fill();
    ctx.stroke();

    // Wood slat lines
    ctx.strokeStyle = "#3d2511";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, -5);
    ctx.lineTo(16, -5);
    ctx.moveTo(-16, 5);
    ctx.lineTo(16, 5);
    ctx.moveTo(-14, -14);
    ctx.lineTo(14, 12);
    ctx.stroke();

    // Warm amber campfire rim highlight on right face
    ctx.strokeStyle = "rgba(255, 195, 95, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, -13);
    ctx.lineTo(16, 12);
    ctx.stroke();

    if (c.opened) {
      ctx.fillStyle = "#1c1510";
      drawRoundedRect(-12, -10, 24, 15, 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#f0a43b";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2;
      drawRoundedRect(-6, -5, 12, 9, 2);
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

    ctx.fillStyle = "rgba(10, 12, 16, 0.38)";
    ctx.beginPath();
    ctx.ellipse(4, 11, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hand-inked tree stump with flared roots (just like Option 3!)
    ctx.fillStyle = "#6e4727";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 6, 19, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cca068";
    ctx.beginPath();
    ctx.ellipse(0, -4, 18, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#7a5329";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, -4, 10, 5.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Warm rim highlight facing fire
    ctx.strokeStyle = "rgba(255, 195, 95, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -4, 17, Math.PI * 0.8, Math.PI * 1.35);
    ctx.stroke();

    ctx.restore();

    if (!state.goals.rodCrafted) {
      drawWorldSign(b.x, b.y - 28, "CRAFT ROD (1W + 1R)", obj.key === "rod");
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

    // Rich dramatic warm campfire light pool across the clearing (Option 3 signature glow!)
    const glowR = 96 + Math.sin(state.time * 9) * 6 + state.twilightProgress * 55;
    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, glowR);
    grad.addColorStop(0, "rgba(255, 175, 65, 0.56)");
    grad.addColorStop(0.45, "rgba(240, 125, 38, 0.22)");
    grad.addColorStop(1, "rgba(240, 100, 25, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Hand-inked stone ring
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      ctx.fillStyle = i % 2 === 0 ? "#857363" : "#6b5d52";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 16, Math.sin(a) * 12, 5.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Crossed charred logs
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(10, 5);
    ctx.moveTo(10, -5);
    ctx.lineTo(-10, 5);
    ctx.stroke();
    ctx.strokeStyle = "#5c3518";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Bold comic-inked dancing flames
    const flick = Math.sin(state.time * 14) * 3;
    ctx.fillStyle = "#e85420";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-10, 3);
    ctx.quadraticCurveTo(-8, -16, flick * 0.4, -23 - flick);
    ctx.quadraticCurveTo(9, -16, 10, 3);
    ctx.quadraticCurveTo(0, 7, -10, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffd152";
    ctx.beginPath();
    ctx.moveTo(-5.5, 2);
    ctx.quadraticCurveTo(-3, -10, -flick * 0.3, -14 - flick * 0.6);
    ctx.quadraticCurveTo(4.5, -10, 5.5, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fff6d6";
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.2, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (f.cooking) {
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-19, -15);
      ctx.lineTo(19, -15);
      ctx.stroke();
      ctx.strokeStyle = "#8a5a2d";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = f.cookProgress > 0.65 ? "#e68a35" : "#5fb8c9";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -15, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bw = 68;
      const bh = 11;
      ctx.fillStyle = "#10161d";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2.2;
      drawRoundedRect(-bw / 2, -41, bw, bh, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#44b86c";
      drawRoundedRect(-bw / 2 + 2, -39, (bw - 4) * Math.min(1, f.cookProgress), bh - 4, 2);
      ctx.fill();
    }

    ctx.restore();

    if (f.cooking) {
      drawWorldSign(f.x, f.y - 54, "COOKING FISH...", true);
    } else if (state.inv.fish > 0) {
      drawWorldSign(f.x, f.y - 31, "COOK FISH HERE!", true);
    }
  }

  function drawShelter() {
    const s = state.stations.shelter;
    const obj = getCurrentObjective();

    ctx.save();
    ctx.translate(s.x, s.y);

    if (!s.built) {
      if (obj.key === "shelter" && state.inv.wood >= 4 && state.inv.leaves >= 3) {
        drawBeaconRing(0, 0, 38);
      }

      // Signature Option 3 Glowing Cyan Architectural Blueprint on the dirt!
      const bpPulse = 0.72 + 0.25 * Math.sin(state.time * 4);
      ctx.save();
      ctx.rotate(-0.14);

      const bpGlow = ctx.createRadialGradient(0, 0, 8, 0, 0, 48);
      bpGlow.addColorStop(0, `rgba(102, 227, 255, ${(0.22 * bpPulse).toFixed(2)})`);
      bpGlow.addColorStop(1, "rgba(102, 227, 255, 0)");
      ctx.fillStyle = bpGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(90, 215, 245, ${(0.14 * bpPulse).toFixed(2)})`;
      ctx.strokeStyle = `rgba(120, 236, 255, ${(0.88 * bpPulse).toFixed(2)})`;
      ctx.lineWidth = 2.4;
      drawRoundedRect(-30, -21, 60, 42, 3);
      ctx.fill();
      ctx.stroke();

      // Blueprint schematic interior ridge & floor plan lines
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(0, -21);
      ctx.lineTo(0, 21);
      ctx.stroke();
      ctx.setLineDash([]);

      // Corner blueprint crosshairs
      for (const [cx, cy] of [[-30, -21], [30, -21], [-30, 21], [30, 21]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#b5f6ff";
        ctx.fill();
      }
      ctx.restore();

      if (s.building) {
        const bw = 68;
        ctx.fillStyle = "#10161d";
        ctx.strokeStyle = "#0a0d12";
        ctx.lineWidth = 2.2;
        drawRoundedRect(-bw / 2, -5, bw, 11, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f0a43b";
        drawRoundedRect(-bw / 2 + 2, -3, (bw - 4) * Math.min(1, s.buildProgress), 7, 2);
        ctx.fill();
      }
      ctx.restore();

      const ready = state.inv.wood >= 4 && state.inv.leaves >= 3;
      drawWorldSign(s.x, s.y - 35, "SHELTER (4W + 3L)", obj.key === "shelter" || ready);
      return;
    }

    // Built Hand-Inked Graphic Novel Survival Shelter!
    ctx.fillStyle = "rgba(10, 12, 16, 0.45)";
    ctx.beginPath();
    ctx.ellipse(4, 16, 40, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Woven ground mat
    ctx.fillStyle = "#c99a5b";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.4;
    drawRoundedRect(-24, 6, 48, 18, 4);
    ctx.fill();
    ctx.stroke();

    // Heavy timber A-frame poles
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, 12);
    ctx.lineTo(-22, -26);
    ctx.moveTo(30, 12);
    ctx.lineTo(22, -26);
    ctx.stroke();
    ctx.strokeStyle = "#7a4c25";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    // Layered hand-inked palm thatch roof
    ctx.fillStyle = "#2b6e3f";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 3;
    drawRoundedRect(-35, -26, 70, 36, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#3e8f52";
    for (let i = -24; i <= 24; i += 12) {
      ctx.beginPath();
      ctx.ellipse(i, -12, 7.5, 13, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Ridge pole with amber rim highlight
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-36, -23);
    ctx.lineTo(36, -23);
    ctx.stroke();
    ctx.strokeStyle = "#9c6638";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Warm glowing camp lantern at shelter entrance
    const lanternGlow = ctx.createRadialGradient(22, 10, 2, 22, 10, 36 + state.twilightProgress * 32);
    lanternGlow.addColorStop(0, "rgba(255, 200, 80, 0.8)");
    lanternGlow.addColorStop(1, "rgba(255, 160, 40, 0)");
    ctx.fillStyle = lanternGlow;
    ctx.beginPath();
    ctx.arc(22, 10, 36 + state.twilightProgress * 32, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe07d";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(22, 10, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    drawWorldSign(s.x, s.y - 38, "BASE SHELTER ✓", false);
  }

  function drawDriftwood(d) {
    if (d.harvested) return;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);

    if (state.tools.axe) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 4 + d.x);
      ctx.strokeStyle = `rgba(240, 164, 59, ${(0.4 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 25, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(10, 12, 16, 0.35)";
    drawRoundedRect(-18, -1, 36, 10, 5);
    ctx.fill();

    ctx.fillStyle = "#8a623e";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.6;
    drawRoundedRect(-19, -6, 38, 11, 5);
    ctx.fill();
    ctx.stroke();

    // Comic ink bark lines
    ctx.strokeStyle = "#2e1c0e";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(8, -2);
    ctx.moveTo(-4, 2);
    ctx.lineTo(12, 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawLeafPlant(lp) {
    if (lp.harvested) {
      ctx.save();
      ctx.translate(lp.x, lp.y);
      ctx.fillStyle = "#2b6b3e";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-4, 0, 5, 2.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(4, 0, 5, 2.5, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(lp.x, lp.y);
    const sway = Math.sin(state.time * 2.4 + lp.x * 0.05) * 0.06;

    if (state.goals.crateOpened && !state.goals.shelterBuilt && state.inv.leaves < 3) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 4 + lp.y);
      ctx.strokeStyle = `rgba(95, 232, 145, ${(0.35 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(10, 16, 12, 0.36)";
    ctx.beginPath();
    ctx.ellipse(2, 6, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#287a42" : "#3a9954";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(11, 0, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = "#69c776";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawPalmTree(t) {
    ctx.save();
    ctx.translate(t.x + (t.shake > 0 ? Math.sin(t.shake * 55) * 4 : 0), t.y);

    ctx.fillStyle = "rgba(10, 14, 16, 0.36)";
    ctx.beginPath();
    ctx.ellipse(6, 8, t.harvested ? 13 : 24, t.harvested ? 6 : 11, 0, 0, Math.PI * 2);
    ctx.fill();

    if (t.harvested) {
      ctx.fillStyle = "#6e4727";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 2, 11, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#cca068";
      ctx.beginPath();
      ctx.ellipse(0, -3, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Bold inked curved trunk
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(-5, -14, 2, -32);
    ctx.stroke();

    ctx.strokeStyle = "#8a5c34";
    ctx.lineWidth = 9;
    ctx.stroke();

    // Amber chop marker band
    ctx.strokeStyle = state.tools.axe ? "#f0a43b" : "#b87e42";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-5, -12);
    ctx.lineTo(5, -12);
    ctx.stroke();

    const sway = Math.sin(state.time * 2.1 + t.x * 0.03) * 0.07;
    ctx.translate(2, -34);

    // Inked coconuts
    ctx.fillStyle = "#5c3518";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-4, 4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(4, 5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hand-inked swaying fronds
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#246e3b" : "#378f4e";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(16, 0, 18, 6.5, 0, 0, Math.PI * 2);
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

    // Directional headlamp beam during twilight/nightfall
    if (state.twilightProgress > 0.1) {
      const ang = Math.atan2(p.facingY, p.facingX);
      ctx.save();
      ctx.rotate(ang);
      const cone = ctx.createRadialGradient(8, 0, 6, 65, 0, 95);
      cone.addColorStop(0, `rgba(255, 232, 175, ${(state.twilightProgress * 0.36).toFixed(2)})`);
      cone.addColorStop(1, "rgba(255, 232, 175, 0)");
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

    if (p.wading) {
      ctx.strokeStyle = "rgba(235, 248, 252, 0.78)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 10, 16, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(10, 12, 16, 0.42)";
      ctx.beginPath();
      ctx.ellipse(0, 11, 14, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hand-inked explorer backpack (Option 3 silhouette!)
    ctx.fillStyle = "#59694c";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.4;
    drawRoundedRect(-9 - p.facingX * 4, -8 - bob - p.facingY * 3, 18, 13, 4);
    ctx.fill();
    ctx.stroke();

    // Boots
    const step = p.moving ? Math.sin(p.walkPhase) * 4.5 : 0;
    ctx.fillStyle = "#2b241d";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-5, 9 + step * 0.5, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(5, 9 - step * 0.5, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Khaki/charcoal graphic-novel adventure jacket
    ctx.fillStyle = "#8a7554";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0 - bob, 12, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Dark backpack straps
    ctx.strokeStyle = "#241d15";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-5.5, -6 - bob);
    ctx.lineTo(-5.5, 5 - bob);
    ctx.moveTo(5.5, -6 - bob);
    ctx.lineTo(5.5, 5 - bob);
    ctx.stroke();

    // Head + rugged explorer hair
    ctx.fillStyle = "#f0c596";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -10 - bob, 8.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#2b211a";
    ctx.beginPath();
    ctx.arc(0, -13 - bob, 9, Math.PI * 0.95, Math.PI * 2.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Camp axe chop swing
    if (p.actionAnim > 0 && p.actionType === "chop") {
      const swing = Math.sin((p.actionAnim / 0.32) * Math.PI) * 1.15;
      ctx.save();
      ctx.translate(p.facingX * 10, -4 - bob + p.facingY * 6);
      ctx.rotate(Math.atan2(p.facingY, p.facingX) - 0.6 + swing);
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(17, 0);
      ctx.stroke();
      ctx.strokeStyle = "#b57c45";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = "#c8d6e0";
      ctx.strokeStyle = "#0a0d12";
      ctx.lineWidth = 2;
      ctx.fillRect(12, -6, 6.5, 8.5);
      ctx.strokeRect(12, -6, 6.5, 8.5);
      ctx.restore();
    }

    if (p.sharkSlowTimer > 0) {
      ctx.fillStyle = "#9ef0ff";
      const sp = state.time * 8;
      ctx.beginPath();
      ctx.arc(Math.cos(sp) * 16, -18 + Math.sin(sp) * 4, 3, 0, Math.PI * 2);
      ctx.arc(Math.cos(sp + 2.5) * 16, -16 + Math.sin(sp + 2.5) * 4, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (state.hunger <= 0 && state.mode === "playing") {
      drawWorldSign(p.x, p.y - 38, "LOW ENERGY — PRESS F", true);
    }
  }

  function drawFishingLineAndBobber() {
    if (!state.fishing.active) return;

    const p = state.player;
    const rodTipX = p.x + state.fishing.dirX * 26;
    const rodTipY = p.y - 16 + state.fishing.dirY * 18;

    ctx.save();
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 5.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x + state.fishing.dirX * 6, p.y - 6 + state.fishing.dirY * 4);
    ctx.lineTo(rodTipX, rodTipY);
    ctx.stroke();
    ctx.strokeStyle = "#b57c45";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const isBiting = state.fishing.phase === "biting";
    const bx = state.fishing.bobberX + (isBiting ? Math.sin(state.time * 28) * 3 : 0);
    const by =
      state.fishing.bobberY +
      (isBiting ? 6 + Math.sin(state.time * 22) * 3 : Math.sin(state.time * 4) * 2.5);

    ctx.strokeStyle = "rgba(240, 248, 255, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rodTipX, rodTipY);
    ctx.quadraticCurveTo((rodTipX + bx) / 2, Math.min(rodTipY, by) + 22, bx, by);
    ctx.stroke();

    ctx.fillStyle = "#e3503b";
    ctx.strokeStyle = "#0a0d12";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(bx, by, 6.8, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f4ead6";
    ctx.beginPath();
    ctx.arc(bx, by, 6.8, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    if (isBiting) {
      const pop = 1 + Math.sin(state.time * 16) * 0.06;
      const callX = Math.max(92, Math.min(W - 92, bx));
      const callY = Math.max(46, Math.min(H - 46, by - 36));
      ctx.save();
      ctx.translate(callX, callY);
      ctx.scale(pop, pop);
      drawComicCallout(0, 0, "FISH BITING! PRESS [E]", "#f0a43b", "#140a02");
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
      if (pt.inked) {
        ctx.strokeStyle = "#0a0d12";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
      ctx.font = "900 14px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "#0a0d12";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function drawAtmosphereAndNightfall() {
    ctx.save();

    // Subtle graphic-novel vignette framing the island
    const vig = ctx.createRadialGradient(W * 0.48, H * 0.5, 250, W * 0.5, H * 0.5, W * 0.68);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(8, 12, 20, 0.36)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Rich indigo graphic-novel nightfall once all 4 objectives are finished
    if (state.twilightProgress > 0.01) {
      const a = state.twilightProgress;
      ctx.fillStyle = `rgba(12, 16, 36, ${(a * 0.42).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);

      const fire = state.stations.campfire;
      const fGrad = ctx.createRadialGradient(fire.x, fire.y, 12, fire.x, fire.y, 195);
      fGrad.addColorStop(0, `rgba(255, 168, 65, ${(a * 0.46).toFixed(3)})`);
      fGrad.addColorStop(1, "rgba(255, 130, 35, 0)");
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(fire.x, fire.y, 195, 0, Math.PI * 2);
      ctx.fill();

      for (const ff of state.embers) {
        const fx = ff.x + Math.cos(state.time * 0.9 + ff.phase) * ff.r;
        const fy = ff.y + Math.sin(state.time * 1.2 + ff.phase) * (ff.r * 0.6);
        const glow = 0.4 + 0.6 * Math.sin(state.time * 4.2 + ff.phase * 2);
        ctx.fillStyle = `rgba(255, 205, 95, ${(a * glow).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 3, 0, Math.PI * 2);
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

    drawPaintedIslandBackdrop();
    drawLagoonLife();
    drawPier();

    const obj = getCurrentObjective();
    if (obj.key === "fish" && state.inv.fish === 0 && !state.stations.campfire.cooking) {
      drawWorldSign(PIER.x + PIER.w / 2, PIER.y - 16, "PIER (OR FISH ANY SHORE!)", true);
    }

    for (const dw of state.driftwood) drawDriftwood(dw);
    for (const lp of state.leafPlants) drawLeafPlant(lp);

    const drawList = [];
    drawList.push({ y: PLANE_WRECK.y, fn: drawPlaneWreckAndFlare });
    drawList.push({ y: state.stations.crate.y, fn: drawCrate });
    drawList.push({ y: state.stations.craftBench.y, fn: drawCraftBench });
    drawList.push({ y: state.stations.campfire.y, fn: drawCampfire });
    drawList.push({ y: state.stations.shelter.y, fn: drawShelter });
    for (const t of state.trees) {
      drawList.push({ y: t.y, fn: () => drawPalmTree(t) });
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

  // --- Lifecycle ---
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
      showToast("Back on Castaway Cove! Loot the Supply Crate in the clearing.", "good", 3800);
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

  // --- Input Events ---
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
    ui.btnSound.textContent = muted ? "SFX OFF" : "SFX ON";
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
