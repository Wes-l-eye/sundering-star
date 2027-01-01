// The setup guide: a short walk through first-time setup that opens once, for the GM, when the module is first
// turned on in a world. It can be opened again from the module settings, the Journal tab or the Setup Guide macro.
import { MODID, BOOKS, setting, escape } from "./common.mjs";
import { BACKDROP_CHOICES, refreshBackdrop } from "./backdrop.mjs";

const { ApplicationV2 } = foundry.applications.api;
const STEPS = ["Welcome", "Import", "Music and NPCs", "Table", "Running it"];
export const hooksState = { guidedImport: false, afterImport: null };

const bookImported = b => game.journal.some(j => Number(j.getFlag(MODID, "book")) === b);
const npcsWaiting = () => game.actors.filter(a => a.getFlag(MODID, "npcId") && !a.getFlag(MODID, "built")).length;

export class SetupGuide extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ss-setup-guide",
    classes: ["ss-setup-guide"],
    window: { title: "The Sundering Star: Setup Guide", icon: "fa-solid fa-jedi", resizable: true },
    position: { width: 620, height: "auto" },
    actions: {
      step: SetupGuide.#onStep, importBook: SetupGuide.#onImport, openImporter: SetupGuide.#onOpenImporter,
      playlists: SetupGuide.#onPlaylists, finalize: SetupGuide.#onFinalize, sharePlayers: SetupGuide.#onShare,
      openJournal: SetupGuide.#onOpenJournal, finish: SetupGuide.#onFinish,
    },
  };

  step = 0;
  busy = false;

  async _prepareContext() {
    const pack = game.packs.get(`${MODID}.ss-adventures`);
    const index = pack ? await pack.getIndex({ fields: ["flags"] }) : [];
    const books = [...index].map(e => ({ id: e._id, name: e.name, book: Number(e.flags?.[MODID]?.book) }))
      .sort((a, b) => (a.book === 9 ? -1 : b.book === 9 ? 1 : a.book - b.book));
    return { books };
  }

  async _renderHTML(context) {
    const nav = STEPS.map((s, i) => `<li class="${i === this.step ? "active" : i < this.step ? "done" : ""}">${i + 1}. ${s}</li>`).join("");
    const body = this[`_step${this.step}`](context);
    const back = this.step > 0 ? `<button type="button" data-action="step" data-delta="-1"><i class="fa-solid fa-arrow-left"></i> Back</button>` : "<span></span>";
    const next = this.step < STEPS.length - 1
      ? `<button type="button" class="ss-primary" data-action="step" data-delta="1">Next <i class="fa-solid fa-arrow-right"></i></button>`
      : `<button type="button" class="ss-primary" data-action="finish"><i class="fa-solid fa-check"></i> Finish</button>`;
    return `<ol class="ss-steps">${nav}</ol><section class="ss-step">${body}</section><footer class="ss-guide-footer">${back}${next}</footer>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _step0() {
    const sys = game.system, mod = game.modules.get(MODID);
    const okSystem = sys.id === "sagaedition";
    const sysNote = okSystem
      ? (foundry.utils.isNewerVersion("14.3.1", sys.version) ? `<p class="ss-warn">Your Star Wars Saga Edition system is ${escape(sys.version)}. The module is built for 14.3.1 or later, so update the system first.</p>`
        : `<p class="ss-ok"><i class="fa-solid fa-circle-check"></i> Star Wars Saga Edition ${escape(sys.version)} is ready.</p>`)
      : `<p class="ss-warn">This world uses ${escape(sys.title ?? sys.id)}. The Sundering Star needs a world that uses the Star Wars Saga Edition system.</p>`;
    return `<h2>Welcome to The Sundering Star</h2>
      <p>A six-book adventure path for levels 1 to 20, set in the Old Sith Wars. This guide takes a few minutes and sets the world up for your first session.</p>
      ${sysNote}
      <p>You'll import the guides and Book 1, add the music, build the NPCs and choose a few table settings. You can open this guide again at any time from the module settings, the Journal tab or the <b>Sundering Star: Setup Guide</b> macro.</p>
      <p class="ss-small">Module version ${escape(mod?.version ?? "")}.</p>`;
  }

  _step1({ books }) {
    const rows = books.map(b => {
      const done = bookImported(b.book);
      const label = BOOKS[b.book] ?? b.name;
      const tip = b.book === 9 ? "For the players: the setting and character options, no spoilers." : b.book === 0 ? "Start here: the secret history, the cast and the campaign's rules." : b.book === 1 ? "Levels 1 to 4. Your first sessions." : "Import when the party gets there.";
      return `<tr><td><b>${escape(label)}</b><div class="ss-small">${tip}</div></td>
        <td class="ss-status">${done ? '<i class="fa-solid fa-circle-check"></i> In the world' : ""}</td>
        <td><button type="button" data-action="importBook" data-id="${b.id}" ${this.busy ? "disabled" : ""}>${done ? "Import again" : "Import"}</button></td></tr>`;
    }).join("");
    return `<h2>Import the books</h2>
      <p>Import the Player's Guide, the GM's Campaign Guide and Book 1 now. The other books can wait until the party reaches them. Each import brings that book's journals, maps, NPCs, items and tables.</p>
      <table class="ss-books">${rows}</table>
      <p class="ss-small">Importing a book again replaces that book's journals, maps and NPCs with fresh copies; anything you made yourself stays. <a data-action="openImporter">Open the compendium</a> to pick parts of a book by hand.</p>`;
  }

  _step2() {
    const pack = game.packs.get(`${MODID}.ss-playlists`);
    const lists = pack ? [...pack.index].filter(e => game.playlists.has(e._id)).length : 0;
    const allLists = pack?.index.size ?? 0;
    const waiting = npcsWaiting();
    return `<h2>Music and NPCs</h2>
      <p><b>Music.</b> Two playlists hold fifteen original tracks and seven sound effects. Each map starts its own track when you activate it, and combat brings in battle music.</p>
      <p>${lists && lists >= allLists ? '<i class="fa-solid fa-circle-check"></i> The playlists are in the world.' : "The playlists aren't in the world yet."}
        ${lists && lists >= allLists ? "" : '<button type="button" data-action="playlists">Add the playlists</button>'}</p>
      <p><b>NPCs.</b> Each book's characters are finalized through the SWSE character builder, so their classes, feats and talents are linked on the sheet. Do this after every import.</p>
      <p>${this.busy ? '<i class="fa-solid fa-spinner fa-spin"></i> Finalizing the NPCs. This can take a minute.' : waiting ? `${waiting} imported NPCs still need finalizing.
        <button type="button" data-action="finalize">Finalize NPCs now</button>` : '<i class="fa-solid fa-circle-check"></i> Every imported NPC is finalized.'}</p>`;
  }

  _step3() {
    const sel = (key, choices) => `<select name="${key}">${Object.entries(choices).map(([v, l]) => `<option value="${v}" ${setting(key) === v ? "selected" : ""}>${escape(l)}</option>`).join("")}</select>`;
    const box = key => `<input type="checkbox" name="${key}" ${setting(key) ? "checked" : ""}>`;
    const pg = game.journal.filter(j => Number(j.getFlag(MODID, "book")) === 9);
    const shared = pg.length && pg.every(j => j.ownership.default >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER);
    return `<h2>Your table</h2>
      <form class="ss-settings">
        <div class="form-group"><label>Background when no scene is shown</label>${sel("backdrop", BACKDROP_CHOICES)}</div>
        <div class="form-group ss-own-picture" ${setting("backdrop") === "custom" ? "" : "hidden"}><label>Your own background picture</label><file-picker name="backdropImage" type="image" value="${escape(setting("backdropImage") ?? "")}"></file-picker></div>
        <div class="form-group"><label>Battle music on the module's maps</label>${box("battleMusic")}</div>
        <div class="form-group"><label>Check buttons on every DC in the journals</label>${box("dcButtons")}</div>
        <div class="form-group"><label>Players see the DC on check requests</label>${box("showDCs")}</div>
        <div class="form-group"><label>Read-aloud and Show to players buttons in journals</label>${box("gmTools")}</div>
      </form>
      <p><b>Player's Guide.</b> ${pg.length ? (shared ? '<i class="fa-solid fa-circle-check"></i> Your players can read it.' : "Your players can't open it yet.") : "Import it first (step 2)."}
        ${pg.length && !shared ? '<button type="button" data-action="sharePlayers">Let players read it</button>' : ""}</p>`;
  }

  _step4() {
    const guides = game.journal.filter(j => Number(j.getFlag(MODID, "book")) === 0);
    const guide = guides.find(j => j.getFlag(MODID, "whole")) ?? guides[0];
    return `<h2>Running the campaign</h2>
      <ul class="ss-tips">
        <li><b>Checks.</b> Every DC in the journals is a button. Press it to post the check to chat; players press Roll on the card and the result shows against the DC. Alt-click rolls it straight away, with no roll window, for the tokens you have selected.</li>
        <li><b>Read-aloud text.</b> Boxed text has a <i>Read to chat</i> button that posts it as narration.</li>
        <li><b>Pictures.</b> Every illustration has a <i>Show to players</i> button.</li>
        <li><b>Macros.</b> The <i>Sundering Star: Macros</i> compendium has Request a Check, Hollowing Check, Faction Standing, Finalize NPCs and this guide.</li>
        <li><b>Between scenes.</b> When no scene is shown, the table shows a painting from the current book.</li>
      </ul>
      <p>${guide ? `<button type="button" data-action="openJournal" data-id="${guide.id}"><i class="fa-solid fa-book-open"></i> Open the GM's Campaign Guide</button>` : "Import the GM's Campaign Guide to read the campaign's secret history and rules first."}</p>`;
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.element.querySelectorAll(".ss-settings [name]").forEach(input => input.addEventListener("change", async () => {
      const value = input.type === "checkbox" ? input.checked : input.value;
      await game.settings.set(MODID, input.name, value);
      if (input.name === "backdrop") this.element.querySelector(".ss-own-picture").hidden = value !== "custom";
    }));
  }

  static async #onStep(event, target) {
    this.step = Math.clamp(this.step + Number(target.dataset.delta), 0, STEPS.length - 1);
    this.render();
  }

  static async #onImport(event, target) {
    const pack = game.packs.get(`${MODID}.ss-adventures`);
    const adventure = await pack?.getDocument(target.dataset.id);
    if (!adventure) return;
    this.busy = true; this.render();
    hooksState.guidedImport = true; hooksState.afterImport = null;
    try {
      if (typeof adventure.import === "function") await adventure.import();
      else adventure.sheet.render(true);
      hooksState.guidedImport = false;
      await hooksState.afterImport;   // the playlists and the NPCs
    } catch (err) {
      console.error(`${MODID} | import failed`, err);
      ui.notifications.error(`Could not import ${adventure.name}. See the console (F12).`);
    } finally {
      hooksState.guidedImport = false;
      this.busy = false;
      this.render();
    }
  }

  static #onOpenImporter() { game.packs.get(`${MODID}.ss-adventures`)?.render(true); }

  static async #onPlaylists() {
    await game.modules.get(MODID).api.addPlaylists();
    this.render();
  }

  static async #onFinalize() {
    this.busy = true; this.render();
    try { await game.modules.get(MODID).api.finalizeNPCs(); }
    finally { this.busy = false; this.render(); }
  }

  static async #onShare() {
    const level = CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
    const updates = game.journal.filter(j => Number(j.getFlag(MODID, "book")) === 9).map(j => ({ _id: j.id, "ownership.default": level }));
    await JournalEntry.implementation.updateDocuments(updates);
    ui.notifications.info("Your players can read the Player's Guide.");
    this.render();
  }

  static #onOpenJournal(event, target) { game.journal.get(target.dataset.id)?.sheet.render(true); }

  static async #onFinish() {
    await game.settings.set(MODID, "setupShown", game.modules.get(MODID).version);
    refreshBackdrop();
    this.close();
  }
}

export function openSetupGuide() {
  const open = foundry.applications.instances?.get("ss-setup-guide");
  return (open ?? new SetupGuide()).render({ force: true });
}

export function registerSetupGuide() {
  game.settings.register(MODID, "setupShown", { scope: "world", config: false, type: String, default: "" });
  game.settings.registerMenu(MODID, "setupGuide", { name: "Setup guide", label: "Open the setup guide", icon: "fa-solid fa-jedi",
    hint: "Walks through importing the books, the music, the NPCs and the table settings.", type: SetupGuide, restricted: true });

  // Once per world, for the GM, the first time the module runs.
  Hooks.once("ready", () => {
    if (!game.user.isGM || game.users.activeGM?.isSelf === false || setting("setupShown")) return;
    game.settings.set(MODID, "setupShown", "opened");
    openSetupGuide();
  });

  // A button at the top of the Journal tab, for the GM.
  Hooks.on("renderJournalDirectory", (app, html) => {
    if (!game.user.isGM) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const header = root?.querySelector(".directory-header");
    if (!header || header.querySelector(".ss-open-guide")) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "ss-open-guide";
    b.innerHTML = '<i class="fa-solid fa-jedi"></i> Sundering Star setup';
    b.addEventListener("click", event => { event.preventDefault(); openSetupGuide(); });
    const actions = header.querySelector(".header-actions");
    if (actions) actions.after(b); else header.prepend(b);
  });
}
