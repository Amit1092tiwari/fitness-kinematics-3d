# Contributing

Fixes to a movement, a player or the documentation are welcome. For anything bigger, open an issue first.

## Report a movement

Open an issue with the name of the exercise, the body (male or female), the frame number from the player, and what is wrong. A screenshot helps.

## Change a player

If you change how a clip is read, update the web player ([`docs/WEB_PLAYER_API.md`](docs/WEB_PLAYER_API.md)) and [`docs/FORMAT.md`](docs/FORMAT.md).

- `npm run check` must pass (see [`docs/TESTING.md`](docs/TESTING.md)).
- Look at a few exercises yourself: `barbell-bench-press` has a bar and a bench, `alternating-hammer-curl` two dumbbells, `machine-leg-press` a machine with moving parts, `backstroke-swim` water.

## Add an exercise

The movements are code, see [`motions/README.md`](motions/README.md) and [`docs/BIOMECHANICS_AND_CATALOG.md`](docs/BIOMECHANICS_AND_CATALOG.md). Add a line to a file in `motions/sets`, build it (`python3 motions/build.py`), run `python3 motions/files.py` and `python3 motions/check.py`, and send the updated files in `data/` too. Do not copy movements from videos, animations or motion capture that you may not share.

Start the title of a pull request with a Conventional Commit type (`pr-title.yml`), for example `feat: add the Jefferson curl`. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for how PR titles drive release versioning, and [`SECURITY.md`](SECURITY.md) for reporting vulnerabilities privately.
