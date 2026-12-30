// Small GM buttons on the module's journal pages: read boxed text aloud to chat, and show a picture to the players.
import { MODID, setting, escape, inEveryWindow } from "./common.mjs";

const EDITING = ".ProseMirror, [contenteditable='true'], prose-mirror[open], .editor-content";

function toolbar(...buttons) {
  const bar = document.createElement("div");
  bar.className = "ss-gm-tools";
  bar.append(...buttons);
  return bar;
}

function button(icon, label, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ss-gm-tool";
  b.innerHTML = `<i class="${icon}"></i> ${label}`;
  b.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); onClick(); });
  return b;
}

/** Post a read-aloud box to chat as narration, without its buttons or check links. */
export async function readAloud(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll(".ss-gm-tools").forEach(n => n.remove());
  copy.querySelectorAll("a.ss-dc-check").forEach(a => a.replaceWith(document.createTextNode(a.textContent)));
  return ChatMessage.create({ speaker: { alias: "Narrator" }, content: `<div class="ss-narration">${copy.innerHTML}</div>` });
}

/** Show a picture to every player in a pop-out, the same way the image viewer's "Show to players" does. */
export async function showToPlayers(src, title = "") {
  const ImagePopout = foundry.applications?.apps?.ImagePopout ?? globalThis.ImagePopout;
  try {
    const popout = new ImagePopout({ src, window: { title } });
    if (typeof popout.shareImage === "function") return await popout.shareImage();   // Foundry says so itself
    game.socket.emit("shareImage", { image: src, title });
  } catch (err) {
    console.warn(`${MODID} | falling back to the socket to share an image`, err);
    game.socket.emit("shareImage", { image: src, title });
  }
  ui.notifications.info("Shown to the players.");
}

function decorate(root) {
  if (!game.user?.isGM || setting("gmTools") === false) return;
  root.querySelectorAll?.(".ss-readaloud:not([data-ss-tools])").forEach(el => {
    if (el.closest(EDITING) || el.closest("#chat, .chat-log, .chat-message")) return;
    el.dataset.ssTools = "1";
    el.append(toolbar(button("fa-solid fa-comment", "Read to chat", () => readAloud(el))));
  });
  root.querySelectorAll?.(".ss-art:not([data-ss-tools])").forEach(el => {
    const img = el.querySelector("img");
    if (!img || el.closest(EDITING) || el.closest("#chat, .chat-log, .chat-message")) return;
    el.dataset.ssTools = "1";
    const title = el.querySelector("figcaption")?.textContent?.trim() ?? "";
    el.append(toolbar(button("fa-solid fa-eye", "Show to players", () => showToPlayers(img.getAttribute("src"), title))));
  });
}

export function registerGMTools() {
  Hooks.once("ready", () => inEveryWindow(doc => {
    decorate(doc.body);
    new MutationObserver(records => {
      for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) decorate(n.matches?.(".ss-readaloud, .ss-art") ? n.parentElement ?? n : n);
    }).observe(doc.body, { childList: true, subtree: true });
  }));
}
