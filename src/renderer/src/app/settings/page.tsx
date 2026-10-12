import { useSearchParams } from "@/router/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { CheckCircle } from "@phosphor-icons/react/ssr";
import { api } from "@/lib/api";
import { tildePath } from "@/lib/claude-code";
import { useStore } from "@/lib/store";
import type { VideoFormat } from "@shared/types";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented, SwitchButton } from "@/components/ui/controls";
import { Field, Form, Select } from "@/components/ui/input";

type Tab = "general" | "claude";
const TABS: { value: Tab; label: string }[] = [
  { value: "general", label: "General" },
  { value: "claude", label: "Claude Code" },
];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-xl">
      <div>
        <h2 className="text-headline font-semibold">{title}</h2>
        {description ? <p className="mt-2xs text-subheadline text-muted">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

function General() {
  const d = useStore((s) => s.defaults);
  const setDefault = useStore((s) => s.setDefaults);
  return (
    <Section title="Defaults for new demos" description="New demos start with these. You can change them in any demo.">
      <Form>
        <Field label="Voice" htmlFor="default-voice">
          <Select id="default-voice" value={d.voice} onChange={(e) => setDefault({ voice: e.target.value as typeof d.voice })} className="max-w-60">
            <option value="ava">Ava</option>
            <option value="leo">Leo</option>
            <option value="maya">Maya</option>
            <option value="sam">Sam</option>
          </Select>
        </Field>
        <Field label="Format">
          <Segmented<VideoFormat>
            label="Format"
            value={d.format}
            onChange={(f) => setDefault({ format: f })}
            options={[
              { value: "16:9", label: "16:9" },
              { value: "9:16", label: "9:16" },
              { value: "1:1", label: "1:1" },
            ]}
            className="self-start"
          />
        </Field>
        <Field label="Captions" htmlFor="default-captions" hint="Show captions in new demos." align="center">
          <SwitchButton id="default-captions" checked={d.captions} onChange={(v) => setDefault({ captions: v })} />
        </Field>
      </Form>
    </Section>
  );
}

function ClaudeCode() {
  const cli = useStore((s) => s.cli);
  const connectCli = useStore((s) => s.connectCli);
  const toast = useToast((t) => t.show);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const found = await api.cli.detect().catch(() => null);
    setChecking(false);
    if (found) connectCli(found);
    toast(found ? `Claude Code ${found.version} is ready` : "Claude Code wasn’t found");
  };
  // SetupGate (root layout) keeps this page behind setup; this only narrows the type.
  if (!cli) return null;
  return (
    <Section title="Status" description="Replix runs Claude Code on this computer to read your code and make your videos.">
      <div className="flex flex-wrap items-center gap-lg">
        <CheckCircle aria-hidden="true" weight="fill" className="size-5 shrink-0 text-text" />
        <div className="min-w-0 flex-1">
          <p className="text-subheadline font-semibold">Claude Code {cli.version}</p>
          <p className="truncate font-mono text-footnote text-muted">{tildePath(cli.path)}</p>
        </div>
        <Button variant="secondary" size="regular" loading={checking} loadingText="Checking…" onClick={check}>
          Check again
        </Button>
      </div>
    </Section>
  );
}

function SettingsSection() {
  const params = useSearchParams();
  const hydrated = useStore((s) => s.hydrated);
  const tab: Tab = params.get("tab") === "claude" ? "claude" : "general";

  if (!hydrated) return <div className="shimmer h-40 rounded-lg" aria-busy="true" />;
  return (
    // The sidebar picks the section: Settings > General, Claude Code.
    <>
      <h1 className="mb-2xl text-large-title tracking-tight">{TABS.find((t) => t.value === tab)?.label}</h1>
      {tab === "general" ? <General /> : <ClaudeCode />}
    </>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <Suspense fallback={<div className="shimmer h-40 rounded-lg" aria-busy="true" />}>
        <SettingsSection />
      </Suspense>
    </div>
  );
}
