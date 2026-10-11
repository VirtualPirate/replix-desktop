import { useState } from "react";
import { create } from "zustand";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field, Form, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

// App-wide pieces: the Help & feedback dialog.

/** Help & feedback is opened from Help > Replix Help. */
export const useHelpDialog = create<{ open: boolean; key: number; show: () => void; hide: () => void }>((set) => ({
  open: false,
  key: 0,
  show: () => set((s) => ({ open: true, key: s.key + 1 })),
  hide: () => set({ open: false }),
}));

/** Mount once (the app frame). */
export function HelpDialogHost() {
  const { open, key, hide } = useHelpDialog();
  return <HelpDialog key={key} open={open} onClose={hide} />;
}

function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const toast = useToast((t) => t.show);
  return (
    <Modal
      open={open}
      size="sm"
      title="Help & feedback"
      onClose={onClose}
      footer={
        <div className="flex items-center gap-md">
          {/* No docs or contact page yet. */}
          <button type="button" onClick={() => toast("Coming soon")} className="rounded-pill text-subheadline text-muted underline-offset-4 hover:text-text hover:underline">
            Help docs
          </button>
          <button type="button" onClick={() => toast("Coming soon")} className="rounded-pill text-subheadline text-muted underline-offset-4 hover:text-text hover:underline">
            Contact us
          </button>
          <Button
            size="regular"
            className="ml-auto"
            disabled={!text.trim()}
            onClick={() => {
              toast("Thanks, we got it");
              onClose();
            }}
          >
            Send
          </Button>
        </div>
      }
    >
      <Form>
        <Field label="What’s on your mind?" htmlFor="feedback">
          <Textarea id="feedback" name="feedback" data-autofocus rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="A bug, an idea, a question…" className="w-full" />
        </Field>
      </Form>
    </Modal>
  );
}
