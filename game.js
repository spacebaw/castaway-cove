// Castaway Cove: First Night — 2.5D Graphic-Novel First-Person Edition
// Inspired by Void Bastards, Forgive Me Father, XIII & classic DOOM-style 2.5D billboards

(function () {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 1120
  const H = canvas.height;  // 625

  // 2.5D First-Person Camera Constants
  const FOV = Math.PI * 0.48; // ~86 deg horizontal FOV
  const FOCAL = (W / 2) / Math.tan(FOV / 2); // ~596 px
  const BASE_HORIZON = Math.round(H * 0.45); // 281 px
  const EYE_H = 26;

  // Offscreen Mode-7 Ground/Ocean Plane Buffer (280x92 -> <0.6ms per frame!)
  const GR_W = 280;
  const GR_H = 92;
  const groundCanvas = document.createElement("canvas");
  groundCanvas.width = GR_W;
  groundCanvas.height = GR_H;
  const gctx = groundCanvas.getContext("2d");
  const groundImgData = gctx.createImageData(GR_W, GR_H);
  const groundBuf32 = new Uint32Array(groundImgData.data.buffer);

  const sfx = new window.SoundFX();

  const ui = {
    startScreen: document.getElementById("start-screen"),
    winScreen: document.getElementById("win-screen"),
    btnStart: document.getElementById("btn-start"),
    btnSkipFlight: document.getElementById("btn-skip-flight"),
    mouseHint: document.getElementById("mouse-hint"),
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
    slotHands: document.getElementById("slot-hands"),
    slotAxe: document.getElementById("slot-axe"),
    slotRod: document.getElementById("slot-rod"),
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

  // --- Painted Art Assets & Ground Texture Sampling ---
  const assets = {
    island: new Image(),
    islandReady: false,
    nyc: new Image(),
    nycReady: false,
  };

  const GRID_SCALE = 4;
  const GW = Math.ceil(W / GRID_SCALE); // 280
  const GH = Math.ceil(H / GRID_SCALE); // 157
  let terrainGrid = null; // 0=deep, 1=shallow, 2=land

  // High-res sampled RGB map (560x312) for crisp 2.5D ground casting
  const TEX_W = 560;
  const TEX_H = 312;
  let mapTexData = null;

  function buildTerrainAndTextureFromImage(img) {
    // 1. Sample 560x312 RGB texture for 2.5D ground plane
    const texCanvas = document.createElement("canvas");
    texCanvas.width = TEX_W;
    texCanvas.height = TEX_H;
    const tctx = texCanvas.getContext("2d", { willReadFrequently: true });
    tctx.drawImage(img, 0, 0, TEX_W, TEX_H);
    mapTexData = tctx.getImageData(0, 0, TEX_W, TEX_H).data;

    // 2. Sample 280x157 collision & shoreline water mask
    const off = document.createElement("canvas");
    off.width = GW;
    off.height = GH;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.drawImage(img, 0, 0, GW, GH);
    const data = octx.getImageData(0, 0, GW, GH).data;

    const rawWater = new Uint8Array(GW * GH);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const idx = (y * GW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const isBlueTealWater = b > r + 14 && g > r + 8;
        const isWhiteSurf = r > 218 && g > 224 && b > 224;
        const isOuterBorder = x < 8 || x > GW - 8 || y < 6 || y > GH - 6;
        if (isOuterBorder || isBlueTealWater || isWhiteSurf) {
          rawWater[y * GW + x] = 1;
        }
      }
    }

    const grid = new Uint8Array(GW * GH);
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const i = y * GW + x;
        if (rawWater[i] === 0) {
          grid[i] = 2;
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
        grid[i] = nearLand ? 1 : 0;
      }
    }
    terrainGrid = grid;
  }

  assets.island.onload = () => {
    assets.islandReady = true;
    try {
      buildTerrainAndTextureFromImage(assets.island);
    } catch (_) {
      terrainGrid = null;
    }
  };
  assets.island.src = "assets/island_map.jpg";

  assets.nyc.onload = () => {
    assets.nycReady = true;
  };
  assets.nyc.src = "assets/nyc_backdrop.jpg";

  // --- World Landmarks Calibrated to assets/island_map.jpg (1120x625) ---
  const PIER = { x: 646, y: 292, w: 98, h: 42 };
  const PLANE_WRECK = { x: 332, y: 472, r: 34 };
  const DISTRESS_FLARE = { x: 410, y: 502 };

  const CLIFF_BARRIERS = [
    { x: 200, y: 315, r: 44 },
    { x: 268, y: 235, r: 52 },
    { x: 368, y: 138, r: 64 },
    { x: 478, y: 136, r: 56 },
    { x: 545, y: 128, r: 44 },
    { x: 858, y: 178, r: 46 },
    { x: 850, y: 442, r: 42 },
  ];

  // Scenic volcanic rocks / background palms to give rich 360° horizon depth!
  const SCENIC_PALMS = [
    { x: 245, y: 318, h: 98 },
    { x: 325, y: 235, h: 105 },
    { x: 455, y: 175, h: 96 },
    { x: 585, y: 162, h: 102 },
    { x: 755, y: 168, h: 92 },
    { x: 755, y: 442, h: 94 },
    { x: 280, y: 382, h: 90 },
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

  // First-person 360° shoreline fishing check: looks along player's aim ray!
  function findFPWaterCastTarget(px, py, angle) {
    const onPier = isOnPier(px, py, 8);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    // Check water directly in front of player's crosshair (within 42..95 units ahead)
    const nearX = px + dx * 48;
    const nearY = py + dy * 48;
    const tNear = getTerrainAt(nearX, nearY);
    if (tNear !== "shallow" && tNear !== "deep") return null;

    for (const dist of [84, 68, 56]) {
      const fx = px + dx * dist;
      const fy = py + dy * dist;
      const tFar = getTerrainAt(fx, fy);
      if (tFar === "deep" || (dist === 56 && tFar === "shallow")) {
        return { bobberX: fx, bobberY: fy, dirX: dx, dirY: dy, onPier };
      }
    }
    return null;
  }

  // --- Game State ---
  let state = null;
  const keys = {};
  let lastTime = 0;
  let isPointerLocked = false;
  let draggingLook = false;
  let lastDragX = 0;

  function createFlightState() {
    return {
      phase: "takeoff", // "takeoff" | "storm" | "descent" | "crash"
      elapsed: 0,
      steerX: 0, // -1 .. 1 (lateral cockpit offset)
      steerY: 0, // -1 .. 1 (pitch/altitude offset)
      roll: 0,
      engineIntegrity: 100,
      windshieldCracks: 0,
      hitCooldown: 0,
      lightningFlash: 0,
      warningTimer: 0,
      crashTimer: 0,
      islandDist: 1.0, // 1.0 far -> 0.0 touchdown
      stormCells: [], // 3D-projected cells rushing toward cockpit: { x: -1..1, y: -0.7..0.7, z: 1..0 }
      spawnTimer: 0.85,
      rain: Array.from({ length: 95 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        len: 14 + Math.random() * 18,
        speed: 520 + Math.random() * 260,
      })),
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
      splashFlash: 0,

      flight: createFlightState(),

      player: {
        x: 458,
        y: 446,
        r: 13,
        angle: -Math.PI / 2 + 0.08, // Facing straight into the campsite clearing!
        walkPhase: 0,
        moving: false,
        equipped: "hands", // "hands" | "axe" | "rod"
        swingAnim: 0, // 0..1 FPS swing animation
        swapAnim: 0,
        turnSway: 0,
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
        crate: { x: 446, y: 274, r: 20, opened: false },
        craftBench: { x: 594, y: 344, r: 18 },
        campfire: {
          x: 520,
          y: 308,
          r: 20,
          cooking: false,
          cookProgress: 0,
          cookDuration: 3.4,
        },
        shelter: {
          x: 598,
          y: 248,
          r: 28,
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
        biteWindow: 2.7,
        bobberX: 790,
        bobberY: 312,
        ripplePhase: 0,
      },

      trees: [
        { id: "t1", x: 356, y: 354, r: 16, harvested: false, shake: 0 },
        { id: "t2", x: 404, y: 228, r: 16, harvested: false, shake: 0 },
        { id: "t3", x: 514, y: 210, r: 16, harvested: false, shake: 0 },
        { id: "t4", x: 642, y: 196, r: 16, harvested: false, shake: 0 },
        { id: "t5", x: 716, y: 162, r: 16, harvested: false, shake: 0 },
      ],

      driftwood: [
        { id: "d1", x: 258, y: 426, r: 14, harvested: false },
        { id: "d2", x: 522, y: 504, r: 14, harvested: false },
        { id: "d3", x: 670, y: 446, r: 14, harvested: false },
        { id: "d4", x: 676, y: 228, r: 14, harvested: false },
      ],

      leafPlants: [
        { id: "l1", x: 368, y: 294, r: 15, harvested: false },
        { id: "l2", x: 458, y: 218, r: 15, harvested: false },
        { id: "l3", x: 576, y: 204, r: 15, harvested: false },
        { id: "l4", x: 626, y: 392, r: 15, harvested: false },
        { id: "l5", x: 468, y: 406, r: 15, harvested: false },
        { id: "l6", x: 704, y: 402, r: 15, harvested: false },
      ],

      sharks: [
        { cx: 815, cy: 316, rx: 68, ry: 56, angle: 0.4, speed: 0.68, size: 1.08, x: 870, y: 316, dir: 0 },
        { cx: 778, cy: 256, rx: 56, ry: 25, angle: 2.3, speed: -0.82, size: 0.92, x: 740, y: 256, dir: 0 },
        { cx: 786, cy: 374, rx: 58, ry: 25, angle: 4.4, speed: 0.78, size: 0.95, x: 800, y: 374, dir: 0 },
        { cx: 145, cy: 486, rx: 56, ry: 28, angle: 1.1, speed: 0.64, size: 0.96, x: 160, y: 486, dir: 0 },
      ],

      particles: [], // screen-space juice particles (wood chips, sparks, water splash)
      worldSmoke: [], // 3D world-space smoke/ember particles { x, y, z, vz, r, color, life, maxLife }
      targeted: null,
    };
  }

  // --- Toast & Screen Juice Helpers ---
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

  function burstScreenParticles(sx, sy, color, count = 12, speed = 180) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      state.particles.push({
        x: sx,
        y: sy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 45,
        r: 3 + Math.random() * 4.5,
        color,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
      });
    }
  }

  // --- Equipping FPS Hotbar Slots ---
  function equipSlot(slot) {
    if (state.mode !== "playing") return;
    if (slot === "axe" && !state.tools.axe) {
      sfx.playHint();
      showToast("Loot the Supply Crate to unlock the Survival Axe!", "warn", 2400);
      return;
    }
    if (slot === "rod" && !state.tools.rod) {
      sfx.playHint();
      showToast("Craft the Fishing Rod at the Crafting Stump first!", "warn", 2400);
      return;
    }
    if (state.player.equipped !== slot) {
      state.player.equipped = slot;
      state.player.swapAnim = 1.0;
      if (state.fishing.active && slot !== "rod") {
        state.fishing.active = false;
        state.fishing.phase = "idle";
      }
      sfx.playSwap();
      syncHUD();
    }
  }

  // --- Active Mission Waypoint ---
  function getActiveWaypoint() {
    const g = state.goals;
    if (!g.crateOpened) return { x: state.stations.crate.x, y: state.stations.crate.y, label: "SUPPLY CRATE" };
    if (!g.rodCrafted) return { x: state.stations.craftBench.x, y: state.stations.craftBench.y, label: "CRAFT STUMP" };
    if (g.fishCookedCount < 2) {
      if (state.inv.fish > 0 || state.stations.campfire.cooking) {
        return { x: state.stations.campfire.x, y: state.stations.campfire.y, label: "CAMPFIRE" };
      }
      return { x: PIER.x + PIER.w - 10, y: PIER.y + PIER.h / 2, label: "COAST / PIER" };
    }
    if (!g.shelterBuilt) {
      if (state.inv.wood >= 4 && state.inv.leaves >= 3) {
        return { x: state.stations.shelter.x, y: state.stations.shelter.y, label: "SHELTER SITE" };
      }
      if (state.inv.wood < 4) {
        const t = state.trees.find((tr) => !tr.harvested) || state.driftwood.find((dw) => !dw.harvested);
        if (t) return { x: t.x, y: t.y, label: "WOOD" };
      }
      if (state.inv.leaves < 3) {
        const lp = state.leafPlants.find((p) => !p.harvested);
        if (lp) return { x: lp.x, y: lp.y, label: "PALM LEAVES" };
      }
      return { x: state.stations.shelter.x, y: state.stations.shelter.y, label: "SHELTER SITE" };
    }
    return null;
  }

  function getCurrentObjective() {
    if (state.mode === "flight") {
      if (state.flight.phase === "takeoff") return { key: "flight", text: "Flight 407 departing NYC — Steer with WASD or Arrow Keys!" };
      if (state.flight.phase === "storm") return { key: "flight", text: "Storm front ahead! Weave past incoming lightning cells!" };
      if (state.flight.phase === "descent") return { key: "flight", text: "MAYDAY! Engine failure — line up your cockpit on the beach!" };
      return { key: "flight", text: "Brace for impact!" };
    }

    const g = state.goals;
    if (!g.crateOpened) return { key: "crate", text: "Follow the amber marker to the Supply Crate — press E or Click to open." };
    if (!g.rodCrafted) return { key: "rod", text: "Craft a Fishing Rod at the Crafting Stump (needs 1 Wood + 1 Rope)." };
    if (g.fishCookedCount < 2) {
      const rem = 2 - g.fishCookedCount;
      if (state.inv.fish > 0) return { key: "fish", text: `Return to the Campfire and grill your Fish! (${g.fishCookedCount}/2 cooked)` };
      if (state.stations.campfire.cooking) return { key: "fish", text: `Fish sizzling over the flames... (${g.fishCookedCount}/2 cooked)` };
      return { key: "fish", text: `Walk to ANY shoreline (360° coast or pier) and catch ${rem === 1 ? "1 more fish" : "2 fish"}!` };
    }
    if (!g.shelterBuilt) {
      const needW = Math.max(0, 4 - state.inv.wood);
      const needL = Math.max(0, 3 - state.inv.leaves);
      if (needW === 0 && needL === 0) return { key: "shelter", text: "Materials ready! Aim at the glowing Shelter Blueprint and press E / Click!" };
      const parts = [];
      if (needW > 0) parts.push(`${needW} more Wood`);
      if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
      return { key: "shelter", text: `Gather ${parts.join(" and ")} to construct your island shelter.` };
    }
    return { key: "done", text: "First night survived! Explore the island in first-person under the stars." };
  }

  function syncHUD() {
    const obj = getCurrentObjective();
    ui.objectiveText.textContent = obj.text;
    ui.btnSkipFlight.classList.toggle("hidden", state.mode !== "flight");
    ui.mouseHint.classList.toggle("hidden", state.mode !== "playing" || isPointerLocked);

    let doneCount = 0;
    if (state.goals.crateOpened) doneCount++;
    if (state.goals.rodCrafted) doneCount++;
    if (state.goals.fishCookedCount >= 2) doneCount++;
    if (state.goals.shelterBuilt) doneCount++;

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
      ui.hungerHint.textContent = "Exhausted — slower! Press F";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 35) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Low stamina — press F";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 65) {
      ui.hungerBarFill.classList.add("medium");
      ui.hungerHint.textContent = "Holding steady";
    } else {
      ui.hungerHint.textContent = "Full speed";
    }

    ui.toolAxe.classList.toggle("locked", !state.tools.axe);
    ui.toolRod.classList.toggle("locked", !state.tools.rod);

    ui.slotHands.classList.toggle("active", state.player.equipped === "hands");
    ui.slotAxe.classList.toggle("locked", !state.tools.axe);
    ui.slotAxe.classList.toggle("active", state.player.equipped === "axe");
    ui.slotRod.classList.toggle("locked", !state.tools.rod);
    ui.slotRod.classList.toggle("active", state.player.equipped === "rod");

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
      ui.interactPromptText.textContent =
        state.fishing.phase === "biting"
          ? "FISH BITING! REEL IN NOW!"
          : "Watching the bobber... (Move to cancel)";
    } else if (state.mode === "playing" && state.targeted) {
      ui.interactPrompt.classList.remove("hidden");
      ui.interactPromptText.textContent = state.targeted.prompt;
    } else {
      ui.interactPrompt.classList.add("hidden");
    }
  }

  // --- Finish Flight Transition ---
  function finishFlightToIsland(skipped = false) {
    state.mode = "playing";
    state.screenShake = skipped ? 0 : 0.45;
    ui.btnSkipFlight.classList.add("hidden");
    showToast("Touchdown on Castaway Cove! Click screen for Mouse Look (or use ←/→) and loot the Supply Crate ahead.", "good", 5200);
    syncHUD();
  }

  // --- First-Person Cockpit Flight Update ---
  function updateFlight(dt) {
    const fl = state.flight;
    fl.elapsed += dt;
    if (fl.hitCooldown > 0) fl.hitCooldown = Math.max(0, fl.hitCooldown - dt);
    if (fl.lightningFlash > 0) fl.lightningFlash = Math.max(0, fl.lightningFlash - dt * 2.4);

    for (const r of fl.rain) {
      r.x -= r.speed * 0.25 * dt;
      r.y += r.speed * dt;
      if (r.y > H + 20 || r.x < -30) {
        r.x = Math.random() * (W + 150);
        r.y = -20 - Math.random() * 80;
      }
    }

    let ix = 0;
    let iy = 0;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;

    fl.steerX = Math.max(-1, Math.min(1, fl.steerX + ix * 1.9 * dt));
    fl.steerY = Math.max(-0.85, Math.min(0.85, fl.steerY + iy * 1.7 * dt));
    if (ix === 0) fl.steerX *= Math.pow(0.18, dt);
    if (iy === 0) fl.steerY *= Math.pow(0.25, dt);
    fl.roll += (ix * 0.16 - fl.roll) * Math.min(1, dt * 6);

    if (fl.phase === "takeoff") {
      fl.statusBanner = "FLIGHT 407 // DEPARTING NYC — STEER WITH WASD / ARROWS";
      if (fl.elapsed >= 3.8) {
        fl.phase = "storm";
        fl.statusBanner = "STORM FRONT — DODGE INCOMING LIGHTNING CELLS!";
        sfx.playThunder();
        fl.lightningFlash = 0.75;
        syncHUD();
      }
    } else if (fl.phase === "storm") {
      fl.spawnTimer -= dt;
      if (fl.spawnTimer <= 0) {
        fl.spawnTimer = 0.85 + Math.random() * 0.45;
        fl.stormCells.push({
          x: (Math.random() - 0.5) * 1.7,
          y: (Math.random() - 0.5) * 0.95,
          z: 1.0,
          hit: false,
          boltPhase: Math.random() * 6,
        });
      }

      for (let i = fl.stormCells.length - 1; i >= 0; i--) {
        const c = fl.stormCells[i];
        c.z -= dt * 0.52;
        c.boltPhase += dt * 11;
        if (!c.hit && c.z <= 0.14 && c.z > 0.02 && fl.hitCooldown <= 0) {
          const dx = c.x - fl.steerX;
          const dy = c.y - fl.steerY;
          if (Math.hypot(dx, dy) < 0.42) {
            c.hit = true;
            fl.hitCooldown = 0.9;
            fl.engineIntegrity = Math.max(0, fl.engineIntegrity - 34);
            fl.windshieldCracks = Math.min(3, fl.windshieldCracks + 1);
            fl.lightningFlash = 1.0;
            state.screenShake = 0.45;
            sfx.playEngineHit();
            burstScreenParticles(W / 2, H * 0.42, "#ffd074", 16, 240);
          }
        }
        if (c.z <= 0.01) fl.stormCells.splice(i, 1);
      }

      if (fl.elapsed >= 12.0 || fl.engineIntegrity <= 0) {
        fl.phase = "descent";
        fl.engineIntegrity = 0;
        fl.windshieldCracks = Math.max(1, fl.windshieldCracks);
        fl.lightningFlash = 1.0;
        state.screenShake = 0.5;
        fl.statusBanner = "MAYDAY! ENGINE FAILURE — AIM COCKPIT AT THE BEACH!";
        sfx.playThunder();
        sfx.playEngineHit();
        syncHUD();
      }
    } else if (fl.phase === "descent") {
      for (let i = fl.stormCells.length - 1; i >= 0; i--) {
        fl.stormCells[i].z -= dt * 0.85;
        if (fl.stormCells[i].z <= 0.01) fl.stormCells.splice(i, 1);
      }

      fl.warningTimer -= dt;
      if (fl.warningTimer <= 0) {
        fl.warningTimer = 0.95;
        sfx.playWarningBeep();
      }

      fl.islandDist = Math.max(0, fl.islandDist - dt * 0.23);
      if (fl.islandDist <= 0.02) {
        fl.phase = "crash";
        fl.crashTimer = 0;
        state.screenShake = 0.85;
        fl.statusBanner = "IMPACT! BRACE FOR LANDING!";
        sfx.playCrashLanding();
        burstScreenParticles(W / 2, H * 0.55, "#d9b073", 28, 300);
        burstScreenParticles(W / 2, H * 0.52, "#f5a236", 18, 260);
        syncHUD();
      }
    } else if (fl.phase === "crash") {
      fl.crashTimer += dt;
      if (fl.crashTimer >= 2.0) {
        finishFlightToIsland(false);
      }
    }
  }

  // --- First-Person Cockpit Flight Renderer ---
  function renderFlightCockpit() {
    const fl = state.flight;

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 16;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Exterior World seen through the Cockpit Windshield (banks with steering!)
    ctx.save();
    ctx.translate(W / 2, H * 0.44);
    ctx.rotate(-fl.roll);
    ctx.translate(-W / 2 - fl.steerX * 95, -H * 0.44 - fl.steerY * 65);

    // Stormy indigo graphic-novel sky
    const sky = ctx.createLinearGradient(0, -80, 0, H + 80);
    sky.addColorStop(0, "#0f1724");
    sky.addColorStop(0.55, "#233447");
    sky.addColorStop(1, "#142733");
    ctx.fillStyle = sky;
    ctx.fillRect(-160, -140, W + 320, H + 280);

    // Painted NYC Dusk Backdrop receding during takeoff!
    if (assets.nycReady && fl.elapsed < 6.0) {
      const nycA = Math.max(0, 1 - Math.max(0, fl.elapsed - 2.6) / 3.2);
      const zoom = 1 + fl.elapsed * 0.05;
      ctx.save();
      ctx.globalAlpha = nycA;
      ctx.drawImage(
        assets.nyc,
        -120 - fl.elapsed * 40,
        -60 - fl.elapsed * 12,
        (W + 240) * zoom,
        (H + 100) * zoom
      );
      ctx.restore();
    }

    // Rolling dark inked Atlantic horizon below
    const seaY = Math.round(H * 0.54);
    const seaA = Math.min(1, Math.max(0, (fl.elapsed - 2.2) / 1.8));
    if (seaA > 0.01) {
      ctx.save();
      ctx.globalAlpha = seaA;
      const seaG = ctx.createLinearGradient(0, seaY, 0, H + 120);
      seaG.addColorStop(0, "#153647");
      seaG.addColorStop(1, "#091822");
      ctx.fillStyle = seaG;
      ctx.fillRect(-160, seaY, W + 320, H - seaY + 140);

      // Perspective rushing wave streaks
      ctx.strokeStyle = "rgba(155, 215, 232, 0.35)";
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 16; i++) {
        const p = ((fl.elapsed * 0.8 + i / 16) % 1);
        const y = seaY + p * p * 260;
        const spread = 120 + p * 620;
        ctx.beginPath();
        ctx.moveTo(W / 2 - spread, y);
        ctx.lineTo(W / 2 - spread + 40 + p * 80, y);
        ctx.moveTo(W / 2 + spread, y);
        ctx.lineTo(W / 2 + spread - 40 - p * 80, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Castaway Cove volcanic island looming straight ahead during Descent!
    if (fl.phase === "descent" || fl.phase === "crash") {
      const scale = 0.22 + (1 - fl.islandDist) * 1.45;
      const iy = seaY + (1 - fl.islandDist) * 85;
      ctx.save();
      ctx.translate(W / 2, iy);
      ctx.scale(scale, scale);

      // Bold inked volcano + jungle silhouette
      ctx.fillStyle = "#2b2426";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-260, 10);
      ctx.lineTo(-110, -115);
      ctx.lineTo(-30, -145);
      ctx.lineTo(65, -75);
      ctx.quadraticCurveTo(165, -88, 280, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Amber dusk rim highlight
      ctx.strokeStyle = "#e08434";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-230, -8);
      ctx.lineTo(-110, -112);
      ctx.lineTo(-32, -142);
      ctx.stroke();

      // Sandy beach landing strip + pulsing target bracket
      ctx.fillStyle = "#d9ae72";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(10, 16, 220, 26, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (fl.phase === "descent") {
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 12);
        ctx.strokeStyle = `rgba(245, 162, 54, ${(0.55 + pulse * 0.45).toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.strokeRect(-80, -30, 160, 56);
        ctx.fillStyle = "#ffd074";
        ctx.font = "900 18px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("BEACH LANDING ZONE", 0, -40);
      }
      ctx.restore();
    }

    // 3D-projected Storm / Lightning Cells rushing toward your windshield!
    for (const c of fl.stormCells) {
      const invZ = 1 / Math.max(0.08, c.z);
      const sx = W / 2 + c.x * 260 * invZ * 0.42;
      const sy = H * 0.42 + c.y * 190 * invZ * 0.42;
      const r = 18 * invZ * 0.58;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = "#19232e";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-r * 0.45, r * 0.12, r * 0.65, 0, Math.PI * 2);
      ctx.arc(r * 0.45, r * 0.14, r * 0.6, 0, Math.PI * 2);
      ctx.arc(0, -r * 0.2, r * 0.74, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (Math.sin(c.boltPhase) > -0.2) {
        ctx.strokeStyle = "#080b0f";
        ctx.lineWidth = Math.max(3, r * 0.16);
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.5);
        ctx.lineTo(-r * 0.25, 0);
        ctx.lineTo(r * 0.15, r * 0.05);
        ctx.lineTo(-r * 0.2, r * 0.65);
        ctx.stroke();
        ctx.strokeStyle = "#9ef0ff";
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Rain streaking past windshield
    ctx.strokeStyle = "rgba(215, 236, 250, 0.34)";
    ctx.lineWidth = 1.8;
    for (const r of fl.rain) {
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.35, r.y + r.len);
      ctx.stroke();
    }

    ctx.restore(); // end exterior bank transform

    // Spinning propeller blur arcs on far left & right of cockpit windshield
    ctx.save();
    ctx.strokeStyle = "rgba(225, 240, 250, 0.2)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(110, H * 0.56, 95, -0.6 + state.time * 28, 0.9 + state.time * 28);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W - 110, H * 0.56, 95, 1.2 - state.time * 28, 2.7 - state.time * 28);
    ctx.stroke();
    ctx.restore();

    // Cracked windshield ink lines after lightning strikes!
    if (fl.windshieldCracks > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(235, 248, 255, 0.72)";
      ctx.lineWidth = 2;
      const origins = [[310, 180], [790, 210], [540, 140]];
      for (let i = 0; i < fl.windshieldCracks; i++) {
        const [ox, oy] = origins[i];
        for (let k = 0; k < 5; k++) {
          const a = k * 1.25 + i;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(a) * 45, oy + Math.sin(a) * 42);
          ctx.lineTo(ox + Math.cos(a + 0.25) * 90, oy + Math.sin(a + 0.25) * 85);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Center Flight Director Crosshair
    ctx.save();
    ctx.strokeStyle = fl.phase === "descent" ? "#f5a236" : "rgba(180, 230, 250, 0.65)";
    ctx.lineWidth = 2.2;
    const cx = W / 2;
    const cy = H * 0.43;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.moveTo(cx + 10, cy);
    ctx.lineTo(cx + 28, cy);
    ctx.moveTo(cx, cy - 18);
    ctx.lineTo(cx, cy - 7);
    ctx.stroke();
    ctx.restore();

    // Hand-Inked Cockpit Frame, Windshield Pillars, Dashboard & Turning Yoke!
    ctx.save();
    ctx.fillStyle = "#161d24";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 4;

    // Top brow frame
    ctx.fillRect(0, 0, W, 24);
    ctx.strokeRect(0, 0, W, 24);

    // Left & Right angled windshield struts
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(135, 0);
    ctx.lineTo(72, H - 155);
    ctx.lineTo(0, H - 155);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W, 0);
    ctx.lineTo(W - 135, 0);
    ctx.lineTo(W - 72, H - 155);
    ctx.lineTo(W, H - 155);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Center windshield divider bar
    ctx.fillStyle = "#1a232b";
    ctx.fillRect(W / 2 - 7, 0, 14, H - 160);
    ctx.strokeRect(W / 2 - 7, 0, 14, H - 160);

    // Lower Cockpit Instrument Dashboard
    ctx.fillStyle = "#141a21";
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, H - 158);
    ctx.lineTo(170, H - 180);
    ctx.lineTo(W - 170, H - 180);
    ctx.lineTo(W, H - 158);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Amber top dashboard lip
    ctx.strokeStyle = "#3a4b59";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(172, H - 175);
    ctx.lineTo(W - 172, H - 175);
    ctx.stroke();

    // Instrument Gauges (Engine Integrity, Altitude, Master Caution)
    const engPct = Math.round(fl.engineIntegrity);
    // Engine Gauge Bar
    ctx.fillStyle = "#0a0e13";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 2.5;
    drawRoundedRect(215, H - 146, 220, 48, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#c8d6e0";
    ctx.font = "900 12px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`ENGINE INTEGRITY: ${engPct}%`, 228, H - 128);
    ctx.fillStyle = "#18222c";
    ctx.fillRect(228, H - 118, 192, 11);
    ctx.fillStyle = engPct > 60 ? "#44b86c" : engPct > 25 ? "#f5a236" : "#e64d3b";
    ctx.fillRect(228, H - 118, Math.max(0, 192 * (engPct / 100)), 11);

    // Master Caution Strobe Panel
    const cautionOn = fl.phase === "descent" || fl.engineIntegrity < 40;
    const blink = cautionOn && Math.sin(state.time * 14) > 0;
    ctx.fillStyle = blink ? "#e64d3b" : "#261515";
    ctx.strokeStyle = "#080b0f";
    drawRoundedRect(W - 435, H - 146, 220, 48, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = blink ? "#fff6e6" : "#a65952";
    ctx.font = "900 14px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(cautionOn ? "⚠ MAYDAY: ENGINE OUT" : "SYSTEMS: NOMINAL", W - 325, H - 117);

    // Steering Control Yoke (rotates with steerX!)
    ctx.save();
    ctx.translate(W / 2, H - 52 + fl.steerY * 18);
    ctx.rotate(fl.roll * 2.4);
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-105, -24);
    ctx.quadraticCurveTo(-98, 22, 0, 18);
    ctx.quadraticCurveTo(98, 22, 105, -24);
    ctx.stroke();
    ctx.strokeStyle = "#2c3742";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.fillStyle = "#f5a236";
    ctx.beginPath();
    ctx.arc(0, 18, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // end cockpit frame

    // Top-center Flight Status Banner
    drawComicCallout(W / 2, 46, fl.statusBanner, fl.phase === "descent" ? "#e64d3b" : "#141b22", fl.phase === "descent" ? "#fff" : "#ffd074");

    // Lightning flash
    if (fl.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(230, 248, 255, ${(fl.lightningFlash * 0.45).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Screen particles
    drawScreenParticles();

    // Crash fade transition
    if (fl.phase === "crash" && fl.crashTimer > 0.55) {
      const fade = Math.min(1, (fl.crashTimer - 0.55) / 1.25);
      ctx.fillStyle = `rgba(8, 11, 16, ${fade.toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
      if (fade > 0.35) {
        const a = Math.min(1, (fade - 0.35) * 2);
        ctx.fillStyle = `rgba(244, 234, 214, ${a.toFixed(2)})`;
        ctx.font = "900 32px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CASTAWAY COVE — FIRST NIGHT", W / 2, H / 2 - 12);
        ctx.fillStyle = `rgba(245, 162, 54, ${a.toFixed(2)})`;
        ctx.font = "800 16px 'Trebuchet MS', sans-serif";
        ctx.fillText("You survived the crash. Prepare for nightfall.", W / 2, H / 2 + 22);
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
      burstScreenParticles(W * 0.7, H * 0.72, "#ffd074", 10, 140);
      showToast("Ate Ration Bar (+45% Stamina)!", "good");
      syncHUD();
      return;
    }
    if (type === "cooked" && state.inv.cookedFish > 0) {
      state.inv.cookedFish -= 1;
      state.hunger = Math.min(100, state.hunger + 65);
      state.player.hungerWarned = false;
      sfx.playEat();
      burstScreenParticles(W * 0.7, H * 0.72, "#f5a236", 12, 160);
      showToast("Ate Grilled Fish (+65% Stamina)!", "good");
      syncHUD();
      return;
    }
    sfx.playHint();
    showToast("No ready-to-eat food yet! Loot the Supply Crate or cook a fish at the campfire.", "warn");
  }

  // --- Win Check ---
  function checkWinCondition() {
    const g = state.goals;
    if (!state.wonOnce && g.crateOpened && g.rodCrafted && g.fishCookedCount >= 2 && g.shelterBuilt) {
      state.wonOnce = true;
      state.mode = "won";
      if (document.pointerLockElement === canvas) {
        document.exitPointerLock();
      }
      sfx.playWin();
      burstScreenParticles(W / 2, H / 2, "#ffd074", 28, 240);
      syncHUD();
      setTimeout(() => {
        if (state.mode === "won") ui.winScreen.classList.remove("hidden");
      }, 650);
    }
  }

  // --- First-Person Reticle Target Detection ---
  function findTargetedInteractable() {
    const p = state.player;
    const candidates = [];

    function consider(obj, maxDist, type, prompt, bonus = 0) {
      const dx = obj.x - p.x;
      const dy = obj.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxDist) return;
      const angTo = Math.atan2(dy, dx);
      const diff = Math.abs(Math.atan2(Math.sin(angTo - p.angle), Math.cos(angTo - p.angle)));
      // Forgiving 44° forward cone (or super-close 38u proximity)
      if (diff <= 0.76 || dist < 38) {
        const score = diff * 120 + dist - bonus;
        candidates.push({ obj, dist, diff, score, type, prompt });
      }
    }

    const crate = state.stations.crate;
    if (!crate.opened) consider(crate, 86, "crate", "Loot Supply Crate", 26);

    const bench = state.stations.craftBench;
    if (!state.goals.rodCrafted) {
      const can = state.inv.wood >= 1 && state.inv.rope >= 1;
      consider(
        bench,
        86,
        "craftRod",
        can ? "Craft Fishing Rod (1 Wood + 1 Rope)" : "Crafting Stump — Need 1 Wood + 1 Rope",
        18
      );
    }

    const fire = state.stations.campfire;
    if (fire.cooking) consider(fire, 88, "campfireBusy", "Fish is sizzling over the fire...", 10);
    else if (state.inv.fish > 0) consider(fire, 88, "cookFish", "Cook Fish on Campfire", 26);
    else consider(fire, 78, "campfireIdle", "Campfire — Catch fish on the shore to cook here");

    const shelter = state.stations.shelter;
    if (!shelter.built && !shelter.building) {
      const can = state.inv.wood >= 4 && state.inv.leaves >= 3;
      consider(
        shelter,
        96,
        "buildShelter",
        can ? "Build Survival Shelter (4 Wood + 3 Leaves)" : "Shelter Blueprint — Need 4 Wood + 3 Leaves",
        18
      );
    }

    for (const tree of state.trees) {
      if (!tree.harvested) {
        consider(
          tree,
          82,
          "tree",
          state.tools.axe ? "Chop Palm Tree (+1 Wood)" : "Marked Palm Tree (Need Axe from Crate)"
        );
      }
    }

    for (const dw of state.driftwood) {
      if (!dw.harvested) {
        consider(
          dw,
          78,
          "driftwood",
          state.tools.axe ? "Chop Driftwood (+1 Wood)" : "Driftwood (Need Axe from Crate)",
          10
        );
      }
    }

    for (const lp of state.leafPlants) {
      if (!lp.harvested) consider(lp, 78, "leaf", "Harvest Palm Leaves (+1 Palm Leaf)", 8);
    }

    // 360° Shoreline Fishing straight ahead of your crosshair!
    const castTarget = findFPWaterCastTarget(p.x, p.y, p.angle);
    if (castTarget) {
      candidates.push({
        obj: { x: castTarget.bobberX, y: castTarget.bobberY, castTarget },
        dist: 60,
        diff: 0.05,
        score: 48,
        type: "fish",
        prompt: state.tools.rod
          ? castTarget.onPier
            ? "Cast Fishing Line from Pier"
            : "Cast Fishing Line into the Ocean"
          : "Ocean Shore — Craft Fishing Rod at Campsite to Fish",
      });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.score - b.score);
    return candidates[0];
  }

  // --- Primary Action (E or Left-Click) ---
  function handlePrimaryAction() {
    if (state.mode !== "playing") return;
    const p = state.player;

    if (state.fishing.active) {
      p.swingAnim = 1.0;
      if (state.fishing.phase === "biting") {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        state.inv.fish += 1;
        sfx.playCatch();
        burstScreenParticles(W / 2, H * 0.56, "#9ef0ff", 18, 220);
        showToast("Caught a fresh fish! Take it to the Campfire to grill.", "good");
        syncHUD();
      } else {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        sfx.playSplash();
        showToast("Too early! Wait for 'FISH BITING!' then click or press E.", "normal");
        syncHUD();
      }
      return;
    }

    const target = state.targeted;
    if (!target) {
      // Allow fun dry-swinging the axe like a real FPS!
      if (p.equipped === "axe") {
        p.swingAnim = 1.0;
        sfx.playSwing();
      }
      return;
    }

    const obj = target.obj;
    switch (target.type) {
      case "crate": {
        obj.opened = true;
        state.goals.crateOpened = true;
        state.tools.axe = true;
        state.inv.rope += 1;
        state.inv.snack += 1;
        state.inv.wood += 2;
        p.equipped = "axe";
        p.swapAnim = 1.0;
        sfx.playOpenCrate();
        burstScreenParticles(W / 2, H * 0.54, "#ffd074", 20, 220);
        showToast("Supply Crate looted! Equipped Camp Axe (+1 Rope, +1 Ration, +2 Wood).", "good", 4500);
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
          p.equipped = "rod";
          p.swapAnim = 1.0;
          sfx.playCraft();
          burstScreenParticles(W / 2, H * 0.52, "#44b86c", 20, 220);
          showToast("Fishing Rod crafted & equipped! Look out at ANY shoreline (360°) and click / press E to cast!", "good", 4600);
          checkWinCondition();
        } else {
          sfx.playHint();
          showToast("Need 1 Wood + 1 Rope to craft the Fishing Rod. Loot the Supply Crate first!", "warn");
        }
        syncHUD();
        break;
      }

      case "tree": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("Need the Survival Axe first! Loot the Supply Crate in the clearing.", "warn");
          return;
        }
        if (p.equipped !== "axe") p.equipped = "axe";
        p.swingAnim = 1.0;
        obj.harvested = true;
        obj.shake = 0.35;
        state.inv.wood += 1;
        state.screenShake = 0.18;
        sfx.playChop();
        burstScreenParticles(W / 2, H * 0.5, "#b87c42", 16, 230);
        burstScreenParticles(W / 2, H * 0.42, "#3a8f4d", 10, 190);
        showToast(`Chopped timber! Wood: ${state.inv.wood}`, "good", 2200);
        syncHUD();
        break;
      }

      case "driftwood": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("Need the Survival Axe first! Loot the Supply Crate in the clearing.", "warn");
          return;
        }
        if (p.equipped !== "axe") p.equipped = "axe";
        p.swingAnim = 1.0;
        obj.harvested = true;
        state.inv.wood += 1;
        state.screenShake = 0.14;
        sfx.playChop();
        burstScreenParticles(W / 2, H * 0.56, "#c8965a", 16, 210);
        showToast(`Salvaged driftwood! Wood: ${state.inv.wood}`, "good", 2200);
        syncHUD();
        break;
      }

      case "leaf": {
        p.swingAnim = 0.8;
        obj.harvested = true;
        state.inv.leaves += 1;
        sfx.playLeaf();
        burstScreenParticles(W / 2, H * 0.54, "#44b86c", 16, 190);
        showToast(`Harvested palm fronds! Leaves: ${state.inv.leaves}`, "good", 2200);
        syncHUD();
        break;
      }

      case "fish": {
        if (!state.tools.rod) {
          sfx.playHint();
          showToast("Craft the Fishing Rod at the Crafting Stump first (1 Wood + 1 Rope)!", "warn");
          return;
        }
        if (p.equipped !== "rod") {
          p.equipped = "rod";
          p.swapAnim = 0.7;
        }
        const ct = obj.castTarget;
        p.swingAnim = 0.9;
        state.fishing.active = true;
        state.fishing.phase = "waiting";
        state.fishing.timer = (ct.onPier ? 1.25 : 1.6) + Math.random() * 1.45;
        state.fishing.bobberX = ct.bobberX;
        state.fishing.bobberY = ct.bobberY;
        sfx.playSplash();
        showToast("Line cast! Keep watching the bobber and click / press E when a fish bites!", "normal", 2600);
        syncHUD();
        break;
      }

      case "cookFish": {
        if (state.inv.fish > 0 && !obj.cooking) {
          state.inv.fish -= 1;
          obj.cooking = true;
          obj.cookProgress = 0;
          sfx.playCookStart();
          burstScreenParticles(W / 2, H * 0.54, "#f5a236", 12, 160);
          showToast("Grilling fish over the campfire...", "normal", 2400);
          syncHUD();
        }
        break;
      }

      case "campfireIdle": {
        sfx.playHint();
        showToast("Campfire ready! Catch fish from any shoreline around the island, then bring them here.", "normal");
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
          p.swingAnim = 1.0;
          sfx.playBuild();
          burstScreenParticles(W / 2, H * 0.54, "#d9a86c", 20, 220);
          showToast("Constructing survival shelter...", "normal", 2200);
        } else {
          sfx.playHint();
          const needW = Math.max(0, 4 - state.inv.wood);
          const needL = Math.max(0, 3 - state.inv.leaves);
          const parts = [];
          if (needW > 0) parts.push(`${needW} more Wood`);
          if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
          showToast(`Shelter needs 4 Wood + 3 Leaves. Gather ${parts.join(" and ")}.`, "warn", 3600);
        }
        syncHUD();
        break;
      }
    }
  }

  // --- Obstacles ---
  function getSolidObstacles() {
    const obs = [];
    for (const cb of CLIFF_BARRIERS) obs.push(cb);
    for (const t of state.trees) obs.push({ x: t.x, y: t.y, r: 10 });
    for (const sp of SCENIC_PALMS) obs.push({ x: sp.x, y: sp.y, r: 10 });
    obs.push({ x: PLANE_WRECK.x, y: PLANE_WRECK.y, r: 28 });
    obs.push({ x: state.stations.crate.x, y: state.stations.crate.y, r: 15 });
    obs.push({ x: state.stations.craftBench.x, y: state.stations.craftBench.y, r: 14 });
    obs.push({ x: state.stations.campfire.x, y: state.stations.campfire.y, r: 15 });
    if (state.stations.shelter.built) {
      obs.push({ x: state.stations.shelter.x, y: state.stations.shelter.y, r: 26 });
    }
    return obs;
  }

  // --- Main Update Loop ---
  function update(dt) {
    state.time += dt;
    if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.5);
    if (state.splashFlash > 0) state.splashFlash = Math.max(0, state.splashFlash - dt * 1.8);

    // Update screen particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 420 * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    if (state.mode === "flight") {
      updateFlight(dt);
      return;
    }

    const targetTwilight = state.wonOnce ? 1 : 0;
    state.twilightProgress += (targetTwilight - state.twilightProgress) * Math.min(1, dt * 1.3);

    // Sharks patrol
    for (const s of state.sharks) {
      s.angle += s.speed * dt;
      const nx = s.cx + Math.cos(s.angle) * s.rx;
      const ny = s.cy + Math.sin(s.angle) * s.ry;
      s.dir = Math.atan2(ny - s.y, nx - s.x);
      s.x = nx;
      s.y = ny;
    }

    // 3D world-space comic smoke & campfire embers
    if (Math.random() < dt * 5) {
      state.worldSmoke.push({
        x: PLANE_WRECK.x + (Math.random() - 0.5) * 14,
        y: PLANE_WRECK.y + (Math.random() - 0.5) * 10,
        z: 16,
        vz: 26 + Math.random() * 12,
        r: 7,
        color: "#222933",
        life: 1.4,
        maxLife: 1.4,
      });
    }
    if (Math.random() < dt * 7) {
      state.worldSmoke.push({
        x: state.stations.campfire.x + (Math.random() - 0.5) * 10,
        y: state.stations.campfire.y + (Math.random() - 0.5) * 10,
        z: 14,
        vz: 32 + Math.random() * 18,
        r: 3.5,
        color: Math.random() < 0.5 ? "#ffd074" : "#f5a236",
        life: 0.9,
        maxLife: 0.9,
      });
    }
    for (let i = state.worldSmoke.length - 1; i >= 0; i--) {
      const sm = state.worldSmoke[i];
      sm.z += sm.vz * dt;
      sm.r += 4 * dt;
      sm.life -= dt;
      if (sm.life <= 0) state.worldSmoke.splice(i, 1);
    }

    for (const t of state.trees) {
      if (t.shake > 0) t.shake = Math.max(0, t.shake - dt);
    }

    if (state.mode !== "playing") return;

    const p = state.player;
    if (p.swingAnim > 0) p.swingAnim = Math.max(0, p.swingAnim - dt * 3.6);
    if (p.swapAnim > 0) p.swapAnim = Math.max(0, p.swapAnim - dt * 4.0);
    p.turnSway *= Math.pow(0.02, dt);
    if (p.sharkSlowTimer > 0) p.sharkSlowTimer = Math.max(0, p.sharkSlowTimer - dt);
    if (p.sharkImmunity > 0) p.sharkImmunity = Math.max(0, p.sharkImmunity - dt);

    // Keyboard turning (Arrow Left/Right always works smoothly!)
    const turnSpeed = 2.35;
    if (keys["ArrowLeft"]) {
      p.angle -= turnSpeed * dt;
      p.turnSway = Math.max(-18, p.turnSway - 60 * dt);
    }
    if (keys["ArrowRight"]) {
      p.angle += turnSpeed * dt;
      p.turnSway = Math.min(18, p.turnSway + 60 * dt);
    }

    // Slow forgiving stamina drain
    if (!state.wonOnce) {
      state.hunger = Math.max(0, state.hunger - 0.5 * dt);
      if (state.hunger < 30 && !p.hungerWarned) {
        p.hungerWarned = true;
        showToast("Stamina getting low! Press F or 4 to eat your Ration / Cooked Fish.", "warn", 4200);
      }
    }

    // Campfire cooking
    const fire = state.stations.campfire;
    if (fire.cooking) {
      fire.cookProgress += dt / fire.cookDuration;
      if (fire.cookProgress >= 1) {
        fire.cooking = false;
        fire.cookProgress = 0;
        state.inv.cookedFish += 1;
        state.goals.fishCookedCount += 1;
        sfx.playCookDone();
        const c = state.goals.fishCookedCount;
        if (c < 2) showToast(`Grilled fish ready! (${c}/2 cooked — catch & cook 1 more)`, "good", 3800);
        else if (c === 2) showToast("Both fish cooked! Dinner is secured.", "good", 3800);
        else showToast("Extra grilled fish ready!", "good", 2800);
        checkWinCondition();
      }
    }

    // Shelter building
    const shelter = state.stations.shelter;
    if (shelter.building) {
      shelter.buildProgress += dt / shelter.buildDuration;
      if (shelter.buildProgress >= 1) {
        shelter.building = false;
        shelter.built = true;
        state.goals.shelterBuilt = true;
        if (Math.hypot(p.x - shelter.x, p.y - shelter.y) < p.r + 34) {
          p.x = shelter.x;
          p.y = shelter.y + 46;
        }
        sfx.playCraft();
        showToast("Survival shelter built! Base is locked down for the night.", "good", 4200);
        checkWinCondition();
      }
    }

    // Fishing timer
    if (state.fishing.active) {
      state.fishing.ripplePhase += dt;
      if (state.fishing.phase === "waiting") {
        state.fishing.timer -= dt;
        if (state.fishing.timer <= 0) {
          state.fishing.phase = "biting";
          state.fishing.timer = state.fishing.biteWindow;
          sfx.playBite();
          state.screenShake = 0.12;
        }
      } else if (state.fishing.phase === "biting") {
        state.fishing.timer -= dt;
        if (state.fishing.timer <= 0) {
          state.fishing.active = false;
          state.fishing.phase = "idle";
          sfx.playSplash();
          showToast("Fish slipped the hook! Click or press E to cast again.", "normal", 2600);
        }
      }
    }

    // First-Person Movement (W/S forward-back, A/D strafe left-right)
    let fwd = 0;
    let strafe = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) fwd += 1;
    if (keys["KeyS"] || keys["ArrowDown"]) fwd -= 1;
    if (keys["KeyD"]) strafe += 1;
    if (keys["KeyA"]) strafe -= 1;

    if ((fwd !== 0 || strafe !== 0) && state.fishing.active) {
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
    } else if (fwd !== 0 || strafe !== 0) {
      const mag = Math.hypot(fwd, strafe);
      fwd /= mag;
      strafe /= mag;

      let speed = 155;
      if (state.hunger <= 0) speed *= 0.62;
      if (p.sharkSlowTimer > 0) speed *= 0.58;
      if (p.wading) speed *= 0.84;

      const cosA = Math.cos(p.angle);
      const sinA = Math.sin(p.angle);
      vx = (cosA * fwd - sinA * strafe) * speed;
      vy = (sinA * fwd + cosA * strafe) * speed;
      p.moving = true;
      p.walkPhase += dt * (speed * 0.068);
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

    p.wading = getTerrainAt(p.x, p.y) === "shallow";

    // Shark bump check in first-person!
    if (!isOnPier(p.x, p.y, 4) && p.sharkImmunity <= 0) {
      for (const s of state.sharks) {
        if (Math.hypot(p.x - s.x, p.y - s.y) < 46) {
          const toX = 520 - p.x;
          const toY = 315 - p.y;
          const len = Math.hypot(toX, toY) || 1;
          p.knockVX = (toX / len) * 235;
          p.knockVY = (toY / len) * 235;
          p.knockTimer = 0.34;
          p.sharkSlowTimer = 2.6;
          p.sharkImmunity = 2.2;
          state.screenShake = 0.4;
          state.splashFlash = 0.9;
          sfx.playSharkBump();
          burstScreenParticles(W / 2, H * 0.72, "#9ef0ff", 24, 280);
          showToast("WHOA! A shark bumped you back toward shore! (Slowed briefly)", "warn", 3400);
          break;
        }
      }
    }

    state.targeted = findTargetedInteractable();
    syncHUD();
  }

  // --- Shared Comic Helper ---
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

  function drawComicCallout(x, y, text, bgColor = "#141b22", textColor = "#f4ead6") {
    ctx.save();
    ctx.font = "900 12px 'Trebuchet MS', sans-serif";
    const tw = ctx.measureText(text).width;
    const bw = tw + 18;
    const bh = 23;
    const bx = x - bw / 2;
    const by = y - bh / 2;

    ctx.fillStyle = "#07090d";
    drawRoundedRect(bx + 2.5, by + 2.5, bw, bh, 5);
    ctx.fill();

    ctx.fillStyle = bgColor;
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 2.4;
    drawRoundedRect(bx, by, bw, bh, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawScreenParticles() {
    for (const pt of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- 2.5D First-Person Layer 1: 360° Graphic-Novel Dusk Sky & Volcano Backdrop ---
  function drawFPSky(horizonY) {
    const p = state.player;
    const tw = state.twilightProgress;

    // Rich Firewatch / Graphic-Novel sky gradient darkening into starry night on win
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
    sky.addColorStop(0, tw > 0.5 ? "#080d1a" : "#121b2c");
    sky.addColorStop(0.58, tw > 0.5 ? "#141e33" : "#2e2d42");
    sky.addColorStop(1, tw > 0.5 ? "#26283d" : "#8c4b32");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 8);

    // Directional burnt-amber Sunset Glow on the West horizon (angle ~ PI)
    const westDiff = Math.atan2(Math.sin(Math.PI - p.angle), Math.cos(Math.PI - p.angle));
    const sunX = W / 2 + (westDiff / (FOV * 0.5)) * (W / 2);
    if (sunX > -350 && sunX < W + 350) {
      const sunGrad = ctx.createRadialGradient(sunX, horizonY - 12, 12, sunX, horizonY - 12, 260);
      sunGrad.addColorStop(0, `rgba(255, 178, 82, ${(0.58 * (1 - tw * 0.65)).toFixed(2)})`);
      sunGrad.addColorStop(0.45, `rgba(225, 102, 52, ${(0.28 * (1 - tw * 0.65)).toFixed(2)})`);
      sunGrad.addColorStop(1, "rgba(225, 102, 52, 0)");
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, W, horizonY + 6);
    }

    // Crisp Graphic-Novel Stars + Crescent Moon (brighten as twilight advances!)
    const starAlpha = 0.25 + tw * 0.72;
    ctx.fillStyle = `rgba(244, 234, 214, ${starAlpha.toFixed(2)})`;
    for (let i = 0; i < 36; i++) {
      const worldAng = (i * 1.73) % (Math.PI * 2);
      const diff = Math.atan2(Math.sin(worldAng - p.angle), Math.cos(worldAng - p.angle));
      if (Math.abs(diff) < FOV * 0.62) {
        const sx = W / 2 + (diff / (FOV * 0.5)) * (W / 2);
        const sy = 22 + ((i * 53) % (horizonY - 68));
        ctx.beginPath();
        ctx.arc(sx, sy, i % 4 === 0 ? 2 : 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crescent Moon in the East sky
    const moonDiff = Math.atan2(Math.sin(-0.4 - p.angle), Math.cos(-0.4 - p.angle));
    if (Math.abs(moonDiff) < FOV * 0.65) {
      const mx = W / 2 + (moonDiff / (FOV * 0.5)) * (W / 2);
      const my = 72;
      ctx.save();
      ctx.fillStyle = "#f4ead6";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tw > 0.5 ? "#0b1122" : "#182135";
      ctx.beginPath();
      ctx.arc(mx + 8, my - 4, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Stylized Hand-Inked Storm Clouds wrapping 360° around the sky
    for (let i = 0; i < 8; i++) {
      const cAng = (i * Math.PI * 2) / 8 + state.time * 0.008;
      const diff = Math.atan2(Math.sin(cAng - p.angle), Math.cos(cAng - p.angle));
      if (Math.abs(diff) < FOV * 0.72) {
        const cx = W / 2 + (diff / (FOV * 0.5)) * (W / 2);
        const cy = 82 + (i % 3) * 44;
        ctx.save();
        ctx.fillStyle = tw > 0.5 ? "#172033" : "#273347";
        ctx.strokeStyle = "#0a0e14";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx - 42, cy + 6, 26, 0, Math.PI * 2);
        ctx.arc(cx, cy - 8, 36, 0, Math.PI * 2);
        ctx.arc(cx + 46, cy + 4, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Dramatic Volcanic Mountain Ridge towering on the NW side of the island!
    const vdx = 355 - p.x;
    const vdy = 128 - p.y;
    const vAng = Math.atan2(vdy, vdx);
    const vDist = Math.max(120, Math.hypot(vdx, vdy));
    const vDiff = Math.atan2(Math.sin(vAng - p.angle), Math.cos(vAng - p.angle));
    if (Math.abs(vDiff) < FOV * 0.85) {
      const vx = W / 2 + (vDiff / (FOV * 0.5)) * (W / 2);
      const peakH = Math.min(185, (34000 / vDist) * 0.85);
      const halfW = peakH * 1.95;

      ctx.save();
      ctx.fillStyle = "#262126";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(vx - halfW, horizonY + 4);
      ctx.lineTo(vx - halfW * 0.45, horizonY - peakH * 0.72);
      ctx.lineTo(vx - halfW * 0.12, horizonY - peakH);
      ctx.lineTo(vx + halfW * 0.18, horizonY - peakH * 0.86);
      ctx.lineTo(vx + halfW * 0.55, horizonY - peakH * 0.55);
      ctx.lineTo(vx + halfW, horizonY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Warm Graphic-Novel Amber Rim Highlight along volcano ridge!
      ctx.strokeStyle = "#d97a34";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vx - halfW * 0.85, horizonY - peakH * 0.12);
      ctx.lineTo(vx - halfW * 0.45, horizonY - peakH * 0.72);
      ctx.lineTo(vx - halfW * 0.12, horizonY - peakH);
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- 2.5D First-Person Layer 2: Mode-7 Painted Island & Ocean Ground Caster ---
  function drawFPGroundPlane(horizonY) {
    const p = state.player;
    const cosA = Math.cos(p.angle);
    const sinA = Math.sin(p.angle);
    const halfFovTan = Math.tan(FOV / 2);
    const planeX = -sinA * halfFovTan;
    const planeY = cosA * halfFovTan;

    const rayDirX0 = cosA - planeX;
    const rayDirY0 = sinA - planeY;
    const rayDirX1 = cosA + planeX;
    const rayDirY1 = sinA + planeY;

    const groundScreenH = H - horizonY;
    const fire = state.stations.campfire;
    const fireFlicker = 0.88 + Math.sin(state.time * 12) * 0.12;
    const flareFlicker = 0.85 + Math.sin(state.time * 14) * 0.15;
    const tw = state.twilightProgress;
    const waveT = state.time * 2.2;

    // Fog target color matching dusk horizon
    const fogR = tw > 0.5 ? 20 : 34;
    const fogG = tw > 0.5 ? 26 : 44;
    const fogB = tw > 0.5 ? 44 : 58;

    const hasTex = !!mapTexData;
    const texScaleX = TEX_W / W;
    const texScaleY = TEX_H / H;

    for (let gy = 0; gy < GR_H; gy++) {
      const sy = horizonY + ((gy + 0.5) / GR_H) * groundScreenH;
      const dy = Math.max(1.5, sy - horizonY);
      const rowDist = (EYE_H * FOCAL) / dy;

      const stepX = (rowDist * (rayDirX1 - rayDirX0)) / GR_W;
      const stepY = (rowDist * (rayDirY1 - rayDirY0)) / GR_W;
      let wx = p.x + rowDist * rayDirX0;
      let wy = p.y + rowDist * rayDirY0;

      const fog = Math.min(0.88, Math.max(0, (rowDist - 240) / 760));
      const invFog = 1 - fog;
      const rowOff = gy * GR_W;

      for (let gx = 0; gx < GR_W; gx++) {
        let r, g, b;

        if (wx >= PIER.x && wx <= PIER.x + PIER.w && wy >= PIER.y && wy <= PIER.y + PIER.h) {
          // Hand-inked wooden pier planks right under your feet!
          const plank = Math.floor(wx) % 14 < 2;
          r = plank ? 35 : 132;
          g = plank ? 24 : 92;
          b = plank ? 16 : 56;
        } else if (hasTex && wx >= 4 && wx < W - 4 && wy >= 4 && wy < H - 4) {
          const tx = (wx * texScaleX) | 0;
          const ty = (wy * texScaleY) | 0;
          const idx = (ty * TEX_W + tx) << 2;
          r = mapTexData[idx];
          g = mapTexData[idx + 1];
          b = mapTexData[idx + 2];

          // Subtle animated water shimmer on blue/teal painted pixels
          if (b > r + 14 && g > r + 8) {
            const wv = Math.sin(wx * 0.08 + wy * 0.06 + waveT);
            if (wv > 0.86) {
              r += 24;
              g += 32;
              b += 34;
            }
          }
        } else {
          // Infinite moody twilight-teal ocean stretching to the horizon
          const wv = Math.sin(wx * 0.055 + wy * 0.04 + waveT) > 0.88 ? 22 : 0;
          r = 22 + wv;
          g = 56 + wv;
          b = 70 + wv;
        }

        // Dynamic flickering Campfire warm orange glow on ground
        const fdx = wx - fire.x;
        const fdy = wy - fire.y;
        const fDistSq = fdx * fdx + fdy * fdy;
        if (fDistSq < 14400) {
          const flt = (1 - fDistSq / 14400) * fireFlicker;
          r += 115 * flt;
          g += 58 * flt;
          b += 10 * flt;
        }

        // Dynamic crimson Distress Flare glow on South Beach
        const rdx = wx - DISTRESS_FLARE.x;
        const rdy = wy - DISTRESS_FLARE.y;
        const rDistSq = rdx * rdx + rdy * rdy;
        if (rDistSq < 4900) {
          const rlt = (1 - rDistSq / 4900) * flareFlicker;
          r += 130 * rlt;
          g += 18 * rlt;
          b += 18 * rlt;
        }

        // Nightfall darkening (kept bright near fire/flare)
        if (tw > 0.01) {
          const dark = 1 - tw * 0.42;
          r *= dark;
          g *= dark;
          b *= dark;
        }

        // Horizon atmospheric mist blend
        r = r * invFog + fogR * fog;
        g = g * invFog + fogG * fog;
        b = b * invFog + fogB * fog;

        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;

        // Little-endian ABGR packed Uint32
        groundBuf32[rowOff + gx] = (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);

        wx += stepX;
        wy += stepY;
      }
    }

    gctx.putImageData(groundImgData, 0, 0);
    ctx.drawImage(groundCanvas, 0, horizonY, W, groundScreenH);

    // Bold comic ink horizon seam line
    ctx.strokeStyle = "rgba(8, 11, 16, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(W, horizonY);
    ctx.stroke();
  }

  // --- 2.5D First-Person Layer 3: Hand-Inked Graphic-Novel Billboard Sprites ---
  function projectPoint(wx, wy, worldZ, horizonY) {
    const p = state.player;
    const rx = wx - p.x;
    const ry = wy - p.y;
    const cosA = Math.cos(p.angle);
    const sinA = Math.sin(p.angle);
    const depth = rx * cosA + ry * sinA;
    if (depth <= 10) return null;
    const side = -rx * sinA + ry * cosA;
    const sx = W / 2 + (side / depth) * FOCAL;
    const sy = horizonY + ((EYE_H - worldZ) / depth) * FOCAL;
    const scale = FOCAL / depth;
    return { sx, sy, depth, scale };
  }

  function drawBillboardPalm(sx, gy, scale, marked, harvested, shake) {
    ctx.save();
    ctx.translate(sx + (shake > 0 ? Math.sin(shake * 55) * 6 : 0), gy);
    const s = scale;

    if (harvested) {
      // Hand-inked stump
      ctx.fillStyle = "#6e4727";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = Math.max(1.5, 0.55 * s);
      drawRoundedRect(-7 * s, -12 * s, 14 * s, 12 * s, 2 * s);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#d9a86c";
      ctx.beginPath();
      ctx.ellipse(0, -12 * s, 7 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Ground shadow
    ctx.fillStyle = "rgba(8, 11, 16, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 16 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tall curved hand-inked palm trunk
    const trunkH = 74 * s;
    const curve = 9 * s;
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(3, 11 * s);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-curve, -trunkH * 0.5, curve * 0.4, -trunkH);
    ctx.stroke();

    ctx.strokeStyle = "#825630";
    ctx.lineWidth = Math.max(2, 7.5 * s);
    ctx.stroke();

    // Signal-amber chop marker band on harvestable trees!
    if (marked) {
      ctx.strokeStyle = state.tools.axe ? "#f5a236" : "#b87a3d";
      ctx.lineWidth = Math.max(2, 5.5 * s);
      ctx.beginPath();
      ctx.moveTo(-6 * s, -22 * s);
      ctx.lineTo(4 * s, -22 * s);
      ctx.stroke();
    }

    // Swaying Graphic-Novel Fronds Crown
    const sway = Math.sin(state.time * 2.2 + sx * 0.01) * 0.08;
    ctx.translate(curve * 0.4, -trunkH);
    const frondAngles = [-2.7, -2.1, -1.3, -0.5, 0.2, 0.9, 2.3];
    for (let i = 0; i < frondAngles.length; i++) {
      const a = frondAngles[i] + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#246e3b" : "#378f4e";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = Math.max(1.4, 0.5 * s);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(18 * s, -12 * s, 34 * s, 8 * s);
      ctx.quadraticCurveTo(16 * s, 1 * s, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Coconuts
    ctx.fillStyle = "#5c3518";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(1.2, 0.45 * s);
    ctx.beginPath();
    ctx.arc(-4 * s, 4 * s, 4 * s, 0, Math.PI * 2);
    ctx.arc(4 * s, 5 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBillboardCrate(sx, gy, scale, opened) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    const w = 26 * s;
    const h = 21 * s;

    ctx.fillStyle = "rgba(8, 11, 16, 0.38)";
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.62, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = opened ? "#5e4124" : "#9c6a3b";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(2, 0.65 * s);
    drawRoundedRect(-w / 2, -h, w, h, 2 * s);
    ctx.fill();
    ctx.stroke();

    // Diagonal brace & slats
    ctx.strokeStyle = "#3b2410";
    ctx.lineWidth = Math.max(1.5, 0.5 * s);
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 2, -h + 2);
    ctx.lineTo(w / 2 - 2, -2);
    ctx.moveTo(-w / 2, -h * 0.5);
    ctx.lineTo(w / 2, -h * 0.5);
    ctx.stroke();

    if (!opened) {
      ctx.fillStyle = "#f5a236";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = Math.max(1.5, 0.5 * s);
      drawRoundedRect(-4 * s, -h * 0.72, 8 * s, 6 * s, 1.5 * s);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBillboardStump(sx, gy, scale) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    ctx.fillStyle = "#6e4727";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(2, 0.6 * s);
    drawRoundedRect(-11 * s, -15 * s, 22 * s, 15 * s, 2 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cca068";
    ctx.beginPath();
    ctx.ellipse(0, -15 * s, 11 * s, 3.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBillboardCampfire(sx, gy, scale, fire) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;

    // Warm halo glow
    const glowR = 38 * s;
    const g = ctx.createRadialGradient(0, -12 * s, 2, 0, -12 * s, glowR);
    g.addColorStop(0, "rgba(255, 175, 65, 0.55)");
    g.addColorStop(1, "rgba(255, 120, 30, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -12 * s, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Inked stone ring
    ctx.fillStyle = "#70655c";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(1.5, 0.5 * s);
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(i * 4.2 * s, -2 * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Blazing comic flames
    const flick = Math.sin(state.time * 14) * 3.5 * s;
    ctx.fillStyle = "#e85420";
    ctx.beginPath();
    ctx.moveTo(-11 * s, -3 * s);
    ctx.quadraticCurveTo(-9 * s, -20 * s, flick * 0.4, -27 * s - flick);
    ctx.quadraticCurveTo(9 * s, -20 * s, 11 * s, -3 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffd152";
    ctx.beginPath();
    ctx.moveTo(-6 * s, -3 * s);
    ctx.quadraticCurveTo(-4 * s, -14 * s, -flick * 0.3, -18 * s - flick * 0.6);
    ctx.quadraticCurveTo(5 * s, -14 * s, 6 * s, -3 * s);
    ctx.closePath();
    ctx.fill();

    // Roasting fish skewer + cooking bar in first-person!
    if (fire.cooking) {
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = Math.max(2, 0.65 * s);
      ctx.beginPath();
      ctx.moveTo(-16 * s, -18 * s);
      ctx.lineTo(16 * s, -18 * s);
      ctx.stroke();

      ctx.fillStyle = fire.cookProgress > 0.65 ? "#e68a35" : "#5fb8c9";
      ctx.beginPath();
      ctx.ellipse(0, -18 * s, 8 * s, 4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cooking progress bar right above fire
      const bw = Math.max(54, 34 * s);
      const bh = 10;
      ctx.fillStyle = "#10161d";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 2;
      drawRoundedRect(-bw / 2, -40 * s - 12, bw, bh, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#44b86c";
      drawRoundedRect(-bw / 2 + 2, -40 * s - 10, (bw - 4) * Math.min(1, fire.cookProgress), bh - 4, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBillboardShelter(sx, gy, scale, shelter) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;

    if (!shelter.built) {
      // Glowing Cyan Architectural Blueprint Stakes!
      const pulse = 0.72 + 0.25 * Math.sin(state.time * 4);
      ctx.strokeStyle = `rgba(115, 235, 255, ${(0.9 * pulse).toFixed(2)})`;
      ctx.fillStyle = `rgba(95, 215, 245, ${(0.16 * pulse).toFixed(2)})`;
      ctx.lineWidth = Math.max(2, 0.6 * s);

      // Holographic schematic A-frame outline
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(-26 * s, 0);
      ctx.lineTo(-18 * s, -38 * s);
      ctx.lineTo(18 * s, -38 * s);
      ctx.lineTo(26 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // Ground corner stakes
      ctx.fillStyle = "#7a4c25";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = Math.max(1.5, 0.5 * s);
      ctx.fillRect(-27 * s, -12 * s, 3 * s, 12 * s);
      ctx.strokeRect(-27 * s, -12 * s, 3 * s, 12 * s);
      ctx.fillRect(24 * s, -12 * s, 3 * s, 12 * s);
      ctx.strokeRect(24 * s, -12 * s, 3 * s, 12 * s);

      if (shelter.building) {
        const bw = Math.max(60, 36 * s);
        ctx.fillStyle = "#10161d";
        drawRoundedRect(-bw / 2, -24 * s, bw, 10, 4);
        ctx.fill();
        ctx.fillStyle = "#f5a236";
        drawRoundedRect(-bw / 2 + 2, -22 * s, (bw - 4) * Math.min(1, shelter.buildProgress), 6, 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // Built Hand-Inked Palm-Thatch A-Frame Survival Shelter!
    ctx.fillStyle = "rgba(8, 11, 16, 0.42)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 34 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark cozy interior triangle
    ctx.fillStyle = "#161a1d";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(2, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(-28 * s, 0);
    ctx.lineTo(0, -44 * s);
    ctx.lineTo(28 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Layered palm-thatch pitched sides
    ctx.fillStyle = "#2b6e3f";
    ctx.beginPath();
    ctx.moveTo(-34 * s, 2 * s);
    ctx.lineTo(0, -48 * s);
    ctx.lineTo(34 * s, 2 * s);
    ctx.lineTo(22 * s, 2 * s);
    ctx.lineTo(0, -34 * s);
    ctx.lineTo(-22 * s, 2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm hanging lantern glowing inside the entrance!
    const lg = ctx.createRadialGradient(0, -18 * s, 2, 0, -18 * s, 26 * s);
    lg.addColorStop(0, "rgba(255, 205, 90, 0.85)");
    lg.addColorStop(1, "rgba(255, 160, 40, 0)");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(0, -18 * s, 26 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe07d";
    ctx.beginPath();
    ctx.arc(0, -18 * s, 3.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBillboardPlaneWreck(sx, gy, scale) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;

    ctx.fillStyle = "rgba(8, 11, 16, 0.42)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 48 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tail fin sticking up at dramatic crash angle
    ctx.fillStyle = "#6c7f8c";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(2, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(-38 * s, -8 * s);
    ctx.lineTo(-48 * s, -34 * s);
    ctx.lineTo(-32 * s, -34 * s);
    ctx.lineTo(-22 * s, -12 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crashed metallic fuselage half-buried in sand
    ctx.fillStyle = "#96a8b5";
    ctx.beginPath();
    ctx.moveTo(-40 * s, -6 * s);
    ctx.lineTo(28 * s, -18 * s);
    ctx.quadraticCurveTo(46 * s, -12 * s, 44 * s, 0);
    ctx.lineTo(-36 * s, 2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson livery stripe
    ctx.fillStyle = "#d94a38";
    ctx.fillRect(-34 * s, -8 * s, 64 * s, 4 * s);

    // Cracked cockpit glass
    ctx.fillStyle = "#3c697a";
    drawRoundedRect(12 * s, -16 * s, 16 * s, 9 * s, 2 * s);
    ctx.fill();
    ctx.stroke();

    // Tilted broken wing jutting up
    ctx.fillStyle = "#798c99";
    ctx.beginPath();
    ctx.moveTo(-8 * s, -14 * s);
    ctx.lineTo(8 * s, -38 * s);
    ctx.lineTo(20 * s, -34 * s);
    ctx.lineTo(8 * s, -12 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Blinking red distress tail beacon
    if (Math.sin(state.time * 5.2) > 0) {
      ctx.fillStyle = "#ff4d4d";
      ctx.beginPath();
      ctx.arc(-40 * s, -34 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBillboardFlare(sx, gy, scale) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    const pulse = 0.85 + Math.sin(state.time * 13) * 0.15;
    const g = ctx.createRadialGradient(0, -4 * s, 1, 0, -4 * s, 28 * s * pulse);
    g.addColorStop(0, "rgba(255, 70, 60, 0.85)");
    g.addColorStop(1, "rgba(255, 50, 40, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -4 * s, 28 * s * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fff1e6";
    ctx.beginPath();
    ctx.arc(0, -4 * s, 4 * s * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBillboardDriftwood(sx, gy, scale) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    ctx.fillStyle = "#8a623e";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(1.8, 0.55 * s);
    drawRoundedRect(-18 * s, -7 * s, 36 * s, 8 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawBillboardFern(sx, gy, scale, harvested) {
    if (harvested) return;
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    const sway = Math.sin(state.time * 2.5 + sx * 0.02) * 0.07;
    const angles = [-2.4, -1.8, -1.2, -0.7];
    for (let i = 0; i < angles.length; i++) {
      ctx.save();
      ctx.rotate(angles[i] + sway);
      ctx.fillStyle = i % 2 === 0 ? "#287a42" : "#3a9954";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = Math.max(1.5, 0.5 * s);
      ctx.beginPath();
      ctx.ellipse(12 * s, 0, 14 * s, 4.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBillboardShark(sx, gy, scale, shark) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale * shark.size;

    // Foaming comic white surf wake at waterline
    ctx.strokeStyle = "rgba(235, 248, 252, 0.85)";
    ctx.lineWidth = Math.max(2, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(-22 * s, 1 * s);
    ctx.quadraticCurveTo(0, -3 * s, 22 * s, 1 * s);
    ctx.stroke();

    // Iconic dark hand-inked shark dorsal fin slicing above the ocean!
    ctx.fillStyle = "#141d26";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = Math.max(2, 0.65 * s);
    ctx.beginPath();
    ctx.moveTo(-12 * s, 0);
    ctx.quadraticCurveTo(-2 * s, -22 * s, 10 * s, -2 * s);
    ctx.quadraticCurveTo(2 * s, -8 * s, 12 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rim highlight on fin edge
    ctx.strokeStyle = "rgba(185, 232, 245, 0.7)";
    ctx.lineWidth = Math.max(1.2, 0.35 * s);
    ctx.beginPath();
    ctx.moveTo(-10 * s, -1 * s);
    ctx.quadraticCurveTo(-2 * s, -19 * s, 6 * s, -8 * s);
    ctx.stroke();
    ctx.restore();
  }

  function drawBillboardBobber(sx, gy, scale, isBiting) {
    const dip = isBiting ? 6 + Math.sin(state.time * 24) * 5 : Math.sin(state.time * 4) * 3;
    const bx = sx + (isBiting ? Math.sin(state.time * 26) * 4 : 0);
    const by = gy + dip;
    const r = Math.max(6, 5.2 * scale);

    ctx.save();
    // Water ripple ring
    ctx.strokeStyle = isBiting ? "rgba(255, 255, 255, 0.9)" : "rgba(215, 245, 255, 0.6)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(bx, gy + 3, r * 2.4, r * 0.7, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Red & cream bobber
    ctx.fillStyle = "#e64d3b";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(bx, by, r, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f4ead6";
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    if (isBiting) {
      drawComicCallout(bx, by - 36, "FISH BITING! [CLICK / E]", "#f5a236", "#140a02");
    }
    ctx.restore();
    return { bx, by };
  }

  // --- 2.5D First-Person Layer 4: Held FPS Viewmodels (Bottom-Right Foreground) ---
  function drawFPViewmodel(bobX, bobY, bobberScreen) {
    const p = state.player;
    const eq = p.equipped;
    const swayX = p.turnSway + bobX * 1.4;
    const swayY = Math.abs(bobY) * 1.5 + p.swapAnim * 130;

    ctx.save();

    if (eq === "rod" && state.tools.rod) {
      // Held First-Person Hand-Inked Fishing Rod!
      const tipX = W * 0.66 + swayX + (state.fishing.phase === "biting" ? Math.sin(state.time * 32) * 10 : 0);
      const tipY = H * 0.56 + swayY + (state.fishing.phase === "biting" ? 26 : 0) - p.swingAnim * 55;
      const baseX = W * 0.88 + swayX;
      const baseY = H + 35 + swayY;

      // Cast fishing line connecting rod tip directly to 3D bobber in the waves!
      if (state.fishing.active && bobberScreen) {
        ctx.strokeStyle = "rgba(235, 248, 255, 0.88)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.quadraticCurveTo((tipX + bobberScreen.bx) / 2, Math.max(tipY, bobberScreen.by) + 28, bobberScreen.bx, bobberScreen.by);
        ctx.stroke();
      }

      // Bold inked fishing rod pole
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 18;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.quadraticCurveTo(W * 0.78 + swayX, H * 0.75 + swayY, tipX, tipY);
      ctx.stroke();

      ctx.strokeStyle = "#b87c42";
      ctx.lineWidth = 10;
      ctx.stroke();

      // Gloved survivor hand gripping rod handle
      ctx.fillStyle = "#3b3530";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 4;
      drawRoundedRect(baseX - 58, baseY - 120, 62, 56, 16);
      ctx.fill();
      ctx.stroke();
    } else if (eq === "axe" && state.tools.axe) {
      // Held First-Person Hand-Inked Survival Camp Axe!
      const swing = Math.sin(p.swingAnim * Math.PI);
      const ax = W * 0.81 + swayX - swing * 240;
      const ay = H * 0.86 + swayY - swing * 65;
      const rot = -0.32 - swing * 1.15;

      // Comic motion speedlines when swinging!
      if (swing > 0.25) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 215, 130, ${(swing * 0.75).toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(W * 0.56, H * 0.58, 175, -1.1, -0.15);
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(W * 0.56, H * 0.58, 152, -1.0, -0.2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(rot);

      // Wooden hickory handle
      ctx.fillStyle = "#9c6638";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 5;
      drawRoundedRect(-14, -220, 28, 285, 8);
      ctx.fill();
      ctx.stroke();

      // Handle leather grip wrap
      ctx.fillStyle = "#2b241d";
      drawRoundedRect(-15, -45, 30, 82, 6);
      ctx.fill();
      ctx.stroke();

      // Heavy steel graphic-novel axe head with gleaming beveled edge
      ctx.fillStyle = "#798c99";
      ctx.beginPath();
      ctx.moveTo(-18, -215);
      ctx.lineTo(18, -215);
      ctx.lineTo(18, -162);
      ctx.lineTo(-18, -162);
      ctx.quadraticCurveTo(-56, -150, -76, -135);
      ctx.quadraticCurveTo(-88, -190, -72, -238);
      ctx.quadraticCurveTo(-48, -220, -18, -215);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sharp bright steel edge highlight
      ctx.strokeStyle = "#e8f2f8";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-72, -234);
      ctx.quadraticCurveTo(-84, -188, -73, -140);
      ctx.stroke();

      // Gloved hand gripping handle
      ctx.fillStyle = "#3b3530";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 4.5;
      drawRoundedRect(-26, -34, 54, 54, 15);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      // Slot 1: Held Tactical Flashlight / Torch!
      const tx = W * 0.82 + swayX;
      const ty = H * 0.9 + swayY;

      // Soft warm forward flashlight glow beam
      const beam = ctx.createRadialGradient(W / 2, H * 0.48, 25, W / 2, H * 0.48, 320);
      beam.addColorStop(0, `rgba(255, 232, 175, ${(0.08 + state.twilightProgress * 0.16).toFixed(2)})`);
      beam.addColorStop(1, "rgba(255, 232, 175, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.48, 320, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(-0.42);
      ctx.fillStyle = "#485866";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 5;
      drawRoundedRect(-22, -135, 44, 165, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f5a236";
      drawRoundedRect(-27, -155, 54, 28, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#3b3530";
      drawRoundedRect(-30, -45, 60, 56, 16);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // --- 2.5D First-Person Layer 5: CoD-Style Tactical Radar Minimap & Reticle ---
  function drawTacticalMinimap() {
    const mw = 178;
    const mh = 100;
    const mx = 16;
    const my = 14;

    ctx.save();
    // Comic drop shadow
    ctx.fillStyle = "#07090d";
    drawRoundedRect(mx + 4, my + 4, mw, mh, 7);
    ctx.fill();

    ctx.save();
    drawRoundedRect(mx, my, mw, mh, 7);
    ctx.clip();

    if (assets.islandReady) {
      ctx.drawImage(assets.island, mx, my, mw, mh);
    } else {
      ctx.fillStyle = "#163544";
      ctx.fillRect(mx, my, mw, mh);
    }
    ctx.fillStyle = "rgba(8, 13, 20, 0.25)";
    ctx.fillRect(mx, my, mw, mh);

    const sx = mw / W;
    const sy = mh / H;

    // Live Shark crimson blips
    ctx.fillStyle = "#ff4d4d";
    for (const s of state.sharks) {
      ctx.beginPath();
      ctx.arc(mx + s.x * sx, my + s.y * sy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulsing Amber Objective Marker on Radar!
    const wp = getActiveWaypoint();
    if (wp) {
      const wx = mx + wp.x * sx;
      const wy = my + wp.y * sy;
      const pr = 4 + Math.sin(state.time * 6) * 1.8;
      ctx.fillStyle = "#f5a236";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wx, wy - pr);
      ctx.lineTo(wx + pr, wy);
      ctx.lineTo(wx, wy + pr);
      ctx.lineTo(wx - pr, wy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Player FOV Vision Cone + Directional Arrow!
    const px = mx + state.player.x * sx;
    const py = my + state.player.y * sy;
    ctx.fillStyle = "rgba(255, 210, 120, 0.32)";
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 26, state.player.angle - FOV / 2, state.player.angle + FOV / 2);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.player.angle);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // end clip

    // Bold ink radar border + amber corner ticks
    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 3.5;
    drawRoundedRect(mx, my, mw, mh, 7);
    ctx.stroke();

    ctx.strokeStyle = "#f5a236";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx + 2, my + 14);
    ctx.lineTo(mx + 2, my + 2);
    ctx.lineTo(mx + 14, my + 2);
    ctx.moveTo(mx + mw - 14, my + mh - 2);
    ctx.lineTo(mx + mw - 2, my + mh - 2);
    ctx.lineTo(mx + mw - 2, my + mh - 14);
    ctx.stroke();

    ctx.fillStyle = "#ffd074";
    ctx.font = "900 9.5px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("ISLAND RADAR", mx + 8, my + mh - 7);
    ctx.restore();
  }

  function drawCrosshairAndWaypoint(horizonY) {
    const cx = W / 2;
    const cy = H / 2;
    const locked = !!state.targeted || state.fishing.phase === "biting";

    // Center Tactical Crosshair
    ctx.save();
    const col = locked ? "#f5a236" : "rgba(244, 234, 214, 0.85)";
    const gap = locked ? 8 : 6;
    const len = locked ? 10 : 8;

    ctx.strokeStyle = "#080b0f";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cx - gap - len, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + gap + len, cy);
    ctx.moveTo(cx, cy - gap - len);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + gap + len);
    ctx.stroke();

    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Floating First-Person Objective Waypoint Diamond (just like CoD / Far Cry!)
    const wp = getActiveWaypoint();
    if (!wp) return;
    const dist = Math.round(Math.hypot(wp.x - state.player.x, wp.y - state.player.y) / 6);
    const proj = projectPoint(wp.x, wp.y, 34, horizonY);
    if (proj && proj.sx > 55 && proj.sx < W - 55) {
      const wy = Math.max(60, Math.min(H - 120, proj.sy - 14));
      ctx.save();
      ctx.fillStyle = "#f5a236";
      ctx.strokeStyle = "#080b0f";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(proj.sx, wy - 9);
      ctx.lineTo(proj.sx + 9, wy);
      ctx.lineTo(proj.sx, wy + 9);
      ctx.lineTo(proj.sx - 9, wy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = "900 11px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "#080b0f";
      const txt = `${wp.label} · ${dist}m`;
      ctx.strokeText(txt, proj.sx, wy - 15);
      ctx.fillStyle = "#ffd074";
      ctx.fillText(txt, proj.sx, wy - 15);
      ctx.restore();
    }
  }

  // --- Full 2.5D First-Person Island Render ---
  function renderFPIsland() {
    const p = state.player;
    const bobX = p.moving ? Math.cos(p.walkPhase * 0.5) * 7 : 0;
    const bobY = p.moving ? Math.sin(p.walkPhase) * 6 : Math.sin(state.time * 2.5) * 1.4;
    const horizonY = BASE_HORIZON + bobY * 0.65;

    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 13;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. 360° Graphic-Novel Sky + Volcano Ridge
    drawFPSky(horizonY);

    // 2. Mode-7 Painted Island & Ocean Ground Plane
    drawFPGroundPlane(horizonY);

    // 3. Collect & Depth-Sort All 2.5D Hand-Inked Billboards
    const sprites = [];
    function pushSprite(wx, wy, worldZ, drawFn) {
      const proj = projectPoint(wx, wy, worldZ, horizonY);
      if (!proj) return;
      if (proj.sx < -220 || proj.sx > W + 220) return;
      sprites.push({ proj, drawFn });
    }

    pushSprite(PLANE_WRECK.x, PLANE_WRECK.y, 0, (pr) => drawBillboardPlaneWreck(pr.sx, pr.sy, pr.scale));
    pushSprite(DISTRESS_FLARE.x, DISTRESS_FLARE.y, 0, (pr) => drawBillboardFlare(pr.sx, pr.sy, pr.scale));
    pushSprite(state.stations.crate.x, state.stations.crate.y, 0, (pr) => drawBillboardCrate(pr.sx, pr.sy, pr.scale, state.stations.crate.opened));
    pushSprite(state.stations.craftBench.x, state.stations.craftBench.y, 0, (pr) => drawBillboardStump(pr.sx, pr.sy, pr.scale));
    pushSprite(state.stations.campfire.x, state.stations.campfire.y, 0, (pr) => drawBillboardCampfire(pr.sx, pr.sy, pr.scale, state.stations.campfire));
    pushSprite(state.stations.shelter.x, state.stations.shelter.y, 0, (pr) => drawBillboardShelter(pr.sx, pr.sy, pr.scale, state.stations.shelter));

    for (const sp of SCENIC_PALMS) {
      pushSprite(sp.x, sp.y, 0, (pr) => drawBillboardPalm(pr.sx, pr.sy, pr.scale, false, false, 0));
    }
    for (const t of state.trees) {
      pushSprite(t.x, t.y, 0, (pr) => drawBillboardPalm(pr.sx, pr.sy, pr.scale, true, t.harvested, t.shake));
    }
    for (const dw of state.driftwood) {
      if (!dw.harvested) pushSprite(dw.x, dw.y, 0, (pr) => drawBillboardDriftwood(pr.sx, pr.sy, pr.scale));
    }
    for (const lp of state.leafPlants) {
      pushSprite(lp.x, lp.y, 0, (pr) => drawBillboardFern(pr.sx, pr.sy, pr.scale, lp.harvested));
    }
    for (const s of state.sharks) {
      pushSprite(s.x, s.y, 0, (pr) => drawBillboardShark(pr.sx, pr.sy, pr.scale, s));
    }
    for (const sm of state.worldSmoke) {
      pushSprite(sm.x, sm.y, sm.z, (pr) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, (sm.life / sm.maxLife) * 0.75);
        ctx.fillStyle = sm.color;
        ctx.strokeStyle = "#080b0f";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pr.sx, pr.sy, Math.max(2, sm.r * pr.scale * 0.35), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
    }

    let bobberScreen = null;
    if (state.fishing.active) {
      pushSprite(state.fishing.bobberX, state.fishing.bobberY, 0, (pr) => {
        bobberScreen = drawBillboardBobber(pr.sx, pr.sy, pr.scale, state.fishing.phase === "biting");
      });
    }

    // Painter's Sort: farthest to nearest
    sprites.sort((a, b) => b.proj.depth - a.proj.depth);
    for (const sp of sprites) sp.drawFn(sp.proj);

    // 4. Held First-Person Viewmodels (Axe / Fishing Rod / Torch)
    drawFPViewmodel(bobX, bobY, bobberScreen);

    // 5. Screen-Space Juice (Wood chips, splashes, graphic-novel vignette)
    drawScreenParticles();

    if (state.splashFlash > 0.01) {
      ctx.fillStyle = `rgba(110, 225, 250, ${(state.splashFlash * 0.35).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    const vig = ctx.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, W * 0.68);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(6, 9, 15, 0.48)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // 6. FPS Crosshair, Objective Waypoint & CoD Radar Minimap
    if (state.mode === "playing") {
      drawCrosshairAndWaypoint(horizonY);
      drawTacticalMinimap();
    }

    ctx.restore();
  }

  function render() {
    if (state.mode === "flight") {
      renderFlightCockpit();
    } else {
      renderFPIsland();
    }
  }

  // --- Lifecycle ---
  function startNewGame(startWithFlight = true) {
    state = createInitialState();
    ui.toastContainer.innerHTML = "";
    ui.winScreen.classList.add("hidden");
    ui.startScreen.classList.add("hidden");
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock();
    }

    if (startWithFlight) {
      state.mode = "flight";
      sfx.playTakeoff();
      showToast("Cockpit live! Use WASD / Arrows to dodge storm cells out of NYC!", "normal", 4200);
    } else {
      state.mode = "playing";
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

  // --- Input & Pointer-Lock Mouse Look ---
  document.addEventListener("pointerlockchange", () => {
    isPointerLocked = document.pointerLockElement === canvas;
    syncHUD();
  });

  canvas.addEventListener("mousedown", (e) => {
    if (state.mode !== "playing") return;
    sfx.ensureContext();
    if (!isPointerLocked) {
      if (canvas.requestPointerLock) {
        try {
          canvas.requestPointerLock();
        } catch (_) {}
      }
      draggingLook = true;
      lastDragX = e.clientX;
      // If aiming at something already, act right away too!
      if (state.targeted || state.fishing.active) {
        handlePrimaryAction();
      }
    } else if (e.button === 0) {
      handlePrimaryAction();
    }
  });

  window.addEventListener("mouseup", () => {
    draggingLook = false;
  });

  window.addEventListener("mousemove", (e) => {
    if (state.mode !== "playing") return;
    if (isPointerLocked) {
      const dx = e.movementX || 0;
      state.player.angle += dx * 0.0026;
      state.player.turnSway = Math.max(-22, Math.min(22, state.player.turnSway + dx * 0.25));
    } else if (draggingLook) {
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      state.player.angle += dx * 0.0045;
    }
  });

  canvas.addEventListener(
    "wheel",
    (e) => {
      if (state.mode !== "playing") return;
      e.preventDefault();
      const order = ["hands"];
      if (state.tools.axe) order.push("axe");
      if (state.tools.rod) order.push("rod");
      const idx = order.indexOf(state.player.equipped);
      const next = order[(idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length];
      equipSlot(next);
    },
    { passive: false }
  );

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys[e.code] = true;
    if (e.repeat) return;

    if (e.code === "KeyE") handlePrimaryAction();
    else if (e.code === "KeyF" || e.code === "Digit4") eatFood("auto");
    else if (e.code === "Digit1") equipSlot("hands");
    else if (e.code === "Digit2") equipSlot("axe");
    else if (e.code === "Digit3") equipSlot("rod");
    else if (e.code === "Enter" && state.mode === "start") {
      sfx.ensureContext();
      startNewGame(true);
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  window.addEventListener("blur", () => {
    Object.keys(keys).forEach((k) => (keys[k] = false));
    draggingLook = false;
  });

  ui.btnStart.addEventListener("click", () => {
    sfx.ensureContext();
    startNewGame(true);
    ui.btnStart.blur();
  });

  ui.btnSkipFlight.addEventListener("click", () => {
    if (state.mode === "flight") finishFlightToIsland(true);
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

  ui.slotHands.addEventListener("click", () => {
    equipSlot("hands");
    ui.slotHands.blur();
  });
  ui.slotAxe.addEventListener("click", () => {
    equipSlot("axe");
    ui.slotAxe.blur();
  });
  ui.slotRod.addEventListener("click", () => {
    equipSlot("rod");
    ui.slotRod.blur();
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
