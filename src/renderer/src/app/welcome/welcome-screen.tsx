import { navigate } from "@/router/navigation";
import { markOnboardingSeen } from "@/lib/store";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { PlayScene } from "@/components/onboarding/PlayScene";

// /welcome: one animated scene with a title and one line. Shown once per
// browser (seenOnboarding); Get started goes to /setup.

export function WelcomeScreen() {
  const finish = () => {
    markOnboardingSeen();
    navigate("/setup");
  };

  return (
    // Clips the scene's page-wide dot grid.
    <div className="flex min-h-dvh items-center justify-center overflow-clip bg-bg px-lg py-6xl">
      <section aria-label="Welcome to Replix" className="relative z-1 flex w-full max-w-(--rx-onb-w) flex-col items-center">
        <Logo size="md" />
        <PlayScene className="mt-xl" />
        <h1 className="mt-2xl text-center text-large-title font-semibold tracking-heading text-text">Describe it. Get a demo video.</h1>
        <p className="mt-sm max-w-(--rx-onb-copy-w) text-center text-md text-muted">
          Type what your video should show. Claude Code or Codex builds it from your code, with voice, music and captions, then refine it with more prompts.
        </p>
        <Button size="large" variant="cta" onClick={finish} className="mt-2xl w-(--rx-onb-button-w)">
          Get started
        </Button>
      </section>
    </div>
  );
}
