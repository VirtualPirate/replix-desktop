import { useRouter } from "@/router/navigation";
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import { markOnboardingSeen } from "@/lib/store";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Stage } from "@/components/onboarding/Stage";
import { PlayScene } from "@/components/onboarding/PlayScene";

// /welcome: one animated scene with a title and one line. Shown once per
// browser (seenOnboarding); Get started goes to /setup.

/**
 * Page-level dot grid and soft light behind the content, both centred on the
 * stage. The stage centre is written to --stage-cx / --stage-cy (percent of
 * the viewport) whenever the stage or the column around it moves.
 */
function Backdrop({ stage, column }: { stage: RefObject<HTMLDivElement | null>; column: RefObject<HTMLElement | null> }) {
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = layer.current;
    const st = stage.current;
    const col = column.current;
    if (!el || !st || !col) return;
    const measure = () => {
      const v = el.getBoundingClientRect();
      const r = st.getBoundingClientRect();
      el.style.setProperty("--stage-cx", `${((r.left + r.width / 2 - v.left) / v.width) * 100}%`);
      el.style.setProperty("--stage-cy", `${((r.top + r.height / 2 - v.top) / v.height) * 100}%`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(st);
    ro.observe(col);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [stage, column]);
  return (
    <div ref={layer} data-backdrop aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" style={{ "--stage-cx": "50%", "--stage-cy": "50%" } as CSSProperties}>
      <div className="onb-grid absolute inset-0" />
      <div className="onb-light absolute left-(--stage-cx) top-(--stage-cy) -translate-1/2" />
    </div>
  );
}

export function WelcomeScreen() {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLElement>(null);
  const finish = () => {
    markOnboardingSeen();
    router.push("/setup");
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-lg py-6xl">
      <Backdrop stage={stage} column={column} />
      <section ref={column} aria-label="Welcome to Replix" className="relative z-1 flex w-full max-w-(--rx-onb-w) flex-col items-center">
        <Logo size="md" />
        <Stage ref={stage} className="mt-xl">
          <PlayScene />
        </Stage>
        <h1 className="mt-2xl text-center text-large-title font-semibold tracking-heading text-text">Describe it. Get a demo video.</h1>
        <p className="mt-sm max-w-(--rx-onb-copy-w) text-center text-md text-muted">
          Type what your video should show. Claude Code builds it from your code, with voice, music and captions, then refine it with more prompts.
        </p>
        <Button size="large" variant="cta" onClick={finish} className="mt-2xl w-(--rx-onb-button-w)">
          Get started
        </Button>
      </section>
    </div>
  );
}
