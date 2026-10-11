import Link from "@/router/link";
import { useRouter } from "@/router/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { markOnboardingSeen } from "@/lib/store";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Stage } from "@/components/onboarding/Stage";
import { ScanScene } from "@/components/onboarding/ScanScene";
import { MergeScene } from "@/components/onboarding/MergeScene";
import { PlayScene } from "@/components/onboarding/PlayScene";

// /welcome: three slides, each an animated scene with a title and one line.
// Shown once per browser (seenOnboarding); Skip and Get started go to /setup.

const SLIDES = [
  { title: "Replix reads your code.", text: "It maps every screen, feature and flow in your product.", Scene: ScanScene },
  { title: "Your screens become scenes.", text: "Replix plans the demo and turns your product into a storyboard.", Scene: MergeScene },
  { title: "Press play on your demo.", text: "A finished video with voice, music and captions, ready to share.", Scene: PlayScene },
];
const LAST = SLIDES.length - 1;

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
  const [slide, setSlide] = useState(0);
  const last = slide === LAST;
  const stage = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === "ArrowRight") setSlide((s) => Math.min(s + 1, LAST));
      else if (e.key === "ArrowLeft") setSlide((s) => Math.max(s - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const finish = () => {
    markOnboardingSeen();
    router.push("/setup");
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-lg py-6xl">
      <Backdrop stage={stage} column={column} />
      <Link href="/setup" onClick={markOnboardingSeen} className="fixed right-2xl top-2xl z-10 rounded-pill text-callout text-muted transition-colors duration-(--rx-dur) hover:text-text">
        Skip
      </Link>

      <section ref={column} aria-roledescription="carousel" aria-label="How Replix works" className="relative z-1 flex w-full max-w-(--rx-onb-w) flex-col items-center">
        <Logo size="md" />
        <Stage ref={stage} className="mt-xl">
          {SLIDES.map(({ Scene }, i) => (
            <Scene key={i} active={i === slide} />
          ))}
        </Stage>

        <div aria-live="polite" className="mt-2xl grid w-full justify-items-center text-center">
          <AnimatePresence initial={false}>
            <motion.div
              key={slide}
              role="group"
              aria-roledescription="slide"
              aria-label={`${slide + 1} of ${SLIDES.length}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "linear" }}
              className="col-start-1 row-start-1 flex flex-col items-center"
            >
              <h1 className="text-large-title font-semibold tracking-heading text-text">{SLIDES[slide].title}</h1>
              <p className="mt-sm max-w-(--rx-onb-copy-w) text-md text-muted">{SLIDES[slide].text}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-2xl flex items-center gap-xs">
          {SLIDES.map((s, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Slide ${i + 1}: ${s.title}`}
              aria-current={i === slide ? "step" : undefined}
              onClick={() => setSlide(i)}
              className="-my-sm rounded-pill py-sm"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "block h-1.5 rounded-pill transition-[width,background-color] duration-(--rx-dur) ease-rx",
                  i === slide ? "w-5 bg-text" : "w-1.5 bg-border-strong",
                )}
              />
            </button>
          ))}
        </div>

        <Button
          size="large"
          variant={last ? "cta" : "primary"}
          onClick={last ? finish : () => setSlide((s) => s + 1)}
          className="mt-lg w-(--rx-onb-button-w)"
        >
          {last ? "Get started" : "Next"}
        </Button>
      </section>
    </div>
  );
}
