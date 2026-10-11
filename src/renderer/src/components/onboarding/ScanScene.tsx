import { SceneRoot, cl, ea, lp, useScene } from "./Stage";
import { Bar, CodeFile, Glass, ScanSheet, part, parts, white } from "./parts";

// Scene 1: code being analysed. A scan sheet rises through a stack of code
// files; each file it passes lights up and throws a chip out to the side.

const FILES = 5;
const CHIPS = 6;

type Els = { world: HTMLElement; scan: HTMLElement; files: HTMLElement[]; fileBars: HTMLElement[][]; chips: HTMLElement[] };

function collect(root: HTMLElement): Els {
  const files = parts(root, "file");
  return {
    world: part(root, "world"),
    scan: part(root, "scan"),
    files,
    fileBars: files.map((f) => [...f.querySelectorAll<HTMLElement>(".onb-bar")]),
    chips: parts(root, "chip"),
  };
}

function update({ world, scan, files, fileBars, chips }: Els, t: number, k: number) {
  world.style.transform = `scale(${k}) rotateX(58deg) rotateZ(-38deg)`;
  const T = t % 6;
  const sz = -30 + (T / 3) * 190;
  scan.style.transform = `translateZ(${sz}px)`;
  scan.style.opacity = T < 3.1 ? "1" : "0";
  files.forEach((p, i) => {
    const l = Math.max(0, 1 - Math.abs(sz - i * 30) / 26) * (T < 3.1 ? 1 : 0);
    p.style.borderColor = white(0.14 + 0.5 * l);
    fileBars[i].forEach((b) => (b.style.background = white(0.18 + 0.55 * l)));
  });
  chips.forEach((c, i) => {
    const pi = Math.min(i, 4);
    const ti = ((pi * 30 + 30) / 190) * 3 + (i === 5 ? 0.4 : 0);
    const e = ea(cl((T - ti) / 0.9));
    const f = T > 5.3 ? cl(1 - (T - 5.3) / 0.5) : 1;
    const tx = 150 + (i % 2) * 64;
    const ty = -78 + Math.floor(i / 2) * 50;
    c.style.opacity = String((T >= ti ? 1 : 0) * f);
    c.style.transform = `translate3d(${lp(0, tx, e)}px,${lp(0, ty, e)}px,${lp(pi * 30, 50, e) + Math.sin(e * Math.PI) * 70}px)`;
  });
}

export function ScanScene({ active }: { active: boolean }) {
  const root = useScene(active, 2.0, collect, update);
  return (
    <SceneRoot active={active} rootRef={root}>
      <div data-part="world" className="onb-world">
        {Array.from({ length: FILES }, (_, i) => (
          <CodeFile key={i} i={i} />
        ))}
        <ScanSheet />
        {Array.from({ length: CHIPS }, (_, i) => (
          <Glass key={i} part="chip" x={-28} y={-20} w={56} h={40} style={{ borderRadius: 9, opacity: 0 }}>
            <div className="absolute" style={{ left: 8, top: 8, width: 14, height: 14, borderRadius: 4, background: white(0.25) }} />
            <Bar x={8} y={27} w={36} />
            <Bar x={26} y={12} w={22} />
          </Glass>
        ))}
      </div>
    </SceneRoot>
  );
}
