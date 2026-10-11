import { SceneRoot, cl, ea, lp, useScene } from "./Stage";
import { Block, Glass, PlayButton, SA, Screen, part, parts, white } from "./parts";

// Scene 2: screens become a video. Four floating screens line up on a
// timeline rail, then merge into one large frame with a play button.

const TICKS = 22;

type Els = { world: HTMLElement; screens: HTMLElement[]; rail: HTMLElement; playBtn: HTMLElement };

function collect(root: HTMLElement): Els {
  return { world: part(root, "world"), screens: parts(root, "screen"), rail: part(root, "rail"), playBtn: part(root, "play") };
}

function update({ world, screens, rail, playBtn }: Els, t: number, k: number) {
  world.style.transform = `scale(${k * 0.85}) rotateX(14deg) rotateY(-18deg)`;
  const T = t % 6;
  const a = ea(cl((T - 1.2) / 1.2));
  const b = ea(cl((T - 3) / 1.1));
  const fo = T > 5.5 ? cl(1 - (T - 5.5) / 0.5) : cl(T / 0.3);
  screens.forEach((s, i) => {
    const [x, y, z, rx, ry] = SA[i];
    let X = lp(x, (i - 1.5) * 160, a);
    let Y = lp(y + Math.sin(t * 1.5 + i) * 6, 0, a);
    let Z = lp(z, 0, a);
    const RX = lp(rx, 0, a);
    const RY = lp(ry, 0, a);
    X = lp(X, 0, b);
    Y = lp(Y, -4, b);
    Z = lp(Z, 20 + i * 2, b);
    const S = lp(1, 2.25, b);
    s.style.transform = `translate3d(${X}px,${Y}px,${Z}px) rotateX(${RX}deg) rotateY(${RY}deg) scale(${S})`;
    s.style.opacity = String((i === 0 ? 1 : 1 - cl((b - 0.55) / 0.45)) * fo);
  });
  rail.style.opacity = String(a * (1 - b) * fo);
  playBtn.style.opacity = String(cl((T - 4.1) / 0.4) * fo);
  playBtn.style.transform = `translateZ(90px) scale(${lp(0.6, 1, ea(cl((T - 4.1) / 0.4)))})`;
}

export function MergeScene({ active }: { active: boolean }) {
  const root = useScene(active, 4.6, collect, update);
  return (
    <SceneRoot active={active} rootRef={root}>
      <div data-part="world" className="onb-world">
        {SA.map((_, i) => (
          <Screen key={i} w={150} h={96} style={{ opacity: 0 }} />
        ))}
        <Glass part="rail" x={-330} y={62} w={660} h={20} style={{ borderRadius: 999, opacity: 0 }}>
          {Array.from({ length: TICKS }, (_, k) => (
            <Block key={k} x={14 + k * 30} y={7} w={1} h={k % 4 === 0 ? 8 : 5} style={{ background: white(0.3) }} />
          ))}
        </Glass>
        <PlayButton />
      </div>
    </SceneRoot>
  );
}
