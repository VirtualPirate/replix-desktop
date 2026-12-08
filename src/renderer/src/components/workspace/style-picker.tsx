import { ArrowSquareOut, CaretDown, CaretLeft, Check, Clock, MagnifyingGlass, Play, SquaresFour, Star, WarningCircle, X } from "@phosphor-icons/react/ssr";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { STYLES } from "@shared/options";
import type { Demo, Style } from "@shared/types";
import { shortcutLabel } from "@/lib/commands";
import { formatTime, recentStyles, useStore } from "@/lib/store";
import { WIDE, useMedia } from "@/lib/use-media";
import { stylesKeys } from "@/components/app/app-shell";
import { Button, IconButton } from "@/components/ui/button";
import { arrowKeys } from "@/components/ui/controls";
import { Menu } from "@/components/ui/menu";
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

// Picking a demo's style before v1: its picture, the composer's Style menu (favourites, recent, then Browse) and
// the style browser, a large dialog with purposes on the left, a grid in the middle and the selection on the right.
// A style made after a video plays it in the browser's theater. Every count and list comes from STYLES.

type StyleInfo = (typeof STYLES)[number];

export const styleOf = (id: Style) => STYLES.find((s) => s.id === id) ?? STYLES[0];

/** The browser's purposes, in order of first appearance in STYLES. */
const PURPOSES = [...new Set(STYLES.map((s) => s.purpose))];

/** The thread's cards: recent styles, then STYLES order, three at most; the demo's own style is always one. */
export function suggestedStyles(style: Style, recent: Style[]): Style[] {
  const suggested = [...new Set([...recent, ...STYLES.map((s) => s.id)])].slice(0, 3);
  return suggested.includes(style) ? suggested : [style, suggested[0], suggested[1]];
}

/* ---------- picture ---------- */

/** Each style's poster still: the frame a viewer would pause on. Vite emits each file (inlined as a data: URL or
 *  copied next to the bundle, relative to index.html), so it loads from file:// too. A style without an entry fails typecheck. */
const THUMBS: Record<Style, string> = { walkthrough, polished, launch, spotlight, neon, airy, aurora, halo, kinetic, sky };

/** A tiny picture of a style (decoration): its poster still. `className` sizes it: its aspect ratio, width and corners. */
export function StylePicture({ style, className, children }: { style: Style; className: string; children?: ReactNode }) {
  return (
    <span aria-hidden="true" className={cn("relative block overflow-hidden bg-letterbox", className)}>
      <img src={THUMBS[style]} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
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
  const current = styleOf(demo.style);
  const starred = STYLES.filter((s) => favorites.includes(s.id));
  const recent = recentStyles(demos)
    .filter((id) => !favorites.includes(id))
    .slice(0, 3)
    .map(styleOf);
  // Popular (STYLES order) only when there's neither.
  const sections: [string, StyleInfo[]][] = starred.length || recent.length ? [["Favourites", starred], ["Recent", recent]] : [["Popular", STYLES.slice(0, 3)]];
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
        {
          label: `Browse all ${STYLES.length} styles…`,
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

type Reference = NonNullable<StyleInfo["reference"]>;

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

/**
 * "Choose a style": mount it to open it (Modal's pattern). Opens on the demo's style, All, no search. A click
 * selects, Enter or a double click uses it. Below `wide` there's no detail column and a click uses the style.
 * The detail column's "Inspired by" row opens the theater: the style's reference video in place of the header and
 * body, which keep their rail row, search and selection for the way back.
 */
export function StyleBrowser({ demo, onClose }: { demo: Demo; onClose: () => void }) {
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
  const [selected, setSelected] = useState(demo.style);
  // A rail row's name: Favourites, Recent, All or a purpose.
  const [row, setRow] = useState("All");
  const [query, setQuery] = useState("");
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

  const rows: Record<string, StyleInfo[]> = {
    Favourites: STYLES.filter((s) => favorites.includes(s.id)),
    Recent: recentStyles(demos).slice(0, 8).map(styleOf),
    All: STYLES,
    ...Object.fromEntries(PURPOSES.map((p) => [p, STYLES.filter((s) => s.purpose === p)])),
  };
  const q = query.trim();
  const shown = q ? STYLES.filter((s) => [s.label, s.description, s.purpose, s.bestFor].some((t) => t.toLowerCase().includes(q.toLowerCase()))) : rows[row];
  // The selected card is the Tab stop; the first one when the filter hides it.
  const stop = shown.some((s) => s.id === selected) ? selected : shown[0]?.id;
  const pick = styleOf(selected);
  const starred = favorites.includes(pick.id);
  const close = () => ref.current?.close();
  const use = (id: Style) => {
    setStyle(demo.id, id);
    close();
  };
  // The reference in the theater, if it's open.
  const theater = watching ? pick.reference : undefined;
  // Focus follows the view: Back in the theater, the row that opened it on the way back.
  const watch = (on: boolean) => {
    setWatching(on);
    requestAnimationFrame(() => (on ? back : inspired).current?.focus());
  };

  const railRow = (name: string, icon?: ReactNode) => (
    <button
      key={name}
      type="button"
      aria-current={row === name || undefined}
      onClick={() => (setRow(name), setQuery(""))}
      className={cn(
        "flex h-(--rx-control-lg) items-center gap-sm rounded-xs px-sm text-left text-subheadline transition-colors duration-(--rx-dur-fast) pointer-coarse:min-h-(--rx-touch-target)",
        row === name ? "bg-selected-fill font-medium text-text" : "text-muted hover:bg-surface-muted hover:text-text",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="tabular text-footnote text-subtle">{rows[name].length}</span>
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
      className="rx-dialog m-auto h-[calc(100dvh-2rem)] max-h-(--rx-dialog-lg-h) w-[calc(100%-2*var(--rx-space-lg))] max-w-(--rx-dialog-lg-w) flex-col overflow-hidden rounded-lg border border-border bg-surface p-0 text-text shadow-lg open:flex"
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
            <Button onClick={() => use(selected)}>Use this style</Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-md border-b border-border pb-md pl-xl pr-lg pt-lg">
            <h2 id={titleId} className="shrink-0 text-title3 font-semibold tracking-tight">
              Choose a style
            </h2>
            <div className="relative ml-md flex min-w-0 max-w-105 flex-1 items-center">
              <MagnifyingGlass aria-hidden="true" weight="bold" className="pointer-events-none absolute left-sm size-3 text-subtle" />
              <input
                ref={search}
                type="search"
                data-autofocus
                aria-label="Search styles"
                placeholder={`Search ${STYLES.length} styles`}
                autoComplete="off"
                value={query}
                onChange={(e) => (setQuery(e.target.value), setRow("All"))}
                className={SEARCH}
              />
            </div>
            <IconButton label="Close" className="ml-auto" onClick={close}>
              <X aria-hidden="true" weight="bold" className="size-4" />
            </IconButton>
          </div>
          <div className="flex min-h-0 flex-1">
            <div className="flex w-47 shrink-0 flex-col gap-lg overflow-y-auto border-r border-border px-sm py-md max-[40rem]:hidden">
              <div className="flex flex-col gap-inset">
                {railRow("Favourites", <Star aria-hidden="true" weight="fill" className="size-4 shrink-0" />)}
                {railRow("Recent", <Clock aria-hidden="true" weight="bold" className="size-4 shrink-0" />)}
              </div>
              <div className="flex flex-col gap-inset">
                <h3 className="px-sm pb-2xs text-caption font-semibold text-subtle">Purpose</h3>
                {["All", ...PURPOSES].map((p) => railRow(p))}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-md overflow-y-auto p-lg">
              {shown.length ? (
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
                    {shown.map((s) => {
                      const on = s.id === selected;
                      const fav = favorites.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          {...(wide ? { role: "radio", "aria-checked": on, tabIndex: s.id === stop ? 0 : -1 } : {})}
                          aria-label={`${s.label}${fav ? ", favourite" : ""}`}
                          onClick={() => (wide ? setSelected(s.id) : use(s.id))}
                          onDoubleClick={wide ? () => use(s.id) : undefined}
                          onKeyDown={(e) => {
                            if (!wide || e.key !== "Enter") return;
                            e.preventDefault();
                            use(s.id);
                          }}
                          className={cn(
                            "flex min-w-0 flex-col gap-sm rounded-[12px] border px-xs pb-sm pt-xs text-left transition-[border-color,background-color] duration-(--rx-dur)",
                            on ? "border-selected-border bg-selected-fill" : "border-border bg-surface-muted hover:border-border-strong",
                          )}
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
                          </StylePicture>
                          <span className="line-clamp-2 px-2xs text-footnote font-semibold text-text">{s.label}</span>
                          <span className="truncate px-2xs text-caption text-subtle">
                            {s.purpose} · {s.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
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
            {wide ? (
              <div className="flex w-75 shrink-0 flex-col border-l border-border">
                <div className="px-lg pt-lg">
                  <StylePicture style={pick.id} className="aspect-video w-full rounded-xs" />
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-sm overflow-y-auto px-lg py-md">
                  <div className="flex items-start gap-sm">
                    <h3 className="min-w-0 text-headline text-text">{pick.label}</h3>
                    <button
                      type="button"
                      aria-label="Favourite"
                      aria-pressed={starred}
                      onClick={() => toggleFavorite(pick.id)}
                      className={cn("ml-auto grid size-(--rx-control-md) shrink-0 place-items-center rounded-pill", starred ? "text-changed" : "text-subtle")}
                    >
                      <Star aria-hidden="true" weight={starred ? "fill" : "bold"} className="size-3.5" />
                    </button>
                  </div>
                  <p className="text-subheadline text-muted">{pick.description}</p>
                  <dl className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-sm gap-y-xs text-footnote">
                    <dt className="text-subtle">Best for</dt>
                    <dd className="text-text">{pick.bestFor}</dd>
                    <dt className="text-subtle">Length</dt>
                    <dd className="text-text">{pick.length}</dd>
                  </dl>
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
                </div>
                <div className="flex shrink-0 justify-end gap-sm border-t border-border px-lg pb-lg pt-md">
                  <Button variant="ghost" onClick={close}>
                    Cancel
                  </Button>
                  <Button onClick={() => use(selected)}>Use this style</Button>
                </div>
              </div>
            ) : null}
          </div>
        </>
      )}
    </dialog>
  );
}
