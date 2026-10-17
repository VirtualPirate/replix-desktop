import { motion } from "motion/react";
import { navigate } from "@/router/navigation";
import { useEffect, useRef, useState } from "react";
import { CheckCircle, CircleNotch, WarningCircle } from "@phosphor-icons/react/ssr";
import { AGENTS } from "@shared/options";
import type { Agent, Cli } from "@shared/types";
import { api } from "@/lib/api";
import { tildePath } from "@/lib/tilde-path";
import { markOnboardingSeen, useStore } from "@/lib/store";
import { Logo } from "@/components/Logo";
import { InstallCommand } from "@/components/app/install-command";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";

// /setup: first launch after onboarding. Replix needs Claude Code or Codex on this computer (one is
// enough); there is no account to create. The main process finds them (api.cli.detect).

type Found = Record<Agent, Cli | null>;
const NONE: Found = { claude: null, codex: null };

export function SetupScreen() {
  const connectCli = useStore((s) => s.connectCli);
  // undefined until the first check.
  const [found, setFound] = useState<Found | undefined>(undefined);
  const [checking, setChecking] = useState(false);
  // Said after each Check again that finds nothing (the visible text doesn't change, so nothing else is announced).
  const [heard, setHeard] = useState("");
  // Check again keeps its button (and focus) while it works; once found, focus moves to Continue.
  const rechecked = useRef(false);
  const any = !!found && AGENTS.some((a) => found[a.id]);

  const detect = () => api.cli.detect().catch(() => NONE);
  useEffect(() => void detect().then(setFound), []);
  useEffect(() => {
    if (any && rechecked.current) document.getElementById("setup-continue")?.focus();
  }, [any]);

  const checkAgain = () => {
    rechecked.current = true;
    setChecking(true);
    void detect().then((f) => {
      setFound(f);
      setChecking(false);
      setHeard(AGENTS.some((a) => f[a.id]) ? "" : `Checked again at ${new Date().toLocaleTimeString()}: still not found.`);
    });
  };
  const finish = (f: Found) => {
    markOnboardingSeen();
    connectCli(f);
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

          <div aria-live="polite" className="mt-2xl">
            <span className="sr-only">{heard}</span>
            {/* One row per agent. */}
            <div className="divide-y divide-border rounded-md border border-border bg-surface-muted">
              {found === undefined || checking ? (
                <div className="flex items-start gap-md p-lg">
                  <CircleNotch aria-hidden="true" weight="bold" className="mt-inset size-5 shrink-0 animate-spin text-muted" />
                  <p className="text-subheadline text-text">Looking for Claude Code and Codex…</p>
                </div>
              ) : (
                AGENTS.map((a, i) => {
                  const cli = found[a.id];
                  return (
                    <div key={a.id} className="flex items-start gap-md p-lg">
                      {cli ? (
                        <>
                          <CheckCircle aria-hidden="true" weight="fill" className="mt-inset size-5 shrink-0 text-text" />
                          <div className="min-w-0">
                            <p className="text-subheadline font-semibold text-text">
                              {a.name} {cli.version}
                            </p>
                            <p className="truncate font-mono text-footnote text-muted">{tildePath(cli.path)}</p>
                          </div>
                        </>
                      ) : any ? (
                        // The other one is enough: this one is neutral, not an error.
                        <>
                          <WarningCircle aria-hidden="true" weight="fill" className="mt-inset size-5 shrink-0 text-subtle" />
                          <div className="min-w-0 flex-1">
                            <p className="text-subheadline font-semibold text-text">
                              {a.name} isn&rsquo;t installed <Tag className="ml-xs h-4.5! px-xs! text-caption! bg-surface-sunken!">Optional</Tag>
                            </p>
                            <p className="mt-2xs text-subheadline text-muted">You can add it later in Settings.</p>
                          </div>
                        </>
                      ) : (
                        <>
                          <WarningCircle aria-hidden="true" weight="fill" className="mt-inset size-5 shrink-0 text-danger" />
                          <div className="min-w-0 flex-1">
                            <p className="text-subheadline font-semibold text-text">{a.name} isn&rsquo;t installed</p>
                            {i === 0 ? <p className="mt-2xs text-subheadline text-muted">Install one, run it once to sign in, then check again.</p> : null}
                            <InstallCommand agent={a} />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {found && !any ? (
            <Button key="check" variant="secondary" size="large" className="mt-2xl w-full" loading={checking} onClick={checkAgain}>
              Check again
            </Button>
          ) : (
            <Button key="continue" id="setup-continue" variant="cta" size="large" className="mt-2xl w-full" disabled={!any || checking} onClick={() => found && finish(found)}>
              Continue
            </Button>
          )}
        </div>
      </motion.div>

      <p className="text-center text-subheadline text-muted">Code in. Demo out.</p>
    </div>
  );
}
