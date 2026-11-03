import { CaretDown, Check, Clock, MagnifyingGlass, SquaresFour, Star, X } from "@phosphor-icons/react/ssr";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { STYLES } from "@shared/options";
import type { Demo, Style } from "@shared/types";
import { shortcutLabel } from "@/lib/commands";
import { recentStyles, useStore } from "@/lib/store";
import { WIDE, useMedia } from "@/lib/use-media";
import { stylesKeys } from "@/components/app/app-shell";
import { Button, IconButton } from "@/components/ui/button";
import { arrowKeys } from "@/components/ui/controls";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/components/ui/cn";

// Picking a demo's style before v1: its picture, the composer's Style menu (favourites, recent, then Browse) and
// the style browser, a large dialog with purposes on the left, a grid in the middle and the selection on the right.
// Every count and list comes from STYLES.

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

const PICTURE = "relative block overflow-hidden bg-letterbox before:absolute after:absolute";
const PICTURES: Record<Style, string> = {
  walkthrough:
    "before:inset-x-[8%] before:inset-y-[14%] before:rounded-[3px] before:bg-[linear-gradient(90deg,#e9ebf0_0_22%,#fff_22%)] before:shadow-[inset_0_6px_0_#dfe2e8] after:left-[58%] after:top-[52%] after:size-[7px] after:rounded-pill after:bg-[#111] after:shadow-[0_0_0_2px_#fff]",
  polished:
    "bg-[linear-gradient(135deg,#283a72,#5a3a7a_60%,#a0566e)] before:inset-[20%_16%_14%] before:rounded-[3px] before:bg-[linear-gradient(90deg,#e9ebf0_0_22%,#fff_22%)] before:shadow-[inset_0_5px_0_#dfe2e8,0_6px_14px_rgb(0_0_0/.45)] before:[transform:perspective(120px)_rotateY(-9deg)_rotateX(4deg)] after:right-[9%] after:top-[26%] after:h-[15%] after:w-[30%] after:rounded-pill after:bg-[#fff] after:shadow-[0_3px_8px_rgb(0_0_0/.4)]",
  launch:
    "bg-[linear-gradient(180deg,#f8f8fd,#eef0fb)] before:left-[14%] before:top-[44%] before:h-[12%] before:w-[34%] before:rounded-pill before:bg-[linear-gradient(90deg,#3b6cf6,#8fbaff)] after:right-[16%] after:top-[24%] after:h-[44%] after:w-[30%] after:rounded-[3px] after:bg-[#fff] after:shadow-[0_0_0_1px_#b9cdfd,0_6px_14px_rgb(59_108_246/.35)] after:[transform:perspective(120px)_rotateY(-18deg)_rotateZ(6deg)]",
  spotlight:
    "bg-[#f3f1ef] before:inset-x-[13%] before:top-[41%] before:h-[18%] before:rounded-pill before:bg-[#fff] before:shadow-[0_0_0_1px_#e2ded8,0_4px_10px_rgb(60_45_30/.12)] after:right-[16%] after:top-[44.5%] after:h-[11%] after:aspect-square after:rounded-pill after:bg-[#e0f020]",
  neon:
    "bg-[radial-gradient(120%_60%_at_50%_118%,#ff6a3d,#6d28ff_38%,#16082e_70%,#05040a)] before:inset-[22%_18%_20%] before:rounded-[3px] before:bg-[#0d0b18] before:shadow-[inset_0_0_0_1px_#9b7bff,-3px_0_8px_#7c4dff,3px_-2px_8px_#ffa040] before:[transform:perspective(120px)_rotateY(-14deg)_rotateX(8deg)] after:left-[30%] after:top-[34%] after:h-[8%] after:w-[30%] after:rounded-pill after:bg-[linear-gradient(90deg,#fff,#b9a2ff)]",
  airy:
    "bg-[radial-gradient(90%_80%_at_30%_40%,#fff,#dfe6fb_45%,#a9bcf2)] before:left-[17%] before:top-[30%] before:h-[40%] before:aspect-square before:rounded-pill before:bg-[#7fd6a0] before:shadow-[0_0_0_3px_#fff,0_0_0_9px_rgb(255_255_255/.45),0_6px_14px_rgb(60_90_200/.25)] after:right-[13%] after:top-[24%] after:h-[48%] after:w-[36%] after:rounded-[3px] after:bg-[#fff] after:shadow-[0_6px_14px_rgb(60_90_200/.25)]",
  aurora:
    "bg-[#04060f] bg-[radial-gradient(22%_75%_at_50%_0%,rgb(90_170_255/.6),rgb(40_100_255/.2)_55%,transparent_80%),radial-gradient(75%_42%_at_50%_112%,#0b1a40_74%,#8fd0ff_77%,rgb(70_110_255/.45)_82%,transparent_92%)] before:inset-[34%_20%_18%] before:rounded-[3px] before:bg-[linear-gradient(180deg,rgb(110_150_255/.42),rgb(30_50_130/.5))] before:shadow-[inset_0_0_0_1px_rgb(170_210_255/.75),0_0_12px_rgb(70_140_255/.55)] after:left-[calc(50%-3.5px)] after:top-[17%] after:size-[7px] after:rounded-pill after:bg-[#fff] after:shadow-[0_0_6px_2px_rgb(120_190_255/.9)]",
  halo:
    "bg-[#fff] before:right-[-46%] before:top-[-42%] before:h-[184%] before:aspect-square before:rounded-pill before:shadow-[0_0_0_2px_#c9a6f2,0_0_9px_3px_rgb(153_81_221/.3)] after:left-[20%] after:top-[34%] after:h-[48%] after:w-[50%] after:rounded-[3px] after:bg-[#fff] after:shadow-[0_0_0_3px_#d4b5f4,0_5px_12px_rgb(153_81_221/.35)] after:[transform:perspective(120px)_rotateX(10deg)_rotateY(9deg)]",
  kinetic:
    "bg-[#fff] before:left-[27%] before:top-[17%] before:h-[9%] before:w-[46%] before:rounded-pill before:bg-[linear-gradient(90deg,#141414_0_48%,transparent_48%_54%,#ff5419_54%)] after:inset-x-[19%] after:top-[38%] after:-bottom-[8%] after:rounded-t-[3px] after:bg-[linear-gradient(90deg,#f4f4f5_0_20%,#fff_20%)] after:shadow-[0_-1.5px_0_#ff5419,0_0_0_1px_#f3d9cf,0_-6px_16px_rgb(255_84_25/.28)] after:[transform:perspective(120px)_rotateX(16deg)]",
  sky:
    "bg-[linear-gradient(180deg,#9aabb7,#c2c5c7_56%,#e9e6e2_72%,#fbfbfb)] before:left-1/2 before:top-[16%] before:h-[30%] before:aspect-square before:-translate-x-1/2 before:rounded-pill before:bg-[#fff] before:shadow-[0_0_0_3px_rgb(255_255_255/.35),0_4px_10px_rgb(40_50_70/.15)] after:inset-x-[16%] after:top-[56%] after:h-[50%] after:rounded-[3px] after:bg-[#fff] after:shadow-[0_0_0_2px_rgb(255_255_255/.6),0_6px_14px_rgb(40_60_100/.2)] after:[transform:perspective(120px)_rotateX(14deg)]",
};

/** A tiny picture of a style (decoration). `className` sizes it: its aspect ratio, width and corners. */
export function StylePicture({ style, className, children }: { style: Style; className: string; children?: ReactNode }) {
  return (
    <span aria-hidden="true" className={cn(PICTURE, PICTURES[style], className)}>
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
 */
export function StyleBrowser({ demo, onClose }: { demo: Demo; onClose: () => void }) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const wide = useMedia(WIDE);
  const setStyle = useStore((s) => s.setStyle);
  const favorites = useStore((s) => s.favoriteStyles);
  const toggleFavorite = useStore((s) => s.toggleFavoriteStyle);
  const demos = useStore((s) => s.demos);
  const [selected, setSelected] = useState(demo.style);
  // A rail row's name: Favourites, Recent, All or a purpose.
  const [row, setRow] = useState("All");
  const [query, setQuery] = useState("");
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
      onClose={onClose}
      className="rx-dialog m-auto h-[calc(100dvh-2rem)] max-h-(--rx-dialog-lg-h) w-[calc(100%-2*var(--rx-space-lg))] max-w-(--rx-dialog-lg-w) flex-col overflow-hidden rounded-lg border border-border bg-surface p-0 text-text shadow-lg open:flex"
    >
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
    </dialog>
  );
}
