<div align="center">

<img src="docs/images/logo.png" alt="TalktoFit" width="260" />

# TalktoFit 3D Exercises

680 exercises in 3D, on a male and a female body, with a live web player.

**[Try it in your browser](https://amit1092tiwari.github.io/fitness-kinematics-3d/)**

[![Version](https://img.shields.io/github/v/release/Amit1092tiwari/fitness-kinematics-3d?label=version&color=2f6fed)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/releases)
[![Release](https://img.shields.io/github/actions/workflow/status/Amit1092tiwari/fitness-kinematics-3d/release.yml?branch=main&label=release)](https://github.com/Amit1092tiwari/fitness-kinematics-3d/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1e5a48)](LICENSE)

<img src="docs/images/demo.gif" alt="The web player: showing one muscle, the wrong and the correct form of the bench press, turning the body, changing to the female body, moving through the frames, and opening a squat, a leg press, a lat pulldown and a treadmill run from the list" width="840" />

</div>

Turn the body, slow it down, look at one muscle, or switch between the correct form and two or three common mistakes while it moves. There are no videos: every exercise is a small motion file, about 160 KB, drawn live.

Every movement is [written as code](motions), without videos or motion capture. [PROVENANCE.md](PROVENANCE.md) says where each part comes from. Made for [TalktoFit](https://talktofit.app), a workout app for iPhone.

**Türkçe:** Erkek ve kadın modelde 680 egzersiz, canlı web oynatıcısıyla. Modeli döndürebilir, yavaşlatabilir, tek bir kası gösterebilir, doğru form ile sık yapılan hata arasında geçebilirsin. Video yoktur, her hareket canlı çizilir.

## Run it

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

The files take about 300 MB.

## Use it on the web

Copy [`web/src/player`](web/src/player) into your project, install `three`, and put the `data` folder on your server.

```ts
import { ExercisePlayer } from './player'

const player = new ExercisePlayer(canvas, { data: '/data' })
await player.load('barbell-bench-press', 'female', [1, 0.4, 0.4])

player.speed = 0.5
player.select(1)                                      // only the first muscle
player.compare({ id: 'flare', region: 'elbows' })        // show a mistake
player.compare({ id: 'flare', region: 'elbows' }, false) // the same view with good form
player.compare(null)                                   // back to the whole body
player.seek(0)                                         // jump to a frame
```

The numbers in `load` are the `share` of each muscle in [`catalog.json`](data/catalog.json). Pass `onFrame` and `onMuscle` in the options to sync UI controls, and call `player.dispose()` when unmounting. The player checks `rigHash` at runtime, reframes wide stations as you orbit, pulses mistake highlights, and fades occluding bars or straps.

You do not have to ship everything. A clip needs its own file, its rig, its skin and its equipment, plus [`data/equipment/gym3d-LICENSE.txt`](data/equipment/gym3d-LICENSE.txt) if you include any `gym-*` files. [docs/FORMAT.md](docs/FORMAT.md) explains the files.

## How it works

```
data/                        the exercises
motions/                     the code that makes the movements
tools/gym3d/                 brings the gym machines into data/equipment
web/src/player/              the web player, only needs three.js
web/src/main.ts              the page with the list
```

`npm ci && npm run check` runs the linter, the tests (playing every exercise and mistake on both bodies), and a production build. When `motions/` changes, rebuild clips and `catalog.json` first and verify the Python pipeline:

```bash
python3 motions/build.py
python3 -m py_compile motions/*.py motions/sets/*.py
python3 motions/files.py
python3 motions/check.py
```

## Versions

Version 2 starts with a new history. All exercises were made again from scratch, and the versions before it were taken down.

Every pull request that is merged into `main` becomes a version by itself: the **Release** workflow works out the number and makes a tag and a [GitHub release](https://github.com/Amit1092tiwari/fitness-kinematics-3d/releases). The same workflow puts the web player on [GitHub Pages](https://amit1092tiwari.github.io/fitness-kinematics-3d/).

The number comes from the title of the pull request: `feat: …` raises the middle number, `feat!: …` the first one, and everything else the last one.

## Known limits

- The movements are calculated from key poses, not recorded from a person. Fast lifts look a little soft, and the changes between the steps of a burpee or a get-up a little mechanical.
- In some exercises the body sinks into a pad, the floor or itself by a few centimetres.
- The feet have no toe joint.
- The muscle colours show which muscles work and roughly how hard. They are not measurements.

This is not medical advice.

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE), for the players, the exercises and the body models. Use it for anything, also in a commercial product.

The gym machines and benches (`data/equipment/gym-*`) come from [gym3d](https://github.com/devteamdrew/gym3d), also MIT, by devteamdrew. If you ship them, [their license text](data/equipment/gym3d-LICENSE.txt) has to come along, for example on the licenses page of your app.

The TalktoFit name and logo are not part of the license.

Made by Cihat, [@cihataykas on X](https://x.com/cihataykas).
