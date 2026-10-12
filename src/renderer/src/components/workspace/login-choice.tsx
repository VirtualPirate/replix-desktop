import { Key, SignIn } from "@phosphor-icons/react/ssr";
import { useId, type FormEvent } from "react";
import { create } from "zustand";
import { useStore, type Workspace } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";

/** Whether the test-account form is open. Shared so the chat's quick reply can open (and focus) it. */
export const useLoginForm = create<{ open: boolean; set: (open: boolean) => void }>()((set) => ({ open: false, set: (open) => set({ open }) }));

// The two sign-in options. Used on the canvas card and in the chat; both
// call the same store action.
export function LoginChoice({ project, compact = false }: { project: Workspace; compact?: boolean }) {
  const chooseLogin = useStore((s) => s.chooseLogin);
  const test = useLoginForm((s) => s.open);
  const setTest = useLoginForm((s) => s.set);
  const uid = useId();
  const locked = project.phase !== "login";

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const field = e.currentTarget.elements.namedItem("email") as HTMLInputElement;
    const email = field.value.trim();
    if (!email) return field.focus();
    setTest(false);
    chooseLogin(project.id, "test", email);
  };

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap gap-sm">
        <Chip size={compact ? "regular" : "large"} disabled={locked} selected={project.login.mode === "once"} icon={<SignIn aria-hidden="true" weight="bold" className="size-4" />} onClick={() => chooseLogin(project.id, "once")}>
          I&rsquo;ll sign in once
        </Chip>
        <Chip
          size={compact ? "regular" : "large"}
          disabled={locked}
          selected={test || project.login.mode === "test"}
          aria-expanded={test}
          icon={<Key aria-hidden="true" weight="bold" className="size-4" />}
          onClick={() => setTest(!test)}
        >
          Use a test account
        </Chip>
      </div>
      {test && !locked ? (
        <form onSubmit={save} className="flex flex-col gap-sm" noValidate>
          {/* Opening the form (here or from the chat) puts the cursor in the email field. */}
          <Input aria-label="Test account email" id={`${uid}-email`} name="email" type="email" autoComplete="off" spellCheck={false} autoFocus defaultValue={project.login.email} placeholder="Email…" />
          <Input aria-label="Test account password" id={`${uid}-pass`} name="password" type="password" autoComplete="off" placeholder="Password…" />
          <Button type="submit" size="regular" className="self-start">
            Save
          </Button>
        </form>
      ) : null}
    </div>
  );
}
