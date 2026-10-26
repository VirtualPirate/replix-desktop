import { CircleNotch } from "@phosphor-icons/react/ssr";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api";
import { reason, useVerify } from "@/lib/orchestrator";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Field, Form, Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

// Verify email to download (VERIFY_EMAIL_TO_DOWNLOAD): Export…'s Save… opens this until this computer has a
// verified email; Settings › Account opens it too, with its own wording (Verify email, Change email). Step 1
// emails a magic link; step 2 checks every 3 s until it's clicked, then the toast and, from Export…, its save
// (HD's or a made 4K's save dialog, or a new 4K's). Mounted once at app level (app-shell.tsx): the preview, the menu bar, ⌘K and Settings reach it.

const CHECK_MS = 3000;
/** Send again waits this long after every send. */
const COOLDOWN_S = 30;
/** Checks stop this long after the last send. */
const GIVE_UP_MS = 30 * 60_000;
/** main/verify.ts's line for the server's 400: it also marks the field. */
const BAD_EMAIL = "Enter a full email address, like you@company.com.";

export function VerifyEmailDialog() {
  const open = useVerify((s) => s.open);
  if (!open) return null;
  return "demoId" in open ? <VerifyEmail demoId={open.demoId} onVerified={open.onVerified} /> : <VerifyEmail change={open.change} />;
}

/** `demoId`: opened by its Export… (`onVerified`: its save); else by Settings › Account, `change` for Change email. */
function VerifyEmail({ demoId, onVerified, change }: { demoId?: string; onVerified?: () => void; change?: boolean }) {
  const formId = useId();
  const email = useVerify((s) => s.email);
  const verified = useVerify((s) => s.verified);
  const close = () => useVerify.setState({ open: null });
  /** Step 2 once a link is sent: to whom, and when the last send was. */
  const [sent, setSent] = useState<{ to: string; at: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const to = sent?.to;
  const left = sent ? Math.ceil((sent.at + COOLDOWN_S * 1000 - now) / 1000) : 0;
  const gaveUp = !!sent && now - sent.at >= GIVE_UP_MS;
  const field = useRef<HTMLInputElement>(null);
  const step2 = useRef<HTMLParagraphElement>(null);

  // Focus follows the step: the field (after an error too), or step 2's text after each send (its buttons go away or disable).
  const at = sent?.at;
  useEffect(() => {
    if (!sending) (at ? step2.current : field.current)?.focus();
  }, [at, sending]);

  // Step 2's clock: the Send again countdown and the 30 minutes.
  useEffect(() => {
    if (!to) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [to]);

  // The checks, only while step 2 waits: closing, a different email or giving up stops them. A failed one is silent.
  useEffect(() => {
    if (!to || gaveUp) return;
    let live = true;
    const t = window.setInterval(() => {
      void api.verify
        .check(to)
        .catch(() => false)
        .then((ok) => {
          if (!ok || !live) return;
          live = false;
          useVerify.setState({ open: null, verified: to });
          useToast.getState().show("Email verified");
          onVerified?.();
        });
    }, CHECK_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [to, gaveUp, onVerified]);

  const wait = (address: string) => {
    const at = Date.now();
    setSent({ to: address, at });
    setNow(at);
  };
  /** Step 1's Send link, or step 2's Send again: the countdown and the 30 minutes restart, and waiting carries on. */
  const send = async (address: string) => {
    setError(null);
    if (sent) wait(address);
    else setSending(true);
    try {
      await api.verify.send(address);
      if (!sent) wait(address);
    } catch (e) {
      setError(reason(e));
    }
    setSending(false);
  };

  const line = gaveUp ? "Replix stopped waiting after 30 minutes. Send the link again, then click it." : error;
  const bad = error === BAD_EMAIL;
  return (
    <Modal
      title={sent ? "Check your inbox" : change ? "Change your email" : demoId ? "Verify your email to download" : "Verify your email"}
      onClose={close}
      footer={
        // Keyed: the focused Send link must not become step 2's Cancel.
        <div key={sent ? "inbox" : "email"} className="flex justify-end gap-sm">
          {sent ? (
            <>
              <Button variant="ghost" className="mr-auto" onClick={() => (setSent(null), setError(null))}>
                Use a different email
              </Button>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button variant={gaveUp ? "primary" : "secondary"} disabled={left > 0} onClick={() => void send(sent.to)}>
                {left > 0 ? `Send again in 0:${String(left).padStart(2, "0")}` : "Send again"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" form={formId} disabled={!email.trim()} loading={sending} loadingText="Sending…">
                Send link
              </Button>
            </>
          )}
        </div>
      }
    >
      {sent ? (
        <div className="flex flex-col gap-md">
          <p ref={step2} tabIndex={-1} className="no-ring text-subheadline text-muted">
            Click the link in the email sent to <b className="font-medium text-text wrap-anywhere">{sent.to}</b>. Any device works.{demoId ? " The video saves when you do." : null}
          </p>
          {line ? (
            <p role="alert" className="text-footnote text-danger">
              {line}
            </p>
          ) : (
            <p className="flex items-center gap-sm text-footnote text-subtle">
              <CircleNotch aria-hidden="true" weight="bold" className="size-3.5 animate-spin" />
              Waiting for the link…
            </p>
          )}
        </div>
      ) : (
        <form
          id={formId}
          noValidate // the server says what's a bad address (its 400), not the browser
          className="flex flex-col gap-md"
          onSubmit={(e) => {
            e.preventDefault();
            const address = email.trim().toLowerCase();
            if (address === verified) close(); // Change email to the current one: it's verified already, nothing to send
            else if (address && !sending) void send(address);
          }}
        >
          <p className="text-subheadline text-muted">
            {demoId ? (
              "Replix emails you a link. You only do this once on this computer."
            ) : change ? (
              <>
                Replix emails a link to the new address. Until you click it, downloads keep using <b className="font-medium text-text wrap-anywhere">{verified}</b>.
              </>
            ) : (
              "Replix emails you a link. Once it’s verified, you can download videos on this computer."
            )}
          </p>
          <Form>
            <Field label="Email" htmlFor={`${formId}-email`}>
              <Input
                ref={field}
                id={`${formId}-email`}
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                data-autofocus
                value={email}
                disabled={sending}
                aria-invalid={bad || undefined}
                className={bad ? "[&_input]:border-danger!" : undefined}
                onChange={(e) => useVerify.setState({ email: e.target.value })}
              />
              {error ? (
                <p role="alert" className="text-footnote text-danger">
                  {error}
                </p>
              ) : null}
            </Field>
          </Form>
        </form>
      )}
    </Modal>
  );
}
