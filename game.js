// Castaway Cove: First Night
// Cozy top-down 2D island adventure for a 9-year-old

(function () {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 1120
  const H = canvas.height;  // 660

  const sfx = new window.SoundFX();

  // HUD elements
  const ui = {
    startScreen: document.getElementById("start-screen"),
    winScreen: document.getElementById("win-screen"),
    btnStart: document.getElementById("btn-start"),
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

  // Pier rectangle where player can safely stand over the lagoon
  const PIER = { x: 642, y: 316, w: 94, h: 48 };

  function isOnPier(x, y, pad = 0) {
    return (
      x >= PIER.x - pad &&
      x <= PIER.x + PIER.w + pad &&
      y >= PIER.y - pad &&
      y <= PIER.y + PIER.h + pad
    );
  }

  // Returns terrain type: "grass" | "sand" | "shallow" | "deep"
  function getTerrainAt(x, y) {
    if (isOnPier(x, y, 2)) return "pier";

    // Lagoon carved into the east side
    const lag = ellipseVal(x, y, 882, 340, 198, 146);
    if (lag < 0.72) return "deep";

    // Island land mass (union of main body + north & south cove arms)
    const main = ellipseVal(x, y, 470, 336, 392, 246);
    const northArm = ellipseVal(x, y, 735, 170, 165, 86);
    const southArm = ellipseVal(x, y, 745, 506, 175, 86);
    const land = Math.min(main, northArm, southArm);

    // Shallow wading rim inside the lagoon edge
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

  // --- Static Decorative Details ---
  const FLOWERS = [
    { x: 285, y: 260, c: "#ff6f91" },
    { x: 318, y: 225, c: "#ffd166" },
    { x: 405, y: 215, c: "#ff8fab" },
    { x: 488, y: 212, c: "#ffe066" },
    { x: 560, y: 315, c: "#ff6f91" },
    { x: 565, y: 382, c: "#ffd166" },
    { x: 268, y: 388, c: "#ff9f68" },
    { x: 380, y: 418, c: "#ffd166" },
    { x: 495, y: 415, c: "#ff6f91" },
    { x: 600, y: 262, c: "#ffe066" },
  ];

  const SHELLS = [
    { x: 375, y: 538, rot: 0.4, c: "#ffd8cc" },
    { x: 468, y: 545, rot: -0.5, c: "#fff0c2" },
    { x: 295, y: 522, rot: 1.1, c: "#ffc8dd" },
    { x: 640, y: 532, rot: 0.2, c: "#fff0c2" },
    { x: 682, y: 492, rot: -0.7, c: "#ffd8cc" },
    { x: 660, y: 175, rot: 0.8, c: "#fff0c2" },
    { x: 168, y: 425, rot: -0.2, c: "#ffc8dd" },
  ];

  const ROCKS = [
    { x: 148, y: 282, r: 22 },
    { x: 455, y: 118, r: 20 },
    { x: 652, y: 502, r: 19 },
    { x: 212, y: 448, r: 18 },
    { x: 765, y: 138, r: 21 },
  ];

  const SCENIC_PALMS = [
    { x: 132, y: 365, scale: 0.92 },
    { x: 172, y: 180, scale: 0.88 },
    { x: 575, y: 122, scale: 0.9 },
    { x: 805, y: 158, scale: 0.85 },
    { x: 810, y: 525, scale: 0.9 },
  ];

  // --- Game State Factory ---
  let state = null;
  const keys = {};
  let lastTime = 0;

  function createInitialState() {
    return {
      mode: "start", // "start" | "playing" | "won"
      time: 0,
      twilightProgress: 0, // 0 = bright day, 1 = cozy starry twilight
      wonOnce: false,

      player: {
        x: 430,
        y: 520,
        r: 15,
        facingX: 0,
        facingY: -1,
        walkPhase: 0,
        moving: false,
        actionAnim: 0, // axe swing / gather pop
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
        fishCookedCount: 0, // need 2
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
        fishingSpot: { x: 726, y: 340, r: 28 },
      },

      fishing: {
        active: false,
        phase: "idle", // "waiting" | "biting" | "caught"
        timer: 0,
        biteWindow: 2.7, // forgiving window for a 9-year-old
        bobberX: 805,
        bobberY: 340,
        ripplePhase: 0,
      },

      // Harvestable trees (+1 wood each, requires axe)
      trees: [
        { id: "t1", x: 190, y: 340, r: 18, harvested: false, shake: 0 },
        { id: "t2", x: 235, y: 215, r: 18, harvested: false, shake: 0 },
        { id: "t3", x: 365, y: 156, r: 18, harvested: false, shake: 0 },
        { id: "t4", x: 505, y: 154, r: 18, harvested: false, shake: 0 },
        { id: "t5", x: 635, y: 168, r: 18, harvested: false, shake: 0 },
      ],

      // Driftwood (+1 wood each, requires axe)
      driftwood: [
        { id: "d1", x: 256, y: 498, r: 16, rot: -0.25, harvested: false },
        { id: "d2", x: 562, y: 512, r: 16, rot: 0.3, harvested: false },
        { id: "d3", x: 728, y: 472, r: 16, rot: -0.4, harvested: false },
        { id: "d4", x: 714, y: 204, r: 16, rot: 0.45, harvested: false },
      ],

      // Leafy tropical plants (+1 palm leaf each)
      leafPlants: [
        { id: "l1", x: 258, y: 308, r: 18, harvested: false },
        { id: "l2", x: 298, y: 188, r: 18, harvested: false },
        { id: "l3", x: 446, y: 180, r: 18, harvested: false },
        { id: "l4", x: 598, y: 214, r: 18, harvested: false },
        { id: "l5", x: 604, y: 432, r: 18, harvested: false },
        { id: "l6", x: 316, y: 448, r: 18, harvested: false },
      ],

      // Playful sharks patrolling the fishing lagoon
      sharks: [
        { cx: 885, cy: 340, rx: 86, ry: 72, angle: 0.4, speed: 0.65, size: 1.05, x: 960, y: 340, dir: 0 },
        { cx: 812, cy: 250, rx: 78, ry: 34, angle: 2.3, speed: -0.82, size: 0.88, x: 760, y: 250, dir: 0 },
        { cx: 816, cy: 428, rx: 80, ry: 34, angle: 4.5, speed: 0.78, size: 0.92, x: 840, y: 428, dir: 0 },
      ],

      // Ambient little fish silhouettes in the lagoon
      lagoonFish: [
        { cx: 815, cy: 332, rx: 40, ry: 22, angle: 0.0, speed: 1.35, color: "#ffd166" },
        { cx: 865, cy: 375, rx: 52, ry: 26, angle: 2.1, speed: -1.1, color: "#ff9f68" },
        { cx: 830, cy: 295, rx: 36, ry: 18, angle: 4.2, speed: 1.5, color: "#a8f0c6" },
        { cx: 920, cy: 315, rx: 45, ry: 30, angle: 1.2, speed: 1.0, color: "#ffd166" },
      ],

      // Visual juice: particles, floating text, water ripples, fireflies
      particles: [],
      floatingTexts: [],
      ripples: [],
      fireflies: Array.from({ length: 18 }, (_, i) => ({
        x: 180 + ((i * 97) % 520),
        y: 140 + ((i * 73) % 380),
        phase: i * 1.1,
        r: 18 + (i % 4) * 9,
      })),

      nearbyInteractable: null,
    };
  }

  // --- Toast & Floating Text Helpers ---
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

  function addFloatingText(x, y, text, color = "#fff9e6") {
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
        r: 3 + Math.random() * 3.5,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  function addRipple(x, y, maxR = 26) {
    state.ripples.push({ x, y, r: 4, maxR, life: 0.7, maxLife: 0.7 });
  }

  // --- HUD Synchronization ---
  function getCurrentObjective() {
    const g = state.goals;
    if (!g.crateOpened) {
      return {
        key: "crate",
        text: "Walk to the campsite and press E to open the Supply Crate!",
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
          text: `Cook your Fish at the Campfire! (${g.fishCookedCount}/2 cooked)`,
        };
      }
      if (state.stations.campfire.cooking) {
        return {
          key: "fish",
          text: `Fish is sizzling on the campfire... (${g.fishCookedCount}/2 cooked)`,
        };
      }
      return {
        key: "fish",
        text: `Head to the lagoon Fishing Spot and catch ${remaining === 1 ? "1 more fish" : "2 fish"}!`,
      };
    }
    if (!g.shelterBuilt) {
      const needW = Math.max(0, 4 - state.inv.wood);
      const needL = Math.max(0, 3 - state.inv.leaves);
      if (needW === 0 && needL === 0) {
        return {
          key: "shelter",
          text: "You have all the materials! Press E at the Shelter Spot to build your shelter!",
        };
      }
      const parts = [];
      if (needW > 0) parts.push(`${needW} more Wood`);
      if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
      return {
        key: "shelter",
        text: `Gather ${parts.join(" and ")} to build your shelter at the campsite!`,
      };
    }
    return {
      key: "done",
      text: "You made it through your first night! Keep exploring Castaway Cove!",
    };
  }

  function syncHUD() {
    const obj = getCurrentObjective();
    ui.objectiveText.textContent = obj.text;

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
        pill.textContent = `3. Fish (${c}/2)`;
        if (c >= 2) pill.classList.add("done");
        else if (obj.key === "fish") pill.classList.add("active");
      } else if (k === "shelter") {
        if (state.goals.shelterBuilt) pill.classList.add("done");
        else if (obj.key === "shelter") pill.classList.add("active");
      }
    });

    // Hunger meter
    const h = Math.round(state.hunger);
    ui.hungerValue.textContent = `${h}%`;
    ui.hungerBarFill.style.width = `${h}%`;
    ui.hungerBarRole.setAttribute("aria-valuenow", String(h));
    ui.hungerBarFill.classList.remove("medium", "low");
    ui.hungerHint.classList.remove("urgent");

    if (h <= 0) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Hungry — walking slower! Eat food!";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 35) {
      ui.hungerBarFill.classList.add("low");
      ui.hungerHint.textContent = "Getting hungry! Press F to eat.";
      ui.hungerHint.classList.add("urgent");
    } else if (h < 65) {
      ui.hungerBarFill.classList.add("medium");
      ui.hungerHint.textContent = "Feeling okay!";
    } else {
      ui.hungerHint.textContent = "Full & speedy!";
    }

    // Tools
    ui.toolAxe.classList.toggle("locked", !state.tools.axe);
    ui.toolRod.classList.toggle("locked", !state.tools.rod);

    // Inventory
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
        ui.interactPromptText.textContent = "FISH BITING! Press E to Catch!";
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
      burstParticles(state.player.x, state.player.y - 10, "#ffd166", 10, 60);
      addFloatingText(state.player.x, state.player.y - 24, "+45% Tummy!", "#9ef7b0");
      showToast("Crunchy trail snack! Your tummy feels much better!", "good");
      syncHUD();
      return;
    }

    if (type === "cooked" && state.inv.cookedFish > 0) {
      state.inv.cookedFish -= 1;
      state.hunger = Math.min(100, state.hunger + 65);
      state.player.hungerWarned = false;
      sfx.playEat();
      burstParticles(state.player.x, state.player.y - 10, "#ff9f68", 12, 65);
      addFloatingText(state.player.x, state.player.y - 24, "+65% Tummy!", "#9ef7b0");
      showToast("Yum! That grilled island fish was delicious!", "good");
      syncHUD();
      return;
    }

    sfx.playHint();
    showToast("No ready-to-eat food yet! Grab the snack in the crate or cook a fish.", "warn");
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
      burstParticles(state.stations.shelter.x, state.stations.shelter.y - 10, "#ffdd67", 24, 120);
      burstParticles(state.stations.campfire.x, state.stations.campfire.y - 10, "#ff9f55", 18, 100);
      syncHUD();
      setTimeout(() => {
        if (state.mode === "won") {
          ui.winScreen.classList.remove("hidden");
        }
      }, 650);
    }
  }

  // --- Find Closest Interactable ---
  function findNearbyInteractable() {
    const px = state.player.x;
    const py = state.player.y;
    const candidates = [];

    function consider(obj, distLimit, type, prompt) {
      const d = Math.hypot(px - obj.x, py - obj.y);
      if (d <= distLimit) {
        candidates.push({ obj, dist: d, type, prompt });
      }
    }

    // 1. Supply Crate
    const crate = state.stations.crate;
    if (!crate.opened) {
      consider(crate, 66, "crate", "Open Supply Crate");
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
          : "Crafting Stump — Need 1 Wood + 1 Rope"
      );
    }

    // 3. Campfire (Cooking Fish)
    const fire = state.stations.campfire;
    if (fire.cooking) {
      consider(fire, 68, "campfireBusy", "Fish is cooking on the fire...");
    } else if (state.inv.fish > 0) {
      consider(fire, 68, "cookFish", "Cook Fish on Campfire");
    } else {
      consider(fire, 62, "campfireIdle", "Campfire — Catch a fish to cook here!");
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
          ? "Build Cozy Shelter (4 Wood + 3 Palm Leaves)"
          : "Shelter Spot — Need 4 Wood + 3 Palm Leaves"
      );
    }

    // 5. Fishing Spot
    const fSpot = state.stations.fishingSpot;
    consider(
      fSpot,
      62,
      "fish",
      state.tools.rod
        ? "Cast Fishing Rod in the Lagoon"
        : "Fishing Spot — Craft a Fishing Rod first!"
    );

    // 6. Marked Palm Trees
    for (const tree of state.trees) {
      if (!tree.harvested) {
        consider(
          tree,
          60,
          "tree",
          state.tools.axe ? "Chop Palm Tree (+1 Wood)" : "Marked Tree (Needs Axe from Crate)"
        );
      }
    }

    // 7. Driftwood
    for (const dw of state.driftwood) {
      if (!dw.harvested) {
        consider(
          dw,
          56,
          "driftwood",
          state.tools.axe ? "Chop Driftwood (+1 Wood)" : "Driftwood (Needs Axe from Crate)"
        );
      }
    }

    // 8. Leafy Tropical Plants
    for (const lp of state.leafPlants) {
      if (!lp.harvested) {
        consider(lp, 56, "leaf", "Gather Palm Leaves (+1 Palm Leaf)");
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.dist - b.dist);
    return candidates[0];
  }

  // --- Handle E Interaction ---
  function handleInteract() {
    if (state.mode !== "playing") return;

    // If actively fishing, pressing E reels in!
    if (state.fishing.active) {
      if (state.fishing.phase === "biting") {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        state.inv.fish += 1;
        sfx.playCatch();
        burstParticles(state.fishing.bobberX, state.fishing.bobberY, "#8ce8ff", 16, 95);
        addFloatingText(state.player.x, state.player.y - 26, "+1 Fresh Fish!", "#9ef7b0");
        showToast("Awesome catch! You caught a fresh fish! Take it to the campfire to cook.", "good");
        syncHUD();
      } else {
        state.fishing.active = false;
        state.fishing.phase = "idle";
        sfx.playSplash();
        showToast("Too early! Wait for the bobber to dip and say 'FISH BITING!', then press E.", "normal");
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
        burstParticles(obj.x, obj.y - 6, "#ffcb47", 18, 85);
        addFloatingText(obj.x, obj.y - 24, "+Axe, +1 Rope, +1 Snack, +2 Wood!", "#ffe57f");
        showToast("Crate opened! Found an Axe, 1 Rope, 1 Snack, and 2 Wood!", "good", 4500);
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
          burstParticles(obj.x, obj.y - 8, "#7ce696", 16, 85);
          addFloatingText(obj.x, obj.y - 24, "Crafted Fishing Rod!", "#9ef7b0");
          showToast("You crafted a Fishing Rod! Head east to the lagoon Fishing Spot!", "good", 4200);
          checkWinCondition();
        } else {
          sfx.playHint();
          const needW = Math.max(0, 1 - state.inv.wood);
          const needR = Math.max(0, 1 - state.inv.rope);
          const bits = [];
          if (needW) bits.push("1 Wood");
          if (needR) bits.push("1 Rope");
          showToast(`To craft a Fishing Rod you need ${bits.join(" and ")}. Check the Supply Crate!`, "warn");
        }
        syncHUD();
        break;
      }

      case "tree": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("You need an Axe first! Open the Supply Crate at the campsite.", "warn");
          return;
        }
        obj.harvested = true;
        obj.shake = 0.35;
        state.inv.wood += 1;
        p.actionAnim = 0.32;
        p.actionType = "chop";
        sfx.playChop();
        burstParticles(obj.x, obj.y - 10, "#b8793e", 12, 80);
        burstParticles(obj.x, obj.y - 24, "#57c46b", 8, 70);
        addFloatingText(obj.x, obj.y - 26, "+1 Wood!", "#ffe299");
        showToast(`Chopped palm wood! You now have ${state.inv.wood} Wood.`, "good", 2600);
        syncHUD();
        break;
      }

      case "driftwood": {
        if (!state.tools.axe) {
          sfx.playHint();
          showToast("You need an Axe first! Open the Supply Crate at the campsite.", "warn");
          return;
        }
        obj.harvested = true;
        state.inv.wood += 1;
        p.actionAnim = 0.32;
        p.actionType = "chop";
        sfx.playChop();
        burstParticles(obj.x, obj.y - 4, "#c9965b", 12, 75);
        addFloatingText(obj.x, obj.y - 22, "+1 Wood!", "#ffe299");
        showToast(`Collected beach driftwood! You now have ${state.inv.wood} Wood.`, "good", 2600);
        syncHUD();
        break;
      }

      case "leaf": {
        obj.harvested = true;
        state.inv.leaves += 1;
        p.actionAnim = 0.28;
        p.actionType = "gather";
        sfx.playLeaf();
        burstParticles(obj.x, obj.y - 6, "#5ad16e", 12, 70);
        addFloatingText(obj.x, obj.y - 22, "+1 Palm Leaf!", "#9ef7b0");
        showToast(`Gathered palm leaves! You now have ${state.inv.leaves} Palm Leaves.`, "good", 2600);
        syncHUD();
        break;
      }

      case "fish": {
        if (!state.tools.rod) {
          sfx.playHint();
          showToast("Craft a Fishing Rod at the campsite first (1 Wood + 1 Rope)!", "warn");
          return;
        }
        // Position player nicely near tip of pier facing east
        p.facingX = 1;
        p.facingY = 0;
        state.fishing.active = true;
        state.fishing.phase = "waiting";
        state.fishing.timer = 1.6 + Math.random() * 1.6; // 1.6s to 3.2s wait
        state.fishing.bobberX = 795 + (Math.random() - 0.5) * 30;
        state.fishing.bobberY = 338 + (Math.random() - 0.5) * 34;
        sfx.playSplash();
        addRipple(state.fishing.bobberX, state.fishing.bobberY, 30);
        showToast("Line cast! Wait for the bobber to dip, then press E!", "normal", 2600);
        syncHUD();
        break;
      }

      case "cookFish": {
        if (state.inv.fish > 0 && !obj.cooking) {
          state.inv.fish -= 1;
          obj.cooking = true;
          obj.cookProgress = 0;
          sfx.playCookStart();
          burstParticles(obj.x, obj.y - 10, "#ffaa44", 10, 55);
          showToast("Fish is sizzling on the campfire! Ready in a few seconds...", "normal", 2600);
          syncHUD();
        }
        break;
      }

      case "campfireIdle": {
        sfx.playHint();
        showToast("Warm campfire! Catch a fish at the lagoon, then bring it here to cook.", "normal");
        break;
      }

      case "campfireBusy": {
        showToast("Hold on — your fish is almost done cooking!", "normal", 1800);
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
          burstParticles(obj.x, obj.y - 8, "#e6b873", 16, 85);
          showToast("Building your cozy palm-leaf shelter...", "normal", 2200);
        } else {
          sfx.playHint();
          const needW = Math.max(0, 4 - state.inv.wood);
          const needL = Math.max(0, 3 - state.inv.leaves);
          const parts = [];
          if (needW > 0) parts.push(`${needW} more Wood`);
          if (needL > 0) parts.push(`${needL} more Palm ${needL === 1 ? "Leaf" : "Leaves"}`);
          showToast(`Shelter needs 4 Wood + 3 Palm Leaves. Gather ${parts.join(" and ")}!`, "warn", 3800);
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

    // Gentle twilight blend after winning
    const targetTwilight = state.wonOnce ? 1 : 0;
    state.twilightProgress += (targetTwilight - state.twilightProgress) * Math.min(1, dt * 1.4);

    // Animate sharks in the lagoon
    for (const s of state.sharks) {
      s.angle += s.speed * dt;
      const nx = s.cx + Math.cos(s.angle) * s.rx;
      const ny = s.cy + Math.sin(s.angle) * s.ry;
      s.dir = Math.atan2(ny - s.y, nx - s.x);
      s.x = nx;
      s.y = ny;
    }

    // Animate little lagoon fish
    for (const f of state.lagoonFish) {
      f.angle += f.speed * dt;
    }

    // Update particles, floating text, ripples
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 90 * dt;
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

    // Slow, forgiving hunger drain (~0.52% per second -> ~3.2 minutes from 100 to 0)
    if (!state.wonOnce) {
      state.hunger = Math.max(0, state.hunger - 0.52 * dt);
      if (state.hunger < 30 && !p.hungerWarned) {
        p.hungerWarned = true;
        showToast("Your tummy is rumbling! Press F or click your Snack / Cooked Fish to eat.", "warn", 4200);
      }
    }

    // Campfire cooking timer
    const fire = state.stations.campfire;
    if (fire.cooking) {
      fire.cookProgress += dt / fire.cookDuration;
      if (Math.random() < dt * 7) {
        state.particles.push({
          x: fire.x + (Math.random() - 0.5) * 14,
          y: fire.y - 14,
          vx: (Math.random() - 0.5) * 12,
          vy: -32 - Math.random() * 18,
          r: 3 + Math.random() * 2.5,
          color: "rgba(255, 245, 225, 0.85)",
          life: 0.6,
          maxLife: 0.6,
        });
      }
      if (fire.cookProgress >= 1) {
        fire.cooking = false;
        fire.cookProgress = 0;
        state.inv.cookedFish += 1;
        state.goals.fishCookedCount += 1;
        sfx.playCookDone();
        burstParticles(fire.x, fire.y - 12, "#ffcb47", 14, 75);
        addFloatingText(fire.x, fire.y - 26, "+1 Cooked Fish!", "#ffe57f");
        const c = state.goals.fishCookedCount;
        if (c < 2) {
          showToast(`Yum! Cooked Fish ready! (${c}/2 cooked — catch & cook 1 more!)`, "good", 4000);
        } else if (c === 2) {
          showToast("Tasty! You cooked 2 fish for dinner!", "good", 4000);
        } else {
          showToast("Another delicious grilled fish ready!", "good", 3000);
        }
        checkWinCondition();
      }
    }

    // Shelter building animation timer
    const shelter = state.stations.shelter;
    if (shelter.building) {
      shelter.buildProgress += dt / shelter.buildDuration;
      if (Math.random() < dt * 10) {
        burstParticles(
          shelter.x + (Math.random() - 0.5) * 34,
          shelter.y + (Math.random() - 0.5) * 20,
          "#edd29e",
          2,
          40
        );
      }
      if (shelter.buildProgress >= 1) {
        shelter.building = false;
        shelter.built = true;
        state.goals.shelterBuilt = true;
        // Ensure player isn't standing inside the newly built shelter collider
        if (Math.hypot(p.x - shelter.x, p.y - shelter.y) < p.r + 34) {
          p.x = shelter.x;
          p.y = shelter.y + 48;
        }
        sfx.playCraft();
        burstParticles(shelter.x, shelter.y - 10, "#7ce696", 20, 95);
        addFloatingText(shelter.x, shelter.y - 32, "Cozy Shelter Built!", "#9ef7b0");
        showToast("Awesome! You built a cozy palm-leaf shelter for the night!", "good", 4200);
        checkWinCondition();
      }
    }

    // Fishing state machine
    if (state.fishing.active) {
      state.fishing.ripplePhase += dt;
      if (state.fishing.phase === "waiting") {
        state.fishing.timer -= dt;
        if (Math.random() < dt * 1.4) {
          addRipple(state.fishing.bobberX, state.fishing.bobberY, 22);
        }
        if (state.fishing.timer <= 0) {
          state.fishing.phase = "biting";
          state.fishing.timer = state.fishing.biteWindow;
          sfx.playBite();
          addRipple(state.fishing.bobberX, state.fishing.bobberY, 38);
          burstParticles(state.fishing.bobberX, state.fishing.bobberY, "#ffffff", 10, 65);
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
          showToast("Oops, that fish swam away! Press E to cast your rod again.", "normal", 3000);
        }
      }
    }

    // Player movement input
    let ix = 0;
    let iy = 0;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;

    // Moving cancels fishing gracefully so player never feels stuck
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

    // Apply movement with axis-separated terrain + obstacle collision
    const obstacles = getSolidObstacles();

    function tryMove(nx, ny) {
      if (!isWalkable(nx, ny)) return false;
      for (const ob of obstacles) {
        if (Math.hypot(nx - ob.x, ny - ob.y) < p.r + ob.r) {
          return false;
        }
      }
      return true;
    }

    const nextX = p.x + vx * dt;
    const nextY = p.y + vy * dt;
    if (tryMove(nextX, p.y)) p.x = nextX;
    if (tryMove(p.x, nextY)) p.y = nextY;

    // Check wading state & water ripples
    const terrain = getTerrainAt(p.x, p.y);
    p.wading = terrain === "shallow";
    if (p.wading && p.moving && Math.random() < dt * 7) {
      addRipple(p.x, p.y + 8, 18);
    }

    // Playful shark bump check (only if player wades near a shark, never while safely on the pier)
    if (!isOnPier(p.x, p.y, 4) && p.sharkImmunity <= 0) {
      for (const s of state.sharks) {
        const dist = Math.hypot(p.x - s.x, p.y - s.y);
        if (dist < 42) {
          // Gently bump player back toward dry beach / island center
          const toShoreX = 520 - p.x;
          const toShoreY = 340 - p.y;
          const len = Math.hypot(toShoreX, toShoreY) || 1;
          p.knockVX = (toShoreX / len) * 240;
          p.knockVY = (toShoreY / len) * 240;
          p.knockTimer = 0.34;
          p.sharkSlowTimer = 2.6;
          p.sharkImmunity = 2.2;
          sfx.playSharkBump();
          burstParticles(p.x, p.y, "#c9f6ff", 14, 90);
          addRipple(p.x, p.y, 38);
          addFloatingText(p.x, p.y - 24, "Boop! Shark splash!", "#9be8ff");
          showToast("Boop! A curious shark bumped you back toward shore! (Slowed briefly)", "warn", 3400);
          break;
        }
      }
    }

    state.nearbyInteractable = findNearbyInteractable();
    syncHUD();
  }

  // --- Drawing Functions ---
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
    // 1. Bright tropical ocean gradient
    const oceanGrad = ctx.createLinearGradient(0, 0, W, H);
    oceanGrad.addColorStop(0, "#1ea3cc");
    oceanGrad.addColorStop(0.5, "#198db8");
    oceanGrad.addColorStop(1, "#1475a0");
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, W, H);

    // Animated gentle ocean wave sparkles
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    for (let row = 0; row < 11; row++) {
      for (let col = 0; col < 10; col++) {
        const wx = ((col * 124 + row * 48 + state.time * 16) % (W + 80)) - 40;
        const wy = 28 + row * 60 + Math.sin(state.time * 1.6 + col) * 4;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 12, wy - 5, wx + 24, wy);
        ctx.stroke();
      }
    }

    // 2. Shallow turquoise surf halo around island
    const foamPulse = Math.sin(state.time * 2.2) * 4;
    ctx.save();
    ctx.fillStyle = "#4cd3e0";
    ctx.beginPath();
    ctx.ellipse(470, 336, 418 + foamPulse, 266 + foamPulse * 0.7, 0, 0, Math.PI * 2);
    ctx.ellipse(735, 170, 184 + foamPulse * 0.6, 102 + foamPulse * 0.5, 0, 0, Math.PI * 2);
    ctx.ellipse(745, 506, 192 + foamPulse * 0.6, 102 + foamPulse * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft white shore foam
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.beginPath();
    ctx.ellipse(470, 336, 400 + foamPulse * 0.5, 252 + foamPulse * 0.4, 0, 0, Math.PI * 2);
    ctx.ellipse(735, 170, 172, 92, 0, 0, Math.PI * 2);
    ctx.ellipse(745, 506, 182, 92, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Warm golden sandy beach
    ctx.fillStyle = "#f4d799";
    ctx.beginPath();
    ctx.ellipse(470, 336, 388, 243, 0, 0, Math.PI * 2);
    ctx.ellipse(735, 170, 163, 84, 0, 0, Math.PI * 2);
    ctx.ellipse(745, 506, 173, 84, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. Lush green island grass interior
    ctx.fillStyle = "#6ac46d";
    ctx.beginPath();
    ctx.ellipse(455, 330, 305, 188, 0, 0, Math.PI * 2);
    ctx.ellipse(690, 172, 110, 50, 0, 0, Math.PI * 2);
    ctx.ellipse(680, 496, 105, 44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft sunlit grass patch variation
    ctx.fillStyle = "#7ed47b";
    ctx.beginPath();
    ctx.ellipse(395, 285, 180, 110, -0.15, 0, Math.PI * 2);
    ctx.ellipse(530, 380, 130, 82, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // 5. Carve the Fishing Lagoon on the East side
    // Shallow wading rim
    ctx.fillStyle = "#5be0e5";
    ctx.beginPath();
    ctx.ellipse(882, 340, 200, 148, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gentle foam rim inside cove
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(882, 340, 195 + foamPulse * 0.4, 143 + foamPulse * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Mid turquoise lagoon water
    ctx.fillStyle = "#29b5d4";
    ctx.beginPath();
    ctx.ellipse(886, 340, 172, 126, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deeper crystal center of lagoon
    ctx.fillStyle = "#1c91ba";
    ctx.beginPath();
    ctx.ellipse(898, 340, 136, 98, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shimmering sunlight ripples on the lagoon
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const rx = 775 + ((i * 53) % 190) + Math.sin(state.time * 1.5 + i) * 6;
      const ry = 250 + i * 32;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + 14, ry - 4, rx + 28, ry);
      ctx.stroke();
    }

    // 6. Cozy Campsite clearing (warm sandy dirt path & center circle)
    ctx.fillStyle = "#e8c88c";
    ctx.beginPath();
    ctx.ellipse(440, 326, 132, 92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft trail from South Beach to Campsite
    ctx.strokeStyle = "#ead09a";
    ctx.lineWidth = 34;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(432, 515);
    ctx.quadraticCurveTo(438, 455, 442, 405);
    ctx.stroke();

    // Soft trail from Campsite to Fishing Pier
    ctx.beginPath();
    ctx.moveTo(558, 338);
    ctx.lineTo(650, 340);
    ctx.stroke();

    ctx.restore();

    // 7. Decorative seashells & tropical flowers
    for (const sh of SHELLS) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.fillStyle = sh.c;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI, true);
      ctx.lineTo(0, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const fl of FLOWERS) {
      ctx.save();
      ctx.translate(fl.x, fl.y);
      ctx.fillStyle = fl.c;
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 * i) / 5;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 3.6, Math.sin(a) * 3.6, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#fff3b0";
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Beach welcome detail (tiny cozy striped life-ring on South Beach, non-graphic!)
    ctx.save();
    ctx.translate(375, 545);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f26b4e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0.2, 1.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 8, Math.PI + 0.2, Math.PI + 1.2);
    ctx.stroke();
    ctx.fillStyle = "#f4d799";
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLagoonLife() {
    // Little ambient fish swimming under the lagoon surface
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
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-11, -3.5);
      ctx.lineTo(-11, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Playful shark silhouettes swimming in the lagoon
    for (const s of state.sharks) {
      const tailWag = Math.sin(state.time * 7 + s.angle) * 5;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.dir);
      ctx.scale(s.size, s.size);

      // Gentle wake ring behind shark
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-18, 0, 11, -0.7, 0.7);
      ctx.stroke();

      // Playful underwater silhouette body (soft rounded cartoon shark)
      ctx.fillStyle = "rgba(22, 68, 92, 0.58)";
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.quadraticCurveTo(10, -11, -12, -5);
      ctx.lineTo(-24, -10 + tailWag * 0.5);
      ctx.lineTo(-19, tailWag * 0.25);
      ctx.lineTo(-24, 10 + tailWag * 0.5);
      ctx.lineTo(-12, 5);
      ctx.quadraticCurveTo(10, 11, 22, 0);
      ctx.closePath();
      ctx.fill();

      // Cute side pectoral fins
      ctx.beginPath();
      ctx.moveTo(4, -7);
      ctx.lineTo(-5, -16);
      ctx.lineTo(-4, -5);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(4, 7);
      ctx.lineTo(-5, 16);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();

      // Iconic playful dorsal fin sticking above water
      ctx.fillStyle = "#3f6e85";
      ctx.strokeStyle = "#d9f6ff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(6, -1);
      ctx.quadraticCurveTo(0, -13, -8, -2);
      ctx.quadraticCurveTo(0, 1, 6, -1);
      ctx.fill();
      ctx.stroke();

      // Subtle cute cartoon eyes so it reads as playful, not scary!
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.beginPath();
      ctx.arc(14, -3.2, 1.8, 0, Math.PI * 2);
      ctx.arc(14, 3.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // Water ripples
    for (const rp of state.ripples) {
      const alpha = (rp.life / rp.maxLife) * 0.65;
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawPier() {
    ctx.save();
    // Pier shadow in water
    ctx.fillStyle = "rgba(12, 54, 74, 0.25)";
    drawRoundedRect(PIER.x + 4, PIER.y + 7, PIER.w, PIER.h, 6);
    ctx.fill();

    // Support posts
    ctx.fillStyle = "#5c3b21";
    const posts = [
      [PIER.x + 8, PIER.y + 4],
      [PIER.x + 8, PIER.y + PIER.h - 4],
      [PIER.x + PIER.w - 8, PIER.y + 4],
      [PIER.x + PIER.w - 8, PIER.y + PIER.h - 4],
    ];
    for (const [px, py] of posts) {
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wooden planks
    ctx.fillStyle = "#b57b45";
    ctx.strokeStyle = "#6e4724";
    ctx.lineWidth = 2.5;
    drawRoundedRect(PIER.x, PIER.y, PIER.w, PIER.h, 6);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#8a5a2d";
    ctx.lineWidth = 2;
    for (let x = PIER.x + 14; x < PIER.x + PIER.w - 6; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, PIER.y + 2);
      ctx.lineTo(x, PIER.y + PIER.h - 2);
      ctx.stroke();
    }

    // Glowing Fishing Spot marker at pier tip
    const obj = getCurrentObjective();
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 4.5);
    if (obj.key === "fish" && state.inv.fish === 0 && !state.stations.campfire.cooking) {
      ctx.strokeStyle = `rgba(255, 224, 90, ${(0.55 + pulse * 0.4).toFixed(2)})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(state.stations.fishingSpot.x, state.stations.fishingSpot.y, 17 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawWorldSign(x, y, text, highlight = false) {
    ctx.save();
    ctx.font = "bold 12px 'Trebuchet MS', sans-serif";
    const tw = ctx.measureText(text).width;
    const padX = 8;
    const bw = tw + padX * 2;
    const bh = 22;
    const bx = x - bw / 2;
    const by = y - bh / 2;

    ctx.fillStyle = highlight ? "rgba(255, 241, 178, 0.96)" : "rgba(255, 248, 231, 0.90)";
    ctx.strokeStyle = highlight ? "#d98218" : "#9c7040";
    ctx.lineWidth = highlight ? 2.4 : 1.8;
    drawRoundedRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#3b2412";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  function drawBeaconRing(x, y, r) {
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 4.5);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 215, 70, ${(0.5 + pulse * 0.45).toFixed(2)})`;
    ctx.lineWidth = 3.5;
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

    // Shadow
    ctx.fillStyle = "rgba(40, 26, 12, 0.24)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crate box
    ctx.fillStyle = c.opened ? "#9b6b3e" : "#c88642";
    ctx.strokeStyle = "#5c3616";
    ctx.lineWidth = 2.5;
    drawRoundedRect(-18, -16, 36, 30, 5);
    ctx.fill();
    ctx.stroke();

    // Diagonal brace
    ctx.strokeStyle = "#8f5927";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.lineTo(14, 10);
    ctx.moveTo(14, -12);
    ctx.lineTo(-14, 10);
    ctx.stroke();

    if (c.opened) {
      // Open dark interior
      ctx.fillStyle = "#4d2f18";
      drawRoundedRect(-13, -11, 26, 16, 3);
      ctx.fill();
    } else {
      // Shiny golden clasp + sparkle
      ctx.fillStyle = "#ffda47";
      ctx.strokeStyle = "#915b0c";
      ctx.lineWidth = 1.8;
      drawRoundedRect(-6, -5, 12, 9, 3);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    if (!c.opened) {
      drawWorldSign(c.x, c.y - 30, "Supply Crate", obj.key === "crate");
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

    // Shadow
    ctx.fillStyle = "rgba(40, 26, 12, 0.22)";
    ctx.beginPath();
    ctx.ellipse(0, 11, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sturdy crafting stump
    ctx.fillStyle = "#7d4f2a";
    ctx.strokeStyle = "#4c2c13";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 6, 18, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e8c088";
    ctx.beginPath();
    ctx.ellipse(0, -4, 18, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Wood rings
    ctx.strokeStyle = "#b8874d";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, -4, 10, 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Little crafting icons on stump (twine/stick)
    if (!state.goals.rodCrafted) {
      ctx.strokeStyle = "#6e421e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(8, -1);
      ctx.stroke();
    }
    ctx.restore();

    if (!state.goals.rodCrafted) {
      drawWorldSign(b.x, b.y - 28, "Rod: 1🪵 + 1🪢", obj.key === "rod");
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

    // Warm campfire light glow on ground
    const glowR = 46 + Math.sin(state.time * 8) * 4 + state.twilightProgress * 32;
    const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, glowR);
    grad.addColorStop(0, "rgba(255, 185, 65, 0.45)");
    grad.addColorStop(1, "rgba(255, 150, 40, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Stone ring
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8;
      ctx.fillStyle = i % 2 === 0 ? "#8e9499" : "#767d82";
      ctx.strokeStyle = "#4d5256";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 16, Math.sin(a) * 12, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Crossed logs
    ctx.strokeStyle = "#693e1d";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(10, 5);
    ctx.moveTo(10, -5);
    ctx.lineTo(-10, 5);
    ctx.stroke();

    // Animated warm flame
    const flick = Math.sin(state.time * 13) * 2.5;
    ctx.fillStyle = "#ff6a2b";
    ctx.beginPath();
    ctx.moveTo(-9, 3);
    ctx.quadraticCurveTo(-7, -14, 0 + flick * 0.4, -18 - flick);
    ctx.quadraticCurveTo(8, -14, 9, 3);
    ctx.quadraticCurveTo(0, 7, -9, 3);
    ctx.fill();

    ctx.fillStyle = "#ffd147";
    ctx.beginPath();
    ctx.moveTo(-5, 2);
    ctx.quadraticCurveTo(-3, -8, -flick * 0.3, -11 - flick * 0.6);
    ctx.quadraticCurveTo(4, -8, 5, 2);
    ctx.closePath();
    ctx.fill();

    // If cooking fish: draw cute roasting skewer + progress bar!
    if (f.cooking) {
      // Skewer stick
      ctx.strokeStyle = "#7a4c25";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-18, -14);
      ctx.lineTo(18, -14);
      ctx.stroke();

      // Roasting fish turning golden brown as it cooks
      ctx.fillStyle = f.cookProgress > 0.65 ? "#e89243" : "#78c8e8";
      ctx.beginPath();
      ctx.ellipse(0, -14, 10, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, -14);
      ctx.lineTo(-15, -18);
      ctx.lineTo(-15, -10);
      ctx.closePath();
      ctx.fill();

      // Clear Progress Bar right above campfire
      const bw = 64;
      const bh = 10;
      ctx.fillStyle = "rgba(42, 26, 12, 0.85)";
      drawRoundedRect(-bw / 2, -38, bw, bh, 5);
      ctx.fill();

      ctx.fillStyle = "#69e07c";
      drawRoundedRect(-bw / 2 + 2, -36, (bw - 4) * Math.min(1, f.cookProgress), bh - 4, 3);
      ctx.fill();
    }

    ctx.restore();

    if (f.cooking) {
      drawWorldSign(f.x, f.y - 50, "Cooking Fish...", true);
    } else if (state.inv.fish > 0) {
      drawWorldSign(f.x, f.y - 30, "Campfire: Cook Fish!", true);
    } else {
      drawWorldSign(f.x, f.y - 28, "Campfire", false);
    }
  }

  function drawShelter() {
    const s = state.stations.shelter;
    const obj = getCurrentObjective();

    ctx.save();
    ctx.translate(s.x, s.y);

    if (!s.built) {
      // Blueprint outline with corner stakes
      if (obj.key === "shelter" && state.inv.wood >= 4 && state.inv.leaves >= 3) {
        drawBeaconRing(0, 0, 36);
      }

      ctx.fillStyle = "rgba(255, 244, 200, 0.28)";
      ctx.strokeStyle = "#b5813c";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      drawRoundedRect(-30, -22, 60, 44, 10);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // 4 wooden corner stakes
      const corners = [
        [-28, -20],
        [28, -20],
        [-28, 20],
        [28, 20],
      ];
      ctx.fillStyle = "#7a4c25";
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Building progress bar if building
      if (s.building) {
        const bw = 68;
        ctx.fillStyle = "rgba(42, 26, 12, 0.85)";
        drawRoundedRect(-bw / 2, -4, bw, 10, 5);
        ctx.fill();
        ctx.fillStyle = "#ffcb47";
        drawRoundedRect(-bw / 2 + 2, -2, (bw - 4) * Math.min(1, s.buildProgress), 6, 3);
        ctx.fill();
      }
      ctx.restore();

      const ready = state.inv.wood >= 4 && state.inv.leaves >= 3;
      drawWorldSign(s.x, s.y - 35, "Shelter: 4🪵 + 3🌿", obj.key === "shelter" || ready);
      return;
    }

    // Built Cozy Palm-Leaf Shelter!
    // Soft shadow
    ctx.fillStyle = "rgba(30, 22, 12, 0.28)";
    ctx.beginPath();
    ctx.ellipse(2, 16, 38, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Woven cozy floor mat peeking out in front
    ctx.fillStyle = "#e6b86a";
    ctx.strokeStyle = "#9c6c2d";
    ctx.lineWidth = 2;
    drawRoundedRect(-24, 6, 48, 18, 5);
    ctx.fill();
    ctx.stroke();

    // Wooden A-frame beams
    ctx.strokeStyle = "#6e421e";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, 12);
    ctx.lineTo(-22, -26);
    ctx.moveTo(30, 12);
    ctx.lineTo(22, -26);
    ctx.stroke();

    // Layered leafy thatched palm roof
    ctx.fillStyle = "#2e8b4e";
    ctx.strokeStyle = "#1c5e33";
    ctx.lineWidth = 2.5;
    drawRoundedRect(-34, -26, 68, 36, 10);
    ctx.fill();
    ctx.stroke();

    // Bright frond texture stripes on roof
    ctx.fillStyle = "#48b865";
    for (let i = -24; i <= 24; i += 12) {
      ctx.beginPath();
      ctx.ellipse(i, -12, 8, 14, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ridge pole on top
    ctx.strokeStyle = "#8a5629";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-35, -23);
    ctx.lineTo(35, -23);
    ctx.stroke();

    // Cozy glowing lantern hanging at shelter entrance!
    const lanternGlow = ctx.createRadialGradient(22, 10, 2, 22, 10, 28 + state.twilightProgress * 22);
    lanternGlow.addColorStop(0, "rgba(255, 224, 110, 0.7)");
    lanternGlow.addColorStop(1, "rgba(255, 190, 60, 0)");
    ctx.fillStyle = lanternGlow;
    ctx.beginPath();
    ctx.arc(22, 10, 28 + state.twilightProgress * 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe066";
    ctx.strokeStyle = "#8a5a18";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(22, 10, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    drawWorldSign(s.x, s.y - 38, "Cozy Shelter ✨", false);
  }

  function drawRock(r) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.fillStyle = "rgba(30, 35, 35, 0.2)";
    ctx.beginPath();
    ctx.ellipse(2, r.r * 0.45, r.r * 1.05, r.r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#95a0a6";
    ctx.strokeStyle = "#5c666b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r.r, r.r * 0.75, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Highlight
    ctx.fillStyle = "#b7c2c7";
    ctx.beginPath();
    ctx.ellipse(-r.r * 0.25, -r.r * 0.22, r.r * 0.42, r.r * 0.24, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDriftwood(d) {
    if (d.harvested) return;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);

    // Subtle sparkle if player has axe
    if (state.tools.axe) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 4 + d.x);
      ctx.strokeStyle = `rgba(255, 224, 100, ${(0.35 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = "rgba(45, 30, 14, 0.22)";
    drawRoundedRect(-17, -2, 34, 10, 5);
    ctx.fill();

    // Log body
    ctx.fillStyle = "#a87644";
    ctx.strokeStyle = "#5c3b1d";
    ctx.lineWidth = 2;
    drawRoundedRect(-18, -6, 36, 11, 5);
    ctx.fill();
    ctx.stroke();

    // Little side twig
    ctx.strokeStyle = "#7a512b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, -4);
    ctx.lineTo(11, -11);
    ctx.stroke();
    ctx.restore();
  }

  function drawLeafPlant(lp) {
    if (lp.harvested) {
      // Cute tiny sprouting fern left behind
      ctx.save();
      ctx.translate(lp.x, lp.y);
      ctx.fillStyle = "#56b868";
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

    // Gentle highlight ring if shelter needs leaves
    if (state.goals.crateOpened && !state.goals.shelterBuilt && state.inv.leaves < 3) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 4 + lp.y);
      ctx.strokeStyle = `rgba(145, 255, 165, ${(0.3 + pulse * 0.4).toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = "rgba(24, 65, 32, 0.22)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 18, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lush spreading palm fronds
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#2e9952" : "#44bd68";
      ctx.strokeStyle = "#1c6334";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(11, 0, 12, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Center bud
    ctx.fillStyle = "#95e884";
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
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

    // Ground shadow
    ctx.fillStyle = "rgba(25, 45, 25, 0.22)";
    ctx.beginPath();
    ctx.ellipse(5, 8, harvested ? 14 : 26, harvested ? 7 : 12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (harvested) {
      // Cozy stump with tiny green sprout
      ctx.fillStyle = "#8a5a32";
      ctx.strokeStyle = "#523217";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 2, 12, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#e3ba82";
      ctx.beginPath();
      ctx.ellipse(0, -3, 11, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#4ec968";
      ctx.beginPath();
      ctx.ellipse(8, -7, 6, 3, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Curved palm trunk
    ctx.strokeStyle = "#996537";
    ctx.lineWidth = 11;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(-5, -14, 2, -32);
    ctx.stroke();

    // Trunk texture rings
    ctx.strokeStyle = "#6e4420";
    ctx.lineWidth = 2;
    for (let ty = -4; ty >= -26; ty -= 7) {
      ctx.beginPath();
      ctx.moveTo(-4, ty);
      ctx.lineTo(4, ty);
      ctx.stroke();
    }

    // Marked golden ribbon around harvestable palm trunk
    if (marked) {
      ctx.strokeStyle = state.tools.axe ? "#ffda47" : "#f2c179";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-5, -12);
      ctx.lineTo(5, -12);
      ctx.stroke();
    }

    // Swaying crown of tropical fronds
    const sway = Math.sin(state.time * 2 + x * 0.03) * 0.07;
    ctx.translate(2, -34);

    // Cute coconuts under fronds
    ctx.fillStyle = "#6e411e";
    ctx.beginPath();
    ctx.arc(-4, 4, 4.2, 0, Math.PI * 2);
    ctx.arc(4, 5, 4.2, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + sway;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 === 0 ? "#2e964d" : "#44bd64";
      ctx.strokeStyle = "#1c6333";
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
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3.5 : Math.sin(state.time * 3) * 0.8;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Shadow (or splash ring if wading)
    if (p.wading) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 10, 16, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(25, 25, 25, 0.25)";
      ctx.beginPath();
      ctx.ellipse(0, 11, 14, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cute backpack (behind body)
    ctx.fillStyle = "#3a86ff";
    ctx.strokeStyle = "#1d4e9e";
    ctx.lineWidth = 2;
    drawRoundedRect(-9 - p.facingX * 4, -8 - bob - p.facingY * 3, 18, 13, 5);
    ctx.fill();
    ctx.stroke();

    // Animated little feet
    const step = p.moving ? Math.sin(p.walkPhase) * 4.5 : 0;
    ctx.fillStyle = "#5c3b21";
    ctx.beginPath();
    ctx.ellipse(-5, 9 + step * 0.5, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(5, 9 - step * 0.5, 4.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bright cheerful coral shirt torso
    ctx.fillStyle = "#ff6f4a";
    ctx.strokeStyle = "#9c3217";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0 - bob, 12, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head + cheerful straw explorer hat
    ctx.fillStyle = "#ffd6a8";
    ctx.strokeStyle = "#8a5a36";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -10 - bob, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Straw hat brim
    ctx.fillStyle = "#f7d06b";
    ctx.strokeStyle = "#9c6d1a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -14 - bob, 14, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hat crown + red ribbon
    ctx.fillStyle = "#e85d44";
    ctx.beginPath();
    ctx.ellipse(0, -15 - bob, 9, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffe082";
    ctx.beginPath();
    ctx.ellipse(0, -17 - bob, 7.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tool in hand animation (Axe swing or Fishing rod)
    if (p.actionAnim > 0 && p.actionType === "chop") {
      const swing = Math.sin((p.actionAnim / 0.32) * Math.PI) * 1.1;
      ctx.save();
      ctx.translate(p.facingX * 10, -4 - bob + p.facingY * 6);
      ctx.rotate(Math.atan2(p.facingY, p.facingX) - 0.6 + swing);
      ctx.strokeStyle = "#7a4c25";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(16, 0);
      ctx.stroke();
      ctx.fillStyle = "#d9e2e8";
      ctx.strokeStyle = "#5a666e";
      ctx.lineWidth = 1.5;
      ctx.fillRect(12, -6, 6, 8);
      ctx.strokeRect(12, -6, 6, 8);
      ctx.restore();
    }

    // Slowed splash bubbles when bumped by shark
    if (p.sharkSlowTimer > 0) {
      ctx.fillStyle = "#9be8ff";
      const sp = state.time * 8;
      ctx.beginPath();
      ctx.arc(Math.cos(sp) * 16, -18 + Math.sin(sp) * 4, 3, 0, Math.PI * 2);
      ctx.arc(Math.cos(sp + 2.5) * 16, -16 + Math.sin(sp + 2.5) * 4, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Cute tummy-rumble cue when hunger hits 0
    if (state.hunger <= 0 && state.mode === "playing") {
      drawWorldSign(p.x, p.y - 38, "Tummy rumbling! (Press F)", true);
    }
  }

  function drawFishingLineAndBobber() {
    if (!state.fishing.active) return;

    const p = state.player;
    const rodTipX = p.x + 28;
    const rodTipY = p.y - 22;

    ctx.save();
    // Fishing rod pole
    ctx.strokeStyle = "#8a5324";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x + 6, p.y - 6);
    ctx.lineTo(rodTipX, rodTipY);
    ctx.stroke();

    // Bobber position (dips underwater when biting!)
    const isBiting = state.fishing.phase === "biting";
    const bx = state.fishing.bobberX + (isBiting ? Math.sin(state.time * 28) * 3 : 0);
    const by =
      state.fishing.bobberY +
      (isBiting ? 6 + Math.sin(state.time * 22) * 3 : Math.sin(state.time * 4) * 2.5);

    // Fishing line curve
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rodTipX, rodTipY);
    ctx.quadraticCurveTo((rodTipX + bx) / 2, rodTipY + 26, bx, by);
    ctx.stroke();

    // Red-and-white bobber
    ctx.fillStyle = "#ff4d4d";
    ctx.strokeStyle = "#7a1414";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(bx, by, 7, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    // BIG friendly "FISH BITING! Press E!" callout right over the bobber
    if (isBiting) {
      const pop = 1 + Math.sin(state.time * 16) * 0.06;
      ctx.save();
      ctx.translate(bx, by - 36);
      ctx.scale(pop, pop);

      ctx.fillStyle = "#ffcb47";
      ctx.strokeStyle = "#b54815";
      ctx.lineWidth = 3;
      drawRoundedRect(-76, -18, 152, 34, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#4d1d05";
      ctx.font = "900 15px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🐟 FISH BITING! [E]", 0, -1);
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
      ctx.font = "900 15px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(42, 24, 10, 0.85)";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function drawTwilightOverlay() {
    if (state.twilightProgress <= 0.01) return;
    const a = state.twilightProgress;

    ctx.save();
    // Cozy warm purple-amber twilight tint (still super clear & readable!)
    ctx.fillStyle = `rgba(38, 28, 78, ${(a * 0.34).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);

    // Warm campfire + shelter night glow
    const fire = state.stations.campfire;
    const fGrad = ctx.createRadialGradient(fire.x, fire.y, 12, fire.x, fire.y, 165);
    fGrad.addColorStop(0, `rgba(255, 185, 75, ${(a * 0.36).toFixed(3)})`);
    fGrad.addColorStop(1, "rgba(255, 160, 60, 0)");
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(fire.x, fire.y, 165, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling golden fireflies drifting over the island!
    for (const ff of state.fireflies) {
      const fx = ff.x + Math.cos(state.time * 0.9 + ff.phase) * ff.r;
      const fy = ff.y + Math.sin(state.time * 1.2 + ff.phase) * (ff.r * 0.6);
      const glow = 0.4 + 0.6 * Math.sin(state.time * 4 + ff.phase * 2);
      ctx.fillStyle = `rgba(255, 240, 125, ${(a * glow).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function render() {
    drawWorldBackground();
    drawLagoonLife();
    drawPier();

    // Fishing Spot sign
    const obj = getCurrentObjective();
    drawWorldSign(
      PIER.x + PIER.w / 2,
      PIER.y - 14,
      "Fishing Spot",
      obj.key === "fish" && state.inv.fish === 0 && !state.stations.campfire.cooking
    );

    // Ground items (driftwood & leafy plants)
    for (const dw of state.driftwood) drawDriftwood(dw);
    for (const lp of state.leafPlants) drawLeafPlant(lp);

    // Depth-sorted entities (rocks, stations, trees, player) by Y coordinate
    const drawList = [];
    for (const r of ROCKS) {
      drawList.push({ y: r.y, fn: () => drawRock(r) });
    }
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
    drawTwilightOverlay();
    drawParticlesAndFloatingText();
  }

  // --- Game Lifecycle ---
  function resetGame(startImmediately = false) {
    state = createInitialState();
    ui.toastContainer.innerHTML = "";
    ui.winScreen.classList.add("hidden");

    if (startImmediately) {
      state.mode = "playing";
      ui.startScreen.classList.add("hidden");
      showToast("Welcome to Castaway Cove! Walk north to the campsite and open the Supply Crate!", "good", 4500);
    } else {
      state.mode = "start";
      ui.startScreen.classList.remove("hidden");
    }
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
      resetGame(true);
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
    sfx.playOpenCrate();
    resetGame(true);
    ui.btnStart.blur();
  });

  ui.btnRestartHud.addEventListener("click", () => {
    sfx.ensureContext();
    resetGame(true);
    ui.btnRestartHud.blur();
  });

  ui.btnPlayAgain.addEventListener("click", () => {
    sfx.ensureContext();
    resetGame(true);
    ui.btnPlayAgain.blur();
  });

  ui.btnKeepExploring.addEventListener("click", () => {
    state.mode = "playing";
    ui.winScreen.classList.add("hidden");
    showToast("Have fun exploring Castaway Cove under the starry sky!", "good", 3600);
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

  // --- Main RAF Loop ---
  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  resetGame(false);
  requestAnimationFrame(loop);
})();
