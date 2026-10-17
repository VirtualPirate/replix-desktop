import { motion } from "motion/react";
import { navigate } from "@/router/navigation";
import { useEffect, useRef, useState } from "react";
import { CircleNotch } from "@phosphor-icons/react/ssr";
import type { Cli } from "@shared/types";
import { api } from "@/lib/api";
import { AgentStatus } from "@/components/agent-status";
import { markOnboardingSeen, useStore } from "@/lib/store";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";

// /setup: first launch after onboarding. Replix needs the Claude Code CLI on
// this computer; there is no account to create. The main process finds it (api.cli.detect).

export function SetupScreen() {
  const connectCli = useStore((s) => s.connectCli);
  // undefined until the first check, null when not found.
  const [cli, setCli] = useState<{ claude: Cli | null; codex: Cli | null }>();
  const [checking, setChecking] = useState(false);
  // Said after each Check again that finds nothing (the visible text doesn't change, so nothing else is announced).
  const [heard, setHeard] = useState("");
  // Check again keeps its button (and focus) while it works; once found, focus moves to Continue.
  const rechecked = useRef(false);

  const detect = () => Promise.all([api.cli.detect("claude"), api.cli.detect("codex")].map((p) => p.catch(() => null))).then(([claude, codex]) => ({ claude, codex }));
  const ready = !!(cli?.claude || cli?.codex);
  useEffect(() => { void detect().then(setCli); }, []);
  useEffect(() => {
    if (ready && rechecked.current) document.getElementById("setup-continue")?.focus();
  }, [ready]);

  const checkAgain = () => {
    rechecked.current = true;
    setChecking(true);
    void detect()
      .then((found) => {
        setCli(found);
        setChecking(false);
        setHeard(found.claude || found.codex ? "" : `Checked again at ${new Date().toLocaleTimeString()}: still not found.`);
      });
  };
  const finish = (found: { claude: Cli | null; codex: Cli | null }) => {
    markOnboardingSeen();
    connectCli(found.claude, found.codex);
    navigate("/");
  };

  return (
    <div className="flex min-h-dvh flex-col items-center bg-bg px-lg pb-2xl pt-4xl">
      <Logo size="md" />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex w-full flex-1 flex-col items-center justify-center py-3xl"
      >
        <div className="glass-card w-full max-w-(--rx-setup-card-w) rounded-(--rx-setup-card-radius) p-(--rx-setup-card-pad) max-[479px]:p-2xl">
          <h1 className="text-large-title font-semibold tracking-heading max-[479px]:text-title1">Connect an agent</h1>
          <p className="mt-sm text-body text-muted">Replix uses Claude Code or Codex on this computer to read your code and make your videos.</p>

          <div aria-live="polite" className="mt-2xl flex flex-col gap-lg rounded-md border border-border bg-surface-muted p-lg">
            <span className="sr-only">{heard}</span>
            {cli === undefined || checking ? (
              <>
                <CircleNotch aria-hidden="true" weight="bold" className="mt-2xs size-5 shrink-0 animate-spin text-muted" />
                <p className="text-subheadline text-text">Looking for Claude Code and Codex…</p>
              </>
            ) : <>
              <AgentStatus agent="claude" cli={cli.claude} optional={ready} />
              <AgentStatus agent="codex" cli={cli.codex} optional={ready} />
            </>}

          </div>

          {cli && !ready ? (
            <Button key="check" variant="secondary" size="large" className="mt-2xl w-full" loading={checking} onClick={checkAgain}>
              Check again
            </Button>
          ) : (
            <Button key="continue" id="setup-continue" variant="cta" size="large" className="mt-2xl w-full" disabled={!ready} onClick={() => cli && finish(cli)}>
              Continue
            </Button>
          )}
        </div>
      </motion.div>

      <p className="text-center text-subheadline text-muted">Code in. Demo out.</p>
    </div>
  );
}
