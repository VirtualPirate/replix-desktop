import { create } from "zustand";

// Shared playback clock for the live preview. Kept outside the project
// store because it ticks every frame; only the preview and the scene strip
// subscribe to it.

type Playback = {
  time: number;
  playing: boolean;
  total: number;
  setTotal: (total: number) => void;
  seek: (t: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
};

let raf = 0;
let last = 0;

export const usePlayback = create<Playback>()((set, get) => {
  const tick = (now: number) => {
    const { playing, time, total } = get();
    if (!playing) return;
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    const next = time + dt;
    set({ time: total > 0 && next >= total ? 0 : next });
    raf = requestAnimationFrame(tick);
  };
  return {
    time: 0,
    playing: false,
    total: 0,
    setTotal: (total) => set((s) => ({ total, time: Math.min(s.time, Math.max(0, total - 0.01)) })),
    seek: (t) => set((s) => ({ time: Math.max(0, Math.min(t, Math.max(0, s.total - 0.01))) })),
    play: () => {
      if (get().playing) return;
      set({ playing: true });
      last = 0;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
    pause: () => {
      cancelAnimationFrame(raf);
      set({ playing: false });
    },
    toggle: () => (get().playing ? get().pause() : get().play()),
  };
});