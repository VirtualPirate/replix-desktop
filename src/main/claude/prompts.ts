// Prompts and JSON schemas for the tool-less jobs: plan, chat, reimagine, describe.
import type { Analysis, Brief, Scene, VideoSettings } from "@shared/types";
import type { ChatInput, DescribeInput, PlanInput, ReimagineInput } from "@shared/ipc";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const total = (scenes: { duration: number }[]) => scenes.reduce((t, s) => t + s.duration, 0);

/** What Replix knows about the product, compact enough for every prompt. */
export function productContext(a: Analysis): string {
  const views = a.views
    .map((v) => {
      const targets = v.targets.slice(0, 40).map((t) => `${t.id} (${t.label})`).join(", ");
      return `- ${v.id}: "${v.name}" ${v.path}${v.line ? ` — ${v.line}` : ""}\n  targets: ${targets}\n  default target: ${v.defaultTarget}`;
    })
    .join("\n");
  const features = a.features.filter((f) => !f.hidden).map((f) => `- ${f.starred ? "★ " : ""}${f.name}: ${f.description} (screen: ${a.screens.find((s) => s.id === f.screenId)?.view ?? f.screenId})`).join("\n");
  const workflows = a.workflows.map((w) => `- ${w.name} (${w.steps} steps)`).join("\n");
  return `PRODUCT: ${a.productName}${a.summary ? `, ${a.summary}` : ""} (${a.framework})

VIEWS (the screens Replix can film; a scene's "screen" is one of these ids, its fx.target one of that view's targets):
${views}

FEATURES (★ = the user wants these emphasised):
${features || "- (none listed)"}

WORKFLOWS:
${workflows || "- (none listed)"}`;
}

function sceneList(scenes: Pick<Scene, "title" | "duration" | "narration" | "screen" | "fx">[]): string {
  if (!scenes.length) return "(no scenes yet)";
  return scenes
    .map((s, i) => {
      const f = s.fx;
      const fx = [`zoom ${f.zoom}`, `target ${f.target}`, f.cursor ? `cursor, click ${f.click}` : "no cursor", f.highlight ? "highlight" : "", f.callout ? `callout "${f.calloutText}" ${f.calloutPos}` : "", `transition ${f.transition}`, f.speed !== 1 ? `speed ${f.speed}` : ""]
        .filter(Boolean)
        .join(", ");
      return `[index ${i}] scene ${i + 1} · "${s.title}" · ${s.duration}s · screen ${s.screen}\n  narration: "${s.narration}"\n  fx: ${fx}`;
    })
    .join("\n");
}

const TONES: Record<VideoSettings["tone"], string> = {
  professional: "professional: clear, confident, precise; no exclamation marks",
  friendly: "friendly: warm, plain words, talks to the viewer as \"you\"",
  energetic: "energetic: short punchy lines, momentum, active verbs",
};

const CRAFT = `HOW A GOOD STORYBOARD LOOKS
- Arc: open on the product's most representative screen with a line that names the product; each middle scene shows ONE feature or step, in an order that makes sense (follow the real workflow for a how-to); close on a screen that shows the payoff, with a line like "<Product>. <what it is>." or a call to action.
- Narration: exactly one sentence per scene, in the product's own voice, present tense, concrete (name the real thing on screen). It must fit the scene: at most 2.5 words per second of duration. No hype ("revolutionary", "seamless", "supercharge"), no "In this video".
- Titles: 2–5 words, sentence case, no trailing period ("Assign and schedule", "Close on reports").
- Durations: whole seconds, 3–20 each, summing to the requested length, varied by what the scene shows (a scene with an action or a lot to read gets more time than a quick cut). Typical: 15s → 3 scenes, 30s → 4, 45s → 5, 60s → 6, 90s → 7–8.
- fx, chosen per scene, varied across the video:
  - zoom: "gentle" for most, "strong" when one small element is the point, "off" for a wide establishing shot.
  - target: the element the narration talks about; it MUST be one of that view's targets.
  - cursor + click ("ripple" or "ring") when the scene is about doing something (pressing, opening, adding); no cursor for an overview or the opening shot.
  - highlight: true when the scene is about one element and the rest should dim.
  - callout: 1–2 per video at most, 2–4 words ("Assign in one click"), calloutPos "auto" (or "bottom" on the closing scene).
  - transition (how the scene leaves): mix "fade", "slide", "cut", "zoom" — never the same for every scene; "cut" for fast teasers.
  - speed: 1.
- Use each view at most twice unless the brief is about that screen.

EXAMPLE (for a different product, Taskly, a 60s tour):
1. "Open on the dashboard" 8s dashboard — "This is Taskly. Everything your team is working on, in one calm view." zoom gentle, no cursor, transition fade
2. "Jump into a project" 10s board — "Every project gets a board, so progress is visible without a meeting." zoom strong, cursor+ripple, highlight, transition slide
3. "Assign and schedule" 12s task — "Give each task an owner and a date. Taskly handles the reminders." zoom gentle, cursor+ring, callout "Assign in one click", transition cut
4. "Plan on the timeline" 12s timeline — "The timeline shows how the next few weeks fit together." cursor+ripple, transition zoom
5. "Start a new project" 8s new-project — "New work starts from a template in a couple of clicks." zoom gentle, cursor+ripple, highlight, transition fade
6. "Close on reports" 10s reports — "Taskly. Project management for small teams." callout "Ship with confidence" bottom, transition cut`;

/* ---------------- schemas ---------------- */

const fxSchema = {
  type: "object",
  properties: {
    zoom: { enum: ["off", "gentle", "strong"] },
    target: { type: "string" },
    cursor: { type: "boolean" },
    click: { enum: ["none", "ripple", "ring"] },
    highlight: { type: "boolean" },
    callout: { type: "boolean" },
    calloutText: { type: "string" },
    calloutPos: { enum: ["auto", "top", "bottom"] },
    transition: { enum: ["cut", "fade", "slide", "zoom"] },
    speed: { type: "number" },
  },
  required: ["zoom", "target", "cursor", "click", "highlight", "callout", "calloutText", "calloutPos", "transition", "speed"],
  additionalProperties: false,
};
const sceneSchema = (a: Analysis) => ({
  type: "object",
  properties: {
    title: { type: "string" },
    duration: { type: "integer", minimum: 3, maximum: 20 },
    narration: { type: "string" },
    screen: { enum: a.views.map((v) => v.id) },
    fx: fxSchema,
  },
  required: ["title", "duration", "narration", "screen", "fx"],
  additionalProperties: false,
});

export const SYSTEM = `You are the storyboard writer inside Replix, an app that turns a product's real code into a finished demo video. You plan short product videos scene by scene: each scene films one screen ("view") of the product, with a narration line and camera effects (fx). You only use screens and targets that exist. Answer only with what is asked.`;

/* ---------------- plan ---------------- */

/** "Full product tour · 60s" (a picked suggestion) → that suggestion's full prompt. */
export function expandBrief(b: Brief, a: Analysis): string {
  const label = b.prompt.replace(/\s*·\s*\d+s\s*$/, "").trim();
  const s = a.suggestions.find((x) => x.label.toLowerCase() === label.toLowerCase());
  return s ? s.prompt : b.prompt;
}

export function planPrompt(i: PlanInput) {
  const b = i.brief;
  const seconds = b.seconds ?? 60;
  return {
    prompt: `${productContext(i.analysis)}

BRIEF
- What the user asked for: "${expandBrief(b, i.analysis)}"
- Length: ${seconds}s${b.seconds ? "" : " (not set; use about 60s)"}
- Purpose: ${b.purpose ?? "Product tour"}
- Format: ${b.format}${b.format !== "16:9" ? " (a narrow frame: use zoom on most scenes so the target fills it)" : ""}
- Narration tone: ${TONES[i.settings.tone] ?? TONES.friendly}

${CRAFT}

Write the storyboard for this brief. Durations must sum to ${seconds}s.`,
    schema: { type: "object", properties: { scenes: { type: "array", minItems: 2, maxItems: 10, items: sceneSchema(i.analysis) } }, required: ["scenes"], additionalProperties: false },
  };
}

/* ---------------- chat ---------------- */

export const CHAT_SYSTEM = `You are Replix's assistant in the chat next to a demo video's storyboard. Replix turns a product's real code into a finished demo video; the user edits the storyboard by talking to you. You reply in one or two short, plain sentences (like "Done. I removed \"Close on reports\". The video is now 0:50."), then list the storyboard edits as JSON between <ops> and </ops>. Never use markdown, never explain the JSON.`;

const OPS = `EDITS YOU CAN MAKE (JSON array between <ops> and </ops>; indexes are 0-based and apply in order, so later ops see the effect of earlier ones):
- {"op":"updateScene","index":i,"patch":{"title"?,"duration"? (3–20),"narration"?,"screen"? (a view id)}}
- {"op":"updateFx","index":i,"patch":{"zoom"?:"off"|"gentle"|"strong","target"?: a target of that scene's view,"cursor"?:bool,"click"?:"none"|"ripple"|"ring","highlight"?:bool,"callout"?:bool,"calloutText"?:string,"calloutPos"?:"auto"|"top"|"bottom","transition"?:"cut"|"fade"|"slide"|"zoom","speed"?:0.5–2}}
- {"op":"addScene","at":i,"scene":{"title","duration","narration","screen","fx":{all fx fields}}}   (at = position; at = scene count appends)
- {"op":"deleteScene","index":i}
- {"op":"moveScene","from":i,"to":j}
- {"op":"updateSettings","patch":{…}}  video settings: voice "ava"|"leo"|"maya"|"sam"|"none"; speed "0.8"|"1"|"1.2"; tone "professional"|"friendly"|"energetic"; music "soft-focus"|"bright-start"|"calm-drive"|"pulse"|"none"; musicVolume 0–100; narrationVolume 0–100; duckMusic bool; soundEffects "auto"|"manual"|"off"; captions bool; captionPreset "minimal"|"bold"|"boxed"|"glass"|"custom"; captionFont "sans"|"serif"|"mono"|"rounded"|"condensed"; captionWeight 400|500|600|700|800; captionCase "normal"|"upper"; captionFill "none"|"solid"|"glass"|"highlight"|"outline"; captionSize 20–48; captionPosition "top"|"middle"|"bottom"; captionColor "#rrggbb"; brand "default"|"none"
- {"op":"createVideo"}  when the user asks to make, create, render, film or export the video (after any edits in the same message)

GUIDE
- "Make it shorter": trim durations (or drop the weakest middle scene); keep the opening and closing scenes. "Longer": the reverse. Say the new total length (m:ss) in the reply.
- "Add a closing scene"/"outro": addScene at the end on the payoff screen, narration "<Product>. <what it is>." or a call to action, a short callout at the bottom.
- Effects for "every scene"/"all" → one updateFx per scene. "Scene 2" means index 1.
- "Bigger captions" → captionSize +6 (max 48); "quieter music" → musicVolume −20; "no captions" → captions false; "no cursor" → cursor false on every scene.
- New narration follows the narration tone and fits the duration (≤ 2.5 words per second).
- If the request is unclear or impossible, ask one short question or say what you can do instead, with <ops>[]</ops>.
- Always end with <ops>…</ops>, even when it is [].`;

export function chatPrompt(i: ChatInput): string {
  const editable = i.phase === "storyboard" || i.phase === "done";
  const history = i.history.slice(-10).map((t) => `${t.role === "user" ? "User" : "You"}: ${t.text}`).join("\n");
  const s = i.settings;
  return `${productContext(i.analysis)}

BRIEF: "${i.brief.prompt}" · ${i.brief.seconds ?? "?"}s · ${i.brief.format} · ${i.brief.purpose ?? ""}
PHASE: ${i.phase}${i.phase === "done" ? " (a video was already rendered; edits make a new version when the user creates it again)" : ""}

STORYBOARD (${i.scenes.length} scenes, total ${fmt(total(i.scenes))}):
${sceneList(i.scenes)}

SETTINGS: tone ${s.tone}; voice ${s.voice}; speed ${s.speed}; music ${s.music} at ${s.musicVolume}; narration volume ${s.narrationVolume}; captions ${s.captions ? `on (${s.captionPreset}, ${s.captionSize}px, ${s.captionPosition})` : "off"}; brand ${s.brand}

${editable ? OPS : `There is no storyboard to edit yet (phase ${i.phase}). Answer helpfully about the product or what happens next in one or two sentences, and end with <ops>[]</ops>.`}

${history ? `RECENT CHAT:\n${history}\n\n` : ""}User: ${i.message}`;
}

/* ---------------- reimagine / describe ---------------- */

export function reimaginePrompt(i: ReimagineInput) {
  const s = i.scenes[i.index];
  return {
    prompt: `${productContext(i.analysis)}

STORYBOARD:
${sceneList(i.scenes)}

${CRAFT}

Give scene ${i.index + 1} ("${s.title}", screen ${s.screen}, ${s.duration}s) a fresh take: a different angle on the same screen with a new title, a new narration line (fits ${s.duration}s, ≤ ${Math.floor(s.duration * 2.5)} words) and fx to match. Its target must be one of the targets of view ${s.screen}. Don't repeat the current title or narration, and don't copy another scene.`,
    schema: {
      type: "object",
      properties: { title: { type: "string" }, narration: { type: "string" }, fx: fxSchema },
      required: ["title", "narration", "fx"],
      additionalProperties: false,
    },
  };
}

export function describePrompt(i: DescribeInput) {
  return {
    prompt: `${productContext(i.analysis)}

STORYBOARD:
${sceneList(i.scenes)}

${CRAFT}

The user wants a new scene at position ${i.at + 1}: "${i.text}"
Plan that one scene: choose the view that best shows it, the target the narration talks about (one of that view's targets), a 2–5 word title, one narration sentence in the product's voice, a duration of 5–10s, and fx that fit (cursor + click when it's about doing something).`,
    schema: sceneSchema(i.analysis),
  };
}
