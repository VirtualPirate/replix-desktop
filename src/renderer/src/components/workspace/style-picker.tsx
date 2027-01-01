import {
  ArrowLeft,
  ArrowSquareOut,
  CaretDown,
  CaretLeft,
  Check,
  CircleNotch,
  Clock,
  DotsThree,
  FilmStrip,
  FolderOpen,
  Info,
  MagnifyingGlass,
  Pause,
  PencilSimple,
  Play,
  Plus,
  SquaresFour,
  Star,
  Stop,
  Trash,
  Warning,
  WarningCircle,
  X,
} from "@phosphor-icons/react/ssr";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import type { VideoInfo } from "@shared/ipc";
import { DEFAULT_STYLE, STYLES, isUserStyle, modelLabel, recommendedModel } from "@shared/options";
import type { BuiltinStyle, Demo, Style, UserStyle } from "@shared/types";
import { api } from "@/lib/api";
import { shortcutLabel } from "@/lib/commands";
import { makeStyle, reason, runStyle, stopStyle } from "@/lib/orchestrator";
import { formatTime, minutesLeft, recentStyles, styleReady, useStore, type StyleBrowserState } from "@/lib/store";
import { tildePath } from "@/lib/tilde-path";
import { WIDE, useMedia } from "@/lib/use-media";
import { navigate } from "@/router/navigation";
import { stylesKeys } from "@/components/app/app-shell";
import { Button, IconButton } from "@/components/ui/button";
import { arrowKeys } from "@/components/ui/controls";
import { Field, Form, Input, Select } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/components/ui/cn";
import walkthrough from "@/assets/style-thumbnails/walkthrough.svg";
import polished from "@/assets/style-thumbnails/polished.svg";
import launch from "@/assets/style-thumbnails/launch.svg";
import spotlight from "@/assets/style-thumbnails/spotlight.svg";
import neon from "@/assets/style-thumbnails/neon.svg";
import airy from "@/assets/style-thumbnails/airy.svg";
import aurora from "@/assets/style-thumbnails/aurora.svg";
import halo from "@/assets/style-thumbnails/halo.svg";
import kinetic from "@/assets/style-thumbnails/kinetic.svg";
import sky from "@/assets/style-thumbnails/sky.svg";

// Picking a demo's style before v1: its picture, the composer's Style menu (favourites, recent, yours, then Browse)
// and the style browser, a large dialog with purposes on the left, a grid in the middle and the selection on the
// right. The browser also makes the user's own styles from a video file (design/style-from-video, A1–A5): its form,
// then the style's card in Yours while its job runs, failed, or ready to compare with the reference and refine. A
// built-in style made after a video plays it in the browser's theater. Counts and lists come from STYLES plus the
// user's ready styles.

type Reference = NonNullable<(typeof STYLES)[number]["reference"]>;
/** A built-in style has a `reference` when it was made after a video; a user style never does (its video is its own). */
type StyleInfo = { id: Style; label: string; short: string; description: string; purpose: string; bestFor: string; length: string; reference?: Reference };

/** A style's names and browser facts. A user style that was deleted (a demo may still name it) is "Deleted style". */
export function styleOf(id: Style, mine: UserStyle[]): StyleInfo {
  if (!isUserStyle(id)) return STYLES.find((s) => s.id === id) ?? STYLES[0];
  const s = mine.find((x) => x.id === id);
  if (!s || s.removed) return { id, label: "Deleted style", short: "Deleted style", description: "", purpose: "", bestFor: "", length: "" };
  return { id, label: s.label, short: s.short, description: s.description, purpose: s.purpose, bestFor: s.bestFor, length: s.length };
}

/** Built-in plus the user's ready styles: every count of styles. */
export const styleCount = (mine: UserStyle[]) => STYLES.length + mine.filter(styleReady).length;

/** The browser's purposes, in order of first appearance in STYLES. */
const PURPOSES = [...new Set(STYLES.map((s) => s.purpose))];

/** The thread's cards: recent styles, then STYLES order, three at most; the demo's own style is always one. */
export function suggestedStyles(style: Style, recent: Style[]): Style[] {
  const suggested = [...new Set([...recent, ...STYLES.map((s) => s.id)])].slice(0, 3);
  return suggested.includes(style) ? suggested : [style, suggested[0], suggested[1]];
}

/** Newest first. */
const newest = (a: UserStyle, b: UserStyle) => b.createdAt - a.createdAt;

/* ---------- a user style's state ---------- */

type Status = "making" | "failed" | "stopped" | "ready" | "deleted";
/** A row whose first pass never started (jobs.start refused it) reads as failed: Try again starts it. */
const statusOf = (s: UserStyle | undefined): Status => (!s || s.removed ? "deleted" : (s.run?.state ?? (s.pass >= 1 ? "ready" : "failed")));

/** The writer skill's steps (resources/skill/write-video-style), in order. */
const PREP = "Cutting the video into frames";
const READ = "Reading the video";
const BUILD = "Building the engine";
const TRY = "Trying it on your screens";
const STEPS = [PREP, READ, BUILD, TRY];

/** "5 of 10" → [5, 10] */
const ofDetail = (detail?: string) => {
  const m = /(\d+) of (\d+)/.exec(detail ?? "");
  return m && Number(m[2]) > 0 ? [Number(m[1]), Number(m[2])] : null;
};

/** How far a pass is: the steps done, and the current one's part ("5 of 10"). */
function progressOf(run: NonNullable<UserStyle["run"]>) {
  const cur = run.steps.at(-1);
  const i = STEPS.indexOf(cur?.label ?? "");
  if (i < 0) return 0;
  const part = ofDetail(cur?.detail);
  return (i + (cur?.done ? 1 : part ? part[0] / part[1] : 0)) / STEPS.length;
}

/** "M:SS", rounded up (main's message for a long video). */
const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, "0")}`;
/** A file's folder for display: "~/Videos/References". */
const folderOf = (path: string) => tildePath(path.replace(/[\\/][^\\/]*$/, ""));
/** The reference's limits (main checks them again in styles.create). */
const videoProblem = (v: VideoInfo) =>
  v.duration > 120 ? `This video is ${clock(v.duration)}. Use one up to 2:00, or trim it to the part you like first.` : v.duration < 3 ? "This video is too short. Use one of at least 3 seconds." : null;
/** The job's error at Prep when the reference can no longer be read. */
const unreadable = (s: UserStyle) => /^Couldn.t read .* Choose another copy\.$/.test(s.run?.error ?? "");

/* ---------- picture ---------- */

/** Each built-in style's poster still: the frame a viewer would pause on. Vite emits each file (inlined as a data: URL
 *  or copied next to the bundle, relative to index.html), so it loads from file:// too. A style without an entry fails
 *  typecheck. */
const THUMBS: Record<BuiltinStyle, string> = { walkthrough, polished, launch, spotlight, neon, airy, aurora, halo, kinetic, sky };
const PICTURE = "relative block overflow-hidden bg-letterbox";
/** A style being made (A3). */
const STRIPES = "bg-[repeating-linear-gradient(135deg,var(--rx-surface-sunken)_0_8px,var(--rx-surface-muted)_8px_16px)]";

/** A tiny picture of a style (decoration): a built-in style's poster still, a user style's still of its video (stripes
 *  while it's being made, unless `still`). `className` sizes it: its aspect ratio, width and corners. */
export function StylePicture({ style, className, children, still = false }: { style: Style; className: string; children?: ReactNode; still?: boolean }) {
  const mine = useStore((s) => (isUserStyle(style) ? s.userStyles.find((x) => x.id === style) : undefined));
  if (!isUserStyle(style))
    return (
      <span aria-hidden="true" className={cn(PICTURE, className)}>
        <img src={THUMBS[style]} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
        {children}
      </span>
    );
  const stripes = !still && mine?.run?.state === "making";
  return (
    <span aria-hidden="true" className={cn(PICTURE, stripes ? STRIPES : !mine && "bg-surface-sunken", className)}>
      {mine && !stripes ? <img src={api.files.url(mine.poster)} alt="" draggable={false} className="absolute inset-0 size-full object-cover" /> : null}
      {children}
    </span>
  );
}

/* ---------- the Style menu (B2) ---------- */

/** The composer's Style control while the style can change; `disabled` while v1 is being made. */
export function StyleMenu({ demo, disabled, onBrowse, triggerClassName }: { demo: Demo; disabled: boolean; onBrowse: () => void; triggerClassName: string }) {
  const setStyle = useStore((s) => s.setStyle);
  const favorites = useStore((s) => s.favoriteStyles);
  const demos = useStore((s) => s.demos);
  const mine = useStore((s) => s.userStyles);
  const current = styleOf(demo.style, mine);
  const ready = mine.filter(styleReady).sort(newest);
  const starred = [...STYLES, ...ready.map((s) => styleOf(s.id, mine))].filter((s) => favorites.includes(s.id));
  const recent = recentStyles(demos, mine)
    .filter((id) => !favorites.includes(id))
    .slice(0, 3)
    .map((id) => styleOf(id, mine));
  // Popular (STYLES order) only when there's neither.
  const sections: [string, StyleInfo[]][] = starred.length || recent.length ? [["Favourites", starred], ["Recent", recent]] : [["Popular", STYLES.slice(0, 3)]];
  // Yours: the ready ones not listed above, and the ones being made (greyed).
  const listed = new Set(sections.flatMap(([, l]) => l.map((s) => s.id)));
  const yours = mine.filter((s) => (styleReady(s) || (!s.removed && s.run?.state === "making")) && !listed.has(s.id)).sort(newest);
  return (
    <Menu
      label={`Style: ${current.short}`}
      disabled={disabled}
      // Above the control, flush with the composer's left edge.
      alignLeft="--composer"
      className="mt-md w-85"
      triggerClassName={triggerClassName}
      trigger={
        <>
          {/* The 88px picture at a quarter, in a 22×14 box. */}
          <span aria-hidden="true" className="h-3.5 w-5.5 shrink-0 overflow-hidden rounded-[3px]">
            <StylePicture style={current.id} className="aspect-[16/10] w-22 origin-top-left scale-25" />
          </span>
          <span className="max-w-40 truncate">{current.short}</span>
          <CaretDown aria-hidden="true" weight="bold" className="size-3" />
        </>
      }
      items={[
        ...sections.flatMap(([section, list]) =>
          list.map((s, i) => ({
            label: s.label,
            description: s.description,
            checked: s.id === demo.style,
            section: i ? undefined : section,
            picture: <StylePicture style={s.id} className="aspect-[16/10] w-13 shrink-0 rounded-[3px]" />,
            onSelect: () => setStyle(demo.id, s.id),
          })),
        ),
        ...yours.map((s, i) => ({
          label: s.label,
          description: styleReady(s) ? s.description : "Making…",
          checked: s.id === demo.style,
          disabled: !styleReady(s),
          section: i ? undefined : "Yours",
          picture: <StylePicture style={s.id} className="aspect-[16/10] w-13 shrink-0 rounded-[3px]" />,
          onSelect: () => setStyle(demo.id, s.id),
        })),
        {
          label: `Browse all ${styleCount(mine)} styles…`,
          icon: <SquaresFour aria-hidden="true" weight="bold" className="size-3.5 shrink-0" />,
          divider: true,
          note: starred.length ? undefined : "Star a style in the browser to keep it at the top here.",
          shortcut: shortcutLabel(stylesKeys),
          onSelect: onBrowse,
        },
      ]}
    />
  );
}

/* ---------- the reference video ---------- */

const YOUTUBE = "https://www.youtube-nocookie.com";

/** A reference's credit: its title on two lines at most, then channel · length. `className`: the title's size. */
function Credit({ reference, className }: { reference: Reference; className: string }) {
  return (
    <span className="block min-w-0 flex-1">
      <span className={cn("line-clamp-2 font-semibold text-text", className)}>{reference.title}</span>
      <span className="mt-inset block truncate text-caption text-subtle">
        {reference.by} · {formatTime(reference.seconds)}
      </span>
    </span>
  );
}

/** The video on YouTube: main sends the link to the default browser. */
function OpenOnYouTube({ id }: { id: string }) {
  return (
    <a
      href={`https://www.youtube.com/watch?v=${id}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex shrink-0 items-center gap-2xs text-footnote text-muted transition-colors duration-(--rx-dur) hover:text-text"
    >
      Open on YouTube
      <ArrowSquareOut aria-hidden="true" weight="bold" className="size-3" />
    </a>
  );
}

/**
 * A style's reference video in YouTube's player: mount it to play it, unmount it to stop the sound. The player
 * answers over postMessage once it's told someone listens (YouTube's own script isn't allowed here). Failed: offline,
 * no answer in 10 s, or the player's own error (153: no Referer, which main adds).
 */
function ReferenceVideo({ reference }: { reference: Reference }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const start = () => (navigator.onLine ? "loading" : "failed");
  const [state, setState] = useState<"loading" | "ready" | "failed">(start);
  // Try again adds one: a fresh iframe.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!navigator.onLine) return;
    let ready = false;
    const fail = () => setState("failed");
    const timer = setTimeout(fail, 10_000);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE || e.source !== frame.current?.contentWindow) return;
      let event: unknown;
      try {
        event = JSON.parse(e.data).event;
      } catch {
        return;
      }
      if (event === "onError") fail();
      if (event !== "onReady") return;
      ready = true;
      clearTimeout(timer);
      setState("ready");
    };
    const onOffline = () => ready || fail();
    window.addEventListener("message", onMessage);
    window.addEventListener("offline", onOffline);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("offline", onOffline);
    };
  }, [attempt]);

  return (
    <div className="relative aspect-video w-full max-w-180 shrink-0 overflow-hidden rounded-sm bg-letterbox">
      {state === "failed" ? (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-sm bg-surface-muted p-md text-center">
          <WarningCircle aria-hidden="true" weight="bold" className="size-4 text-danger" />
          <p className="text-footnote font-semibold text-text">Couldn't play this video.</p>
          <p className="text-footnote text-muted">Check your connection, or watch it on YouTube.</p>
          <div className="flex items-center gap-sm">
            <Button variant="secondary" onClick={() => (setState(start()), setAttempt((a) => a + 1))}>
              Try again
            </Button>
            <OpenOnYouTube id={reference.youtube} />
          </div>
        </div>
      ) : (
        <>
          <iframe
            key={attempt}
            ref={frame}
            src={`${YOUTUBE}/embed/${reference.youtube}?autoplay=1&rel=0&playsinline=1&enablejsapi=1`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            title={`Reference video: ${reference.title}`}
            onLoad={(e) => e.currentTarget.contentWindow?.postMessage('{"event":"listening","id":1,"channel":"widget"}', YOUTUBE)}
            className="absolute inset-0 size-full"
          />
          {state === "loading" ? (
            <div className="shimmer absolute inset-0">
              <span role="status" className="sr-only">
                Loading the video
              </span>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ---------- the style browser (B3, B4) ---------- */

// MusicSearch's field (tools-panel.tsx): Input's panel tone, with a magnifier.
const SEARCH =
  "h-(--rx-control-md) w-full rounded-xs border border-transparent bg-surface-muted pl-2xl pr-sm text-footnote text-text transition-[border-color,box-shadow] duration-(--rx-dur) ease-rx placeholder:text-subtle hover:border-border-strong focus:border-selected-border focus:outline-none pointer-coarse:min-h-(--rx-touch-target)";
/** A card of the grid (and the add tile's frame). */
const CARD = "flex min-w-0 flex-col gap-sm rounded-[12px] border px-xs pb-sm pt-xs text-left transition-[border-color,background-color] duration-(--rx-dur)";
/** A form field's label, above its control. */
const LABEL = "text-footnote font-semibold text-muted";
const HINT = "text-footnote text-subtle";

function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-3xl text-center">
      <div>
        <p className="text-body font-semibold text-text">{title}</p>
        <p className="mx-auto mt-2xs max-w-[42ch] text-footnote text-subtle">{children}</p>
        {action ? <div className="mt-lg flex justify-center gap-sm">{action}</div> : null}
      </div>
    </div>
  );
}

/** A line under a field that says what's wrong with it. */
function Problem({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-xs text-footnote text-danger">
      <Warning aria-hidden="true" weight="bold" className="mt-inset size-3.5 shrink-0" />
      {children}
    </p>
  );
}

/** The browser where it's open (app-shell.tsx), so a toast can open it too. */
export function StyleBrowserHost() {
  const at = useStore((s) => s.styleBrowser);
  const demo = useStore((s) => (at?.demoId ? s.demos.find((d) => d.id === at.demoId) : undefined));
  const close = useStore((s) => s.closeStyleBrowser);
  return at ? <StyleBrowser demo={demo ?? null} at={at} onClose={close} /> : null;
}

/**
 * "Choose a style": mount it to open it (Modal's pattern). Opens on the demo's style, All, no search (or where `at`
 * says). A click selects, Enter or a double click uses it. Below `wide` there's no detail column and a click uses the
 * style, except a user style that isn't ready and a browser without a demo (opened from a toast), which select.
 * A built-in style's "Inspired by" row opens the theater: its reference video in place of the header and body, which
 * keep their rail row, search and selection for the way back.
 */
export function StyleBrowser({ demo, at, onClose }: { demo: Demo | null; at: StyleBrowserState; onClose: () => void }) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const inspired = useRef<HTMLButtonElement>(null);
  const wide = useMedia(WIDE);
  const setStyle = useStore((s) => s.setStyle);
  const favorites = useStore((s) => s.favoriteStyles);
  const toggleFavorite = useStore((s) => s.toggleFavoriteStyle);
  const demos = useStore((s) => s.demos);
  const mine = useStore((s) => s.userStyles);
  const [selected, setSelected] = useState<Style>(at.selected ?? demo?.style ?? DEFAULT_STYLE);
  // A rail row's name: Favourites, Recent, Yours, All or a purpose.
  const [row, setRow] = useState(at.row ?? "All");
  const [query, setQuery] = useState("");
  // The form (A2) in place of the grid.
  const [making, setMaking] = useState(false);
  // Why a pass couldn't start (jobs.start refused it), by style.
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [watching, setWatching] = useState(false);
  // The video id whose poster didn't load (offline): its row is text only.
  const [noPoster, setNoPoster] = useState<string>();
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    // Closing (not just removing) it gives focus back to the opener.
    return () => d.close();
  }, []);
  // The form and the grid swap: focus starts on the new body's first control.
  const swapped = useRef(false);
  useEffect(() => {
    if (swapped.current) ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    swapped.current = true;
  }, [making]);

  const ready = mine.filter(styleReady).sort(newest);
  const yours = mine.filter((s) => !s.removed).sort(newest);
  const info = (s: UserStyle) => styleOf(s.id, mine);
  const all = [...STYLES, ...ready.map(info)];
  const rows: Record<string, StyleInfo[]> = {
    Favourites: all.filter((s) => favorites.includes(s.id)),
    Recent: recentStyles(demos, mine).slice(0, 8).map((id) => styleOf(id, mine)),
    Yours: yours.map(info),
    All: all,
    ...Object.fromEntries(PURPOSES.map((p) => [p, all.filter((s) => s.purpose === p)])),
  };
  const q = query.trim();
  const shown = q ? [...STYLES, ...yours.map(info)].filter((s) => [s.label, s.description, s.purpose, s.bestFor].some((t) => t.toLowerCase().includes(q.toLowerCase()))) : rows[row];
  // The add tile: the last in Yours and in All.
  const adds = !q && (row === "Yours" || row === "All");
  // The selected card is the Tab stop; the first one when the filter hides it.
  const stop = shown.some((s) => s.id === selected) ? selected : shown[0]?.id;
  const pick = styleOf(selected, mine);
  const user = isUserStyle(selected) ? mine.find((s) => s.id === selected) : undefined;
  const status = isUserStyle(selected) ? statusOf(user) : "ready";
  const starred = favorites.includes(pick.id);
  const usable = status === "ready";
  // Below `wide` the detail column shows only where a click can't use the style.
  const detail = wide || !demo || (isUserStyle(selected) && !usable);
  const close = () => ref.current?.close();
  const use = (id: Style) => {
    if (!demo) return;
    setStyle(demo.id, id);
    close();
  };
  const canUse = (id: Style) => !!demo && (!isUserStyle(id) || statusOf(mine.find((s) => s.id === id)) === "ready");
  const made = (id: string, error: string | null) => {
    setMaking(false);
    setQuery("");
    setRow("Yours");
    setSelected(id as Style);
    if (error) setRefused((r) => ({ ...r, [id]: error }));
  };
  // The reference in the theater, if it's open.
  const theater = watching ? pick.reference : undefined;
  // Focus follows the view: Back in the theater, the row that opened it on the way back.
  const watch = (on: boolean) => {
    setWatching(on);
    requestAnimationFrame(() => (on ? back : inspired).current?.focus());
  };
  /** Starts a pass of the selected style; a refusal shows on it. */
  const pass = async (s: UserStyle, prompt: string) => {
    const error = await runStyle(s.id, s.pass + 1, prompt);
    setRefused(({ [s.id]: _, ...r }) => (error ? { ...r, [s.id]: error } : r));
    return error;
  };

  const railRow = (name: string, icon?: ReactNode) => (
    <button
      key={name}
      type="button"
      aria-current={row === name || undefined}
      onClick={() => (setRow(name), setQuery(""), setMaking(false))}
      className={cn(
        "flex h-(--rx-control-lg) items-center gap-sm rounded-xs px-sm text-left text-subheadline transition-colors duration-(--rx-dur-fast) pointer-coarse:min-h-(--rx-touch-target)",
        row === name && !making ? "bg-selected-fill font-medium text-text" : "text-muted hover:bg-surface-muted hover:text-text",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="tabular text-footnote text-subtle">{rows[name].length}</span>
    </button>
  );

  const card = (s: StyleInfo) => {
    const on = s.id === selected;
    const fav = favorites.includes(s.id);
    const u = isUserStyle(s.id) ? mine.find((x) => x.id === s.id) : undefined;
    const st = u ? statusOf(u) : "ready";
    const meta = st === "making" ? `Making · about ${minutesLeft(u!.run!)} min left` : st === "failed" ? "Failed" : st === "stopped" ? "Stopped" : `${s.purpose} · ${s.length}`;
    return (
      <button
        key={s.id}
        type="button"
        {...(wide ? { role: "radio", "aria-checked": on, tabIndex: s.id === stop ? 0 : -1 } : {})}
        aria-label={`${s.label}${fav ? ", favourite" : ""}${st === "ready" ? "" : `, ${st}`}`}
        onClick={() => (wide || !canUse(s.id) ? setSelected(s.id) : use(s.id))}
        onDoubleClick={wide && canUse(s.id) ? () => use(s.id) : undefined}
        onKeyDown={(e) => {
          if (!wide || e.key !== "Enter" || !canUse(s.id)) return;
          e.preventDefault();
          use(s.id);
        }}
        className={cn(CARD, on ? "border-selected-border bg-selected-fill" : "border-border bg-surface-muted hover:border-border-strong")}
      >
        <StylePicture style={s.id} className="aspect-[16/10] w-full rounded-2xs">
          {fav ? <Star weight="fill" className="absolute left-xs top-xs z-1 size-3 text-text drop-shadow-[0_1px_2px_rgb(0_0_0/0.6)]" /> : null}
          {wide && on ? (
            <span className="absolute right-xs top-xs z-1 grid size-5 place-items-center rounded-pill bg-active text-on-active">
              <Check weight="bold" className="size-2.75" />
            </span>
          ) : null}
          {s.reference ? (
            <span className="absolute bottom-xs right-xs z-1 inline-flex items-center gap-inset rounded-2xs bg-overlay px-2xs tabular font-mono text-caption text-text">
              <Play weight="fill" className="size-2" />
              {formatTime(s.reference.seconds)}
            </span>
          ) : null}
          {st === "making" ? (
            <span className="absolute inset-x-sm bottom-sm z-1 h-0.75 rounded-pill bg-border-strong">
              <span className="absolute inset-y-0 left-0 rounded-pill bg-text" style={{ width: `${progressOf(u!.run!) * 100}%` }} />
            </span>
          ) : null}
        </StylePicture>
        <span className="line-clamp-2 px-2xs text-footnote font-semibold text-text">{s.label}</span>
        <span className="truncate px-2xs text-caption text-subtle">{meta}</span>
      </button>
    );
  };

  const addTile = (
    <button key="add" type="button" onClick={() => setMaking(true)} className={cn(CARD, "border-dashed border-border-strong bg-transparent hover:border-selected-border")}>
      <span aria-hidden="true" className="grid aspect-[16/10] w-full place-items-center rounded-2xs text-muted">
        <Plus weight="bold" className="size-5.5" />
      </span>
      <span className="line-clamp-2 px-2xs text-footnote font-semibold text-text">Make a style from a video</span>
      <span className="truncate px-2xs text-caption text-subtle">From a video file</span>
    </button>
  );

  return (
    <dialog
      ref={ref}
      closedby="any"
      aria-labelledby={titleId}
      // Esc or a click outside leaves the theater first.
      onCancel={(e) => {
        if (!watching) return;
        e.preventDefault();
        watch(false);
      }}
      onClose={onClose}
      className={cn(
        "rx-dialog m-auto h-[calc(100dvh-2rem)] w-[calc(100%-2*var(--rx-space-lg))] max-w-(--rx-dialog-lg-w) flex-col overflow-hidden rounded-lg border border-border bg-surface p-0 text-text shadow-lg open:flex",
        // Comparing a ready style of yours with its video needs the room (A4).
        !making && isUserStyle(selected) && usable ? "max-h-(--rx-dialog-compare-h)" : "max-h-(--rx-dialog-lg-h)",
      )}
    >
      {theater ? (
        <>
          <div className="flex shrink-0 items-center gap-md border-b border-border pb-md pl-xl pr-lg pt-lg">
            <IconButton ref={back} label="Back to styles" onClick={() => watch(false)}>
              <CaretLeft aria-hidden="true" weight="bold" className="size-4" />
            </IconButton>
            <h2 id={titleId} className="shrink-0 text-title3 font-semibold tracking-tight">
              {pick.label}
            </h2>
            <span className="min-w-0 truncate text-subheadline text-subtle">Inspired by</span>
            <IconButton label="Close" className="ml-auto" onClick={close}>
              <X aria-hidden="true" weight="bold" className="size-4" />
            </IconButton>
          </div>
          <div className="flex min-h-0 flex-1 flex-col items-center gap-md overflow-y-auto px-xl py-lg">
            <ReferenceVideo reference={theater} />
            <div className="flex w-full max-w-180 items-start gap-lg">
              <Credit reference={theater} className="text-subheadline" />
              <OpenOnYouTube id={theater.youtube} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-sm border-t border-border pb-lg pl-xl pr-lg pt-md">
            <p className="min-w-0 flex-1 text-caption text-subtle">A reference video. It was not made with Replix.</p>
            <Button variant="ghost" onClick={() => watch(false)}>
              Back
            </Button>
            {demo ? <Button onClick={() => use(selected)}>Use this style</Button> : null}
          </div>
        </>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-md border-b border-border pb-md pl-xl pr-lg pt-lg">
            {making ? (
              <IconButton label="Back" className="-ml-xs" onClick={() => setMaking(false)}>
                <ArrowLeft aria-hidden="true" weight="bold" className="size-4" />
              </IconButton>
            ) : null}
            <h2 id={titleId} className="shrink-0 text-title3 font-semibold tracking-tight">
              {making ? "Make a style from a video" : "Choose a style"}
            </h2>
            {making ? null : (
              <div className="relative ml-md flex min-w-0 max-w-105 flex-1 items-center">
                <MagnifyingGlass aria-hidden="true" weight="bold" className="pointer-events-none absolute left-sm size-3 text-subtle" />
                <input
                  ref={search}
                  type="search"
                  data-autofocus
                  aria-label="Search styles"
                  placeholder={`Search ${styleCount(mine)} styles`}
                  autoComplete="off"
                  value={query}
                  onChange={(e) => (setQuery(e.target.value), setRow("All"))}
                  className={SEARCH}
                />
              </div>
            )}
            <IconButton label="Close" className="ml-auto" onClick={close}>
              <X aria-hidden="true" weight="bold" className="size-4" />
            </IconButton>
          </div>
          <div className="flex min-h-0 flex-1">
            <div className="flex w-47 shrink-0 flex-col gap-lg overflow-y-auto border-r border-border px-sm py-md max-[40rem]:hidden">
              <div className="flex flex-col gap-inset">
                {railRow("Favourites", <Star aria-hidden="true" weight="fill" className="size-4 shrink-0" />)}
                {railRow("Recent", <Clock aria-hidden="true" weight="bold" className="size-4 shrink-0" />)}
                {railRow("Yours", <FilmStrip aria-hidden="true" weight="bold" className="size-4 shrink-0" />)}
              </div>
              <div className="flex flex-col gap-inset">
                <h3 className="px-sm pb-2xs text-caption font-semibold text-subtle">Purpose</h3>
                {["All", ...PURPOSES].map((p) => railRow(p))}
              </div>
            </div>
            {making ? (
              <MakeForm demo={demo} onCancel={() => setMaking(false)} onMade={made} />
            ) : (
              <>
                <div className="flex min-w-0 flex-1 flex-col gap-md overflow-y-auto p-lg">
                  {shown.length || adds ? (
                    <>
                      <h3 className="flex gap-sm text-caption font-semibold text-subtle">
                        {q ? (
                          `${shown.length} match “${q}”`
                        ) : (
                          <>
                            {row}
                            <span className="font-normal">{shown.length}</span>
                          </>
                        )}
                      </h3>
                      <div
                        {...(wide ? { role: "radiogroup", "aria-label": "Styles", onKeyDown: arrowKeys } : {})}
                        className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-md"
                      >
                        {shown.map(card)}
                        {adds ? addTile : null}
                      </div>
                      {row === "Yours" && !q && !yours.length ? (
                        <p className="max-w-[52ch] text-footnote text-subtle">Have a video you want yours to look like? Replix reads it frame by frame and turns its motion into a style for your screens.</p>
                      ) : null}
                    </>
                  ) : q ? (
                    <Empty
                      title={`No style matches “${q}”`}
                      action={
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setQuery("");
                            // The button goes away with the empty state.
                            search.current?.focus();
                          }}
                        >
                          Clear search
                        </Button>
                      }
                    >
                      Pick a close style and describe the rest in your prompt.
                    </Empty>
                  ) : row === "Favourites" ? (
                    <Empty title="No favourites yet">Star a style to keep it here and at the top of the Style menu.</Empty>
                  ) : (
                    <Empty title="Nothing yet">Styles you make a version with show up here.</Empty>
                  )}
                </div>
                {/* The selection, even while the filter hides it. */}
                {detail ? (
                  <div className={cn("flex shrink-0 flex-col border-l border-border", isUserStyle(selected) && usable ? "w-90" : "w-75")}>
                    {user && status !== "ready" && status !== "deleted" ? (
                      <Working
                        key={user.id}
                        s={user}
                        refused={refused[user.id]}
                        footerEnd={demo ? <Button disabled>Use this style</Button> : <Button variant="ghost" onClick={close}>Close</Button>}
                        onRetry={() => void pass(user, user.run?.prompt ?? "")}
                        onChoose={() => setMaking(true)}
                        onDeleted={() => (setSelected(demo && demo.style !== user.id ? demo.style : DEFAULT_STYLE), search.current?.focus())}
                      />
                    ) : (
                      <>
                        {user && usable ? (
                          <div className="px-lg pt-lg">
                            <Compare key={user.id} s={user} />
                          </div>
                        ) : (
                          <div className="px-lg pt-lg">
                            <StylePicture style={pick.id} still className="aspect-video w-full rounded-xs" />
                          </div>
                        )}
                        <div className="flex min-h-0 flex-1 flex-col gap-sm overflow-y-auto px-lg py-md">
                          <div className="flex items-start gap-sm">
                            <h3 className="min-w-0 text-headline text-text">{pick.label}</h3>
                            {usable ? (
                              <button
                                type="button"
                                aria-label="Favourite"
                                aria-pressed={starred}
                                onClick={() => toggleFavorite(pick.id)}
                                className={cn("ml-auto grid size-(--rx-control-md) shrink-0 place-items-center rounded-pill", starred ? "text-changed" : "text-subtle")}
                              >
                                <Star aria-hidden="true" weight={starred ? "fill" : "bold"} className="size-3.5" />
                              </button>
                            ) : null}
                            {user && usable ? <StyleActions s={user} onDeleted={() => (setSelected(demo && demo.style !== user.id ? demo.style : DEFAULT_STYLE), search.current?.focus())} /> : null}
                          </div>
                          {pick.description ? <p className="text-subheadline text-muted">{pick.description}</p> : null}
                          {usable ? (
                            <dl className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-sm gap-y-xs text-footnote">
                              <dt className="text-subtle">Best for</dt>
                              <dd className="text-text">{pick.bestFor}</dd>
                              <dt className="text-subtle">Length</dt>
                              <dd className="text-text">{pick.length}</dd>
                              {user ? (
                                <>
                                  <dt className="text-subtle">From</dt>
                                  <dd className="min-w-0 truncate text-text">{user.reference.name}</dd>
                                </>
                              ) : null}
                            </dl>
                          ) : null}
                          {pick.reference ? (
                            <div className="mt-2xs flex flex-col gap-xs">
                              <h4 className="text-caption font-semibold text-subtle">Inspired by</h4>
                              <button
                                ref={inspired}
                                type="button"
                                aria-label={`Watch the reference video: ${pick.reference.title}`}
                                onClick={() => watch(true)}
                                className="flex w-full items-center gap-sm rounded-xs border border-border bg-surface-muted p-xs text-left transition-colors duration-(--rx-dur) hover:border-border-strong"
                              >
                                {noPoster === pick.reference.youtube ? null : (
                                  <span key={pick.reference.youtube} aria-hidden="true" className="relative block aspect-video w-24 shrink-0 overflow-hidden rounded-2xs bg-letterbox">
                                    <img
                                      src={`https://i.ytimg.com/vi/${pick.reference.youtube}/mqdefault.jpg`}
                                      alt=""
                                      draggable={false}
                                      onError={() => setNoPoster(pick.reference?.youtube)}
                                      className="absolute inset-0 size-full object-cover"
                                    />
                                    <span className="absolute inset-0 m-auto grid size-5.5 place-items-center rounded-pill bg-overlay text-text">
                                      <Play weight="fill" className="size-2.5" />
                                    </span>
                                  </span>
                                )}
                                <Credit reference={pick.reference} className="text-footnote" />
                              </button>
                            </div>
                          ) : null}
                          {user && usable ? <Refine key={user.id} s={user} onRefine={(prompt) => pass(user, prompt)} /> : null}
                        </div>
                        <div className="flex shrink-0 justify-end gap-sm border-t border-border px-lg pb-lg pt-md">
                          {demo ? (
                            <>
                              <Button variant="ghost" onClick={close}>
                                Cancel
                              </Button>
                              <Button disabled={!usable} onClick={() => use(selected)}>
                                Use this style
                              </Button>
                            </>
                          ) : (
                            <Button variant="ghost" onClick={close}>
                              Close
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </>
      )}
    </dialog>
  );
}

/* ---------- A2: the form ---------- */

/** Every version of every demo, newest first: what a style can be tried on. */
function useTryOns() {
  const demos = useStore((s) => s.demos);
  const projects = useStore((s) => s.projects);
  return demos
    .flatMap((d) => {
      const project = projects.find((p) => p.id === d.projectId)?.name ?? "";
      return d.versions.map((v) => ({ project, label: `${d.name} · v${v.number}`, title: `${d.name} v${v.number}`, html: v.html, options: v.options, at: v.createdAt }));
    })
    .sort((a, b) => b.at - a.at);
}

/** The video that was picked or dropped, or one that can't be used (`name` when it's known) and why. */
type Picked = { video: VideoInfo; problem: string | null } | { name: string | null; path: string | null; problem: string } | null;

/** Make a style from a video (A2, A2′): the reference, its names, the version it's tried on; what happens and Make style. */
function MakeForm({ demo, onCancel, onMade }: { demo: Demo | null; onCancel: () => void; onMade: (id: string, error: string | null) => void }) {
  const id = useId();
  const claude = useStore((s) => s.cli);
  const tryOns = useTryOns();
  const [picked, setPicked] = useState<Picked>(null);
  const [reading, setReading] = useState(false);
  const [label, setLabel] = useState("");
  // The short name follows the first word of the name until it's edited.
  const [short, setShort] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  // The demo's own latest version first, else the newest.
  const [tryOn, setTryOn] = useState(() => Math.max(0, tryOns.findIndex((t) => t.html === demo?.versions.at(-1)?.html)));
  const [busy, setBusy] = useState(false);
  const shortName = short ?? (label.trim().split(/\s+/)[0] ?? "").slice(0, 16);
  const video = picked && "video" in picked ? picked.video : null;
  const unread = picked && !("video" in picked) ? picked : null;
  const ok = !!video && !picked?.problem && !!label.trim() && !!shortName.trim() && !!tryOns[tryOn] && claude;
  const nameRef = useRef<HTMLInputElement>(null);

  const read = async (get: () => Promise<VideoInfo | null>, file?: { name: string; path: string }) => {
    setReading(true);
    try {
      const v = await get();
      if (v) {
        setPicked({ video: v, problem: videoProblem(v) });
        requestAnimationFrame(() => nameRef.current?.focus());
      }
    } catch (e) {
      setPicked({ name: file?.name ?? null, path: file?.path ?? null, problem: reason(e) });
    } finally {
      setReading(false);
    }
  };
  const choose = () => void read(() => api.styles.pickVideo());
  const drop = (e: DragEvent) => {
    const f = e.dataTransfer.files[0];
    if (!f) return;
    e.preventDefault();
    const path = api.files.pathOf(f);
    void read(() => (path ? api.styles.probe(path) : Promise.reject(new Error("Couldn't read that file as a video. Use an mp4, mov or webm."))), { name: f.name, path });
  };
  const submit = async () => {
    if (!ok || !video || busy) return;
    const t = tryOns[tryOn];
    setBusy(true);
    try {
      const r = await makeStyle({ path: video.path, label: label.trim(), short: shortName.trim(), description: description.trim(), tryOn: { html: t.html, options: t.options, title: t.title } });
      onMade(r.id, r.error);
    } catch (e) {
      // Main read the video again: too long, too short or unreadable shows on the reference, the rest by the button.
      setPicked({ video, problem: (e as Error).message });
      setBusy(false);
    }
  };
  // The dropped or picked file's card; red when it can't be used.
  const refCard = (bad: boolean, picture: ReactNode, name: string, meta: string) => (
    <div className={cn("grid grid-cols-[132px_minmax(0,1fr)_auto] items-center gap-md rounded-[12px] border p-sm", bad ? "border-danger" : "border-selected-border bg-selected-fill")}>
      {picture}
      <span className="min-w-0">
        <span className="block truncate text-callout font-semibold text-text">{name}</span>
        <span className="block truncate text-footnote text-subtle">{meta}</span>
      </span>
      <Button variant="ghost" loading={reading} onClick={choose}>
        Change
      </Button>
    </div>
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 max-wide:flex-col max-wide:overflow-y-auto">
      <form
        id={id}
        aria-label="Make a style from a video"
        onSubmit={(e) => (e.preventDefault(), void submit())}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }}
        onDrop={drop}
        className="flex min-w-0 flex-1 flex-col gap-lg px-2xl py-xl wide:overflow-y-auto"
      >
        <div className="flex flex-col gap-xs">
          <span className={LABEL}>Reference video</span>
          {video ? (
            refCard(
              !!picked?.problem,
              <img src={video.poster} alt="" draggable={false} className="aspect-video w-full rounded-2xs object-cover" />,
              video.name,
              picked?.problem
                ? `${folderOf(video.path)} · ${clock(video.duration)}`
                : `${folderOf(video.path)} · ${clock(video.duration)} · ${video.width}×${video.height} · ${Math.round(video.fps)} fps`,
            )
          ) : unread?.name ? (
            refCard(
              true,
              <span aria-hidden="true" className="grid aspect-video w-full place-items-center rounded-2xs bg-surface-sunken text-caption text-subtle">
                ?
              </span>,
              unread.name,
              unread.path ? folderOf(unread.path) : "",
            )
          ) : (
            <div className="flex flex-col items-center gap-md rounded-lg border-2 border-dashed border-border-strong bg-surface p-xl text-center">
              <span aria-hidden="true" className="grid size-12 place-items-center rounded-pill bg-surface-sunken text-text">
                <FilmStrip weight="bold" className="size-5.5" />
              </span>
              <span className="text-callout font-semibold text-text">Drop a video, or choose one</span>
              <Button variant="secondary" data-autofocus loading={reading} loadingText="Reading…" onClick={choose}>
                Choose video
              </Button>
              <span className={HINT}>mp4, mov or webm, up to 2 minutes.</span>
            </div>
          )}
          {picked?.problem ? <Problem>{picked.problem}</Problem> : null}
        </div>
        <div className="grid grid-cols-2 gap-x-lg gap-y-md">
          <div className="flex flex-col gap-xs">
            <label htmlFor={`${id}-name`} className={LABEL}>
              Name
            </label>
            <div className="relative">
              <Input
                ref={nameRef}
                id={`${id}-name`}
                autoComplete="off"
                maxLength={40}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                style={{ paddingRight: "var(--rx-space-4xl)" }}
              />
              <span aria-hidden="true" className="tabular pointer-events-none absolute inset-y-0 right-sm flex items-center text-footnote text-subtle">
                {label.length}/40
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor={`${id}-short`} className={LABEL}>
              Short name <span className="font-normal text-subtle">(Style menu)</span>
            </label>
            <Input id={`${id}-short`} autoComplete="off" maxLength={16} value={shortName} onChange={(e) => setShort(e.target.value)} />
          </div>
          <div className="col-span-2 flex flex-col gap-xs">
            <label htmlFor={`${id}-looks`} className={LABEL}>
              What it looks like
            </label>
            <textarea
              id={`${id}-looks`}
              rows={2}
              maxLength={160}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-describedby={`${id}-looks-hint`}
              className="w-full resize-none rounded-xs border border-border bg-surface px-sm py-xs text-subheadline text-text shadow-sm transition-[border-color] duration-(--rx-dur) ease-rx placeholder:text-subtle focus:border-selected-border focus:outline-none"
            />
            <span id={`${id}-looks-hint`} className={HINT}>
              Shown under the name. Replix fills this in after reading the video if you leave it empty.
            </span>
          </div>
          <div className="col-span-2 flex flex-col gap-xs">
            <label htmlFor={`${id}-try`} className={LABEL}>
              Try it on
            </label>
            {tryOns.length ? (
              <>
                <Select id={`${id}-try`} value={String(tryOn)} onChange={(e) => setTryOn(Number(e.target.value))} aria-describedby={`${id}-try-hint`}>
                  {tryOns.map((t, i) => (
                    <option key={i} value={i}>
                      {t.project} › {t.label}
                    </option>
                  ))}
                </Select>
                <span id={`${id}-try-hint`} className={HINT}>
                  Your real screens, so you can judge it on your product. Nothing in that demo changes.
                </span>
              </>
            ) : (
              <p className="flex h-(--rx-control-md) items-center rounded-xs border border-border bg-surface-muted px-sm text-subheadline text-subtle">Make a video first: the style is tried on its screens.</p>
            )}
          </div>
        </div>
      </form>
      <div className="flex shrink-0 flex-col border-border wide:w-75 wide:border-l max-wide:border-t">
        <div className="flex min-h-0 flex-1 flex-col gap-sm overflow-y-auto px-lg py-md">
          <h3 className="text-headline text-text">What happens</h3>
          <ol className="flex flex-col gap-sm text-subheadline text-muted">
            {[
              "Cut the video into frames",
              video ? agents(video.duration) : "Agents read 6 s each, plus look and sound",
              "Build the style's motion engine",
              "Render it on your screens and compare",
            ].map((t, i) => (
              <li key={i} className="grid grid-cols-[16px_minmax(0,1fr)] items-center gap-sm">
                <span aria-hidden="true" className="grid size-4 place-items-center rounded-pill bg-surface-sunken text-caption text-text">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
          <div className="flex items-start gap-sm rounded-sm bg-surface-muted px-md py-sm text-footnote text-muted">
            {claude ? (
              <>
                <Clock aria-hidden="true" weight="bold" className="mt-inset size-3.5 shrink-0 text-subtle" />
                <span>
                  <b className="font-semibold text-text">About 30–45 min.</b> Runs with Claude Code ({modelLabel(recommendedModel("claude", claude))}) and uses a large share of your plan&rsquo;s usage. You can close this and keep working.
                </span>
              </>
            ) : (
              <>
                <Info aria-hidden="true" weight="bold" className="mt-inset size-3.5 shrink-0 text-subtle" />
                <span>
                  <b className="font-semibold text-text">Needs Claude Code.</b> Making a style runs many agents at once, which Codex can&rsquo;t do here.{" "}
                  <button
                    type="button"
                    onClick={() => {
                      useStore.getState().closeStyleBrowser();
                      navigate("/settings");
                    }}
                    className="font-semibold text-text underline underline-offset-3"
                  >
                    Set up Claude Code
                  </button>
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 justify-end gap-sm border-t border-border px-lg pb-lg pt-md">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="cta" type="submit" form={id} disabled={!ok} loading={busy}>
            Make style
          </Button>
        </div>
      </div>
    </div>
  );
}

/** "8 agents read 6 s each, plus look and sound": one analyst per 5–6 s slice (the writer skill's Analyse). */
function agents(duration: number) {
  const n = Math.max(1, Math.ceil(duration / 5.5));
  return n === 1 ? "1 agent reads it, plus look and sound" : `${n} agents read 6 s each, plus look and sound`;
}

/* ---------- A3, A5: being made, failed or stopped ---------- */

type Row = { label: string; state: "done" | "current" | "todo" | "failed" | "stopped"; detail?: string };

/** The pass's steps as the user reads them: what's done in the past tense, the one it's on, what's left (A3); or, once
 *  it failed or stopped, the steps as far as they got with the last one marked (A5). */
function rowsOf(s: UserStyle): Row[] {
  const steps = s.run?.steps ?? [];
  if (s.run?.state === "making") {
    if (!steps.length) return STEPS.map((label, i) => ({ label, state: i ? "todo" : "current" }));
    const known = STEPS.map((label): Row => {
      const st = steps.find((x) => x.label === label);
      return { label, state: st ? (st.done ? "done" : "current") : "todo", detail: st?.detail };
    });
    return known;
  }
  const end = s.run?.state === "stopped" ? "stopped" : "failed";
  const got = steps.length ? steps : [{ label: PREP, done: false }];
  // The last one that isn't done ended it (or the last one, when all were).
  const last = got.findLastIndex((x) => !x.done);
  const at = last < 0 ? got.length - 1 : last;
  return got.slice(0, at + 1).map((x, i): Row => ({ label: x.label, state: i === at ? end : "done", detail: x.detail }));
}

function stepText(s: UserStyle, r: Row) {
  const done = r.state === "done";
  const frames = Math.round(s.reference.duration * s.reference.fps);
  switch (r.label) {
    case PREP:
      return done ? `Cut into ${frames.toLocaleString("en-US")} frames` : r.state === "failed" ? "Cut into frames" : PREP;
    case READ:
      return done ? "Read the video" : READ;
    case BUILD:
      return done ? "Built the engine" : BUILD;
    case TRY:
      return done ? `Tried it on ${s.tryOn.title}` : `Trying it on ${s.tryOn.title}`;
    default:
      return r.label;
  }
}

function StyleSteps({ s, note }: { s: UserStyle; note: string }) {
  const rows = rowsOf(s);
  return (
    <ol className="flex flex-col gap-sm text-subheadline text-muted">
      {rows.map((r) => {
        const part = r.state === "current" && r.label === READ ? ofDetail(r.detail) : null;
        return (
          <li key={r.label} className={cn("grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-sm", (r.state === "current" || r.state === "failed" || r.state === "stopped") && "text-text", r.state === "todo" && "text-subtle")}>
            <span
              aria-hidden="true"
              className={cn(
                "grid size-4 place-items-center rounded-pill",
                r.state === "done" ? "bg-active text-on-active" : r.state === "failed" ? "bg-danger/25 text-danger" : "bg-surface-sunken text-text",
              )}
            >
              {r.state === "done" ? (
                <Check weight="bold" className="size-2.5" />
              ) : r.state === "current" ? (
                <CircleNotch weight="bold" className="size-3 animate-spin" />
              ) : r.state === "failed" ? (
                <X weight="bold" className="size-2.5" />
              ) : r.state === "stopped" ? (
                <Stop weight="fill" className="size-2.5 text-subtle" />
              ) : null}
            </span>
            <span className="min-w-0 truncate">
              {stepText(s, r)}
              <span className="sr-only">{{ done: ", done", current: ", in progress", todo: ", to do", failed: ", failed", stopped: ", stopped" }[r.state]}</span>
            </span>
            {r.state === "current" && r.detail ? <span className="tabular text-footnote text-subtle">{r.detail}</span> : <span />}
            {part ? (
              <span aria-hidden="true" className="col-start-2 col-end-4 mt-2xs flex gap-inset">
                {Array.from({ length: part[1] }, (_, i) => (
                  <i key={i} className={cn("h-1 flex-1 rounded-pill", i < part[0] ? "bg-text" : "bg-subtle")} />
                ))}
              </span>
            ) : null}
            {(r.state === "failed" || r.state === "stopped") && note ? <span className="col-start-2 col-end-4 -mt-2xs whitespace-pre-wrap text-footnote text-subtle">{note}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The detail column of a style being made (A3: steps, Stop), or one that failed or stopped (A5: Delete, Try again
 *  or, when its video can't be read any more, Choose video for a new style). */
function Working({ s, refused, footerEnd, onRetry, onChoose, onDeleted }: { s: UserStyle; refused?: string; footerEnd: ReactNode; onRetry: () => void; onChoose: () => void; onDeleted: () => void }) {
  const stopping = useStore((x) => (s.run ? x.stopping.includes(s.run.runId) : false));
  const [deleting, setDeleting] = useState(false);
  const making = s.run?.state === "making";
  const lost = unreadable(s);
  return (
    <>
      <div className="px-lg pt-lg">
        {lost ? (
          <span aria-hidden="true" className="grid aspect-video w-full place-items-center rounded-xs bg-surface-sunken text-caption text-subtle">
            No preview
          </span>
        ) : (
          <StylePicture style={s.id} still className="aspect-video w-full rounded-xs" />
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-sm overflow-y-auto px-lg py-md">
        <h3 className="min-w-0 text-headline text-text">{s.label}</h3>
        {making ? (
          <p className="text-subheadline text-muted">
            From {s.reference.name}, {clock(s.reference.duration)}.
          </p>
        ) : null}
        <StyleSteps s={s} note={refused ?? (s.run?.state === "stopped" ? "Stopped." : (s.run?.error ?? ""))} />
        {making && refused ? <Problem>{refused}</Problem> : null}
      </div>
      <div className="flex shrink-0 justify-between gap-sm border-t border-border px-lg pb-lg pt-md">
        {making ? (
          <>
            <Button variant="ghost" icon={<Stop aria-hidden="true" weight="fill" className="size-2.5" />} loading={stopping} loadingText="Stopping…" onClick={() => void stopStyle(s.id)}>
              Stop
            </Button>
            {footerEnd}
          </>
        ) : (
          <>
            <Button variant="ghost" className="text-danger!" onClick={() => setDeleting(true)}>
              Delete
            </Button>
            {lost ? (
              <Button variant="secondary" onClick={onChoose}>
                Choose video
              </Button>
            ) : (
              <Button onClick={onRetry}>Try again</Button>
            )}
          </>
        )}
      </div>
      {deleting ? <DeleteStyle s={s} onClose={() => setDeleting(false)} onDeleted={onDeleted} /> : null}
    </>
  );
}

/* ---------- A4: ready ---------- */

/** The reference and the test render side by side, muted, on one transport: the proof's time follows the reference's,
 *  scaled by the ratio of their lengths. */
function Compare({ s }: { s: UserStyle }) {
  const ref = useRef<HTMLVideoElement>(null);
  const proof = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const total = s.reference.duration;
  const ratio = () => (proof.current?.duration && total ? proof.current.duration / total : 1);
  const seek = (t: number) => {
    const at = Math.min(Math.max(0, t), total);
    if (ref.current) ref.current.currentTime = at;
    if (proof.current) proof.current.currentTime = at * ratio();
    setTime(at);
  };
  const toggle = () => {
    const both = [ref.current, proof.current];
    if (playing) both.forEach((v) => v?.pause());
    else {
      if (time >= total) seek(0);
      both.forEach((v) => void v?.play().catch(() => {}));
    }
    setPlaying(!playing);
  };
  const player = (label: string, el: ReactNode) => (
    <div className="min-w-0">
      <p className="mb-xs text-caption font-semibold text-subtle">{label}</p>
      <div className="overflow-hidden rounded-md border border-border bg-letterbox">{el}</div>
    </div>
  );
  const fill = total ? (time / total) * 100 : 0;
  return (
    <div className="flex flex-col gap-md">
      <div className="grid grid-cols-2 gap-md">
        {player(
          "Reference",
          <video
            ref={ref}
            src={api.files.url(s.reference.file)}
            muted
            playsInline
            preload="auto"
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onEnded={() => (proof.current?.pause(), setPlaying(false))}
            className="aspect-video w-full object-contain"
          />,
        )}
        {player(
          "Your screens",
          s.proof ? (
            <video
              ref={proof}
              src={api.files.url(s.proof)}
              muted
              playsInline
              preload="auto"
              // Plays at the speed that keeps it on the reference's beats.
              onLoadedMetadata={(e) => (e.currentTarget.playbackRate = Math.min(16, Math.max(0.0625, ratio())))}
              className="aspect-video w-full object-contain"
            />
          ) : (
            <span className="block aspect-video" />
          ),
        )}
      </div>
      <div className="flex items-center gap-md text-footnote text-subtle">
        <IconButton label={playing ? "Pause" : "Play"} onClick={toggle}>
          {playing ? <Pause aria-hidden="true" weight="fill" className="size-3.5" /> : <Play aria-hidden="true" weight="fill" className="size-3.5" />}
        </IconButton>
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${formatTime(time)} of ${formatTime(total)}`}
          min={0}
          max={total}
          step={0.05}
          value={time}
          onChange={(e) => seek(Number(e.target.value))}
          className="rx-range min-w-0 flex-1"
          style={{ "--fill": `${fill}%` } as CSSProperties}
        />
        <span className="tabular shrink-0 font-mono">
          {formatTime(time)} / {formatTime(total)}
        </span>
      </div>
    </div>
  );
}

/** What's off? Enter starts the next pass with it (the detail column then shows its steps). */
function Refine({ s, onRefine }: { s: UserStyle; onRefine: (prompt: string) => Promise<string | null> }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-2xs flex flex-col gap-xs">
      <Input
        aria-label={`What's off in ${s.label}?`}
        placeholder="What's off? e.g. “Headlines build slower than the reference”"
        autoComplete="off"
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={async (e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing || !text.trim()) return;
          e.preventDefault();
          const why = await onRefine(text.trim());
          setError(why);
          if (!why) setText("");
        }}
      />
      {error ? <Problem>{error}</Problem> : null}
    </div>
  );
}

/** The ⋯ menu of a ready style of yours: Rename…, Show reference, Delete style. */
function StyleActions({ s, onDeleted }: { s: UserStyle; onDeleted: () => void }) {
  const formId = useId();
  const renameStyle = useStore((x) => x.renameStyle);
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [label, setLabel] = useState(s.label);
  const [short, setShort] = useState(s.short);
  const close = () => setDialog(null);
  const icon = (I: typeof Trash, danger = false) => <I aria-hidden="true" weight="bold" className={danger ? "size-4" : "size-4 text-muted"} />;
  const valid = !!label.trim() && !!short.trim();
  return (
    <>
      <Menu
        label={`${s.label} options`}
        trigger={<DotsThree aria-hidden="true" weight="bold" className="size-4" />}
        triggerClassName="grid size-(--rx-control-md) shrink-0 place-items-center text-subtle transition-colors duration-(--rx-dur) hover:bg-surface-muted hover:text-text pointer-coarse:size-(--rx-touch-target)"
        items={[
          { label: "Rename…", icon: icon(PencilSimple), onSelect: () => (setLabel(s.label), setShort(s.short), setDialog("rename")) },
          { label: "Show reference", icon: icon(FolderOpen), onSelect: () => void api.files.reveal(s.reference.file) },
          { label: "Delete style", danger: true, icon: icon(Trash, true), onSelect: () => setDialog("delete") },
        ]}
      />
      {dialog === "rename" ? (
        <Modal
          title="Rename style"
          onClose={close}
          footer={
            <div className="flex justify-end gap-sm">
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" form={formId} disabled={!valid}>
                Save
              </Button>
            </div>
          }
        >
          <form
            id={formId}
            className="pb-2xs"
            onSubmit={(e) => {
              e.preventDefault();
              if (!valid) return;
              void renameStyle(s.id, label, short).then(close, () => {});
            }}
          >
            <Form>
              <Field label="Name" htmlFor={`${formId}-name`}>
                <Input id={`${formId}-name`} name="name" autoComplete="off" maxLength={40} data-autofocus value={label} onChange={(e) => setLabel(e.target.value)} onFocus={(e) => e.target.select()} />
              </Field>
              <Field label="Short name" htmlFor={`${formId}-short`}>
                <Input id={`${formId}-short`} name="short" autoComplete="off" maxLength={16} value={short} onChange={(e) => setShort(e.target.value)} />
              </Field>
            </Form>
          </form>
        </Modal>
      ) : null}
      {dialog === "delete" ? <DeleteStyle s={s} onClose={close} onDeleted={onDeleted} /> : null}
    </>
  );
}

/** item-menus.tsx's delete dialog, for a style of yours. */
function DeleteStyle({ s, onClose, onDeleted }: { s: UserStyle; onClose: () => void; onDeleted: () => void }) {
  const removeStyle = useStore((x) => x.removeStyle);
  return (
    <Modal
      title={`Delete ${s.label}?`}
      onClose={onClose}
      describe
      footer={
        <div className="flex justify-end gap-sm">
          <Button variant="ghost" onClick={onClose} data-autofocus>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onClose();
              void removeStyle(s.id).then(onDeleted, () => {});
            }}
          >
            Delete
          </Button>
        </div>
      }
    >
      <p className="pb-2xs text-subheadline text-muted">Demos that use it keep their videos.</p>
    </Modal>
  );
}
