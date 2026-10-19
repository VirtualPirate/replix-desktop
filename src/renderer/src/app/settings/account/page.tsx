import { useEffect } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react/ssr";
import { api } from "@/lib/api";
import { useVerify } from "@/lib/orchestrator";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Settings › Account (VERIFY_EMAIL_TO_DOWNLOAD only): this computer's verified email. Its button opens Download's
// verify dialog (components/workspace/verify-email.tsx) with Settings wording; the card follows useVerify's
// `verified`, so it updates as soon as the dialog verifies.

export default function AccountPage() {
  const verified = useVerify((s) => s.verified);
  // Asked once, the same cache as Download's.
  useEffect(() => {
    if (useVerify.getState().verified === undefined) void api.verify.status().then((v) => useVerify.setState({ verified: v }));
  }, []);
  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <h1 className="mb-2xl text-large-title tracking-tight">Account</h1>
      <Card className="flex flex-col gap-xl">
        <div>
          <h2 className="text-headline font-semibold">Email</h2>
          <p className="mt-2xs text-subheadline text-muted">Replix asks for a verified email before you download a video.</p>
        </div>
        {verified === undefined ? (
          <div aria-busy="true" className="flex flex-wrap items-start gap-lg">
            <div className="shimmer size-5 shrink-0 rounded-pill" />
            <div className="flex min-w-0 flex-1 flex-col gap-xs">
              <div className="shimmer h-3 w-45 rounded-pill" />
              <div className="shimmer h-2.5 w-70 rounded-pill" />
            </div>
          </div>
        ) : verified ? (
          <div className="flex flex-wrap items-start gap-lg">
            <CheckCircle aria-hidden="true" weight="fill" className="size-5 shrink-0 text-text" />
            <div className="min-w-0 flex-1">
              <p className="text-subheadline font-semibold wrap-anywhere">{verified}</p>
              <p className="mt-2xs text-footnote text-subtle">Verified. You can download videos on this computer.</p>
            </div>
            <Button variant="secondary" onClick={() => useVerify.setState({ open: { change: true }, email: "" })}>
              Change email
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-lg">
            <WarningCircle aria-hidden="true" weight="fill" className="size-5 shrink-0 text-subtle" />
            <div className="min-w-0 flex-1">
              <p className="text-subheadline font-semibold">No email yet</p>
              <p className="mt-2xs text-footnote text-subtle">Verify one to download videos on this computer.</p>
            </div>
            <Button variant="secondary" onClick={() => useVerify.setState({ open: { change: false } })}>
              Verify email
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
