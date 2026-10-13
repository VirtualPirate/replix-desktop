import { Archive, ArrowCounterClockwise, Copy, DotsThree, FolderOpen, PencilSimple, Trash } from "@phosphor-icons/react/ssr";
import { useId, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isApple } from "@/lib/commands";
import { useStore } from "@/lib/store";
import type { Demo, Project } from "@shared/types";
import { focusMain, lost } from "@/lib/focus";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field, Form, Input } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";

// The "⋯" menu of a project or a demo, with its rename and delete dialogs.
// The same menu sits on cards and on the project home.

const icon = (I: typeof Copy, danger = false) => <I aria-hidden="true" weight="bold" className={danger ? "size-4" : "size-4 text-muted"} />;

type Props = { onDeleted?: () => void } & ({ project: Project; demo?: never } | { demo: Demo; project?: never });

/** Archive, restore or delete can take the card (and this menu) away: focus the card now in its place, else the page. */
function refocus(anchor: Element | null) {
  const card = anchor?.closest("li");
  const list = card?.parentElement;
  const at = list ? [...list.children].indexOf(card!) : -1;
  requestAnimationFrame(() => {
    if (!lost()) return;
    const cards = list?.isConnected ? [...list.children] : [];
    const next = cards[Math.min(at, cards.length - 1)]?.querySelector<HTMLElement>("a, button");
    if (next) next.focus();
    else focusMain();
  });
}

export function ItemMenu({ project, demo, onDeleted }: Props) {
  const s = useStore.getState();
  const toast = useToast((t) => t.show);
  const formId = useId();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [draft, setDraft] = useState("");
  const anchor = useRef<HTMLDivElement>(null);
  const item = (project ?? demo)!;
  const what = project ? "Project" : "Demo";
  const close = () => setDialog(null);
  const done = (verb: string) => toast(`${what} ${verb}`);

  const rename = { label: "Rename", icon: icon(PencilSimple), onSelect: () => (setDraft(item.name), setDialog("rename")) };
  const duplicate = { label: "Duplicate", icon: icon(Copy), onSelect: () => ((project ? s.duplicateProject : s.duplicateDemo)(item.id), done("duplicated")) };
  const remove = { label: "Delete", danger: true, icon: icon(Trash, true), onSelect: () => setDialog("delete") };
  const archive = (to: boolean) => {
    s.setArchived(item.id, to);
    refocus(anchor.current);
    toast(to ? "Project archived" : "Project restored", {
      label: "Undo",
      onClick: () => {
        useStore.getState().setArchived(item.id, !to);
        // Focus goes back to the card that came back (the toast hands focus to the page first).
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`a[href="#/p/${item.id}"]`)?.focus());
      },
    });
  };
  const items = !project
    ? [rename, duplicate, remove]
    : project.archived
      ? [{ label: "Restore", icon: icon(ArrowCounterClockwise), onSelect: () => archive(false) }, remove]
      : [
          rename,
          duplicate,
          { label: isApple() ? "Show in Finder" : "Show in Folder", icon: icon(FolderOpen), onSelect: () => void api.files.reveal(project.folder) },
          { label: "Archive", icon: icon(Archive), onSelect: () => archive(true) },
          remove,
        ];

  return (
    // `contents`: no box of its own; it only marks where the menu sits (refocus finds the card from it).
    <div ref={anchor} className="contents">
      <Menu
        label={`${item.name} options`}
        trigger={<DotsThree aria-hidden="true" weight="bold" className="size-4" />}
        triggerClassName="grid size-(--rx-control-md) pointer-coarse:size-(--rx-touch-target) place-items-center border border-border bg-surface text-text shadow-md transition-colors duration-(--rx-dur) hover:bg-surface-muted"
        items={items}
      />
      {dialog === "rename" ? (
        <Modal
          title={`Rename ${what.toLowerCase()}`}
          onClose={close}
          footer={
            <div className="flex justify-end gap-sm">
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" form={formId} disabled={!draft.trim()}>
                Save
              </Button>
            </div>
          }
        >
          <form
            id={formId}
            className="pb-2xs"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              (project ? s.renameProject : s.renameDemo)(item.id, draft);
              done("renamed");
              close();
            }}
          >
            <Form>
              <Field label={`${what} name`} htmlFor={`${formId}-name`}>
                <Input id={`${formId}-name`} name="name" autoComplete="off" data-autofocus value={draft} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()} />
              </Field>
            </Form>
          </form>
        </Modal>
      ) : null}
      {dialog === "delete" ? (
        <Modal
          title={`Delete ${item.name}?`}
          onClose={close}
          describe
          footer={
            <div className="flex justify-end gap-sm">
              <Button variant="ghost" onClick={close} data-autofocus>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  close();
                  onDeleted?.();
                  (project ? s.deleteProject : s.deleteDemo)(item.id);
                  done("deleted");
                  refocus(anchor.current);
                }}
              >
                Delete
              </Button>
            </div>
          }
        >
          <p className="pb-2xs text-subheadline text-muted">
            This deletes the {what.toLowerCase()} and all its {project ? "demos" : "versions"}. This can&rsquo;t be undone.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
