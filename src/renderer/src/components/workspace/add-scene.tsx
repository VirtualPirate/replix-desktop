import { useEffect, useRef, useState } from "react";
import { mockScreens, sceneIdeas, type MockKind } from "@/lib/taskly";
import { sceneFromDescription, sceneFromScreen } from "@/lib/storyboard";
import type { Scene } from "@shared/types";
import { useStore, type Workspace } from "@/lib/store";
import { TasklyThumb } from "@/components/taskly/screens";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/controls";
import { Field, Form, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/components/ui/cn";

// "Add a scene": describe it and let Replix plan it, or pick a screen.

type Tab = "describe" | "pick";
const PLAN_MS = 1000;

/** Ideas whose keywords don't appear in any current scene. */
function unusedIdeas(scenes: Scene[]) {
  const text = scenes.map((s) => `${s.title} ${s.narration}`.toLowerCase()).join(" ");
  return sceneIdeas.filter((i) => !i.match.some((m) => text.includes(m))).slice(0, 6);
}

export function AddSceneDialog({
  project,
  open,
  at,
  onClose,
  onAdded,
}: {
  project: Workspace;
  open: boolean;
  /** Insert index the position dropdown starts on. */
  at: number;
  onClose: () => void;
  onAdded: (index: number) => void;
}) {
  const addScene = useStore((s) => s.addScene);
  const [tab, setTab] = useState<Tab>("describe");
  const [text, setText] = useState("");
  const [screen, setScreen] = useState<MockKind | null>(null);
  const [note, setNote] = useState("");
  const [position, setPosition] = useState(at);
  const [planning, setPlanning] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const scenes = project.scenes;
  const ideas = unusedIdeas(scenes);
  const ready = tab === "describe" ? text.trim().length > 0 : screen !== null;

  const finish = (scene: Scene) => {
    addScene(project.id, position, scene);
    onAdded(position);
    onClose();
  };

  const submit = () => {
    if (!ready || planning) return;
    if (tab === "pick" && screen) return finish(sceneFromScreen(screen, note));
    setPlanning(true);
    timer.current = window.setTimeout(() => finish(sceneFromDescription(text)), PLAN_MS);
  };

  return (
    <Modal
      open={open}
      title="Add a scene"
      onClose={() => !planning && onClose()}
      footer={
        <div className="flex flex-wrap items-center gap-sm">
          <label htmlFor="add-position" className="text-subheadline text-muted">
            Position
          </label>
          <Select size="regular" id="add-position" value={position} onChange={(e) => setPosition(Number(e.target.value))} className="w-40" disabled={planning}>
            <option value={scenes.length}>At the end</option>
            {scenes.slice(0, -1).map((s, i) => (
              <option key={s.id} value={i + 1}>
                After scene {i + 1}
              </option>
            ))}
          </Select>
          <div className="ml-auto flex gap-sm">
            <Button variant="ghost" size="regular" onClick={onClose} disabled={planning}>
              Cancel
            </Button>
            <Button size="regular" onClick={submit} disabled={!ready} loading={planning} loadingText="Replix is planning this scene…">
              Add scene
            </Button>
          </div>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-lg"
      >
        <Segmented
          label="How to add a scene"
          mode="tabs"
          idPrefix="add-scene"
          size="regular"
          value={tab}
          onChange={setTab}
          className="flex w-full"
          options={[
            { value: "describe", label: "Describe it" },
            { value: "pick", label: "Pick a screen" },
          ]}
        />

        {tab === "describe" ? (
          <Form>
          <div role="tabpanel" id="add-scene-panel-describe" aria-labelledby="add-scene-tab-describe">
            <Field label="What should this scene show?" htmlFor="add-describe">
            <Textarea
              id="add-describe"
              name="describe"
              data-autofocus
              rows={3}
              value={text}
              disabled={planning}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="For example: show how a teammate is invited to a project"
              className="text-subheadline"
            />
            {ideas.length ? (
              <div className="flex flex-col gap-sm">
                <p className="text-footnote text-subtle">Not in your video yet</p>
                <ul className="flex flex-wrap gap-xs">
                  {ideas.map((i) => (
                    <li key={i.label}>
                      <Chip size="regular" selected={text === i.label} disabled={planning} onClick={() => setText(i.label)}>
                        {i.label}
                      </Chip>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            </Field>
          </div>
          </Form>
        ) : (
          <div role="tabpanel" id="add-scene-panel-pick" aria-labelledby="add-scene-tab-pick" className="flex flex-col gap-lg">
            <div role="radiogroup" aria-label="Screen" className="grid grid-cols-3 gap-sm">
              {mockScreens.map((m) => {
                const on = screen === m.kind;
                return (
                  <button
                    key={m.kind}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setScreen(m.kind)}
                    className={cn(
                      "flex flex-col gap-xs rounded-md border p-xs text-left transition-[border-color,box-shadow] duration-(--rx-dur)",
                      on ? "border-selected-border bg-selected-fill" : "border-border hover:border-border-strong",
                    )}
                  >
                    <TasklyThumb kind={m.kind} className="rounded-xs" />
                    <span className={cn("truncate px-2xs text-footnote", on ? "font-semibold text-text" : "text-muted")}>{m.name}</span>
                  </button>
                );
              })}
            </div>
            <Form>
              <Field label="What happens on this screen?" htmlFor="add-note" optional>
                <Input id="add-note" name="note" autoComplete="off" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Drag a card to Done" />
              </Field>
            </Form>
          </div>
        )}
      </form>
    </Modal>
  );
}
