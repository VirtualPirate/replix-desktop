import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Form, Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

// The two small dialogs every list uses: rename and confirm.
// Mount them with a fresh `key` per opening so the input starts clean.

export function RenameDialog({
  open,
  title,
  label,
  value,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  label: string;
  value: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(value);
  const valid = name.trim().length > 0;
  const save = () => {
    if (!valid) return;
    onSave(name.trim());
    onClose();
  };
  return (
    <Modal
      open={open}
      size="sm"
      title={title}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-sm">
          <Button variant="ghost" size="regular" onClick={onClose}>
            Cancel
          </Button>
          <Button size="regular" onClick={save} disabled={!valid}>
            Save
          </Button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="pb-2xs"
      >
        <Form>
          <Field label={label} htmlFor="rename-input">
            <Input id="rename-input" name="name" autoComplete="off" data-autofocus value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} />
          </Field>
        </Form>
      </form>
    </Modal>
  );
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirm,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirm: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      size="sm"
      title={title}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-sm">
          <Button variant="ghost" size="regular" onClick={onClose} data-autofocus>
            Cancel
          </Button>
          <Button
            size="regular"
            variant="destructive"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirm}
          </Button>
        </div>
      }
    >
      <p className="pb-2xs text-subheadline text-muted">{children}</p>
    </Modal>
  );
}
