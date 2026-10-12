import { Archive, ArrowCounterClockwise, Copy, DotsThree, FolderOpen, PencilSimple, Trash } from "@phosphor-icons/react/ssr";
import { useState } from "react";
import { api } from "@/lib/api";
import { isApple } from "@/lib/commands";
import { useStore } from "@/lib/store";
import type { Demo, ProjectRecord } from "@shared/types";
import { useToast } from "@/lib/toast";
import { Menu } from "@/components/ui/menu";
import { ConfirmDialog, RenameDialog } from "./dialogs";

// "⋯" menus for projects and demos, with their rename and delete dialogs.
// The same menus sit on cards and on the project home.

const icon = "size-4 text-muted";
const trigger = <DotsThree aria-hidden="true" weight="bold" className="size-4" />;
const triggerClass = "grid size-(--rx-control-md) pointer-coarse:size-(--rx-touch-target) place-items-center border border-border bg-surface text-text shadow-md transition-colors duration-(--rx-dur) hover:bg-surface-muted";

type Dialog = { kind: "rename" | "delete" | null; key: number };

export function ProjectMenu({ project, onDeleted }: { project: ProjectRecord; onDeleted?: () => void }) {
  const s = useStore.getState();
  const toast = useToast((t) => t.show);
  const [dialog, setDialog] = useState<Dialog>({ kind: null, key: 0 });
  const open = (kind: Dialog["kind"]) => setDialog((d) => ({ kind, key: d.key + 1 }));
  const close = () => setDialog((d) => ({ ...d, kind: null }));
  const archive = (to: boolean) => {
    s.setArchived(project.id, to);
    toast(to ? "Project archived" : "Project restored", { label: "Undo", onClick: () => useStore.getState().setArchived(project.id, !to) });
  };

  const items = project.archived
    ? [
        { label: "Restore", icon: <ArrowCounterClockwise aria-hidden="true" weight="bold" className={icon} />, onSelect: () => archive(false) },
        { label: "Delete", danger: true, icon: <Trash aria-hidden="true" weight="bold" className="size-4" />, onSelect: () => open("delete") },
      ]
    : [
        { label: "Rename", icon: <PencilSimple aria-hidden="true" weight="bold" className={icon} />, onSelect: () => open("rename") },
        {
          label: "Duplicate",
          icon: <Copy aria-hidden="true" weight="bold" className={icon} />,
          onSelect: () => {
            s.duplicateProject(project.id);
            toast("Project duplicated");
          },
        },
        ...(project.code.path
          ? [{ label: isApple() ? "Show in Finder" : "Show in Folder", icon: <FolderOpen aria-hidden="true" weight="bold" className={icon} />, onSelect: () => void api.files.reveal(project.code.path!) }]
          : []),
        { label: "Archive", icon: <Archive aria-hidden="true" weight="bold" className={icon} />, onSelect: () => archive(true) },
        { label: "Delete", danger: true, icon: <Trash aria-hidden="true" weight="bold" className="size-4" />, onSelect: () => open("delete") },
      ];

  return (
    <>
      <Menu label={`${project.name} options`} trigger={trigger} triggerClassName={triggerClass} items={items} />
      <RenameDialog
        key={`r${dialog.key}`}
        open={dialog.kind === "rename"}
        title="Rename project"
        label="Project name"
        value={project.name}
        onClose={close}
        onSave={(name) => {
          s.renameProject(project.id, name);
          toast("Project renamed");
        }}
      />
      <ConfirmDialog
        open={dialog.kind === "delete"}
        title={`Delete ${project.name}?`}
        confirm="Delete"
        onClose={close}
        onConfirm={() => {
          onDeleted?.();
          s.deleteProject(project.id);
          toast("Project deleted");
        }}
      >
        This deletes the project and all its demos. This can&rsquo;t be undone.
      </ConfirmDialog>
    </>
  );
}

export function DemoMenu({ demo }: { demo: Demo }) {
  const s = useStore.getState();
  const toast = useToast((t) => t.show);
  const [dialog, setDialog] = useState<Dialog>({ kind: null, key: 0 });
  const open = (kind: Dialog["kind"]) => setDialog((d) => ({ kind, key: d.key + 1 }));
  const close = () => setDialog((d) => ({ ...d, kind: null }));

  return (
    <>
      <Menu
        label={`${demo.name} options`}
        trigger={trigger}
        triggerClassName={triggerClass}
        items={[
          { label: "Rename", icon: <PencilSimple aria-hidden="true" weight="bold" className={icon} />, onSelect: () => open("rename") },
          {
            label: "Duplicate",
            icon: <Copy aria-hidden="true" weight="bold" className={icon} />,
            onSelect: () => {
              s.duplicateDemo(demo.id);
              toast("Demo duplicated");
            },
          },
          { label: "Delete", danger: true, icon: <Trash aria-hidden="true" weight="bold" className="size-4" />, onSelect: () => open("delete") },
        ]}
      />
      <RenameDialog
        key={`r${dialog.key}`}
        open={dialog.kind === "rename"}
        title="Rename demo"
        label="Demo name"
        value={demo.name}
        onClose={close}
        onSave={(name) => {
          s.renameDemo(demo.id, name);
          toast("Demo renamed");
        }}
      />
      <ConfirmDialog
        open={dialog.kind === "delete"}
        title={`Delete ${demo.name}?`}
        confirm="Delete"
        onClose={close}
        onConfirm={() => {
          s.deleteDemo(demo.id);
          toast("Demo deleted");
        }}
      >
        This deletes the demo and all its versions. This can&rsquo;t be undone.
      </ConfirmDialog>
    </>
  );
}
