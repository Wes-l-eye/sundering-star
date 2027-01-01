// The Sundering Star module: setup helpers for the SWSE system.
import { MODID, BOOKS, escape } from "./common.mjs";
import { registerChecks, requestCheck, requestCheckDialog, rollCheckFor } from "./checks.mjs";
import { registerBackdrop, refreshBackdrop, BACKDROP_CHOICES } from "./backdrop.mjs";
import { registerGMTools, readAloud, showToPlayers } from "./gm-tools.mjs";
import { registerSetupGuide, openSetupGuide, hooksState } from "./setup-guide.mjs";
const KEEP_TYPES = ["weapon", "armor", "equipment", "beastAttack"];
const ENSURE_PACKS = { feat: "sagaedition.feats", talent: "sagaedition.talents", forcePower: "sagaedition.force-powers",
  forceSecret: "sagaedition.force-secrets", forceTechnique: "sagaedition.force-techniques" };

function splitPayload(name) {
  const m = /^(.*) \((.*)\)$/.exec(name || "");
  return m ? { base: m[1], payload: m[2] } : { base: name, payload: null };
}

function hasItem(actor, p) {
  const { base, payload } = splitPayload(p.name);
  return actor.items.some(i => {
    if (i.name === p.name || i.system?.displayName === p.name || i.system?.finalName === p.name) return true;
    if (payload && i.name === base) return JSON.stringify(i.system ?? {}).includes(payload);
    return false;
  });
}

/** Add any feat, talent or Force power from the stored list that the builder skipped. */
async function ensureProvided(actor, provided) {
  const missing = provided.filter(p => ENSURE_PACKS[p.type] && !hasItem(actor, p));
  const created = [];
  for (const p of missing) {
    const pack = game.packs.get(ENSURE_PACKS[p.type]);
    if (!pack) continue;
    const index = await pack.getIndex();
    const { base, payload } = splitPayload(p.name);
    const entry = index.find(e => e.name === p.name) ?? index.find(e => e.name === base);
    if (!entry) continue;
    const doc = await pack.getDocument(entry._id);
    let data = doc.toObject();
    delete data._id;
    if (payload && entry.name === base) {
      data = JSON.parse(JSON.stringify(data).replaceAll("#payload#", payload));
      data.system.selectedChoices = [payload];
      data.system.displayName = p.name;
      data.system.choices = [];
    }
    created.push(data);
  }
  if (created.length) await actor.createEmbeddedDocuments("Item", created);
  return created.length;
}

let finalizing = Promise.resolve();
/** Finalize the NPCs, one run at a time: a second request waits its turn, then builds whatever is still left. */
function finalizeNPCs(options) {
  return finalizing = finalizing.catch(() => {}).then(() => buildNPCs(options));
}

/** Rebuild imported Sundering Star NPCs through the SWSE system's own character builder,
 *  so every class, feat, talent and species feature is linked on the sheet. Keeps actor ids,
 *  so scene tokens stay attached. */
async function buildNPCs({ force = false } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("Only the GM can finalize NPCs.");
  const actors = game.actors.filter(a => a.getFlag(MODID, "npcId") && (force || !a.getFlag(MODID, "built")));
  if (!actors.length) return ui.notifications.info("Sundering Star: no NPCs need finalizing.");
  ui.notifications.info(`Sundering Star: finalizing ${actors.length} NPCs. This can take a minute.`);
  let done = 0; const failed = [];
  for (const actor of actors) {
    try {
      // Each step below would also rebuild every placed token of this NPC. Hold that back until the last update.
      Object.defineProperty(actor, "_updateDependentTokens", { value: () => {}, configurable: true });
      const provided = foundry.utils.deepClone(actor.getFlag(MODID, "providedItems") || []);
      const size = actor.getFlag(MODID, "size") || "Medium";
      const answers = actor.getFlag(MODID, "generalAnswers") || [size];
      const keep = actor.items.filter(i => KEEP_TYPES.includes(i.type)).map(i => i.name);
      const remove = actor.items.filter(i => !KEEP_TYPES.includes(i.type)).map(i => i.id);
      if (remove.length) await actor.deleteEmbeddedDocuments("Item", remove);
      const toAdd = provided.filter(p => !(p.type === "item" && keep.includes(p.name)));
      // armor proficiencies go first, in their own step, so a species that grants Medium finds Light already there
      const first = toAdd.filter(p => /^Armor Proficiency/.test(p.name));
      const rest = toAdd.filter(p => !first.includes(p));
      const opts = { skipPrerequisite: true, generalAnswers: answers, isUpload: true, suppressWarnings: true };
      actor.suppressDialog = true;
      if (first.length) {
        await actor.addItems({ ...opts, items: first });
        await actor.prepareData();
      }
      actor.skipPrepare = true;
      await actor.addItems({ ...opts, items: rest });
      actor.suppressDialog = false; actor.skipPrepare = false;
      await ensureProvided(actor, provided);
      await actor.update({
        "system.forcePoints": Number(actor.getFlag(MODID, "forcePoints") || 0),
        "system.changes": actor.getFlag(MODID, "changes") || [],
        "system.settings.isNPC": true, "prototypeToken.actorLink": false,
      });
      // Tokens from before NPCs were marked may still share the actor's hit points.
      for (const scene of game.scenes) {
        const shared = scene.tokens.filter(t => t.actorId === actor.id && t.actorLink).map(t => ({ _id: t.id, actorLink: false }));
        if (shared.length) await scene.updateEmbeddedDocuments("Token", shared);
      }
      await actor.prepareData();
      delete actor._updateDependentTokens;
      await actor.setFlag(MODID, "built", true); // refreshes the tokens once, with everything in place
      done++;
    } catch (err) {
      console.error(`${MODID} | could not finalize ${actor.name}`, err);
      failed.push(actor.name);
      actor.suppressDialog = false; actor.skipPrepare = false;
    } finally {
      delete actor._updateDependentTokens;
    }
  }
  ui.notifications.info(`Sundering Star: finalized ${done} NPCs.` + (failed.length ? ` Failed: ${failed.join(", ")} (see console).` : ""));
}

function skillBonus(actor, name) {
  const skills = actor?.system?.skills ?? {};
  const key = Object.keys(skills).find(k => k.toLowerCase() === name.toLowerCase());
  const s = key ? skills[key] : null;
  return Number(s?.value ?? s?.total ?? 0);
}

/** Roll the Hollowing exposure check (Endurance) for each selected token. */
async function hollowingCheck(dc = 15) {
  const tokens = canvas.tokens.controlled;
  if (!tokens.length) return ui.notifications.warn("Select the tokens to check.");
  for (const t of tokens) {
    const bonus = skillBonus(t.actor, "Endurance");
    const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
    const ok = roll.total >= dc;
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ token: t.document }),
      flavor: `<b>Hollowing exposure</b> (Endurance DC ${dc}): ${ok ? "resists"
        : "<span class='ss-fail'>fails. Move this character −1 step on the condition track; the step is persistent until a full day out of exposure.</span>"}` });
  }
}

async function askDC() {
  const { DialogV2 } = foundry.applications.api;
  return DialogV2.prompt({
    window: { title: "Hollowing exposure" },
    content: '<p>DC: <select name="dc"><option>15</option><option>20</option><option>25</option></select></p>',
    ok: { callback: (event, button) => Number(button.form.elements.dc.value) },
  });
}

/** The module's music playlist, once an adventure has been imported. */
const musicList = () => game.playlists.find(p => p.getFlag(MODID, "music"));

/** Add the module's playlists to the world the first time a book is imported. They are not part of the adventures,
 *  because every book after the first would then ask to overwrite them, and undo the GM's own changes. */
async function addPlaylists() {
  const pack = game.packs.get(`${MODID}.ss-playlists`);
  const missing = (await pack.getDocuments()).filter(p => !game.playlists.has(p.id)).map(p => game.playlists.fromCompendium(p, { keepId: true }));
  if (!missing.length) return;
  await foundry.documents.Playlist.implementation.createDocuments(missing, { keepId: true });
  game.scenes.forEach(s => s.reset());   // the maps can only find their track now
}

/** Put a freshly imported book's journal in the one folder all the books share. The folder is not part of the adventures,
 *  because every book after the first would then ask to overwrite it. Then offer to clear away the many small journals
 *  that versions before 1.7.0 made of the same book. */
async function arrangeJournals(book) {
  const ours = game.journal.filter(j => Number(j.getFlag(MODID, "book")) === book);
  const isNew = j => j.getFlag(MODID, "whole") || j.getFlag(MODID, "tracker");
  let folder = game.folders.find(f => f.type === "JournalEntry" && f.getFlag(MODID, "books"));
  folder ??= await Folder.implementation.create({ name: "The Sundering Star", type: "JournalEntry", color: "#3a1f1f", sorting: "m", flags: { [MODID]: { books: true } } });
  const loose = ours.filter(j => isNew(j) && !j.folder);
  await JournalEntry.implementation.updateDocuments(loose.map(j => ({ _id: j.id, folder: folder.id })));

  const old = ours.filter(j => !isNew(j) && /^\d\.\d\d /.test(j.name));
  if (!old.length || !ours.some(j => j.getFlag(MODID, "whole"))) return;
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: "The Sundering Star" },
    content: `<p>${escape(BOOKS[book])} is now one journal with all of its pages. Delete the ${old.length} separate journals an older version made of it?</p>`
      + "<p>Choose No if you wrote notes in them.</p>",
    rejectClose: false,
  });
  if (!yes) return;
  const folders = new Set(old.map(j => j.folder).filter(f => f && f !== folder));
  await JournalEntry.implementation.deleteDocuments(old.map(j => j.id));
  for (const f of folders) if (!f.contents.length && !f.children.length) await f.delete();
}

/** Play one track of the music playlist and stop the others. Without a track, stop them all. */
async function playOnly(list, id) {
  await list.update({ playing: !!id, sounds: list.sounds.map(s => ({ _id: s.id, playing: s.id === id, pausedTime: null })) });
}

// Combat on one of the module's maps starts that map's battle track.
Hooks.on("combatStart", combat => {
  if (!game.user.isGM || !game.settings.get(MODID, "battleMusic")) return;
  const scene = combat.scene ?? game.scenes.active;
  const track = scene?.active && scene.getFlag(MODID, "battle"), list = musicList();
  if (track && list?.sounds.has(track)) playOnly(list, track);
});

// When the combat ends, the map's own track comes back, unless the GM has already changed the music.
Hooks.on("deleteCombat", combat => {
  if (!game.users.activeGM?.isSelf || !combat.started || !game.settings.get(MODID, "battleMusic")) return;
  const scene = combat.scene ?? game.scenes.active, list = musicList(), track = scene?.getFlag(MODID, "battle");
  if (!scene?.active || !track || !list?.sounds.get(track)?.playing) return;
  playOnly(list, scene.playlist === list ? scene.playlistSound?.id : null);
});

Hooks.once("init", () => {
  game.settings.register(MODID, "battleMusic", { name: "Battle music", scope: "world", config: true, type: Boolean, default: true,
    hint: "When combat starts on a Sundering Star map, switch to that map's battle music, and back again when the combat ends." });
  game.settings.register(MODID, "backdrop", { name: "Background when no scene is shown", scope: "world", config: true, type: String,
    choices: BACKDROP_CHOICES, default: "auto", onChange: () => refreshBackdrop(),
    hint: "A painting from the campaign fills the table whenever no scene is on the canvas. The current book's picture follows the latest book you imported." });
  game.settings.register(MODID, "backdropImage", { name: "Your own background picture", scope: "world", config: true, type: String,
    filePicker: "image", default: "", onChange: () => refreshBackdrop(), hint: "Used when the background is set to My own picture." });
  game.settings.register(MODID, "dcButtons", { name: "Check buttons on DCs", scope: "world", config: true, type: Boolean, default: true,
    requiresReload: true, hint: "Every DC in the module's journals becomes a button that posts the check to chat, with a Roll button for the players." });
  game.settings.register(MODID, "dcEverywhere", { name: "Check buttons in every journal", scope: "world", config: true, type: Boolean, default: false,
    requiresReload: true, hint: "Also turn DCs into buttons in journals and items that don't come from this module." });
  game.settings.register(MODID, "showDCs", { name: "Players see the DC", scope: "world", config: true, type: Boolean, default: true,
    hint: "Show the DC on check requests and roll results. When off, only the GM is told whether each roll beat it." });
  game.settings.register(MODID, "gmTools", { name: "Journal buttons for the GM", scope: "client", config: true, type: Boolean, default: true,
    hint: "Read to chat on boxed text and Show to players on pictures in the module's journals." });

  registerSetupGuide();
  registerChecks();
  registerBackdrop();
  registerGMTools();
  game.modules.get(MODID).api = { finalizeNPCs, hollowingCheck, askDC, addPlaylists, openSetupGuide, requestCheck, requestCheckDialog,
    rollCheckFor, readAloud, showToPlayers, refreshBackdrop };
});

Hooks.on("importAdventure", (adventure) => {
  if (!game.user.isGM) return;
  if (adventure?.flags?.[MODID]?.book === undefined) return;
  // Read this now: the guide clears it as soon as the import itself is done. It waits for the work that follows.
  const guided = hooksState.guidedImport, work = afterImport(guided, Number(adventure.flags[MODID].book));
  if (guided) hooksState.afterImport = work;
});

async function afterImport(guided, book) {
  await addPlaylists().catch(err => console.error(`${MODID} | could not add the playlists`, err));
  await arrangeJournals(book).catch(err => console.error(`${MODID} | could not arrange the journals`, err));
  refreshBackdrop();
  // From the setup guide the GM has already said yes to building the NPCs.
  if (guided) return finalizeNPCs();
  const { DialogV2 } = foundry.applications.api;
  const yes = await DialogV2.confirm({
    window: { title: "The Sundering Star" },
    content: "<p>Finalize the imported NPCs now? This links each NPC's classes, feats and talents through the SWSE character builder.</p>",
  });
  if (yes) return finalizeNPCs();
}
