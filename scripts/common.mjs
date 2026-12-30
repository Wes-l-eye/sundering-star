// Shared names for The Sundering Star module's scripts.
export const MODID = "sundering-star-ap";
export const BOOKS = { 0: "GM's Campaign Guide", 1: "Book 1: Gutter Stars", 2: "Book 2: The Relic Market", 3: "Book 3: The Enclave Heresy",
  4: "Book 4: The Witches of Dathomir", 5: "Book 5: The Mandalore Gambit", 6: "Book 6: The Sundering Star", 9: "Player's Guide" };

export const setting = key => { try { return game.settings.get(MODID, key); } catch { return undefined; } };

/** Run fn(document) for the main page and for every window an application is detached into. A detached window is a page of
 *  its own, so listeners on the main page never hear it. Covers Foundry's own detaching and the PopOut! module. */
export function inEveryWindow(fn) {
  const seen = new WeakSet();
  const once = doc => { if (doc && !seen.has(doc)) { seen.add(doc); fn(doc); } };
  once(document);
  Hooks.on("openDetachedWindow", (id, win) => once(win.document));
  Hooks.on("PopOut:loaded", (app, node) => once(node?.ownerDocument));
}

/** Highest book (1 to 6) whose journals are in this world, or 0. */
export function currentBook() {
  let book = 0;
  for (const j of game.journal ?? []) {
    const b = Number(j.getFlag(MODID, "book"));
    if (b >= 1 && b <= 6 && b > book) book = b;
  }
  return book;
}

export const escape = s => foundry.utils.escapeHTML ? foundry.utils.escapeHTML(String(s)) : String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
