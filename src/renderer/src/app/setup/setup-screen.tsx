import { motion } from "motion/react";
import { navigate } from "@/router/navigation";
import { useEffect, useRef, useState } from "react";
import { CheckCircle, CircleNotch, Copy, WarningCircle } from "@phosphor-icons/react/ssr";
import type { Cli } from "@shared/types";
import { api } from "@/lib/api";
import { INSTALL_COMMAND, tildePath } from "@/lib/claude-code";
import { markOnboardingSeen, useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { Logo } from "@/components/Logo";
import { Button, IconButton } from "@/components/ui/button";

// /setup: first launch after onboarding. Replix needs the Claude Code CLI on
// this computer; there is no account to create. The main process finds it (api.cli.detect).

export function SetupScreen() {
  const connectCli = useStore((s) => s.connectCli);
  const toast = useToast((t) => t.show);
  // undefined until the first check, null when not found.
  const [cli, setCli] = useState<Cli | null | undefined>(undefined);
  const [checking, setChecking] = useState(false);
  // Said after each Check again that finds nothing (the visible text doesn't change, so nothing else is announced).
  const [heard, setHeard] = useState("");
  // Check again keeps its button (and focus) while it works; once found, focus moves to Continue.
  const rechecked = useRef(false);

  const detect = () => api.cli.detect().catch(() => null).then(setCli);
  useEffect(() => void detect(), []);
  useEffect(() => {
    if (cli && rechecked.current) document.getElementById("setup-continue")?.focus();
  }, [cli]);

  const checkAgain = () => {
    rechecked.current = true;
    setChecking(true);
    void api.cli
      .detect()
      .catch(() => null)
      .then((found) => {
        setCli(found);
        setChecking(false);
        setHeard(found ? "" : `Checked again at ${new Date().toLocaleTimeString()}: still not found.`);
      });
  };
  const finish = (found: Cli) => {
    markOnboardingSeen();
    connectCli(found);
    navigate("/");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND);
      toast("Command copied");
    } catch {
      toast(`Run this in a terminal: ${INSTALL_COMMAND}`);
    }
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
          <h1 className="text-large-title font-semibold tracking-heading max-[479px]:text-title1">Connect Claude Code</h1>
          <p className="mt-sm text-body text-muted">Replix uses Claude Code on this computer to read your code and make your videos.</p>

          <div aria-live="polite" className="mt-2xl flex items-start gap-md rounded-md border border-border bg-surface-muted p-lg">
            <span className="sr-only">{heard}</span>
            {cli === undefined || checking ? (
              <>
                <CircleNotch aria-hidden="true" weight="bold" className="mt-2xs size-5 shrink-0 animate-spin text-muted" />
                <p className="text-subheadline text-text">Looking for Claude Code…</p>
              </>
            ) : cli ? (
              <>
                <CheckCircle aria-hidden="true" weight="fill" className="mt-2xs size-5 shrink-0 text-text" />
                <div className="min-w-0">
                  <p className="text-subheadline font-semibold text-text">Claude Code {cli.version}</p>
                  <p className="truncate font-mono text-footnote text-muted">{tildePath(cli.path)}</p>
                </div>
              </>
            ) : (
              <>
                <WarningCircle aria-hidden="true" weight="fill" className="mt-2xs size-5 shrink-0 text-danger" />
                <div className="min-w-0 flex-1">
                  <p className="text-subheadline font-semibold text-text">Claude Code isn&rsquo;t installed</p>
                  <p className="mt-2xs text-subheadline text-muted">Install it, run <code className="font-mono">claude</code> once to sign in, then check again.</p>
                  <div className="mt-md flex items-center gap-sm rounded-sm bg-surface-sunken py-2xs pl-md pr-2xs">
                    <code className="min-w-0 flex-1 break-words font-mono text-footnote text-text">{INSTALL_COMMAND}</code>
                    <IconButton label="Copy install command" onClick={copy}>
                      <Copy aria-hidden="true" weight="bold" className="size-4" />
                    </IconButton>
                  </div>
                </div>
              </>
            )}
          </div>

          {cli === null ? (
            <Button key="check" variant="secondary" size="large" className="mt-2xl w-full" loading={checking} onClick={checkAgain}>
              Check again
            </Button>
          ) : (
            <Button key="continue" id="setup-continue" variant="cta" size="large" className="mt-2xl w-full" disabled={!cli} onClick={() => cli && finish(cli)}>
              Continue
            </Button>
          )}
        </div>
      </motion.div>

      <p className="text-center text-subheadline text-muted">Code in. Demo out.</p>
    </div>
  );
}
