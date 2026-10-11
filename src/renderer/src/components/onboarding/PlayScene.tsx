import { SceneRoot, cl, ea, lp, useScene } from "./Stage";
import { Bar, Block, FrameContent, Glass, part, parts, white } from "./parts";

// Scene 3: the video playing. The cursor clicks a card, the view zooms in,
// captions come and go, with voice and music cards floating around it.

const WAVE_BARS = 12;

type Els = {
  world: HTMLElement;
  content: HTMLElement;
  cursor: HTMLElement;
  ripple: HTMLElement;
  cards: HTMLElement[];
  caption: HTMLElement;
  capBars: HTMLElement[];
  fill: HTMLElement;
  time: HTMLElement;
  waveBars: HTMLElement[];
};

function collect(root: HTMLElement): Els {
  return {
    world: part(root, "world"),
    content: part(root, "content"),
    cursor: part(root, "cursor"),
    ripple: part(root, "ripple"),
    cards: parts(root, "card"),
    caption: part(root, "caption"),
    capBars: parts(root, "cap-bar"),
    fill: part(root, "fill"),
    time: part(root, "time"),
    waveBars: parts(root, "wave"),
  };
}

function update({ world, content, cursor, ripple, cards, caption, capBars, fill, time, waveBars }: Els, t: number, k: number) {
  const T = t % 6;
  world.style.transform = `scale(${k}) rotateX(8deg) rotateY(${-14 + 4 * Math.sin(t * 0.6)}deg)`;
  const e = ea(cl((T - 0.5) / 1.4));
  cursor.style.left = lp(330, 235, e) + "px";
  cursor.style.top = lp(190, 76, e) + "px";
  const r = cl((T - 2) / 0.6);
  ripple.style.left = "237px";
  ripple.style.top = "78px";
  ripple.style.opacity = String(T >= 2 && T < 2.6 ? 1 - r : 0);
  ripple.style.transform = `scale(${0.3 + 2 * r})`;
  cards[1].style.borderColor = T > 2 && T < 4.6 ? white(0.6) : white(0.08);
  const z = ea(cl((T - 2.4) / 0.8)) - ea(cl((T - 4.3) / 0.8));
  content.style.transform = `scale(${1 + 0.35 * z})`;
  const s1 = cl((T - 0.3) / 0.3) * cl((2.8 - T) / 0.3);
  const s2 = cl((T - 3.2) / 0.3) * cl((5.6 - T) / 0.3);
  caption.style.opacity = String(Math.max(s1, s2));
  capBars[0].style.width = (T < 3 ? 90 : 70) + "px";
  capBars[1].style.width = (T < 3 ? 50 : 80) + "px";
  capBars[1].style.left = (T < 3 ? 110 : 90) + "px";
  fill.style.width = (T / 6) * 100 + "%";
  time.textContent = "0:" + String(Math.floor(T * 5)).padStart(2, "0") + " / 0:30";
  waveBars.forEach((b, i) => {
    const h = 6 + Math.abs(Math.sin(t * 6 + i * 0.7)) * 30;
    b.style.height = h + "px";
    b.style.top = 30 - h / 2 + "px";
  });
}

const SIDEBAR_BARS = [
  [12, 16, 30],
  [12, 34, 44],
  [12, 48, 36],
  [12, 62, 40],
  [86, 14, 150],
];

export function PlayScene({ active }: { active: boolean }) {
  const root = useScene(active, 2.6, collect, update);
  return (
    <SceneRoot active={active} rootRef={root}>
      <div data-part="world" className="onb-world">
        <Glass part="frame" x={-200} y={-128} w={400} h={225} style={{ borderRadius: 14, overflow: "hidden" }}>
          <div data-part="content" className="absolute inset-0" style={{ transformOrigin: "237px 75px" }}>
            <FrameContent bars={SIDEBAR_BARS}>
              {[86, 190, 294].map((x) => (
                <Block key={x} part="card" x={x} y={40} w={94} h={70} style={{ borderRadius: 8, background: white(0.08), border: `1px solid ${white(0.08)}` }}>
                  <Bar x={10} y={12} w={40} />
                  <Bar x={10} y={50} w={60} />
                </Block>
              ))}
            </FrameContent>
            <svg data-part="cursor" width="16" height="16" viewBox="0 0 24 24" className="absolute" style={{ left: 330, top: 190 }}>
              <path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#0F0F10" />
            </svg>
            <div
              data-part="ripple"
              className="absolute"
              style={{ width: 24, height: 24, marginLeft: -12, marginTop: -12, borderRadius: "50%", border: `1.5px solid ${white(0.8)}`, opacity: 0 }}
            />
          </div>
          <Glass part="caption" x={110} y={192} w={180} h={20} style={{ borderRadius: 999, background: "rgba(15,15,16,.45)", opacity: 0 }}>
            <Bar part="cap-bar" x={14} y={7} w={90} />
            <Bar part="cap-bar" x={110} y={7} w={50} />
          </Glass>
        </Glass>

        <Glass part="controls" x={-150} y={110} w={300} h={34} style={{ borderRadius: 999, transform: "translateZ(40px)" }}>
          <div className="absolute flex gap-1" style={{ left: 12, top: 9 }}>
            <span className="block" style={{ width: 4, height: 14, background: "#fff" }} />
            <span className="block" style={{ width: 4, height: 14, background: "#fff" }} />
          </div>
          <div className="absolute" style={{ left: 40, right: 78, top: 15, height: 4, borderRadius: 2, background: white(0.15) }}>
            <div data-part="fill" className="h-full" style={{ width: 0, borderRadius: 2, background: "#fff" }} />
          </div>
          <span data-part="time" className="tabular absolute font-mono" style={{ right: 12, top: 9, fontSize: 11, lineHeight: "16px", color: white(0.75) }}>
            0:00 / 0:30
          </span>
        </Glass>

        <Glass part="wave-card" x={-300} y={-60} w={110} h={60} style={{ transform: "translateZ(-70px)" }}>
          {Array.from({ length: WAVE_BARS }, (_, i) => (
            <div key={i} data-part="wave" className="absolute" style={{ left: 12 + i * 7.5, top: 27, width: 4, height: 6, background: white(0.55) }} />
          ))}
        </Glass>

        <Glass part="voice-card" x={180} y={30} w={120} h={50} style={{ transform: "translateZ(80px)" }}>
          <div className="absolute" style={{ left: 10, top: 13, width: 24, height: 24, borderRadius: "50%", background: white(0.22) }} />
          <Bar x={42} y={16} w={60} />
          <Bar x={42} y={28} w={40} />
        </Glass>
      </div>
    </SceneRoot>
  );
}
