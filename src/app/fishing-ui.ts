import { createHaptics } from "./haptics";
import type { Cue } from "../ocean/audio-cues";
import { showFishThumb } from "./fish-thumb";
import { createHubShell, type HubNav } from "./hub-shell";
import {
  Angler,
  CHARGE_MS,
  MAX_LINE,
  SPECIES,
  SWEET_POWER,
  addCatch,
  canKeep,
  castDirection,
  castTarget,
  drawnLength,
  heldSpecies,
  releaseOne,
  speciesById,
  stockTotal,
  type Catch,
  type FishingEvent,
  type Inventory,
} from "../ocean/fishing";
import { FIZZLE_MS, castLook, pressAction } from "../ocean/cast-rules";
import { conditionsAt } from "../ocean/fishing-conditions";
import { eventAt } from "../ocean/world-event";
import { DEFAULT_LOADOUT, slotsOf, type Loadout } from "../ocean/upgrades";
import type { Pose } from "../ocean/model";
import type { OceanScene } from "../ocean/babylon-scene";

/**
 * Fishing on screen. Everything the fish does is shown as motion, not text: the
 * line twitches and a blinking "!" appears over where it enters the water when a fish
 * is about to bite, the line goes taut when it has, and a ring around the
 * button drains in the one second there is to pull. The rules live in
 * ocean/fishing.ts and the 3D line in ocean/fishing-gear.ts; this connects them to
 * the button, the keyboard and the dialogs.
 */
export interface FishingUiOptions {
  root: HTMLElement;
  button: HTMLButtonElement;
  dialog: HTMLDialogElement;
  scene: () => OceanScene | undefined;
  boat: () => Pose;
  /** False while a dialog is open or the boat is not in the sea. */
  enabled: () => boolean;
  stock: () => Inventory;
  /** The store changed (a catch, a release): save it and update the counters. */
  setStock: (next: Inventory, caughtOne: boolean) => void;
  reduced: boolean;
  /** The tabs of the hub shell: the way to the market, crew and settings pages. */
  hubs: HubNav;
  /** A landed fish was kept (the market tells the server about it). */
  onKeep?: (fish: Catch) => void;
  /** One fish of this species was put back from the store (the server keeps the store). */
  onPutBack?: (species: string) => void;
  /** Plays a short sound (a cue); absent in tests. */
  sound?: (cue: Cue) => void;
  /**
   * The rod and bait the player owns (read when a fish takes the hook, so a purchase counts
   * from the next fish). Default: the free rod and bait.
   */
  loadout?: () => Loadout;
  /**
   * How many fish the store holds (1 slot is 1 fish; the boat decides, upgrades.ts `slotsOf`).
   * Default: the free boat's.
   */
  slots?: () => number;
  /**
   * The shared server clock, in milliseconds (the sea's `worldMs`): with it the time of day, the
   * weather and the hot spots set what bites where the lure lands (fishing-conditions.ts). Without
   * it nothing is added.
   */
  worldMs?: () => number;
  /** How many giants of the hourly event the player may still land in slot `slot` (kept on the device). */
  giantsLeft?: (slot: number) => number;
  /** A giant of the event was landed (the device counts it, the book shows it). */
  onGiant?: (fish: Catch, slot: number) => void;
  /** Where the lure landed matters: in a hot spot or the event ring ("Chỗ cá mập!"); a short line for the status. */
  onLuck?: (text: string) => void;
  /** A fish of a species the player has never kept is landed (the book gains it). */
  onDiscover?: (speciesName: string) => void;
  /** Test only: runs the tug of war faster (1 is real time). */
  fightSpeed?: number;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const kg = (value: number) =>
  `${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} kg`;

export function createFishingUi(options: FishingUiOptions) {
  const { root, button, dialog } = options;
  const screen = root.querySelector<HTMLElement>(".ocean-screen") ?? root;
  // The button says what it does with an icon; the words are only its accessible name.
  const labels = {
    idle: "Thả câu",
    charging: "Thả ra!",
    out: "Thu cần",
    biting: "Giật!",
    counter: "Giật mạnh!",
  };
  const svg = (inner: string) =>
    `<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  const icons: Record<keyof typeof labels, string> = {
    // A hook on its line: cast.
    idle: svg(
      '<circle cx="12" cy="4" r="1.6"/><path d="M12 5.6V15a4.5 4.5 0 0 1-9 0"/><path d="m1.5 13 1.5 2.5L5 13"/>',
    ),
    // An arrow thrown out: let go.
    charging: svg('<path d="M6 18 18 6M9 6h9v9"/>'),
    // A reel turning: haul in.
    out: svg('<path d="M20 12a8 8 0 1 1-2.8-6.1"/><path d="M20 4v5h-5"/>'),
    // A jolt: pull now.
    biting: svg('<path d="m13 2-8 12h6l-1 8 8-12h-6Z" fill="currentColor"/>'),
    // Counter-pull burst window: tap for a 25% yank.
    counter: svg('<path d="m13 2-8 12h6l-1 8 8-12h-6Z" fill="currentColor"/>'),
  };
  let look: keyof typeof labels | undefined;
  function setLook(next: keyof typeof labels) {
    if (look === next) return;
    look = next;
    button.setAttribute("aria-label", labels[next]);
    button.innerHTML = icons[next];
  }

  // Overlays, created once.
  const power = document.createElement("div");
  power.className = "fish-power";
  power.hidden = true;
  power.innerHTML =
    '<span class="fish-power-sweet"></span><span class="fish-power-fill"></span>';
  const sweet = power.querySelector<HTMLElement>(".fish-power-sweet")!;
  sweet.style.left = `${SWEET_POWER[0] * 100}%`;
  sweet.style.width = `${(SWEET_POWER[1] - SWEET_POWER[0]) * 100}%`;
  const fill = power.querySelector<HTMLElement>(".fish-power-fill")!;
  const badge = document.createElement("div");
  badge.className = "fish-badge";
  badge.hidden = true;
  badge.setAttribute("aria-hidden", "true");
  badge.textContent = "!";
  const vignette = document.createElement("div");
  vignette.className = "fish-vignette";
  vignette.setAttribute("aria-hidden", "true");
  const ring = document.createElementNS(SVG_NS, "svg");
  ring.setAttribute("class", "fish-ring");
  ring.setAttribute("aria-hidden", "true");
  const rect = document.createElementNS(SVG_NS, "rect");
  rect.setAttribute("pathLength", "1");
  rect.setAttribute("fill", "none");
  rect.setAttribute("stroke-linecap", "round");
  ring.append(rect);
  ring.style.display = "none";
  // Tension ring hugging the reel button during a fight (emerald -> amber -> coral-red).
  const tensionRing = document.createElementNS(SVG_NS, "svg");
  tensionRing.setAttribute("class", "fish-tension");
  tensionRing.setAttribute("viewBox", "0 0 100 100");
  tensionRing.setAttribute("aria-hidden", "true");
  const tensionTrack = document.createElementNS(SVG_NS, "circle");
  tensionTrack.setAttribute("class", "fish-tension-track");
  tensionTrack.setAttribute("cx", "50");
  tensionTrack.setAttribute("cy", "50");
  tensionTrack.setAttribute("r", "44");
  const tensionArc = document.createElementNS(SVG_NS, "circle");
  tensionArc.setAttribute("class", "fish-tension-arc");
  tensionArc.setAttribute("cx", "50");
  tensionArc.setAttribute("cy", "50");
  tensionArc.setAttribute("r", "44");
  tensionArc.setAttribute("pathLength", "1");
  tensionRing.append(tensionTrack, tensionArc);
  tensionRing.style.display = "none";
  // Icon-only fish-to-boat distance progress bar sitting just above the reel button.
  const distBar = document.createElement("div");
  distBar.className = "fish-dist";
  distBar.hidden = true;
  distBar.setAttribute("aria-hidden", "true");
  distBar.innerHTML =
    '<div class="fish-dist-track"><span class="fish-dist-fill"></span><span class="fish-dist-fish"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M21 12c-3-4.5-8.5-5.5-12.5-2.5L4 7v10l4.5-2.5C12.5 17.5 18 16.5 21 12Z"/></svg></span></div>' +
    '<span class="fish-dist-boat"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16h18l-2.5 4h-13Z"/><path d="M9 16V9h6v7"/></svg></span>';
  const distFill = distBar.querySelector<HTMLElement>(".fish-dist-fill")!;
  const distFish = distBar.querySelector<HTMLElement>(".fish-dist-fish")!;
  // A landed fish hangs from the rod: how much it weighs, and two icon buttons.
  const hang = document.createElement("div");
  hang.className = "fish-hang";
  hang.hidden = true;
  hang.innerHTML =
    '<div class="fish-hang-info"><span class="fish-hang-stars"></span><strong class="fish-hang-kg"></strong><span class="fish-hang-record" hidden>✦</span><span class="fish-hang-full" hidden>Kho đầy</span></div>' +
    '<div class="fish-hang-actions">' +
    '<button type="button" class="fish-hang-drop" aria-label="Thả cá về biển"><svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v9M8.5 9 12 12.5 15.5 9"/><path d="M3 17c3-3 6 3 9 0s6 3 9 0"/></svg></button>' +
    '<button type="button" class="fish-hang-keep" aria-label="Lấy cá cất vào kho"><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>' +
    "</div>";
  const hangStars = hang.querySelector<HTMLElement>(".fish-hang-stars")!;
  const hangKg = hang.querySelector<HTMLElement>(".fish-hang-kg")!;
  const hangRecord = hang.querySelector<HTMLElement>(".fish-hang-record")!;
  const hangFull = hang.querySelector<HTMLElement>(".fish-hang-full")!;
  const hangDrop = hang.querySelector<HTMLButtonElement>(".fish-hang-drop")!;
  const hangKeep = hang.querySelector<HTMLButtonElement>(".fish-hang-keep")!;
  screen.append(power, badge, vignette, ring, tensionRing, distBar, hang);
  /** The landed fish still on the rod. */
  let held: Catch | undefined;
  const slots = () => options.slots?.() ?? slotsOf(DEFAULT_LOADOUT.boat);
  /** The store has no slot left: a landed fish cannot be kept, only put back. */
  const storeFull = () => !canKeep(options.stock(), slots());
  /**
   * Locks the keep button while the store is full (the fish can only be put back) and says so on
   * the card; unlocks it when there is room again (a sale, a bigger boat). Called whenever the
   * fish, the store or the boat changes.
   */
  function syncKeep() {
    const full = held !== undefined && storeFull();
    hangKeep.disabled = full;
    hangKeep.setAttribute(
      "aria-label",
      full
        ? "Kho đầy, không cất được; hãy thả cá về biển"
        : "Lấy cá cất vào kho",
    );
    hangFull.hidden = !full;
    hang.classList.toggle("is-full", full);
  }
  /** A press or a tap that wanted to keep a fish with no room: the card shakes once to say why not. */
  function refuseKeep() {
    hang.classList.remove("is-refused");
    void hang.offsetWidth;
    hang.classList.add("is-refused");
    vibrate([30, 40, 30]);
  }
  /** Until when the power bar stays up, red, after a throw that could not land (performance.now). */
  let fizzleUntil = 0;

  const vibrate = (pattern: number | number[]) => {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* Not every browser or device can vibrate. */
    }
  };
  const haptics = createHaptics(vibrate);
  const place = (target: SVGElement | HTMLElement, rectOf: DOMRect) => {
    const base = screen.getBoundingClientRect();
    target.style.left = `${rectOf.left - base.left}px`;
    target.style.top = `${rectOf.top - base.top}px`;
    target.style.width = `${rectOf.width}px`;
    target.style.height = `${rectOf.height}px`;
  };

  const angler = new Angler(
    (event) => handle(event),
    Math.random,
    options.fightSpeed ?? 1,
    options.loadout ?? (() => DEFAULT_LOADOUT),
    options.worldMs
      ? (x, z) => {
          const now = options.worldMs!();
          return conditionsAt(
            now,
            x,
            z,
            options.giantsLeft?.(eventAt(now).slot),
          );
        }
      : undefined,
  );

  const sound = (cue: Cue) => options.sound?.(cue);

  function handle(event: FishingEvent) {
    const scene = options.scene();
    switch (event.type) {
      case "fizzle":
        // The lure would have landed on an island or outside the sea: the bar stays, red, for a
        // moment (see cast-rules.ts) and the button shakes, so the throw is never just ignored.
        fizzleUntil = performance.now() + FIZZLE_MS;
        power.hidden = false;
        power.classList.add("is-blocked", "is-fizzle");
        shake();
        vibrate([30, 40, 30]);
        sound("blocked");
        break;
      case "splash": {
        scene?.gearRipple();
        sound("splash");
        // Where the lure landed matters: tell the player once per cast.
        const luck = angler.luck;
        if (luck?.tag === "event")
          options.onLuck?.("Vòng sáng sự kiện: cá khổng lồ có thể cắn!");
        else if (luck?.tag === "event-spent")
          options.onLuck?.("Bạn đã câu đủ cá khổng lồ trong sự kiện này.");
        else if (luck?.tag === "hot") {
          const name = SPECIES.find((s) => s.id === luck.label)?.name;
          if (name) options.onLuck?.(`Chỗ ${name}!`);
        }
        break;
      }
      case "nibble":
        scene?.gearRipple();
        vibrate(18);
        sound("nibble");
        break;
      case "bite":
        scene?.gearRipple();
        place(ring, button.getBoundingClientRect());
        vibrate([70, 40, 70]);
        sound("bite");
        break;
      case "escaped":
        shake();
        vibrate(40);
        sound("escape");
        break;
      case "hooked":
        // The fish is on: the hook window's ring is done, the tug of war begins.
        ring.style.display = "none";
        button.classList.remove("is-biting");
        button.style.removeProperty("--pulse");
        placeFightHud();
        vibrate([40, 30, 40]);
        sound("hook");
        break;
      case "mood":
        // The surge itself is felt through haptics.tick (a steady buzz).
        break;
      case "counter":
        scene?.gearRipple();
        vibrate([45, 25, 45]);
        sound("hook");
        button.classList.remove("is-burst");
        void button.offsetWidth;
        button.classList.add("is-burst");
        break;
      case "lost":
        if (event.reason !== "cancel") {
          options.scene()?.gearSnap();
          sound("snap");
        }
        hideSignals();
        shake();
        haptics.stop();
        vibrate([90, 40, 90]);
        break;
      case "retrieved":
        break;
      case "caught":
        hideSignals();
        haptics.stop();
        vibrate(30);
        sound("catch");
        if (event.fish.giant && options.worldMs)
          options.onGiant?.(event.fish, eventAt(options.worldMs()).slot);
        holdFish(event.fish);
        break;
    }
  }

  function shake() {
    button.classList.remove("is-shake");
    // Restart the animation.
    void button.offsetWidth;
    button.classList.add("is-shake");
  }

  /** Starts charging a throw and puts the power bar above the button. */
  function charge(now: number) {
    angler.startCharge(now);
    fizzleUntil = 0;
    power.classList.remove("is-blocked", "is-fizzle");
    const at = button.getBoundingClientRect();
    // The power bar sits just above the button, right-aligned with it.
    place(power, new DOMRect(at.right - 220, at.top - 38, 220, 24));
  }

  /** The player presses the button (or Space). */
  function press() {
    const now = performance.now();
    const action = pressAction({
      enabled: options.enabled(),
      holdingFish: held !== undefined,
      busy: angler.busy,
      hasRod: !!options.scene()?.rodTip(),
      storeFull: held !== undefined && storeFull(),
    });
    if (action === "ignore") return;
    if (action === "full") {
      syncKeep();
      refuseKeep();
      return;
    }
    // A new throw keeps the fish still on the rod, and is not lost: the same press charges it.
    if (action === "keep" || action === "keep-and-charge") settle(true);
    if (action === "keep-and-charge" || action === "charge") {
      charge(now);
      return;
    }
    if (action === "pull") {
      // How far the fish is when it takes the hook: the boat to where the lure landed.
      const landing = angler.view(now).landing;
      const boat = options.boat();
      angler.pull(
        now,
        landing
          ? Math.hypot(boat.x - landing.x, boat.z - landing.z)
          : undefined,
      );
    }
  }

  /** The player lets go: a charged throw leaves the rod. */
  function release() {
    const phase = angler.view(performance.now()).phase;
    // Letting go while a fish is on gives it line instead of throwing.
    if (phase === "fighting") {
      angler.letGo();
      return;
    }
    if (phase !== "charging") return;
    const tip = options.scene()?.rodTip();
    if (!tip || !options.enabled()) {
      angler.cancel();
      return;
    }
    angler.release(
      performance.now(),
      { x: tip.x, z: tip.z },
      castDirection(options.boat().heading),
    );
    // The line is out (a throw that fizzled leaves the angler idle and has its own sound).
    if (angler.busy) sound("cast");
  }

  /** Keyboard or assistive activation without a held press: a medium throw. */
  function click() {
    if (!options.enabled()) return;
    // A landed fish is kept and the throw goes on (as a press does); with no room left it is not
    // kept, so the throw does not go on either (the card says why), and the fish stays on the rod.
    if (held && storeFull()) {
      syncKeep();
      refuseKeep();
      return;
    }
    if (held) settle(true);
    else if (angler.busy) {
      press();
      // No held press to end it (a keyboard or assistive click): a short pull.
      if (angler.view(performance.now()).phase === "fighting")
        window.setTimeout(release, 400);
      return;
    }
    if (!options.scene()?.rodTip()) return;
    // As if the button had been held just long enough for the sweet spot.
    const middle = (SWEET_POWER[0] + SWEET_POWER[1]) / 2;
    angler.startCharge(performance.now() - middle * CHARGE_MS);
    release();
  }

  function cancel() {
    // Never lose a landed fish: leaving or opening the store keeps it. With no room it stays on the
    // rod instead (the market is a way to make room), and is put back or kept when the sea is back.
    if (!storeFull()) settle(true);
    angler.cancel();
    hideSignals();
  }

  function placeFightHud() {
    const btnRect = button.getBoundingClientRect();
    const pad = 10;
    place(
      tensionRing,
      new DOMRect(
        btnRect.left - pad,
        btnRect.top - pad,
        btnRect.width + pad * 2,
        btnRect.height + pad * 2,
      ),
    );
    const distW = 128;
    const distH = 26;
    place(
      distBar,
      new DOMRect(
        btnRect.right - distW,
        btnRect.top - distH - 16,
        distW,
        distH,
      ),
    );
  }

  function hideSignals() {
    fizzleUntil = 0;
    power.classList.remove("is-blocked", "is-fizzle");
    power.hidden = true;
    badge.hidden = true;
    ring.style.display = "none";
    tensionRing.style.display = "none";
    tensionRing.classList.remove("is-danger", "is-counter");
    distBar.hidden = true;
    vignette.style.opacity = "0";
    button.classList.remove(
      "is-biting",
      "is-fighting",
      "is-counter",
      "is-danger",
      "is-burst",
    );
    button.style.removeProperty("--pulse");
    setLook("idle");
  }

  /** Called every frame while in the sea. */
  function tick(now: number) {
    const scene = options.scene();
    if (!scene) return;
    angler.update(now);
    if (!options.enabled() && angler.busy) cancel();
    const view = angler.view(now);
    // The fight in the hand: a steady buzz while the fish surges.
    haptics.tick(now, view.fight);
    const boat = options.boat();
    // A boat that drifts too far from where its line enters the water reels the line in.
    if (
      view.landing &&
      Math.hypot(boat.x - view.landing.x, boat.z - view.landing.z) > MAX_LINE
    )
      angler.cancel();
    const tip = scene.rodTip();
    let preview;
    if (view.phase === "charging" && tip)
      preview = castTarget(
        { x: tip.x, z: tip.z },
        castDirection(boat.heading),
        view.power,
      );
    scene.setGear(
      view.phase === "idle"
        ? undefined
        : { view, preview: preview ?? undefined },
    );
    // What the button looks like by what it does now.
    const counterOpen = (view.fight?.counter ?? 0) > 0;
    setLook(
      view.phase === "idle"
        ? "idle"
        : view.phase === "charging"
          ? "charging"
          : view.phase === "biting"
            ? "biting"
            : counterOpen
              ? "counter"
              : "out",
    );
    // State for styling and for tests: never shown as text.
    button.dataset.phase = view.phase;
    if (view.fight) {
      button.dataset.mood = view.fight.mood;
      button.dataset.tension = view.fight.tension.toFixed(2);
      button.dataset.distance = view.fight.distance.toFixed(1);
    } else {
      delete button.dataset.mood;
      delete button.dataset.tension;
      delete button.dataset.distance;
    }
    button.classList.toggle("is-fighting", view.phase === "fighting");
    button.classList.toggle("is-counter", counterOpen);
    const danger = (view.fight?.tension ?? 0) >= 0.78;
    button.classList.toggle("is-danger", danger);
    // Fight HUD: Tension Ring around the reel button + icon-only Fish-to-Boat Distance Bar above it.
    if (view.phase === "fighting" && view.fight) {
      if (tensionRing.style.display === "none") placeFightHud();
      tensionRing.style.display = "block";
      const t = Math.max(0.02, Math.min(1, view.fight.tension));
      tensionArc.setAttribute("stroke-dasharray", `${t.toFixed(3)} 1.02`);
      tensionArc.setAttribute(
        "stroke",
        t < 0.45 ? "#22c55e" : t < 0.75 ? "#ffd35a" : "#e9573f",
      );
      tensionRing.classList.toggle("is-danger", danger);
      tensionRing.classList.toggle("is-counter", counterOpen);

      distBar.hidden = false;
      const pct = Math.max(0, Math.min(1, view.fight.progress)) * 100;
      distFill.style.width = `${pct.toFixed(1)}%`;
      distFish.style.left = `${pct.toFixed(1)}%`;
    } else {
      tensionRing.style.display = "none";
      tensionRing.classList.remove("is-danger", "is-counter");
      distBar.hidden = true;
    }
    // Power bar while charging (and, red, for a moment after a throw that could not land).
    const fizzling = performance.now() < fizzleUntil;
    power.hidden = view.phase !== "charging" && !fizzling;
    if (view.phase === "charging") {
      fill.style.width = `${view.power * 100}%`;
      const look = preview ? castLook(preview) : "open";
      const inSweet =
        view.power >= SWEET_POWER[0] && view.power <= SWEET_POWER[1];
      power.classList.toggle("is-sweet", inSweet && look !== "blocked");
      power.classList.toggle("is-blocked", look === "blocked");
    } else if (!fizzling) power.classList.remove("is-blocked", "is-fizzle");
    // A blinking "!" above where the line enters the water while a fish is nibbling: it is about to bite.
    const top = scene.entryTop();
    const nibbling = view.phase === "nibbling" && !!top;
    if (nibbling && top) {
      const at = scene.project(top.x, top.y, top.z);
      const blinkOn = options.reduced || Math.floor(now / 170) % 2 === 0;
      badge.hidden = !(at.visible && blinkOn);
      badge.style.left = `${at.x * 100}%`;
      badge.style.top = `${at.y * 100}%`;
    } else badge.hidden = true;
    // The one second: a ring drains around the button and the screen edge reddens.
    const biting = view.phase === "biting";
    button.classList.toggle("is-biting", biting);
    if (biting) {
      const left = 1 - view.hurry;
      ring.style.display = "block";
      const inset = 4;
      rect.setAttribute("x", String(inset));
      rect.setAttribute("y", String(inset));
      rect.setAttribute("rx", "30");
      const w = ring.clientWidth;
      const h = ring.clientHeight;
      rect.setAttribute("width", String(Math.max(0, w - inset * 2)));
      rect.setAttribute("height", String(Math.max(0, h - inset * 2)));
      rect.setAttribute("stroke-dasharray", `${left.toFixed(3)} 1.01`);
      rect.setAttribute(
        "stroke",
        left > 0.5 ? "#ffd35a" : left > 0.25 ? "#ff9d3d" : "#ff4b3a",
      );
      vignette.style.opacity = options.reduced
        ? "0.5"
        : String(
            Math.min(1, 0.25 + view.hurry * 0.9) *
              (0.65 + 0.35 * Math.sin(now / 55)),
          );
      button.style.setProperty(
        "--pulse",
        options.reduced ? "1" : String(1 + 0.045 * Math.sin(now / 40)),
      );
    } else {
      ring.style.display = "none";
      vignette.style.opacity = "0";
      button.style.removeProperty("--pulse");
    }
  }

  // ----- Dialogs -----

  /** The fish hangs from the rod until the player keeps it or lets it go. */
  /** The fish on the rod is of a species the player has never kept. */
  let heldIsNew = false;

  function holdFish(fish: Catch) {
    const species = speciesById(fish.species);
    if (!species) return;
    held = fish;
    hangStars.textContent = "★".repeat(species.rarity);
    hangStars.className = `fish-hang-stars rarity-${species.rarity}`;
    hangKg.textContent = kg(fish.kg);
    // "Mới!" is for a species never kept before (not the record flag, which the first fish of every species also has).
    const isNew = !((options.stock()[fish.species]?.best ?? 0) > 0);
    hangRecord.textContent = isNew ? "✦ Mới!" : "✦";
    hangRecord.hidden = !(isNew || addCatch(options.stock(), fish).record);
    heldIsNew = isNew;
    hang.hidden = false;
    syncKeep();
    // The catch card needs the right-hand column: the minimap steps aside while it shows.
    screen.classList.add("is-holding");
    options.scene()?.holdFish({
      id: species.id,
      // Hangs at its real size next to the fisherman (a little larger only when tiny).
      scale: Math.max(0.45, drawnLength(species, fish.kg)),
    });
  }

  /** Keeps the hanging fish in the store, or puts it back in the sea. */
  function settle(keep: boolean) {
    const fish = held;
    if (!fish) return;
    if (keep && storeFull()) {
      // No slot: the fish stays on the rod, and only putting it back is possible.
      syncKeep();
      refuseKeep();
      return;
    }
    held = undefined;
    hang.hidden = true;
    screen.classList.remove("is-holding");
    const scene = options.scene();
    if (keep) {
      // The book gains the species when the fish is kept, so the toast comes now (not when a fish is only landed).
      const species = speciesById(fish.species);
      if (heldIsNew && species) options.onDiscover?.(species.name);
      options.setStock(addCatch(options.stock(), fish).inventory, true);
      options.onKeep?.(fish);
      vibrate(20);
      sound("keep");
      scene?.leaveFish("keep");
    } else {
      sound("drop");
      scene?.leaveFish("drop");
    }
  }

  function openDialog() {
    if (!dialog.open) dialog.showModal();
  }

  /** The fish store: only fish held now, with a way to put one back. */
  function showStock() {
    cancel();
    renderStock();
    openDialog();
  }

  function renderStock() {
    const page = createHubShell(dialog, options.hubs, "stock");
    dialog.setAttribute("aria-label", "Kho cá");
    const stock = options.stock();
    const held = heldSpecies(stock);
    // Header: the title and how many are held; the shell's rail has the way out.
    const head = document.createElement("header");
    head.className = "fish-store-head";
    const title = document.createElement("h2");
    title.textContent = "Kho cá";
    const total = document.createElement("span");
    total.className = "fish-total";
    total.textContent = Number.isFinite(slots())
      ? `Trong kho: ${stockTotal(stock)}/${slots()} ô`
      : `Trong kho: ${stockTotal(stock)} con`;
    head.append(title, total);
    const body = document.createElement("div");
    body.className = "fish-store-body";
    if (!held.length) {
      const empty = document.createElement("p");
      empty.className = "fish-empty";
      empty.textContent = "Kho cá trống. Ra khơi và thả câu nhé!";
      body.append(empty);
    }
    const grid = document.createElement("div");
    grid.className = "fish-grid";
    for (const species of held) {
      const count = stock[species.id]?.n ?? 0;
      const cell = document.createElement("div");
      cell.className = "fish-cell";
      const art = document.createElement("div");
      art.className = "fish-cell-art";
      const picture = document.createElement("img");
      showFishThumb(picture, species, 130);
      picture.alt = "";
      picture.draggable = false;
      art.append(picture);
      const name = document.createElement("span");
      name.className = "fish-cell-name";
      name.textContent = species.name;
      const record = document.createElement("span");
      record.className = `fish-cell-record rarity-${species.rarity}`;
      record.textContent = `${"★".repeat(species.rarity)} ${kg(stock[species.id]?.best ?? 0)}`;
      const badgeCount = document.createElement("span");
      badgeCount.className = "fish-count";
      badgeCount.textContent = `×${count}`;
      const free = document.createElement("button");
      free.type = "button";
      free.className = "fish-release";
      free.setAttribute("aria-label", `Thả một con ${species.name} về biển`);
      free.innerHTML =
        '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v9M8.5 9 12 12.5 15.5 9"/><path d="M3 17c3-3 6 3 9 0s6 3 9 0"/></svg>';
      free.addEventListener("click", () => {
        options.setStock(releaseOne(options.stock(), species.id), false);
        options.onPutBack?.(species.id);
        renderStock();
        dialog.querySelector<HTMLButtonElement>(".fish-release")?.focus();
      });
      cell.append(art, name, record, badgeCount, free);
      grid.append(cell);
    }
    if (held.length) body.append(grid);
    page.append(head, body);
  }

  return {
    /** The drawn buttons of the landed fish; the input layer takes the touches. */
    hangTargets() {
      return held
        ? [
            { element: hangKeep, tap: () => settle(true) },
            { element: hangDrop, tap: () => settle(false) },
          ]
        : [];
    },
    press,
    release,
    click,
    cancel,
    /** The store or the boat changed (a sale, a purchase): the landed fish's keep button follows. */
    sync: syncKeep,
    tick,
    showStock,
    /** Tension of the line while a fish is on (0..1), 0 otherwise: it drives the line's hum. */
    lineTension(now: number) {
      return angler.view(now).fight?.tension ?? 0;
    },
    /** The line is out: the boat does not drive and others see it fishing. */
    get fishing() {
      return angler.fishing;
    },
    dispose() {
      angler.cancel();
      haptics.stop();
      power.remove();
      badge.remove();
      vignette.remove();
      ring.remove();
      tensionRing.remove();
      distBar.remove();
      hang.remove();
    },
  };
}
