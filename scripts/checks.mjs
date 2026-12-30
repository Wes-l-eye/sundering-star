// Check buttons: every "DC 15 Perception" in the module's journals becomes a button that posts a check request
// to chat. The request has a Roll button for each skill; a roll uses the SWSE system's own check card.
import { MODID, setting, escape, inEveryWindow } from "./common.mjs";

export const SKILLS = ["Acrobatics", "Climb", "Deception", "Endurance", "Gather Information", "Initiative", "Jump",
  "Knowledge (Bureaucracy)", "Knowledge (Galactic Lore)", "Knowledge (Life Sciences)", "Knowledge (Physical Sciences)",
  "Knowledge (Social Sciences)", "Knowledge (Tactics)", "Knowledge (Technology)", "Mechanics", "Perception", "Persuasion",
  "Pilot", "Ride", "Stealth", "Survival", "Swim", "Treat Injury", "Use Computer", "Use the Force"];
export const ABILITIES = { Strength: "STR", Dexterity: "DEX", Constitution: "CON", Intelligence: "INT", Wisdom: "WIS", Charisma: "CHA" };

const NAMES = [...SKILLS.filter(s => !s.startsWith("Knowledge")), ...Object.keys(ABILITIES)].sort((a, b) => b.length - a.length);
const NAME = `(?:Knowledge \\([A-Za-z ]+\\)|${NAMES.map(n => n.replace(/ /g, "\\s+")).join("|")})`;
const NAME_RE = new RegExp(NAME, "gi");
/** "DC 15", optionally followed by one skill or a list of them ("DC 15 Use Computer or Mechanics"). */
export const DC_PATTERN = new RegExp(`\\bDC\\s?(\\d{1,2})\\b(?:\\s+(${NAME}(?:(?:,\\s*|\\s+or\\s+|\\s*/\\s*)${NAME})*))?`, "gi");

/** The skill or ability names in a piece of text, in their proper spelling. */
export function skillNames(text) {
  const out = [];
  for (const m of `${text ?? ""}`.matchAll(NAME_RE)) {
    const name = canonical(m[0]);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

function canonical(raw) {
  const flat = raw.replace(/\s+/g, " ").trim().toLowerCase();
  return [...SKILLS, ...Object.keys(ABILITIES)].find(n => n.toLowerCase() === flat) ?? null;
}

/** Is this text one of the module's own? Journals from its adventures carry the module's book flag. */
function isModuleDocument(doc) {
  for (let d = doc; d; d = d.parent) {
    if (d.flags?.[MODID] !== undefined && Object.keys(d.flags[MODID] ?? {}).length) return true;
    if ((d.pack ?? d.compendium?.collection ?? "").startsWith(`${MODID}.`)) return true;
  }
  return false;
}

function enrichDC(match, options) {
  if (setting("dcButtons") === false) return null;
  if (!setting("dcEverywhere") && !isModuleDocument(options?.relativeTo)) return null;
  const a = document.createElement("a");
  a.classList.add("ss-dc-check");
  a.dataset.dc = match[1];
  a.dataset.skills = skillNames(match[2]).join("|");
  a.dataset.tooltip = "Post this check to chat (Alt-click: roll it now for the selected tokens)";
  a.innerHTML = `<i class="fa-solid fa-dice-d20"></i>${escape(match[0])}`;
  return a;
}

/** A DC with no skill after it takes its skill from the sentence around it: "a DC 20 Fortitude check (Endurance)",
 *  an exposure check (Endurance, as the Hollowing rules say), or else the last skill named before it in the paragraph,
 *  as in "a Perception check (DC 15)". */
export function inferSkills(before, after) {
  const paren = /^[^.;(]{0,30}\(([^)]+)\)/.exec(after ?? "");
  const inParen = paren ? skillNames(paren[1]) : [];
  if (inParen.length) return inParen.slice(0, 1);
  const sentence = `${before ?? ""}`.split(/[.!?:]\s/).at(-1);
  if (/hollowing|exposure/i.test(sentence) && !skillNames(sentence).length) return ["Endurance"];
  const named = skillNames(before);
  return named.length ? [named.at(-1)] : [];
}

function skillsFor(el) {
  const listed = (el.dataset.skills || "").split("|").filter(Boolean);
  if (listed.length) return listed;
  const block = el.closest("p, li, td, th, div, section") ?? el.parentElement;
  if (!block) return [];
  const before = document.createRange(), after = document.createRange();
  before.setStart(block, 0); before.setEndBefore(el);
  after.setStartAfter(el); after.setEnd(block, block.childNodes.length);
  return inferSkills(before.toString(), after.toString());
}

// ---------- rolling ----------

let systemCheck;
/** The SWSE system's own rollCheck, which posts its check card and marks success against a DC. */
async function swseRollCheck() {
  if (systemCheck === undefined) {
    try { systemCheck = (await import(foundry.utils.getRoute(`systems/${game.system.id}/module/roll/check.mjs`))).rollCheck ?? null; }
    catch (err) { console.warn(`${MODID} | could not load the system's check roll; using plain rolls`, err); systemCheck = null; }
  }
  return systemCheck;
}

const squash = s => `${s ?? ""}`.toLowerCase().replace(/[^a-z]/g, "");

/** The SWSE roll variable for a skill or ability on this actor, like "@Perception" or "@STRROLL". */
function variableFor(actor, name) {
  if (ABILITIES[name]) return `@${ABILITIES[name]}ROLL`;
  const vars = actor.resolvedVariables;
  if (!vars) return null;
  const direct = actor.cleanSkillName ? `@${actor.cleanSkillName(name)}` : null;
  if (direct && vars.has(direct)) return direct;
  const want = squash(name);
  for (const [key, label] of actor.resolvedLabels ?? []) if (squash(label) === want && vars.has(key)) return key;
  for (const key of vars.keys()) if (squash(key) === want || squash(key) === squash(name.replace("Knowledge ", "K"))) return key;
  return null;
}

/** Roll one actor's check against the DC. With the DC hidden, the roll card carries the DC in a flag and only the GM's
 *  screen shows the verdict (a whisper would also show to the player who sent it). */
export async function rollCheckFor(actor, name, dc, { hidden = false, skipDialog = false } = {}) {
  const variable = variableFor(actor, name);
  const formula = variable ? actor.resolvedVariables.get(variable) : null;
  if (!formula) {
    ui.notifications.warn(`${actor.name} has no ${name} to roll.`);
    return null;
  }
  const secret = hidden && Number.isFinite(dc) ? { [MODID]: { hiddenDC: dc } } : null;
  const rollCheck = await swseRollCheck();
  let roll, message;
  if (rollCheck) {
    const result = await rollCheck({ actor, title: name, formula: `${formula}`, modifiers: actor.resolvedModifiers?.get(variable) ?? [],
      notes: actor.resolvedNotes?.get(variable) ?? [], dc: hidden ? undefined : dc, skipDialog });
    roll = result?.roll; message = result?.message;
    if (secret && message?.update) await message.update({ flags: secret });
  } else {
    roll = await new Roll(`${formula}`).evaluate();
    const verdict = !hidden && Number.isFinite(dc) ? ` (DC ${dc}: ${roll.total >= dc ? "success" : "failure"})` : "";
    message = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: `${name} check${verdict}`, flags: secret ?? {} });
  }
  return roll;
}

/** Who rolls when this user presses a Roll button: their selected tokens, or else their own character. */
function rollers() {
  const tokens = canvas?.tokens?.controlled?.map(t => t.actor).filter(a => a?.isOwner) ?? [];
  if (tokens.length) return [...new Set(tokens)];
  if (game.user.character) return [game.user.character];
  return [];
}

async function rollForUser(name, dc, hidden, skipDialog = false) {
  const actors = rollers();
  if (!actors.length) return ui.notifications.warn(game.user.isGM ? "Select the tokens that should roll." : "Select your token, or pick a character in your player settings.");
  for (const actor of actors) await rollCheckFor(actor, name, dc, { hidden, skipDialog });
}

// ---------- the check request card ----------

/** Post a check request: a card with the DC and a Roll button for each skill. */
export async function requestCheck({ dc, skills = [], label } = {}) {
  dc = Number(dc);
  const hidden = setting("showDCs") === false;
  const title = label || (skills.length ? `${skills.join(" or ")} check` : "Check");
  const buttons = skills.length
    ? skills.map(s => `<button type="button" data-ss-roll="${escape(s)}"><i class="fa-solid fa-dice-d20"></i> ${escape(s)}</button>`).join("")
    : `<select name="ss-skill">${[...SKILLS, ...Object.keys(ABILITIES)].map(s => `<option>${escape(s)}</option>`).join("")}</select>`
      + `<button type="button" data-ss-roll=""><i class="fa-solid fa-dice-d20"></i> Roll</button>`;
  const shownDC = Number.isFinite(dc) && !hidden ? `<span class="ss-check-dc">DC ${dc}</span>` : "";
  return ChatMessage.create({
    speaker: { alias: "The Sundering Star" },
    content: `<div class="ss-check-request"><header><i class="fa-solid fa-dice-d20"></i> <span class="ss-check-title">${escape(title)}</span>${shownDC}</header>`
      + `<div class="ss-check-buttons">${buttons}</div><p class="ss-check-hint">Select your token, then press a button to roll.</p></div>`,
    flags: { [MODID]: { request: { dc: Number.isFinite(dc) ? dc : null, skills, hidden } } },
  });
}

/** A small window to pick a skill and a DC, then post the request. */
export async function requestCheckDialog() {
  const { DialogV2 } = foundry.applications.api;
  const options = [...SKILLS, ...Object.keys(ABILITIES)].map(s => `<option>${escape(s)}</option>`).join("");
  const picked = await DialogV2.prompt({
    window: { title: "Request a check" },
    content: `<div class="form-group"><label>Skill</label><select name="skill">${options}</select></div>`
      + `<div class="form-group"><label>DC</label><input type="number" name="dc" value="15" min="0" max="60"></div>`,
    ok: { label: "Post to chat", callback: (event, button) => ({ skill: button.form.elements.skill.value, dc: Number(button.form.elements.dc.value) }) },
    rejectClose: false,
  });
  if (picked) return requestCheck({ dc: picked.dc, skills: [picked.skill] });
}

export function registerChecks() {
  CONFIG.TextEditor.enrichers.push({ id: `${MODID}-dc`, pattern: DC_PATTERN, enricher: enrichDC });

  // Journal buttons. One listener for each window, so it works however the journal was drawn.
  inEveryWindow(doc => doc.addEventListener("click", event => {
    const el = event.target.closest?.("a.ss-dc-check");
    if (!el) return;
    event.preventDefault(); event.stopPropagation();
    const dc = Number(el.dataset.dc), skills = skillsFor(el);
    // Players roll their own character straight away; the GM posts a request, or rolls for the selected tokens with Alt.
    const hidden = setting("showDCs") === false;
    if (game.user.isGM && event.altKey && skills.length === 1) return rollForUser(skills[0], dc, hidden, true);
    if (!game.user.isGM && skills.length === 1) return rollForUser(skills[0], dc, hidden);
    requestCheck({ dc, skills });
  }, true));

  Hooks.on("renderChatMessageHTML", (message, html) => {
    const secret = message.getFlag?.(MODID, "hiddenDC");
    if (Number.isFinite(secret) && game.user.isGM && message.rolls?.length) {
      const total = message.rolls[0].total, ok = total >= secret;
      const content = html.querySelector(".message-content") ?? html;
      content.insertAdjacentHTML("beforeend", `<p class="ss-gm-verdict"><i class="fa-solid fa-eye-slash"></i> GM only: ${total} against DC ${secret}, `
        + `<b class="${ok ? "ss-pass" : "ss-fail"}">${ok ? "success" : "failure"}</b></p>`);
    }
    const req = message.getFlag?.(MODID, "request");
    if (!req) return;
    if (req.hidden && game.user.isGM && Number.isFinite(req.dc)) {
      html.querySelector(".ss-check-request header")?.insertAdjacentHTML("beforeend", `<span class="ss-check-dc ss-gm-only">DC ${req.dc}</span>`);
    }
    html.querySelectorAll("[data-ss-roll]").forEach(btn => btn.addEventListener("click", event => {
      event.preventDefault();
      const name = btn.dataset.ssRoll || html.querySelector("select[name=ss-skill]")?.value;
      if (name) rollForUser(name, Number.isFinite(req.dc) ? req.dc : undefined, !!req.hidden);
    }));
  });
}
