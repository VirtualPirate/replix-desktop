#!/usr/bin/env python3
"""Builds a test page for a new style: its skeleton, filled with an existing version's real screens.

The existing page (any version's index.html under ~/.config/Replix/projects/*/demos/*/v*/) supplies the app's CSS,
its chrome script (ICONS, PRODUCT, NAV, TOPBAR, sample data, the code that fills [data-*] slots) and its scene
sections. Pick them by 1-based inclusive line ranges, found with `grep -n` (`:root {`, the CSS sections that style
the app, not the stage/window/cursor; the chrome script between its "Shared chrome" and "Playback engine" comments;
the <section class="scene"> blocks). Your play() file holds one `async function play() { … }` using every call.

  python3 compose-test-page.py --skeleton resources/skill/create-<id>-demo-video/assets/skeleton.html \\
    --source <version>/index.html --root 19:70 --css 112:356,366:627 --chrome 1048:1414 --scenes 664:685,711:1023 \\
    --scenes-open '<div class="rx-layer" id="rx-world">' --scenes-close '  </div>\\n  <div class="rx-layer" id="rx-flat">' \\
    --css-before '/* ---------------- props:' --play play.js --out <scratch>/test/index.html

Skeleton markers: the source :root goes right after the skeleton's first :root block, the source CSS before
--css-before, the scenes between --scenes-open and --scenes-close (replacing the example scene), the chrome script
between the skeleton's "Shared chrome" and "Playback engine" comment blocks, and play() replaces the skeleton's.
"""
import argparse


def ranges(lines, spec):
    out = []
    for part in spec.split(','):
        a, b = (int(x) for x in part.split(':'))
        out.append('\n'.join(lines[a - 1:b]))
    return '\n'.join(out)


def between(s, start, end):
    a = s.index(start)
    return a, s.index(end, a)


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument('--skeleton', required=True)
p.add_argument('--source', required=True, help='an existing version index.html with real screens')
p.add_argument('--root', required=True, help='line range of its :root { … } block')
p.add_argument('--css', required=True, help='line ranges of its app CSS, comma-separated')
p.add_argument('--chrome', required=True, help='line range of its chrome script')
p.add_argument('--scenes', required=True, help='line ranges of its scene sections, comma-separated')
p.add_argument('--scenes-open', required=True, help='skeleton text right before the scenes')
p.add_argument('--scenes-close', required=True, help='skeleton text right after the scenes (\\n allowed)')
p.add_argument('--css-before', required=True, help='skeleton text the app CSS goes before')
p.add_argument('--play', required=True, help='a file with async function play() { … }')
p.add_argument('--out', required=True)
o = p.parse_args()

skel = open(o.skeleton).read()
src = open(o.source).read().split('\n')
play = open(o.play).read().strip()
close = o.scenes_close.replace('\\n', '\n')

root_end = skel.index('}', skel.index(':root {')) + 1
skel = skel[:root_end] + '\n' + ranges(src, o.root) + skel[root_end:]
i = skel.index(o.css_before)
skel = skel[:i] + ranges(src, o.css) + '\n\n' + skel[i:]
a, b = between(skel, o.scenes_open, close)
skel = skel[:a + len(o.scenes_open)] + '\n' + ranges(src, o.scenes) + '\n' + skel[b:]
a, b = between(skel, 'Shared chrome', 'Playback engine')
a = skel.rindex('/*', 0, a)
b = skel.rindex('/*', 0, b)
skel = skel[:a] + ranges(src, o.chrome) + '\n\n' + skel[b:]
a = skel.index('async function play() {')
b = skel.index('\n}\n', a) + 3
skel = skel[:a] + play + '\n' + skel[b:]
open(o.out, 'w').write(skel)
print(o.out)
