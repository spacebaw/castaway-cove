// Castaway Cove: First Night — 2.5D Edgy Graphic-Novel First-Person Edition
// High-fidelity procedural-detail ground caster, tactical survival art, and skill-based tension fishing

(function () {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 1120
  const H = canvas.height;  // 625

  // 2.5D First-Person Camera Constants
  const FOV = Math.PI * 0.48;
  const FOCAL = (W / 2) / Math.tan(FOV / 2); // ~596 px
  const BASE_HORIZON = Math.round(H * 0.45); // 281 px
  const EYE_H = 26;

  // High-Fidelity Mode-7 Ground & Ocean Buffer (560x176 = 4x sharper than before!)
  const GR_W = 560;
  const GR_H = 176;
  const groundCanvas = document.createElement("canvas");
  groundCanvas.width = GR_W;
  groundCanvas.height = GR_H;
  const gctx = groundCanvas.getContext("2d");
  const groundImgData = gctx.createImageData(GR_W, GR_H);
  const groundBuf32 = new Uint32Array(groundImgData.data.buffer);

  // Precomputed 256x256 tileable procedural micro-detail textures (zero per-pixel sin/cos cost!)
  // Eliminates blurry/pixelated ground up close with crisp dirt grit, sand ripples, pebbles, and waves!
  const NOISE_SIZE = 256;
  const landDetail = new Int8Array(NOISE_SIZE * NOISE_SIZE);
  const waterDetail = new Int8Array(NOISE_SIZE * NOISE_SIZE);

  (function buildProceduralGroundDetail() {
    function hash2(x, y) {
      let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
      n = (n ^ (n >> 13)) * 1274126177;
      return ((n ^ (n >> 16)) >>> 0) / 4294967295;
    }
    function smoothNoise(x, y, freq) {
      const fx = (x / NOISE_SIZE) * freq;
      const fy = (y / NOISE_SIZE) * freq;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const x1 = (x0 + 1) % freq;
      const y1 = (y0 + 1) % freq;
      const a = hash2(x0 % freq, y0 % freq);
      const b = hash2(x1, y0 % freq);
      const c = hash2(x0 % freq, y1);
      const d = hash2(x1, y1);
      return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    }

    for (let y = 0; y < NOISE_SIZE; y++) {
      for (let x = 0; x < NOISE_SIZE; x++) {
        // Multi-octave organic soil/sand grain + wind ripples + small grit specks
        const n1 = smoothNoise(x, y, 16) * 0.5;
        const n2 = smoothNoise(x, y, 48) * 0.32;
        const n3 = hash2(x, y) * 0.24;
        const ripple = Math.sin((x * 0.147 + y * 0.098) + n1 * 3.5) * 0.16;
        let v = (n1 + n2 + n3 - 0.52 + ripple) * 46;
        // Occasional sharp dark pebble / grit fleck
        if (hash2(x + 91, y + 17) > 0.975) v -= 24;
        else if (hash2(x + 33, y + 71) > 0.98) v += 18;
        landDetail[y * NOISE_SIZE + x] = Math.max(-36, Math.min(36, Math.round(v)));

        // Sharp rolling dark ocean wave crests & choppy micro-facets
        const w1 = smoothNoise(x, y, 12);
        const w2 = smoothNoise(x, y, 32);
        const crest = Math.sin((x * 0.196 + y * 0.122) + w1 * 4.2);
        let wv = (w2 - 0.5) * 18 + crest * 12;
        if (crest > 0.88 && w2 > 0.58) wv += 26;
        waterDetail[y * NOISE_SIZE + x] = Math.max(-24, Math.min(42, Math.round(wv)));
      }
    }
  })();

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

  // --- Painted Art Assets & Native-Res Ground Texture Sampling ---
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

  // Full native 1120x625 RGB map sampling for sharp, crisp ground fidelity!
  const TEX_W = W;
  const TEX_H = H;
  let mapTexData = null;

  function buildTerrainAndTextureFromImage(img) {
    const texCanvas = document.createElement("canvas");
    texCanvas.width = TEX_W;
    texCanvas.height = TEX_H;
    const tctx = texCanvas.getContext("2d", { willReadFrequently: true });
    tctx.drawImage(img, 0, 0, TEX_W, TEX_H);
    mapTexData = tctx.getImageData(0, 0, TEX_W, TEX_H).data;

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

  // --- World Landmarks Calibrated to assets/island_map.jpg ---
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

  const SCENIC_PALMS = [
    { x: 245, y: 318 },
    { x: 325, y: 235 },
    { x: 455, y: 175 },
    { x: 585, y: 162 },
    { x: 755, y: 168 },
    { x: 755, y: 442 },
    { x: 280, y: 382 },
  ];

  // Ground-hugging jagged rocks & jungle brush tufts for rich close-up detail
  const GROUND_PROPS = [
    { x: 418, y: 356, kind: "tuft" },
    { x: 488, y: 392, kind: "rock" },
    { x: 552, y: 244, kind: "tuft" },
    { x: 388, y: 418, kind: "rock" },
    { x: 632, y: 274, kind: "tuft" },
    { x: 538, y: 466, kind: "rock" },
    { x: 312, y: 398, kind: "tuft" },
    { x: 618, y: 426, kind: "rock" },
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

  function findFPWaterCastTarget(px, py, angle) {
    const onPier = isOnPier(px, py, 8);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    const nearX = px + dx * 48;
    const nearY = py + dy * 48;
    const tNear = getTerrainAt(nearX, nearY);
    if (tNear !== "shallow" && tNear !== "deep") return null;

    for (const dist of [94, 76, 60]) {
      const fx = px + dx * dist;
      const fy = py + dy * dist;
      const tFar = getTerrainAt(fx, fy);
      if (tFar === "deep" || (dist === 60 && tFar === "shallow")) {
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
  let mouseLeftDown = false;

  function createFlightState() {
    return {
      phase: "takeoff",
      elapsed: 0,
      steerX: 0,
      steerY: 0,
      roll: 0,
      engineIntegrity: 100,
      windshieldCracks: 0,
      hitCooldown: 0,
      lightningFlash: 0,
      warningTimer: 0,
      crashTimer: 0,
      islandDist: 1.0,
      stormCells: [],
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
      hitMarkerTimer: 0,
      distantFlash: 0,
      nextDistantFlash: 9 + Math.random() * 12,

      flight: createFlightState(),

      player: {
        x: 458,
        y: 446,
        r: 13,
        angle: -Math.PI / 2 + 0.08,
        walkPhase: 0,
        moving: false,
        equipped: "hands", // "hands" | "axe" | "rod"
        swingAnim: 0,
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

      // Upgraded Skill-Based Tension Fishing System!
      fishing: {
        active: false,
        phase: "idle", // "waiting" | "strike" | "reeling"
        timer: 0,
        nibbleTimer: 0,
        nibbleAnim: 0,
        strikeWindow: 1.45,
        bobberStartX: 790,
        bobberStartY: 312,
        bobberX: 790,
        bobberY: 312,
        progress: 0, // 0..100
        tension: 0,  // 0..100 (100 = line snaps!)
        fishState: "calm", // "calm" | "thrashing"
        fishStateTimer: 0,
        isHeavy: false,
        reelTickTimer: 0,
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
        { cx: 815, cy: 316, rx: 68, ry: 56, angle: 0.4, speed: 0.72, size: 1.15, x: 870, y: 316, dir: 0 },
        { cx: 778, cy: 256, rx: 56, ry: 25, angle: 2.3, speed: -0.86, size: 0.98, x: 740, y: 256, dir: 0 },
        { cx: 786, cy: 374, rx: 58, ry: 25, angle: 4.4, speed: 0.82, size: 1.02, x: 800, y: 374, dir: 0 },
        { cx: 145, cy: 486, rx: 56, ry: 28, angle: 1.1, speed: 0.68, size: 1.04, x: 160, y: 486, dir: 0 },
      ],

      particles: [],
      worldSmoke: [],
      targeted: null,
    };
  }

  // --- Toast & Screen Feedback ---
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

  function triggerHitMarker() {
    state.hitMarkerTimer = 0.22;
    sfx.playHitMarker();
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
        r: 2.5 + Math.random() * 4,
        color,
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
      });
    }
  }

  function equipSlot(slot) {
    if (state.mode !== "playing") return;
    if (slot === "axe" && !state.tools.axe) {
      sfx.playHint();
      showToast("Loot Supply Crate DROP-04 to unlock the Tactical Hatchet!", "warn", 2400);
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
    if (!g.crateOpened) return { key: "crate", text: "Follow the amber marker to Supply Crate DROP-04 — Click or press E." };
    if (!g.rodCrafted) return { key: "rod", text: "Craft a Fishing Rod at the Crafting Stump (1 Wood + 1 Rope)." };
    if (g.fishCookedCount < 2) {
      const rem = 2 - g.fishCookedCount;
      if (state.inv.fish > 0) return { key: "fish", text: `Return to the Campfire and cook your Fish! (${g.fishCookedCount}/2 cooked)` };
      if (state.stations.campfire.cooking) return { key: "fish", text: `Fish grilling over the flames... (${g.fishCookedCount}/2 cooked)` };
      return { key: "fish", text: `Fish 360° off ANY shoreline — watch line tension and catch ${rem === 1 ? "1 more fish" : "2 fish"}!` };
    }
    if (!g.shelterBuilt) {
      const needW = Math.max(0, 4 - state.inv.wood);
      const needL = Math.max(0, 3 - state.inv.leaves);
      if (needW === 0 && needL === 0) return { key: "shelter", text: "Materials secured! Aim at the Shelter Blueprint and Click / press E." };
      const parts = [];
      if (needW > 0) parts.push(`${needW} more Wood`);
      if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
      return { key: "shelter", text: `Gather ${parts.join(" and ")} to lock down your island shelter.` };
    }
    return { key: "done", text: "First night survived! Keep hunting reef fish and patrolling the island." };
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

    // During active fishing battle, the dedicated Fishing Tension HUD renders directly on canvas
    if (state.mode === "playing" && state.fishing.active) {
      if (state.fishing.phase === "reeling") {
        ui.interactPrompt.classList.add("hidden");
      } else {
        ui.interactPrompt.classList.remove("hidden");
        if (state.fishing.phase === "strike") {
          ui.interactPromptText.textContent = "STRIKE! CLICK OR PRESS E NOW TO HOOK!";
        } else {
          ui.interactPromptText.textContent =
            state.fishing.nibbleAnim > 0
              ? "Just a nibble... DON'T YANK YET!"
              : "Line in the water... Wait for a real strike (Move to cancel)";
        }
      }
    } else if (state.mode === "playing" && state.targeted) {
      ui.interactPrompt.classList.remove("hidden");
      ui.interactPromptText.textContent = state.targeted.prompt;
    } else {
      ui.interactPrompt.classList.add("hidden");
    }
  }

  function finishFlightToIsland(skipped = false) {
    state.mode = "playing";
    state.screenShake = skipped ? 0 : 0.45;
    ui.btnSkipFlight.classList.add("hidden");
    showToast("Touchdown on Castaway Cove! Click screen for Mouse Look (or use ←/→) and loot Supply Crate DROP-04.", "good", 5200);
    syncHUD();
  }

  // --- Cockpit Flight Update & Render ---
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
        burstScreenParticles(W / 2, H * 0.52, "#f59b2a", 18, 260);
        syncHUD();
      }
    } else if (fl.phase === "crash") {
      fl.crashTimer += dt;
      if (fl.crashTimer >= 2.0) finishFlightToIsland(false);
    }
  }

  function renderFlightCockpit() {
    const fl = state.flight;
    ctx.save();
    if (state.screenShake > 0) {
      const mag = state.screenShake * 16;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    ctx.save();
    ctx.translate(W / 2, H * 0.44);
    ctx.rotate(-fl.roll);
    ctx.translate(-W / 2 - fl.steerX * 95, -H * 0.44 - fl.steerY * 65);

    const sky = ctx.createLinearGradient(0, -80, 0, H + 80);
    sky.addColorStop(0, "#0b111c");
    sky.addColorStop(0.55, "#1d2b3b");
    sky.addColorStop(1, "#10202b");
    ctx.fillStyle = sky;
    ctx.fillRect(-160, -140, W + 320, H + 280);

    if (assets.nycReady && fl.elapsed < 6.0) {
      const nycA = Math.max(0, 1 - Math.max(0, fl.elapsed - 2.6) / 3.2);
      const zoom = 1 + fl.elapsed * 0.05;
      ctx.save();
      ctx.globalAlpha = nycA;
      ctx.drawImage(assets.nyc, -120 - fl.elapsed * 40, -60 - fl.elapsed * 12, (W + 240) * zoom, (H + 100) * zoom);
      ctx.restore();
    }

    const seaY = Math.round(H * 0.54);
    const seaA = Math.min(1, Math.max(0, (fl.elapsed - 2.2) / 1.8));
    if (seaA > 0.01) {
      ctx.save();
      ctx.globalAlpha = seaA;
      const seaG = ctx.createLinearGradient(0, seaY, 0, H + 120);
      seaG.addColorStop(0, "#122f3f");
      seaG.addColorStop(1, "#07131c");
      ctx.fillStyle = seaG;
      ctx.fillRect(-160, seaY, W + 320, H - seaY + 140);

      ctx.strokeStyle = "rgba(155, 215, 232, 0.35)";
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 16; i++) {
        const p = (fl.elapsed * 0.8 + i / 16) % 1;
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

    if (fl.phase === "descent" || fl.phase === "crash") {
      const scale = 0.22 + (1 - fl.islandDist) * 1.45;
      const iy = seaY + (1 - fl.islandDist) * 85;
      ctx.save();
      ctx.translate(W / 2, iy);
      ctx.scale(scale, scale);

      ctx.fillStyle = "#221d20";
      ctx.strokeStyle = "#06080b";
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

      ctx.strokeStyle = "#e08030";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-230, -8);
      ctx.lineTo(-110, -112);
      ctx.lineTo(-32, -142);
      ctx.stroke();

      ctx.fillStyle = "#c99f67";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(10, 16, 220, 26, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (fl.phase === "descent") {
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 12);
        ctx.strokeStyle = `rgba(245, 155, 42, ${(0.55 + pulse * 0.45).toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.strokeRect(-80, -30, 160, 56);
        ctx.fillStyle = "#ffd074";
        ctx.font = "900 18px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("BEACH LANDING ZONE", 0, -40);
      }
      ctx.restore();
    }

    for (const c of fl.stormCells) {
      const invZ = 1 / Math.max(0.08, c.z);
      const sx = W / 2 + c.x * 260 * invZ * 0.42;
      const sy = H * 0.42 + c.y * 190 * invZ * 0.42;
      const r = 18 * invZ * 0.58;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = "#161f29";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-r * 0.45, r * 0.12, r * 0.65, 0, Math.PI * 2);
      ctx.arc(r * 0.45, r * 0.14, r * 0.6, 0, Math.PI * 2);
      ctx.arc(0, -r * 0.2, r * 0.74, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (Math.sin(c.boltPhase) > -0.2) {
        ctx.strokeStyle = "#06080b";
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

    ctx.strokeStyle = "rgba(215, 236, 250, 0.34)";
    ctx.lineWidth = 1.8;
    for (const r of fl.rain) {
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.35, r.y + r.len);
      ctx.stroke();
    }
    ctx.restore();

    // Spinning twin prop blur arcs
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

    if (fl.windshieldCracks > 0) {
      ctx.save();
      ctx.strokeStyle = "rgba(235, 248, 255, 0.75)";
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

    // Center Flight Reticle
    ctx.save();
    ctx.strokeStyle = fl.phase === "descent" ? "#f59b2a" : "rgba(180, 230, 250, 0.65)";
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

    // Cockpit Frame & Dashboard
    ctx.save();
    ctx.fillStyle = "#12181f";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 4;
    ctx.fillRect(0, 0, W, 24);
    ctx.strokeRect(0, 0, W, 24);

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

    ctx.fillStyle = "#161e26";
    ctx.fillRect(W / 2 - 7, 0, 14, H - 160);
    ctx.strokeRect(W / 2 - 7, 0, 14, H - 160);

    ctx.fillStyle = "#10151b";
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

    const engPct = Math.round(fl.engineIntegrity);
    ctx.fillStyle = "#080c10";
    drawRoundedRect(215, H - 146, 220, 48, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#c8d6e0";
    ctx.font = "900 12px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`ENGINE INTEGRITY: ${engPct}%`, 228, H - 128);
    ctx.fillStyle = "#18222c";
    ctx.fillRect(228, H - 118, 192, 11);
    ctx.fillStyle = engPct > 60 ? "#3db868" : engPct > 25 ? "#f59b2a" : "#e64535";
    ctx.fillRect(228, H - 118, Math.max(0, 192 * (engPct / 100)), 11);

    const cautionOn = fl.phase === "descent" || fl.engineIntegrity < 40;
    const blink = cautionOn && Math.sin(state.time * 14) > 0;
    ctx.fillStyle = blink ? "#e64535" : "#221212";
    drawRoundedRect(W - 435, H - 146, 220, 48, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = blink ? "#fff6e6" : "#a65952";
    ctx.font = "900 14px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(cautionOn ? "⚠ MAYDAY: ENGINE OUT" : "SYSTEMS: NOMINAL", W - 325, H - 117);

    // Control Yoke
    ctx.save();
    ctx.translate(W / 2, H - 52 + fl.steerY * 18);
    ctx.rotate(fl.roll * 2.4);
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-105, -24);
    ctx.quadraticCurveTo(-98, 22, 0, 18);
    ctx.quadraticCurveTo(98, 22, 105, -24);
    ctx.stroke();
    ctx.strokeStyle = "#26303a";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.fillStyle = "#f59b2a";
    ctx.beginPath();
    ctx.arc(0, 18, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    drawComicCallout(W / 2, 46, fl.statusBanner, fl.phase === "descent" ? "#e64535" : "#10161d", fl.phase === "descent" ? "#fff" : "#ffd074");

    if (fl.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(230, 248, 255, ${(fl.lightningFlash * 0.45).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    drawScreenParticles();

    if (fl.phase === "crash" && fl.crashTimer > 0.55) {
      const fade = Math.min(1, (fl.crashTimer - 0.55) / 1.25);
      ctx.fillStyle = `rgba(6, 9, 14, ${fade.toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
      if (fade > 0.35) {
        const a = Math.min(1, (fade - 0.35) * 2);
        ctx.fillStyle = `rgba(239, 228, 207, ${a.toFixed(2)})`;
        ctx.font = "900 32px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("CASTAWAY COVE — FIRST NIGHT", W / 2, H / 2 - 12);
        ctx.fillStyle = `rgba(245, 155, 42, ${a.toFixed(2)})`;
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
      burstScreenParticles(W * 0.7, H * 0.72, "#f59b2a", 12, 160);
      showToast("Ate Grilled Fish (+65% Stamina)!", "good");
      syncHUD();
      return;
    }
    sfx.playHint();
    showToast("No ready-to-eat food yet! Loot Crate DROP-04 or cook a fish at the campfire.", "warn");
  }

  function checkWinCondition() {
    const g = state.goals;
    if (!state.wonOnce && g.crateOpened && g.rodCrafted && g.fishCookedCount >= 2 && g.shelterBuilt) {
      state.wonOnce = true;
      state.mode = "won";
      if (document.pointerLockElement === canvas) document.exitPointerLock();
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
      if (diff <= 0.76 || dist < 38) {
        candidates.push({ obj, dist, diff, score: diff * 120 + dist - bonus, type, prompt });
      }
    }

    const crate = state.stations.crate;
    if (!crate.opened) consider(crate, 86, "crate", "Loot Supply Crate DROP-04", 26);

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
    if (fire.cooking) consider(fire, 88, "campfireBusy", "Fish is sizzling over the flames...", 10);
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
          state.tools.axe ? "Chop Palm Tree (+1 Wood)" : "Marked Palm Tree (Need Hatchet from Crate)"
        );
      }
    }

    for (const dw of state.driftwood) {
      if (!dw.harvested) {
        consider(
          dw,
          78,
          "driftwood",
          state.tools.axe ? "Chop Driftwood (+1 Wood)" : "Driftwood (Need Hatchet from Crate)",
          10
        );
      }
    }

    for (const lp of state.leafPlants) {
      if (!lp.harvested) consider(lp, 78, "leaf", "Harvest Palm Leaves (+1 Palm Leaf)", 8);
    }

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
            ? "Cast Line from Pier"
            : "Cast Fishing Line into the Surf"
          : "Ocean Shore — Craft Fishing Rod at Campsite to Fish",
      });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.score - b.score);
    return candidates[0];
  }

  // --- Primary Action (Initial Press of E or Left-Click) ---
  function handlePrimaryAction() {
    if (state.mode !== "playing") return;
    const p = state.player;
    const fi = state.fishing;

    // Fishing Phase Handling!
    if (fi.active) {
      if (fi.phase === "reeling") {
        // Reeling is controlled by HOLDING Click / E in update(); pressing does nothing destructive
        return;
      }
      if (fi.phase === "strike") {
        // HOOKED! Launch the active Reel-In Tug-of-War!
        fi.phase = "reeling";
        fi.isHeavy = Math.random() < 0.34;
        fi.progress = 26;
        fi.tension = fi.isHeavy ? 34 : 22;
        fi.fishState = fi.isHeavy ? "thrashing" : "calm";
        fi.fishStateTimer = fi.isHeavy ? 1.15 : 1.3 + Math.random() * 1.1;
        fi.reelTickTimer = 0;
        p.swingAnim = 0.85;
        state.screenShake = 0.24;
        triggerHitMarker();
        if (fi.isHeavy) {
          sfx.playFishThrash();
          showToast("⚠ HEAVY FIGHTER HOOKED! Hold Click/E when calm — LET GO when it thrashes!", "warn", 3600);
        } else {
          showToast("FISH HOOKED! Hold Click/E to reel in — release when it thrashes or the line snaps!", "good", 3400);
        }
        syncHUD();
        return;
      }
      // Pulled too early during waiting / false nibble!
      fi.active = false;
      fi.phase = "idle";
      p.swingAnim = 0.7;
      sfx.playSplash();
      showToast(
        fi.nibbleAnim > 0
          ? "False nibble! Wait for the bobber to PLUNGE on a real STRIKE!"
          : "Pulled too early and spooked the fish. Cast again!",
        "warn",
        2800
      );
      syncHUD();
      return;
    }

    const target = state.targeted;
    if (!target) {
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
        triggerHitMarker();
        sfx.playOpenCrate();
        burstScreenParticles(W / 2, H * 0.54, "#ffd074", 20, 220);
        showToast("Crate DROP-04 looted! Equipped Tactical Hatchet (+1 Rope, +1 Ration, +2 Wood).", "good", 4500);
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
          triggerHitMarker();
          sfx.playCraft();
          burstScreenParticles(W / 2, H * 0.52, "#3db868", 20, 220);
          showToast("Fishing Rod crafted! Cast 360° off ANY shoreline — watch for false nibbles and manage line tension!", "good", 4800);
          checkWinCondition();
        } else {
          sfx.playHint();
          showToast("Need 1 Wood + 1 Rope to craft the Fishing Rod. Loot Crate DROP-04 first!", "warn");
        }
        syncHUD();
        break;
      }

      case "tree": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("Need the Tactical Hatchet first! Loot Crate DROP-04 in the clearing.", "warn");
          return;
        }
        if (p.equipped !== "axe") p.equipped = "axe";
        p.swingAnim = 1.0;
        obj.harvested = true;
        obj.shake = 0.35;
        state.inv.wood += 1;
        state.screenShake = 0.2;
        triggerHitMarker();
        sfx.playChop();
        burstScreenParticles(W / 2, H * 0.5, "#b87c42", 18, 240);
        burstScreenParticles(W / 2, H * 0.42, "#347d47", 10, 190);
        showToast(`Chopped timber! Wood: ${state.inv.wood}`, "good", 2200);
        syncHUD();
        break;
      }

      case "driftwood": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("Need the Tactical Hatchet first! Loot Crate DROP-04 in the clearing.", "warn");
          return;
        }
        if (p.equipped !== "axe") p.equipped = "axe";
        p.swingAnim = 1.0;
        obj.harvested = true;
        state.inv.wood += 1;
        state.screenShake = 0.16;
        triggerHitMarker();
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
        triggerHitMarker();
        sfx.playLeaf();
        burstScreenParticles(W / 2, H * 0.54, "#3db868", 16, 190);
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
        fi.active = true;
        fi.phase = "waiting";
        // Inconsistent wait time: 1.7s to 7.2s (pier slightly faster: 1.4s to 5.6s)
        const minW = ct.onPier ? 1.4 : 1.7;
        const span = ct.onPier ? 4.2 : 5.5;
        fi.timer = minW + Math.random() * span;
        fi.nibbleTimer = 0.9 + Math.random() * 2.1;
        fi.nibbleAnim = 0;
        fi.bobberStartX = ct.bobberX;
        fi.bobberStartY = ct.bobberY;
        fi.bobberX = ct.bobberX;
        fi.bobberY = ct.bobberY;
        fi.progress = 0;
        fi.tension = 0;
        sfx.playSplash();
        showToast("Line cast! Bite timing is unpredictable — watch for a hard STRIKE, not tiny nibbles.", "normal", 2800);
        syncHUD();
        break;
      }

      case "cookFish": {
        if (state.inv.fish > 0 && !obj.cooking) {
          state.inv.fish -= 1;
          obj.cooking = true;
          obj.cookProgress = 0;
          triggerHitMarker();
          sfx.playCookStart();
          burstScreenParticles(W / 2, H * 0.54, "#f59b2a", 12, 160);
          showToast("Grilling fish over the campfire...", "normal", 2400);
          syncHUD();
        }
        break;
      }

      case "campfireIdle": {
        sfx.playHint();
        showToast("Campfire ready! Catch fish off any shoreline, then bring them here to grill.", "normal");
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
          triggerHitMarker();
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
    if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.6);
    if (state.splashFlash > 0) state.splashFlash = Math.max(0, state.splashFlash - dt * 1.8);
    if (state.hitMarkerTimer > 0) state.hitMarkerTimer = Math.max(0, state.hitMarkerTimer - dt);
    if (state.distantFlash > 0) state.distantFlash = Math.max(0, state.distantFlash - dt * 3.0);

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

    // Subtle periodic distant storm heat-lightning on the horizon for gritty tension!
    state.nextDistantFlash -= dt;
    if (state.nextDistantFlash <= 0) {
      state.distantFlash = 0.55;
      state.nextDistantFlash = 11 + Math.random() * 14;
    }

    const targetTwilight = state.wonOnce ? 1 : 0;
    state.twilightProgress += (targetTwilight - state.twilightProgress) * Math.min(1, dt * 1.3);

    for (const s of state.sharks) {
      s.angle += s.speed * dt;
      const nx = s.cx + Math.cos(s.angle) * s.rx;
      const ny = s.cy + Math.sin(s.angle) * s.ry;
      s.dir = Math.atan2(ny - s.y, nx - s.x);
      s.x = nx;
      s.y = ny;
    }

    if (Math.random() < dt * 5.5) {
      state.worldSmoke.push({
        x: PLANE_WRECK.x + (Math.random() - 0.5) * 14,
        y: PLANE_WRECK.y + (Math.random() - 0.5) * 10,
        z: 16,
        vz: 26 + Math.random() * 14,
        r: 7.5,
        color: "#1b2028",
        life: 1.45,
        maxLife: 1.45,
      });
    }
    if (Math.random() < dt * 7) {
      state.worldSmoke.push({
        x: state.stations.campfire.x + (Math.random() - 0.5) * 10,
        y: state.stations.campfire.y + (Math.random() - 0.5) * 10,
        z: 14,
        vz: 32 + Math.random() * 18,
        r: 3.4,
        color: Math.random() < 0.5 ? "#ffd074" : "#f59b2a",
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

    const turnSpeed = 2.35;
    if (keys["ArrowLeft"]) {
      p.angle -= turnSpeed * dt;
      p.turnSway = Math.max(-18, p.turnSway - 60 * dt);
    }
    if (keys["ArrowRight"]) {
      p.angle += turnSpeed * dt;
      p.turnSway = Math.min(18, p.turnSway + 60 * dt);
    }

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
        triggerHitMarker();
        sfx.playCookDone();
        const c = state.goals.fishCookedCount;
        if (c < 2) showToast(`Grilled fish ready! (${c}/2 cooked — catch & cook 1 more)`, "good", 3800);
        else if (c === 2) showToast("Both fish cooked! Dinner is locked in.", "good", 3800);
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
        triggerHitMarker();
        sfx.playCraft();
        showToast("Survival shelter built! Base is locked down for the night.", "good", 4200);
        checkWinCondition();
      }
    }

    // --- Upgraded Multi-Stage Tension Fishing Update ---
    const fi = state.fishing;
    if (fi.active) {
      if (fi.nibbleAnim > 0) fi.nibbleAnim = Math.max(0, fi.nibbleAnim - dt);

      if (fi.phase === "waiting") {
        fi.timer -= dt;
        fi.nibbleTimer -= dt;
        // Occasional tease nibbles while waiting so timing feels organic & unpredictable!
        if (fi.nibbleTimer <= 0 && fi.timer > 0.85) {
          fi.nibbleAnim = 0.5;
          fi.nibbleTimer = 1.4 + Math.random() * 2.4;
          sfx.playNibble();
        }
        if (fi.timer <= 0) {
          fi.phase = "strike";
          fi.timer = fi.strikeWindow;
          sfx.playBite();
          state.screenShake = 0.16;
        }
      } else if (fi.phase === "strike") {
        fi.timer -= dt;
        if (fi.timer <= 0) {
          fi.active = false;
          fi.phase = "idle";
          sfx.playSplash();
          showToast("Missed the strike! The fish bolted before you set the hook.", "warn", 2800);
        }
      } else if (fi.phase === "reeling") {
        const reeling = mouseLeftDown || !!keys["KeyE"];

        // Switch unpredictably between calm pulling & violent thrashing bursts!
        fi.fishStateTimer -= dt;
        if (fi.fishStateTimer <= 0) {
          if (fi.fishState === "calm") {
            fi.fishState = "thrashing";
            fi.fishStateTimer = (fi.isHeavy ? 1.1 : 0.85) + Math.random() * (fi.isHeavy ? 1.15 : 0.8);
            sfx.playFishThrash();
            state.screenShake = Math.max(state.screenShake, 0.14);
          } else {
            fi.fishState = "calm";
            fi.fishStateTimer = (fi.isHeavy ? 0.9 : 1.15) + Math.random() * 1.15;
          }
        }

        if (fi.fishState === "calm") {
          if (reeling) {
            fi.progress += (fi.isHeavy ? 21 : 27) * dt;
            fi.tension += (fi.isHeavy ? 22 : 16) * dt;
          } else {
            fi.progress -= 5.5 * dt;
            fi.tension -= 44 * dt;
          }
        } else {
          // THRASHING! Holding reel spikes line tension dangerously!
          if (Math.random() < dt * 10) {
            burstScreenParticles(W / 2 + (Math.random() - 0.5) * 90, H * 0.58, "#9ef0ff", 1, 130);
          }
          if (reeling) {
            fi.progress += 2.5 * dt;
            fi.tension += (fi.isHeavy ? 72 : 56) * dt;
            state.screenShake = Math.max(state.screenShake, 0.12);
          } else {
            fi.progress -= (fi.isHeavy ? 11.5 : 7.5) * dt;
            fi.tension -= 30 * dt;
          }
        }

        // Ratchet clicking audio while reeling
        if (reeling) {
          fi.reelTickTimer -= dt;
          if (fi.reelTickTimer <= 0) {
            fi.reelTickTimer = fi.tension > 72 ? 0.08 : 0.14;
            sfx.playReelTick(fi.tension / 100);
          }
        }

        fi.tension = Math.max(0, Math.min(100, fi.tension));
        fi.progress = Math.max(0, Math.min(100, fi.progress));

        // Visually drag the 3D bobber closer across the waves as progress rises!
        const t = fi.progress / 100;
        fi.bobberX = fi.bobberStartX + (p.x + Math.cos(p.angle) * 28 - fi.bobberStartX) * t * 0.72;
        fi.bobberY = fi.bobberStartY + (p.y + Math.sin(p.angle) * 28 - fi.bobberStartY) * t * 0.72;

        // Check outcomes: SNAP / ESCAPE / CAUGHT!
        if (fi.tension >= 100) {
          fi.active = false;
          fi.phase = "idle";
          state.screenShake = 0.35;
          sfx.playLineSnap();
          burstScreenParticles(W * 0.62, H * 0.56, "#ffd074", 16, 240);
          showToast(
            fi.isHeavy
              ? "SNAP! That heavy fighter broke your line! Release Click/E when it thrashes!"
              : "SNAP! Too much line tension — ease off when the fish thrashes!",
            "warn",
            3600
          );
        } else if (fi.progress <= 0) {
          fi.active = false;
          fi.phase = "idle";
          sfx.playSplash();
          showToast("The fish spit the hook and escaped! Reel harder when it calms down.", "warn", 3200);
        } else if (fi.progress >= 100) {
          fi.active = false;
          fi.phase = "idle";
          state.inv.fish += 1;
          triggerHitMarker();
          sfx.playCatch();
          burstScreenParticles(W / 2, H * 0.56, "#9ef0ff", 22, 250);
          showToast(
            fi.isHeavy
              ? "MONSTER CATCH! You wrestled a heavy reef fish ashore! Cook it at the campfire!"
              : "FISH LANDED! Take it back to the Campfire to grill.",
            "good",
            3800
          );
        }
      }
    }

    // First-Person Movement
    let fwd = 0;
    let strafe = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) fwd += 1;
    if (keys["KeyS"] || keys["ArrowDown"]) fwd -= 1;
    if (keys["KeyD"]) strafe += 1;
    if (keys["KeyA"]) strafe -= 1;

    // During waiting/strike, walking cancels fishing. During active reeling battle, stay locked in!
    if ((fwd !== 0 || strafe !== 0) && fi.active && fi.phase !== "reeling") {
      fi.active = false;
      fi.phase = "idle";
    }

    let vx = 0;
    let vy = 0;

    if (p.knockTimer > 0) {
      p.knockTimer = Math.max(0, p.knockTimer - dt);
      vx = p.knockVX;
      vy = p.knockVY;
      p.moving = false;
    } else if (fi.active && fi.phase === "reeling") {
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

    // Shark bump check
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
          state.screenShake = 0.42;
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

  // --- Shared Drawing Helpers ---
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

  function drawComicCallout(x, y, text, bgColor = "#10161d", textColor = "#efe4cf") {
    ctx.save();
    ctx.font = "900 12px 'Trebuchet MS', sans-serif";
    const tw = ctx.measureText(text).width;
    const bw = tw + 18;
    const bh = 23;
    const bx = x - bw / 2;
    const by = y - bh / 2;

    ctx.fillStyle = "#05070a";
    drawRoundedRect(bx + 2.5, by + 2.5, bw, bh, 4);
    ctx.fill();

    ctx.fillStyle = bgColor;
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 2.4;
    drawRoundedRect(bx, by, bw, bh, 4);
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
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- Layer 1: Edgy 360° Graphic-Novel Dusk Sky & Volcano Backdrop ---
  function drawFPSky(horizonY) {
    const p = state.player;
    const tw = state.twilightProgress;

    const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
    sky.addColorStop(0, tw > 0.5 ? "#060a14" : "#0e1524");
    sky.addColorStop(0.56, tw > 0.5 ? "#10192b" : "#252638");
    sky.addColorStop(1, tw > 0.5 ? "#1f2236" : "#7d3f29");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 8);

    // Subtle distant heat-lightning illumination in the clouds
    if (state.distantFlash > 0.01) {
      ctx.fillStyle = `rgba(175, 215, 255, ${(state.distantFlash * 0.2).toFixed(2)})`;
      ctx.fillRect(0, 0, W, horizonY);
    }

    // Burnt-amber Western Sunset Glow
    const westDiff = Math.atan2(Math.sin(Math.PI - p.angle), Math.cos(Math.PI - p.angle));
    const sunX = W / 2 + (westDiff / (FOV * 0.5)) * (W / 2);
    if (sunX > -350 && sunX < W + 350) {
      const sunGrad = ctx.createRadialGradient(sunX, horizonY - 10, 10, sunX, horizonY - 10, 265);
      sunGrad.addColorStop(0, `rgba(255, 165, 68, ${(0.55 * (1 - tw * 0.65)).toFixed(2)})`);
      sunGrad.addColorStop(0.45, `rgba(210, 86, 42, ${(0.25 * (1 - tw * 0.65)).toFixed(2)})`);
      sunGrad.addColorStop(1, "rgba(210, 86, 42, 0)");
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, W, horizonY + 6);
    }

    // Crisp Stars + Moon
    const starAlpha = 0.25 + tw * 0.72;
    ctx.fillStyle = `rgba(239, 228, 207, ${starAlpha.toFixed(2)})`;
    for (let i = 0; i < 38; i++) {
      const worldAng = (i * 1.73) % (Math.PI * 2);
      const diff = Math.atan2(Math.sin(worldAng - p.angle), Math.cos(worldAng - p.angle));
      if (Math.abs(diff) < FOV * 0.62) {
        const sx = W / 2 + (diff / (FOV * 0.5)) * (W / 2);
        const sy = 20 + ((i * 53) % (horizonY - 68));
        ctx.beginPath();
        ctx.arc(sx, sy, i % 4 === 0 ? 1.9 : 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const moonDiff = Math.atan2(Math.sin(-0.4 - p.angle), Math.cos(-0.4 - p.angle));
    if (Math.abs(moonDiff) < FOV * 0.65) {
      const mx = W / 2 + (moonDiff / (FOV * 0.5)) * (W / 2);
      const my = 70;
      ctx.save();
      ctx.fillStyle = "#efe4cf";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tw > 0.5 ? "#080d1a" : "#121a2b";
      ctx.beginPath();
      ctx.arc(mx + 8, my - 4, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Brooding Hand-Inked Storm Clouds
    for (let i = 0; i < 8; i++) {
      const cAng = (i * Math.PI * 2) / 8 + state.time * 0.009;
      const diff = Math.atan2(Math.sin(cAng - p.angle), Math.cos(cAng - p.angle));
      if (Math.abs(diff) < FOV * 0.72) {
        const cx = W / 2 + (diff / (FOV * 0.5)) * (W / 2);
        const cy = 80 + (i % 3) * 44;
        ctx.save();
        ctx.fillStyle = tw > 0.5 ? "#121a2b" : "#1e2838";
        ctx.strokeStyle = "#070a0f";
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

    // Jagged Volcanic Ridge on the NW horizon
    const vdx = 355 - p.x;
    const vdy = 128 - p.y;
    const vAng = Math.atan2(vdy, vdx);
    const vDist = Math.max(120, Math.hypot(vdx, vdy));
    const vDiff = Math.atan2(Math.sin(vAng - p.angle), Math.cos(vAng - p.angle));
    if (Math.abs(vDiff) < FOV * 0.85) {
      const vx = W / 2 + (vDiff / (FOV * 0.5)) * (W / 2);
      const peakH = Math.min(188, (34000 / vDist) * 0.86);
      const halfW = peakH * 1.95;

      ctx.save();
      ctx.fillStyle = "#1d191e";
      ctx.strokeStyle = "#06080b";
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

      // Cross-hatched shadow face & amber dusk rim
      ctx.strokeStyle = "#d9752e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vx - halfW * 0.85, horizonY - peakH * 0.12);
      ctx.lineTo(vx - halfW * 0.45, horizonY - peakH * 0.72);
      ctx.lineTo(vx - halfW * 0.12, horizonY - peakH);
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- Layer 2: High-Fidelity 560x176 Ground Plane with Procedural Dirt/Sand/Wave Micro-Detail! ---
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
    const waveScrollX = (state.time * 16) | 0;
    const waveScrollY = (state.time * 9) | 0;

    const fogR = tw > 0.5 ? 16 : 28;
    const fogG = tw > 0.5 ? 21 : 36;
    const fogB = tw > 0.5 ? 36 : 48;

    const hasTex = !!mapTexData;

    for (let gy = 0; gy < GR_H; gy++) {
      const sy = horizonY + ((gy + 0.5) / GR_H) * groundScreenH;
      const dy = Math.max(1.5, sy - horizonY);
      const rowDist = (EYE_H * FOCAL) / dy;

      const stepX = (rowDist * (rayDirX1 - rayDirX0)) / GR_W;
      const stepY = (rowDist * (rayDirY1 - rayDirY0)) / GR_W;
      let wx = p.x + rowDist * rayDirX0;
      let wy = p.y + rowDist * rayDirY0;

      const fog = Math.min(0.86, Math.max(0, (rowDist - 230) / 740));
      const invFog = 1 - fog;
      // Stronger micro-texture detail up close, fading gracefully at distance so there's zero shimmer!
      const detailStrength = Math.max(0, Math.min(1, 1.15 - rowDist / 260));
      const rowOff = gy * GR_W;

      for (let gx = 0; gx < GR_W; gx++) {
        let r, g, b;
        const ix = wx | 0;
        const iy = wy | 0;

        if (wx >= PIER.x && wx <= PIER.x + PIER.w && wy >= PIER.y && wy <= PIER.y + PIER.h) {
          // Crisp weathered plank pier with dark gaps & wood grain
          const plankEdge = (ix % 14) < 2;
          const grain = landDetail[(((iy * 4) & 255) << 8) | ((ix * 2) & 255)] * 0.45;
          r = (plankEdge ? 26 : 114) + grain;
          g = (plankEdge ? 18 : 78) + grain * 0.8;
          b = (plankEdge ? 12 : 48) + grain * 0.6;
        } else if (hasTex && ix >= 4 && ix < TEX_W - 4 && iy >= 4 && iy < TEX_H - 4) {
          const idx = (iy * TEX_W + ix) << 2;
          r = mapTexData[idx];
          g = mapTexData[idx + 1];
          b = mapTexData[idx + 2];

          const isWater = b > r + 14 && g > r + 8;
          if (isWater) {
            const wd = waterDetail[(((iy * 3 + waveScrollY) & 255) << 8) | ((ix * 3 + waveScrollX) & 255)];
            const delta = wd * detailStrength;
            r += delta * 0.7;
            g += delta * 0.95;
            b += delta;
          } else {
            // High-fidelity sand ripples, packed dirt grit, gravel & grass micro-texture!
            const dHi = landDetail[(((iy * 5) & 255) << 8) | ((ix * 5) & 255)];
            const dMed = landDetail[(((iy * 2) & 255) << 8) | ((ix * 2) & 255)];
            const delta = (dHi * 0.65 + dMed * 0.45) * detailStrength;
            // Slightly deeper, grittier earth contrast
            r = r * 0.92 + delta;
            g = g * 0.91 + delta * 0.92;
            b = b * 0.89 + delta * 0.78;
          }
        } else {
          // Infinite stormy dark teal ocean with crisp animated wave facets
          const wd = waterDetail[(((iy * 3 + waveScrollY) & 255) << 8) | ((ix * 3 + waveScrollX) & 255)];
          const delta = wd * Math.max(0.25, detailStrength);
          r = 18 + delta * 0.65;
          g = 48 + delta * 0.9;
          b = 62 + delta;
        }

        // Dynamic flickering Campfire warm light pool on the textured dirt
        const fdx = wx - fire.x;
        const fdy = wy - fire.y;
        const fDistSq = fdx * fdx + fdy * fdy;
        if (fDistSq < 15600) {
          const flt = (1 - fDistSq / 15600) * fireFlicker;
          r += 120 * flt;
          g += 58 * flt;
          b += 10 * flt;
        }

        // Dynamic Crimson Distress Flare pool on the sand
        const rdx = wx - DISTRESS_FLARE.x;
        const rdy = wy - DISTRESS_FLARE.y;
        const rDistSq = rdx * rdx + rdy * rdy;
        if (rDistSq < 5400) {
          const rlt = (1 - rDistSq / 5400) * flareFlicker;
          r += 135 * rlt;
          g += 16 * rlt;
          b += 16 * rlt;
        }

        if (tw > 0.01) {
          const dark = 1 - tw * 0.44;
          r *= dark;
          g *= dark;
          b *= dark;
        }

        r = r * invFog + fogR * fog;
        g = g * invFog + fogG * fog;
        b = b * invFog + fogB * fog;

        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;

        groundBuf32[rowOff + gx] = (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);

        wx += stepX;
        wy += stepY;
      }
    }

    gctx.putImageData(groundImgData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(groundCanvas, 0, horizonY, W, groundScreenH);
    ctx.restore();

    ctx.strokeStyle = "rgba(6, 8, 12, 0.58)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(W, horizonY);
    ctx.stroke();
  }

  // --- Layer 3: Edgier Hand-Inked 2.5D Billboards ---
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

  function drawBillboardGroundProp(sx, gy, scale, kind) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    if (kind === "rock") {
      ctx.fillStyle = "#3f464e";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = Math.max(1.4, 0.45 * s);
      ctx.beginPath();
      ctx.moveTo(-10 * s, 0);
      ctx.lineTo(-7 * s, -8 * s);
      ctx.lineTo(2 * s, -10 * s);
      ctx.lineTo(10 * s, -4 * s);
      ctx.lineTo(11 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = "#1f4f2c";
      ctx.lineWidth = Math.max(1.4, 0.45 * s);
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 2 * s, 0);
        ctx.quadraticCurveTo(i * 3.5 * s, -6 * s, i * 5 * s, -10 * s);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBillboardPalm(sx, gy, scale, marked, harvested, shake) {
    ctx.save();
    ctx.translate(sx + (shake > 0 ? Math.sin(shake * 55) * 6 : 0), gy);
    const s = scale;

    if (harvested) {
      ctx.fillStyle = "#5c3b20";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = Math.max(1.5, 0.55 * s);
      drawRoundedRect(-7 * s, -12 * s, 14 * s, 12 * s, 2 * s);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#cca068";
      ctx.beginPath();
      ctx.ellipse(0, -12 * s, 7 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.fillStyle = "rgba(6, 8, 12, 0.4)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 17 * s, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    const trunkH = 76 * s;
    const curve = 9 * s;
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(3, 11.5 * s);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-curve, -trunkH * 0.5, curve * 0.4, -trunkH);
    ctx.stroke();

    ctx.strokeStyle = "#6e4727";
    ctx.lineWidth = Math.max(2, 7.5 * s);
    ctx.stroke();

    if (marked) {
      ctx.strokeStyle = state.tools.axe ? "#f59b2a" : "#9c6630";
      ctx.lineWidth = Math.max(2, 5.5 * s);
      ctx.beginPath();
      ctx.moveTo(-6 * s, -22 * s);
      ctx.lineTo(4 * s, -22 * s);
      ctx.stroke();
    }

    const sway = Math.sin(state.time * 2.2 + sx * 0.01) * 0.08;
    ctx.translate(curve * 0.4, -trunkH);
    const frondAngles = [-2.75, -2.15, -1.35, -0.55, 0.18, 0.85, 2.3];
    for (let i = 0; i < frondAngles.length; i++) {
      const a = frondAngles[i] + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#1b5930" : "#2b7341";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = Math.max(1.4, 0.5 * s);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(18 * s, -13 * s, 36 * s, 9 * s);
      ctx.quadraticCurveTo(16 * s, 1 * s, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBillboardCrate(sx, gy, scale, opened) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    const w = 28 * s;
    const h = 21 * s;

    ctx.fillStyle = "rgba(6, 8, 12, 0.42)";
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.62, 4 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gritty military OD-green bolted supply drop crate (DROP-04)
    ctx.fillStyle = opened ? "#2f382d" : "#445240";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(2, 0.65 * s);
    drawRoundedRect(-w / 2, -h, w, h, 2 * s);
    ctx.fill();
    ctx.stroke();

    // Dark steel reinforcement ribs
    ctx.fillStyle = "#242c24";
    ctx.fillRect(-w / 2 + 2, -h + 2, 4 * s, h - 4);
    ctx.fillRect(w / 2 - 4 * s - 2, -h + 2, 4 * s, h - 4);

    // Amber hazard stripe & lock LED
    ctx.fillStyle = opened ? "#4a4338" : "#f59b2a";
    ctx.fillRect(-w * 0.25, -h * 0.58, w * 0.5, 3 * s);

    if (!opened) {
      const pulse = Math.sin(state.time * 6) > 0;
      ctx.fillStyle = pulse ? "#ffd074" : "#f59b2a";
      ctx.beginPath();
      ctx.arc(0, -h * 0.78, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBillboardStump(sx, gy, scale) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    ctx.fillStyle = "#5c3b20";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(2, 0.6 * s);
    drawRoundedRect(-11 * s, -15 * s, 22 * s, 15 * s, 2 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ba8f5c";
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

    const glowR = 40 * s;
    const g = ctx.createRadialGradient(0, -12 * s, 2, 0, -12 * s, glowR);
    g.addColorStop(0, "rgba(255, 165, 55, 0.58)");
    g.addColorStop(1, "rgba(255, 110, 25, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -12 * s, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5a544f";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(1.5, 0.5 * s);
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(i * 4.2 * s, -2 * s, 3.5 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const flick = Math.sin(state.time * 14) * 3.5 * s;
    ctx.fillStyle = "#e34a1c";
    ctx.beginPath();
    ctx.moveTo(-11 * s, -3 * s);
    ctx.quadraticCurveTo(-9 * s, -21 * s, flick * 0.4, -28 * s - flick);
    ctx.quadraticCurveTo(9 * s, -21 * s, 11 * s, -3 * s);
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

    if (fire.cooking) {
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = Math.max(2, 0.65 * s);
      ctx.beginPath();
      ctx.moveTo(-16 * s, -18 * s);
      ctx.lineTo(16 * s, -18 * s);
      ctx.stroke();

      ctx.fillStyle = fire.cookProgress > 0.65 ? "#e68a35" : "#4ea8ba";
      ctx.beginPath();
      ctx.ellipse(0, -18 * s, 8 * s, 4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bw = Math.max(54, 34 * s);
      const bh = 10;
      ctx.fillStyle = "#0d1218";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 2;
      drawRoundedRect(-bw / 2, -40 * s - 12, bw, bh, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#3db868";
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
      const pulse = 0.72 + 0.25 * Math.sin(state.time * 4);
      ctx.strokeStyle = `rgba(110, 232, 255, ${(0.9 * pulse).toFixed(2)})`;
      ctx.fillStyle = `rgba(85, 205, 238, ${(0.15 * pulse).toFixed(2)})`;
      ctx.lineWidth = Math.max(2, 0.6 * s);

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

      ctx.fillStyle = "#663f1e";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = Math.max(1.5, 0.5 * s);
      ctx.fillRect(-27 * s, -12 * s, 3 * s, 12 * s);
      ctx.strokeRect(-27 * s, -12 * s, 3 * s, 12 * s);
      ctx.fillRect(24 * s, -12 * s, 3 * s, 12 * s);
      ctx.strokeRect(24 * s, -12 * s, 3 * s, 12 * s);

      if (shelter.building) {
        const bw = Math.max(60, 36 * s);
        ctx.fillStyle = "#0d1218";
        drawRoundedRect(-bw / 2, -24 * s, bw, 10, 3);
        ctx.fill();
        ctx.fillStyle = "#f59b2a";
        drawRoundedRect(-bw / 2 + 2, -22 * s, (bw - 4) * Math.min(1, shelter.buildProgress), 6, 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.fillStyle = "rgba(6, 8, 12, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 36 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark interior
    ctx.fillStyle = "#121619";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(2, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(-28 * s, 0);
    ctx.lineTo(0, -44 * s);
    ctx.lineTo(28 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rugged OD tarp + jungle palm-thatch pitched roof
    ctx.fillStyle = "#264d32";
    ctx.beginPath();
    ctx.moveTo(-35 * s, 2 * s);
    ctx.lineTo(0, -49 * s);
    ctx.lineTo(35 * s, 2 * s);
    ctx.lineTo(22 * s, 2 * s);
    ctx.lineTo(0, -34 * s);
    ctx.lineTo(-22 * s, 2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hanging storm lantern
    const lg = ctx.createRadialGradient(0, -18 * s, 2, 0, -18 * s, 28 * s);
    lg.addColorStop(0, "rgba(255, 200, 85, 0.85)");
    lg.addColorStop(1, "rgba(255, 150, 35, 0)");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(0, -18 * s, 28 * s, 0, Math.PI * 2);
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

    ctx.fillStyle = "rgba(6, 8, 12, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 50 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5c6d7a";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(2, 0.7 * s);
    ctx.beginPath();
    ctx.moveTo(-38 * s, -8 * s);
    ctx.lineTo(-48 * s, -35 * s);
    ctx.lineTo(-32 * s, -35 * s);
    ctx.lineTo(-22 * s, -12 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#8294a1";
    ctx.beginPath();
    ctx.moveTo(-40 * s, -6 * s);
    ctx.lineTo(28 * s, -18 * s);
    ctx.quadraticCurveTo(46 * s, -12 * s, 44 * s, 0);
    ctx.lineTo(-36 * s, 2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#cc4130";
    ctx.fillRect(-34 * s, -8 * s, 64 * s, 4 * s);

    // Charred scorch streak along engine
    ctx.fillStyle = "rgba(12, 14, 18, 0.65)";
    ctx.beginPath();
    ctx.ellipse(6 * s, -11 * s, 14 * s, 4 * s, -0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#2d5261";
    drawRoundedRect(12 * s, -16 * s, 16 * s, 9 * s, 2 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#687a87";
    ctx.beginPath();
    ctx.moveTo(-8 * s, -14 * s);
    ctx.lineTo(8 * s, -38 * s);
    ctx.lineTo(20 * s, -34 * s);
    ctx.lineTo(8 * s, -12 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (Math.sin(state.time * 5.2) > 0) {
      ctx.fillStyle = "#ff453a";
      ctx.beginPath();
      ctx.arc(-40 * s, -35 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBillboardFlare(sx, gy, scale) {
    ctx.save();
    ctx.translate(sx, gy);
    const s = scale;
    const pulse = 0.85 + Math.sin(state.time * 13) * 0.15;
    const g = ctx.createRadialGradient(0, -4 * s, 1, 0, -4 * s, 30 * s * pulse);
    g.addColorStop(0, "rgba(255, 65, 55, 0.88)");
    g.addColorStop(1, "rgba(255, 45, 35, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -4 * s, 30 * s * pulse, 0, Math.PI * 2);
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
    ctx.fillStyle = "#7a5738";
    ctx.strokeStyle = "#06080b";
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
      ctx.fillStyle = i % 2 === 0 ? "#1f6636" : "#2f8248";
      ctx.strokeStyle = "#06080b";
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

    // Aggressive foaming wake
    ctx.strokeStyle = "rgba(235, 248, 252, 0.85)";
    ctx.lineWidth = Math.max(2, 0.75 * s);
    ctx.beginPath();
    ctx.moveTo(-25 * s, 1 * s);
    ctx.quadraticCurveTo(0, -3.5 * s, 25 * s, 1 * s);
    ctx.stroke();

    // Tall sharp predator dorsal fin + trailing tail fin tip!
    ctx.fillStyle = "#111921";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = Math.max(2, 0.65 * s);
    ctx.beginPath();
    ctx.moveTo(-12 * s, 0);
    ctx.quadraticCurveTo(-2 * s, -25 * s, 11 * s, -2 * s);
    ctx.quadraticCurveTo(2 * s, -9 * s, 13 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Secondary tail fin tip cutting surface behind it
    ctx.beginPath();
    ctx.moveTo(16 * s, 0);
    ctx.lineTo(24 * s, -12 * s);
    ctx.lineTo(27 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(180, 228, 242, 0.65)";
    ctx.lineWidth = Math.max(1.2, 0.35 * s);
    ctx.beginPath();
    ctx.moveTo(-10 * s, -1 * s);
    ctx.quadraticCurveTo(-2 * s, -21 * s, 6 * s, -8 * s);
    ctx.stroke();
    ctx.restore();
  }

  function drawBillboardBobber(sx, gy, scale) {
    const fi = state.fishing;
    const isStrike = fi.phase === "strike";
    const isReeling = fi.phase === "reeling";
    const isThrashing = isReeling && fi.fishState === "thrashing";
    const isNibbling = fi.phase === "waiting" && fi.nibbleAnim > 0;

    let dip = Math.sin(state.time * 4) * 2.5;
    let jx = 0;
    if (isNibbling) {
      dip = Math.sin(state.time * 24) * 4;
    } else if (isStrike || isThrashing) {
      dip = 7 + Math.sin(state.time * 30) * 5;
      jx = Math.sin(state.time * 34) * 6;
    } else if (isReeling) {
      dip = 4 + Math.sin(state.time * 16) * 2.5;
    }

    const bx = sx + jx;
    const by = gy + dip;
    const r = Math.max(5.5, 4.8 * scale);

    ctx.save();
    ctx.strokeStyle = isStrike || isThrashing ? "rgba(255, 255, 255, 0.95)" : "rgba(210, 242, 252, 0.65)";
    ctx.lineWidth = isStrike || isThrashing ? 3 : 2;
    ctx.beginPath();
    ctx.ellipse(bx, gy + 3, r * (isThrashing ? 3.5 : 2.3), r * 0.75, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Red & cream bobber
    ctx.fillStyle = "#e64535";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(bx, by, r, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#efe4cf";
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    if (isStrike) {
      drawComicCallout(bx, by - 38, "⚡ STRIKE! [CLICK / E]", "#f59b2a", "#140a02");
    } else if (isNibbling) {
      drawComicCallout(bx, by - 32, "nibble...", "rgba(18, 25, 34, 0.85)", "#b5cbd9");
    }
    ctx.restore();
    return { bx, by };
  }

  // --- Layer 4: Edgier First-Person Held Viewmodels (Tactical Tomahawk / Bending Rod / Torch) ---
  function drawFPViewmodel(bobX, bobY, bobberScreen) {
    const p = state.player;
    const eq = p.equipped;
    const swayX = p.turnSway + bobX * 1.4;
    const swayY = Math.abs(bobY) * 1.5 + p.swapAnim * 130;

    ctx.save();

    if (eq === "rod" && state.tools.rod) {
      const fi = state.fishing;
      const tensionBend = fi.active && fi.phase === "reeling" ? (fi.tension / 100) * 65 : 0;
      const shake =
        fi.active && (fi.phase === "strike" || (fi.phase === "reeling" && fi.fishState === "thrashing"))
          ? Math.sin(state.time * 36) * 11
          : 0;

      const tipX = W * 0.65 + swayX + shake;
      const tipY = H * 0.54 + swayY + tensionBend - p.swingAnim * 55;
      const baseX = W * 0.88 + swayX;
      const baseY = H + 35 + swayY;

      if (fi.active && bobberScreen) {
        // Line glows hot red-orange when tension nears snapping point!
        ctx.strokeStyle =
          fi.phase === "reeling" && fi.tension > 75
            ? "#ff5947"
            : fi.phase === "reeling" && fi.tension > 50
            ? "#ffd074"
            : "rgba(235, 248, 255, 0.88)";
        ctx.lineWidth = fi.phase === "reeling" && fi.tension > 75 ? 2.8 : 2;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        const sag = fi.phase === "reeling" ? Math.max(2, 24 - (fi.tension / 100) * 24) : 28;
        ctx.quadraticCurveTo((tipX + bobberScreen.bx) / 2, Math.max(tipY, bobberScreen.by) + sag, bobberScreen.bx, bobberScreen.by);
        ctx.stroke();
      }

      // Carbon/wood tactical fishing rod pole bending dynamically with tension!
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 17;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.quadraticCurveTo(W * 0.78 + swayX, H * 0.72 + swayY - tensionBend * 0.25, tipX, tipY);
      ctx.stroke();

      ctx.strokeStyle = "#9c6d3b";
      ctx.lineWidth = 9;
      ctx.stroke();

      // Gloved hand gripping rod
      ctx.fillStyle = "#262a2e";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 4;
      drawRoundedRect(baseX - 58, baseY - 120, 62, 56, 15);
      ctx.fill();
      ctx.stroke();
    } else if (eq === "axe" && state.tools.axe) {
      // Edgy Matte-Black Tactical Survival Tomahawk / Hatchet!
      const swing = Math.sin(p.swingAnim * Math.PI);
      const ax = W * 0.81 + swayX - swing * 250;
      const ay = H * 0.86 + swayY - swing * 72;
      const rot = -0.3 - swing * 1.18;

      if (swing > 0.22) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 210, 120, ${(swing * 0.8).toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(W * 0.56, H * 0.58, 178, -1.15, -0.15);
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(W * 0.56, H * 0.58, 150, -1.05, -0.2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(rot);

      // Matte composite tactical haft
      ctx.fillStyle = "#283038";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 5;
      drawRoundedRect(-13, -222, 26, 286, 6);
      ctx.fill();
      ctx.stroke();

      // OD-green paracord tactical grip wrap
      ctx.fillStyle = "#3c4d39";
      drawRoundedRect(-15, -52, 30, 88, 5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#1b2419";
      ctx.lineWidth = 2.5;
      for (let gy = -42; gy <= 24; gy += 11) {
        ctx.beginPath();
        ctx.moveTo(-14, gy);
        ctx.lineTo(14, gy + 5);
        ctx.stroke();
      }

      // Black-oxide tactical tomahawk head with rear breaching spike!
      ctx.fillStyle = "#323b45";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-16, -216);
      ctx.lineTo(16, -216);
      // Rear tactical breaching spike
      ctx.lineTo(52, -198);
      ctx.lineTo(16, -172);
      ctx.lineTo(-16, -165);
      // Swept chopping blade
      ctx.quadraticCurveTo(-56, -152, -78, -132);
      ctx.quadraticCurveTo(-90, -192, -74, -242);
      ctx.quadraticCurveTo(-48, -222, -16, -216);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gleaming razor-honed steel bevel edge
      ctx.strokeStyle = "#e6f2fa";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-73, -237);
      ctx.quadraticCurveTo(-86, -190, -75, -138);
      ctx.stroke();

      // Tactical finger-cutout detail on blade
      ctx.fillStyle = "#12171d";
      ctx.beginPath();
      ctx.arc(-38, -192, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Gloved survivor hand
      ctx.fillStyle = "#262a2e";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 4.5;
      drawRoundedRect(-26, -34, 54, 54, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      // Tactical Gunmetal Flashlight
      const tx = W * 0.82 + swayX;
      const ty = H * 0.9 + swayY;

      const beam = ctx.createRadialGradient(W / 2, H * 0.48, 25, W / 2, H * 0.48, 320);
      beam.addColorStop(0, `rgba(255, 234, 185, ${(0.08 + state.twilightProgress * 0.18).toFixed(2)})`);
      beam.addColorStop(1, "rgba(255, 234, 185, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.48, 320, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(-0.42);
      ctx.fillStyle = "#2c3640";
      ctx.strokeStyle = "#06080b";
      ctx.lineWidth = 5;
      drawRoundedRect(-22, -135, 44, 165, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f59b2a";
      drawRoundedRect(-27, -155, 54, 28, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#262a2e";
      drawRoundedRect(-30, -45, 60, 56, 14);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // --- Dedicated Skill-Based Fishing Tension Battle HUD ---
  function drawFishingBattleHUD() {
    const fi = state.fishing;
    if (!fi.active || fi.phase !== "reeling") return;

    const thrashing = fi.fishState === "thrashing";
    const danger = fi.tension >= 75;
    const panelW = 360;
    const panelH = 114;
    const px = W / 2 - panelW / 2;
    const py = H - 148;

    ctx.save();
    // Comic drop shadow
    ctx.fillStyle = "#05070a";
    drawRoundedRect(px + 5, py + 5, panelW, panelH, 8);
    ctx.fill();

    // Panel body
    ctx.fillStyle = thrashing ? "rgba(44, 14, 14, 0.95)" : "rgba(16, 22, 29, 0.95)";
    ctx.strokeStyle = thrashing ? "#e64535" : "#f59b2a";
    ctx.lineWidth = 3;
    drawRoundedRect(px, py, panelW, panelH, 8);
    ctx.fill();
    ctx.stroke();

    // Status Header
    ctx.font = "900 13.5px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "center";
    if (thrashing) {
      ctx.fillStyle = Math.sin(state.time * 18) > 0 ? "#ff7d70" : "#ffffff";
      ctx.fillText("⚡ FISH THRASHING — RELEASE CLICK / E!", W / 2, py + 23);
    } else {
      ctx.fillStyle = "#8df0b1";
      ctx.fillText(
        fi.isHeavy ? "⚠ HEAVY FIGHTER — HOLD CLICK / E TO REEL!" : "CALM — HOLD CLICK / E TO REEL IN!",
        W / 2,
        py + 23
      );
    }

    // 1. Catch Progress Bar
    const bx = px + 18;
    const bw = panelW - 36;
    ctx.font = "900 11px 'Trebuchet MS', sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#c8d6e0";
    ctx.fillText(`REEL PROGRESS: ${Math.round(fi.progress)}%`, bx, py + 45);

    ctx.fillStyle = "#090d12";
    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 2;
    drawRoundedRect(bx, py + 50, bw, 15, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#3db868";
    drawRoundedRect(bx + 2, py + 52, Math.max(0, (bw - 4) * (fi.progress / 100)), 11, 2);
    ctx.fill();

    // 2. Line Tension Bar (with Red Snap Danger Zone > 75%!)
    ctx.fillStyle = danger ? "#ff7d70" : "#c8d6e0";
    ctx.fillText(`LINE TENSION: ${Math.round(fi.tension)}% ${danger ? "(SNAP DANGER!)" : ""}`, bx, py + 82);

    ctx.fillStyle = "#090d12";
    drawRoundedRect(bx, py + 87, bw, 15, 4);
    ctx.fill();
    ctx.stroke();

    // Red snap danger zone guide on right 25% of track
    ctx.fillStyle = "rgba(230, 69, 53, 0.28)";
    ctx.fillRect(bx + bw * 0.75, py + 89, bw * 0.25 - 2, 11);

    ctx.fillStyle = danger ? "#e64535" : fi.tension > 48 ? "#f59b2a" : "#49b6c7";
    drawRoundedRect(bx + 2, py + 89, Math.max(0, (bw - 4) * (fi.tension / 100)), 11, 2);
    ctx.fill();

    ctx.restore();
  }

  // --- Layer 5: CoD-Style Tactical Radar Minimap & Crosshair with Hit-Marker ---
  function drawTacticalMinimap() {
    const mw = 178;
    const mh = 100;
    const mx = 16;
    const my = 14;

    ctx.save();
    ctx.fillStyle = "#05070a";
    drawRoundedRect(mx + 4, my + 4, mw, mh, 6);
    ctx.fill();

    ctx.save();
    drawRoundedRect(mx, my, mw, mh, 6);
    ctx.clip();

    if (assets.islandReady) {
      ctx.drawImage(assets.island, mx, my, mw, mh);
    } else {
      ctx.fillStyle = "#163544";
      ctx.fillRect(mx, my, mw, mh);
    }
    ctx.fillStyle = "rgba(8, 13, 20, 0.28)";
    ctx.fillRect(mx, my, mw, mh);

    const sx = mw / W;
    const sy = mh / H;

    ctx.fillStyle = "#ff453a";
    for (const s of state.sharks) {
      ctx.beginPath();
      ctx.arc(mx + s.x * sx, my + s.y * sy, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    const wp = getActiveWaypoint();
    if (wp) {
      const wx = mx + wp.x * sx;
      const wy = my + wp.y * sy;
      const pr = 4 + Math.sin(state.time * 6) * 1.8;
      ctx.fillStyle = "#f59b2a";
      ctx.strokeStyle = "#06080b";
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

    const px = mx + state.player.x * sx;
    const py = my + state.player.y * sy;
    ctx.fillStyle = "rgba(255, 210, 120, 0.34)";
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 26, state.player.angle - FOV / 2, state.player.angle + FOV / 2);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.player.angle);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#06080b";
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
    ctx.restore();

    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 3.5;
    drawRoundedRect(mx, my, mw, mh, 6);
    ctx.stroke();

    ctx.strokeStyle = "#f59b2a";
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
    const locked = !!state.targeted || state.fishing.phase === "strike";

    ctx.save();
    const col = locked ? "#f59b2a" : "rgba(239, 228, 207, 0.85)";
    const gap = locked ? 8 : 6;
    const len = locked ? 10 : 8;

    ctx.strokeStyle = "#06080b";
    ctx.lineWidth = 4.2;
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
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Call-of-Duty style X Hit-Marker flash on chop / harvest / catch!
    if (state.hitMarkerTimer > 0) {
      const a = Math.min(1, state.hitMarkerTimer * 5);
      ctx.strokeStyle = `rgba(255, 225, 140, ${a.toFixed(2)})`;
      ctx.lineWidth = 2.6;
      const d1 = 6;
      const d2 = 15;
      ctx.beginPath();
      ctx.moveTo(cx - d2, cy - d2);
      ctx.lineTo(cx - d1, cy - d1);
      ctx.moveTo(cx + d2, cy - d2);
      ctx.lineTo(cx + d1, cy - d1);
      ctx.moveTo(cx - d2, cy + d2);
      ctx.lineTo(cx - d1, cy + d1);
      ctx.moveTo(cx + d2, cy + d2);
      ctx.lineTo(cx + d1, cy + d1);
      ctx.stroke();
    }
    ctx.restore();

    const wp = getActiveWaypoint();
    if (!wp) return;
    const dist = Math.round(Math.hypot(wp.x - state.player.x, wp.y - state.player.y) / 6);
    const proj = projectPoint(wp.x, wp.y, 34, horizonY);
    if (proj && proj.sx > 55 && proj.sx < W - 55) {
      const wy = Math.max(60, Math.min(H - 120, proj.sy - 14));
      ctx.save();
      ctx.fillStyle = "#f59b2a";
      ctx.strokeStyle = "#06080b";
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
      ctx.strokeStyle = "#06080b";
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

    drawFPSky(horizonY);
    drawFPGroundPlane(horizonY);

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

    for (const gp of GROUND_PROPS) {
      pushSprite(gp.x, gp.y, 0, (pr) => drawBillboardGroundProp(pr.sx, pr.sy, pr.scale, gp.kind));
    }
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
        ctx.globalAlpha = Math.max(0, (sm.life / sm.maxLife) * 0.78);
        ctx.fillStyle = sm.color;
        ctx.strokeStyle = "#06080b";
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
        bobberScreen = drawBillboardBobber(pr.sx, pr.sy, pr.scale);
      });
    }

    sprites.sort((a, b) => b.proj.depth - a.proj.depth);
    for (const sp of sprites) sp.drawFn(sp.proj);

    drawFPViewmodel(bobX, bobY, bobberScreen);
    drawScreenParticles();

    if (state.splashFlash > 0.01) {
      ctx.fillStyle = `rgba(110, 225, 250, ${(state.splashFlash * 0.35).toFixed(2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    const vig = ctx.createRadialGradient(W / 2, H / 2, 240, W / 2, H / 2, W * 0.67);
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(4, 7, 12, 0.56)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    if (state.mode === "playing") {
      drawCrosshairAndWaypoint(horizonY);
      drawTacticalMinimap();
      drawFishingBattleHUD();
    }

    ctx.restore();
  }

  function render() {
    if (state.mode === "flight") renderFlightCockpit();
    else renderFPIsland();
  }

  // --- Lifecycle ---
  function startNewGame(startWithFlight = true) {
    state = createInitialState();
    ui.toastContainer.innerHTML = "";
    ui.winScreen.classList.add("hidden");
    ui.startScreen.classList.add("hidden");
    mouseLeftDown = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();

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
    mouseLeftDown = false;
    syncHUD();
  }

  // --- Input & Pointer-Lock ---
  document.addEventListener("pointerlockchange", () => {
    isPointerLocked = document.pointerLockElement === canvas;
    syncHUD();
  });

  canvas.addEventListener("mousedown", (e) => {
    if (state.mode !== "playing") return;
    if (e.button === 0) mouseLeftDown = true;
    sfx.ensureContext();
    if (!isPointerLocked) {
      if (canvas.requestPointerLock) {
        try {
          canvas.requestPointerLock();
        } catch (_) {}
      }
      draggingLook = true;
      lastDragX = e.clientX;
      if (state.targeted || state.fishing.active) {
        handlePrimaryAction();
      }
    } else if (e.button === 0) {
      handlePrimaryAction();
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0) mouseLeftDown = false;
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
    mouseLeftDown = false;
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
    showToast("Keep hunting reef fish and exploring Castaway Cove!", "good", 3600);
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
