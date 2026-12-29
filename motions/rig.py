"""Reads a body: its skin, its joints and where they sit in the rest pose."""
import json
from pathlib import Path
import numpy as np
import fast

ROOT = Path(__file__).resolve().parents[1]

class Rig:
    def __init__(self, name, folder=ROOT / 'data/rigs'):
        self.name = name
        self.sex = 'female' if name.endswith('-female') else 'male'
        self.header = json.loads((folder / f'{name}.json').read_text())
        self.h = float(self.header.get('height', 1.71 if self.sex == 'female' else 1.82))
        self.open = '-palm-' in name
        raw = self.raw = (folder / f'{name}.bin').read_bytes()
        def arr(key, t):
            o, n = self.header['layout'][key]
            return np.frombuffer(raw[o:o + n], t)
        self.joints = self.header['joints']
        self.spans = arr('spans', np.uint8).astype(int)
        self.bones = arr('bones', np.uint8).astype(int)
        self.bind = arr('bind', np.float32).reshape(-1, 4).astype(float)
        self.weld = arr('weld', np.uint16).astype(int)
        self.uv = arr('uv', np.uint16).reshape(-1, 2) / 65535
        self.tri = self.weld[arr('indices', np.uint16).astype(int)].reshape(-1, 3)
        self.owner = np.repeat(np.arange(len(self.spans)), self.spans)
        h, f = self.h, self.sex == 'female'
        anchors = self.header.get('anchors', {})
        grip_axes = self.header.get('gripAxes', {})
        self.at = {k: np.array(v, float) for k, v in anchors.items()}
        for k, R in grip_axes.items():
            self.at['gripR' + k] = np.array(R, float)
        for s, k in ((-1, 'L'), (1, 'R')):
            p = lambda x, y, z: np.array([s * x, y, z]) * h
            self.at.setdefault('shoulder' + k, p(.081, .795, -.039) if f else p(.106, .782, -.029))
            self.at.setdefault('elbow' + k, p(.132, .646, -.035) if f else p(.162, .641, -.032))
            self.at.setdefault('wrist' + k, p(.184, .541, 0) if f else p(.212, .52, -.004))
            if 'gripR' + k not in self.at:
                along = np.array([s * (.38 if self.open else .43 if f else .35), -1, .12 if self.open else .1])
                along /= np.linalg.norm(along)
                side = np.cross(along, [0, 0, -1 if self.open else 1]); side /= np.linalg.norm(side)
                self.at['gripR' + k] = np.stack([side, along, np.cross(side, along)], 1)
            self.at.setdefault('grip' + k, self.at['wrist' + k] + self.at['gripR' + k] @ np.array([0, .09, 0 if self.open else .015]))
        # Rest position of each vertex. Hands are stored in their own axes.
        w = self.bind[:, 3:]
        part = self.bind[:, :3].copy()
        for i, n in enumerate(self.joints):
            if n.startswith('grip'):
                m = self.bones == i
                part[m] = self.bind[m, :3] @ self.at['gripR' + n[-1]].T + w[m] * self.at['grip' + n[-1]]
        self.rest = np.zeros((len(self.spans), 3)); np.add.at(self.rest, self.owner, part)
        self.weight = np.zeros((len(self.spans), len(self.joints)))
        np.add.at(self.weight, (self.owner, self.bones), w[:, 0])

    def pose(self, M):
        """Plain blend of the joint matrices (n, 3, 4). Good enough for checks."""
        return fast.skin(np.asarray(M, float), self.owner, self.bones, self.bind, len(self.rest))


def outward(r):
    """Which way the skin faces at every point, without the small creases between muscles."""
    if not hasattr(r, 'out'):
        q, t = r.rest, r.tri; f = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]); m = np.zeros_like(q); [np.add.at(m, t[:, c], f) for c in range(3)]; own = r.weight.argmax(1); out = m.copy()
        for o in np.unique(own): k = np.nonzero(own == o)[0]; out[k] = np.concatenate([(((q[k[x:x + 800], None] - q[k][None]) ** 2).sum(2) < .022 ** 2) @ m[k] for x in range(0, len(k), 800)])
        r.out = out / np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]
    return r.out
