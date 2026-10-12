// Self-check for the pure validators in src/main/claude/validate.ts.
// Run: node --experimental-strip-types e2e/validate.check.mts
import assert from "node:assert/strict";
import { applyEdits, baseFilm, fitDurations, parseChatReply, repairScenes, validateAnalysis, validateOps, visibleReply } from "../src/main/claude/validate.ts";

const box = (id: string) => ({ id, label: id, x: 10, y: 10, w: 100, h: 30 });
const snaps = {
  home: { html: "/v/home.html", image: "/v/home.png", targets: [box("new-task"), box("stat-due"), { ...box("ghost"), w: 0 }] },
  board: { html: "/v/board.html", image: "/v/board.png", targets: [box("card-1"), box("add-task")] },
  extra: { html: "/v/extra.html", image: "/v/extra.png", targets: [box("x")] },
};
const raw = {
  productName: "Taskly",
  summary: "Project management for small teams.",
  views: [
    { id: "home", name: "Dashboard", path: "/", line: "All in one view.", defaultTarget: "stat-due", sourceFiles: ["a.tsx"] },
    { id: "board", name: "Board", path: "/b", line: "", defaultTarget: "nope" },
    { id: "missing", name: "Gone" },
  ],
  screens: [{ id: "s1", name: "Dashboard", path: "/", view: "home" }, { id: "s2", name: "Gone", path: "/g", view: "missing" }],
  features: [{ id: "f1", name: "Boards", description: "d", screenId: "s1" }, { id: "f2", name: "Ghost", description: "d", screenId: "s2" }],
  workflows: [{ id: "w1", name: "Add a task", steps: 2.6 }],
  interactions: ["Click", 3],
  suggestions: [{ label: "Tour", seconds: 50, purpose: "Weird", prompt: "A tour." }],
  ideas: [],
};
const a = validateAnalysis(raw, snaps, 42, "taskly");
assert.deepEqual(a.views.map((v) => v.id), ["home", "board", "extra"]);
assert.equal(a.views[0].defaultTarget, "stat-due");
assert.equal(a.views[1].defaultTarget, "card-1"); // unknown default → first target
assert.equal(a.views[0].targets.length, 2); // zero-size target dropped
assert.equal(a.summary, "project management for small teams");
assert.deepEqual(a.screens.map((s) => s.id), ["s1", "board", "extra"]); // dangling screen dropped, views without a screen get one
assert.deepEqual(a.features.map((f) => f.id), ["f1"]);
assert.equal(a.workflows[0].steps, 3);
assert.deepEqual(a.interactions, ["Click"]);
assert.equal(a.suggestions.length, 4);
assert.equal(a.suggestions[0].seconds, 45);
assert.equal(a.suggestions[0].purpose, "Product tour");
assert.ok(a.ideas.length > 0);
assert.equal(a.fileCount, 42);
assert.throws(() => validateAnalysis({ views: [] }, {}, 1, "x"));

// plan repair
const scenes = repairScenes(
  [
    { title: "Open", duration: 30, narration: "Hi.", screen: "home", fx: { zoom: "gentle", target: "bogus", callout: true, calloutText: "" , transition: "warp" } },
    { title: "Board", duration: 1, narration: "Board.", screen: "nope", fx: { target: "card-1", cursor: true, click: "ring" } },
    { title: "Close", duration: 10, narration: "Bye.", screen: "board", fx: { target: "add-task" } },
  ],
  a,
  45,
);
assert.equal(scenes.reduce((t, s) => t + s.duration, 0), 45);
assert.ok(scenes.every((s) => s.duration >= 3 && s.duration <= 20));
assert.equal(scenes[0].fx.target, "stat-due"); // unknown target → default
assert.equal(scenes[0].fx.callout, false); // callout without text
assert.equal(scenes[0].fx.transition, "fade");
assert.equal(scenes[1].screen, "home"); // unknown view → first view
assert.equal(scenes[1].fx.target, "stat-due"); // card-1 isn't on home
assert.deepEqual(fitDurations([{ ...scenes[0], duration: 10 }], 15).map((s) => s.duration), [15]);
assert.deepEqual(fitDurations(scenes.map((s) => ({ ...s, duration: 20 })), 15).map((s) => s.duration), [5, 5, 5]);

// chat ops
const ops = validateOps(
  [
    { op: "updateFx", index: 0, patch: { zoom: "strong", target: "card-1", transition: "fade" } },
    { op: "updateScene", index: 1, patch: { screen: "board", duration: 99 } },
    { op: "deleteScene", index: 7 },
    { op: "addScene", at: 99, scene: { title: "Outro", duration: 6, narration: "Taskly.", screen: "board", fx: {} } },
    { op: "moveScene", from: 3, to: 0 },
    { op: "updateSettings", patch: { captionSize: 34, musicFile: "/etc/passwd", voice: "upload", captions: false } },
    { op: "createVideo" },
    { op: "createVideo" },
    { op: "nonsense" },
  ],
  scenes,
  a,
  "storyboard",
);
assert.deepEqual(ops[0], { op: "updateFx", index: 0, patch: { zoom: "strong", transition: "fade" } }); // card-1 not on home
assert.deepEqual(ops[1], { op: "updateScene", index: 1, patch: { duration: 20, screen: "board" } });
assert.deepEqual(ops[2], { op: "updateFx", index: 1, patch: { target: "card-1" } }); // screen changed → default target
assert.equal(ops[3].op === "addScene" && ops[3].at, 3);
assert.deepEqual(ops[4], { op: "moveScene", from: 3, to: 0 });
assert.deepEqual(ops[5], { op: "updateSettings", patch: { captionSize: 34, captions: false } });
assert.equal(ops.filter((o) => o.op === "createVideo").length, 1);
assert.equal(ops.length, 7);
assert.deepEqual(validateOps([{ op: "deleteScene", index: 0 }], scenes, a, "brief"), []);

// streamed reply
assert.equal(visibleReply("Done. The video is now 0:40.\n<op"), "Done. The video is now 0:40.\n");
assert.equal(visibleReply("Done. <ops>[{"), "Done. ");
assert.deepEqual(parseChatReply('Done.\n<ops>[{"op":"createVideo"}]</ops>'), { reply: "Done.", ops: [{ op: "createVideo" }] });
assert.deepEqual(parseChatReply("Sure thing."), { reply: "Sure thing.", ops: [] });
assert.deepEqual(parseChatReply("Hmm <ops>[oops</ops>"), { reply: "Hmm", ops: [] });

// film helpers
const settings = { voice: "ava", speed: "1", tone: "friendly", music: "none", musicVolume: 30, narrationVolume: 80, duckMusic: true, soundEffects: "off", captions: true, captionPreset: "minimal", captionFont: "sans", captionWeight: 500, captionCase: "normal", captionFill: "none", captionFillColor: "#000000", captionFillOpacity: 60, captionSize: 28, captionPosition: "bottom", captionX: 0, captionY: 0, captionColor: "#ffffff", subtitlesFile: null, brand: "none", logoFile: null, logoUrl: null, voiceFile: null, musicFile: null } as const;
const full = scenes.map((s, i) => ({ ...s, id: `s${i}`, defaults: s, touched: [] }));
const film = baseFilm(full, settings, "16:9", "Taskly", { home: "/v/home.html", board: "/v/board.html", extra: "/v/extra.html" });
assert.deepEqual(Object.keys(film.views), ["home", "board"]);
assert.equal(film.audio.music, null);
film.scenes[0].view = "home-variant";
film.views["home-variant"] = "views/home-variant.html";
film.scenes[0].steps = [{ at: 0.3, do: "click", target: "new-task" }];
film.scenes[2].steps = [{ at: 0.3, do: "click", target: "add-task" }];
const teaser = [{ ...full[0], duration: 4 }, { ...full[2], screen: "home" }, { ...full[1], id: "new" }];
const edited = applyEdits(film, teaser, { ...settings, captions: false, music: "pulse" }, (id) => `/v/${id}.html`, "9:16");
assert.equal(edited.format, "9:16");
assert.equal(edited.scenes.length, 3);
assert.equal(edited.scenes[0].view, "home-variant"); // same screen keeps its variant and steps
assert.equal(edited.scenes[0].steps?.length, 1);
assert.equal(edited.scenes[0].duration, 4);
assert.equal(edited.scenes[1].view, "home"); // moved to another screen: plain shot
assert.equal(edited.scenes[1].steps, undefined);
assert.equal(edited.captions.captions, false);
assert.equal(edited.audio.music, "pulse");
console.log("validate.check: OK");
