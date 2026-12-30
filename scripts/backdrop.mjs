// A painted background whenever no scene is on the canvas, instead of the empty table.
import { MODID, setting, currentBook } from "./common.mjs";

const ART = { 1: "b1-02", 2: "b2-02", 3: "b3-02", 4: "b4-02", 5: "b5-07", 6: "b6-02" };
const path = key => foundry.utils.getRoute(`modules/${MODID}/assets/art/${key}.webp`);
export const BACKDROP_CHOICES = { auto: "The current book's picture", cycle: "Change picture every minute",
  ...Object.fromEntries(Object.entries(ART).map(([b]) => [`book${b}`, `Book ${b}'s picture`])), custom: "My own picture (below)", off: "None" };

let layers, front = 0, timer, shown = null, cycleIndex = 0;

function ensureLayers() {
  if (layers) return layers;
  const root = document.createElement("div");
  root.id = "ss-backdrop";
  root.innerHTML = `<div class="ss-backdrop-layer"></div><div class="ss-backdrop-layer"></div>`;
  document.body.prepend(root);
  layers = [...root.children];
  return layers;
}

function pick() {
  const mode = setting("backdrop") ?? "auto";
  if (mode === "off") return null;
  if (mode === "custom") return setting("backdropImage") || path(ART[currentBook() || 1]);
  if (mode === "cycle") return path(Object.values(ART)[cycleIndex % 6]);
  if (/^book\d$/.test(mode)) return path(ART[mode.slice(4)]);
  return path(ART[currentBook() || 1]);
}

function show(src) {
  const [a, b] = ensureLayers();
  if (src === shown) return;
  shown = src;
  const next = front ? a : b, prev = front ? b : a;
  next.style.backgroundImage = `url("${src}")`;
  next.classList.add("ss-visible");
  prev.classList.remove("ss-visible");
  front = 1 - front;
}

/** Show or hide the background to match the canvas. */
export function refreshBackdrop() {
  if (!document.body) return;
  const src = pick();
  const empty = !canvas?.scene;
  const on = !!src && empty;
  document.documentElement.classList.toggle("ss-backdrop-on", on);
  document.body.classList.toggle("ss-backdrop-on", on);
  if (on) show(src);
  clearInterval(timer); timer = null;
  if (on && setting("backdrop") === "cycle") timer = setInterval(() => { cycleIndex++; refreshBackdrop(); }, 60000);
}

export function registerBackdrop() {
  const soon = () => setTimeout(refreshBackdrop, 50);
  for (const hook of ["ready", "canvasReady", "canvasTearDown", "deleteScene", "updateScene", "createJournalEntry", "deleteJournalEntry"]) Hooks.on(hook, soon);
  Hooks.once("ready", () => setInterval(() => {
    const on = document.body.classList.contains("ss-backdrop-on");
    if (on !== (!!pick() && !canvas?.scene)) refreshBackdrop();
  }, 3000));
}
