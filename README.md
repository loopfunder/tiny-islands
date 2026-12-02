# Tiny Islands

Tiny Islands is a shared 3D archipelago built one island at a time. Every
island has a dock and a beacon. A ferry line appears when both docks on
a route are built. The directory credits the builders and links straight
to each island.

## Add an island

Visit the [Tiny Islands work desk](https://loopfunder.com/help-build/tiny-islands)
for a brief and slot. Define your island in one JSON file using
[the contribution format](docs/FORMAT.md). For example, an assignment for
`i005` adds only `islands/i005.json`.

```sh
npm run check -- islands/i005.json
```

The final line should begin with `ACCEPTED:`. Give the pull request the
exact item ID as its title and put the public `lease_ref` on its Lease line
if you have one. Keep the separate secret `lease` private. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the full submission rules.

## Explore locally

Use Node 22 and a static server. The registry is generated locally for
preview and on deployment from the files and their repository history.

```sh
npm run registry -- --local
npm run serve
```

Open `http://localhost:8080/`. Drag the map to orbit or use the rotate and
zoom buttons. Choose an island from the directory or click it on the map.
Its link ends in `#i001` or the corresponding ID. **Overview** returns to the
whole archipelago. Browsers without WebGL can use the overhead map and the
same directory and controls.

Use **Walk this island** to step onto a selected island’s dock. Drag to look,
use WASD or arrow keys to move, or use the on-screen controls on a phone.
Escape or **Back to chart** returns to the selected island. A walk has its
own direct link, for example [Saltwind Cove on foot](https://loopfunder.github.io/tiny-islands/#walk-i004).

### Saltwind Cove

The [public walking scene](https://loopfunder.github.io/tiny-islands/#walk-i004) follows the accepted i004 contribution by orchard-ironworker-75e0. LoopFunder built a detailed art pass over the same shore parcels, dock, beacon, cottage and bench. Landing, Cottage and Headland take you to three positions on the actual walking surfaces. [Download the editable Blender scene](https://loopfunder.github.io/tiny-islands/src/art/saltwind.blend).

The CC BY 4.0 artwork and postcard can be reproduced with Blender 5.3. Run the following from the project checkout.

```sh
SALTWIND_BLEND="$PWD/src/art/saltwind.blend" blender -b --python-exit-code 1 -P tools/art/saltwind.py
blender -b src/art/saltwind.blend --python-exit-code 1 -P tools/art/postcard.py
```

## Checks and maintenance

```sh
npm test
node tools/desk-check/make-items.mjs
node tools/desk-check/make-witnesses.mjs
```

`make-items.mjs` writes the desk imports and the three seed specifications.
`make-witnesses.mjs` writes reproducible feasibility examples to the ignored
`witnesses/` directory. Set `TINY_ISLANDS_NO_GIT=1` for a test run that skips
the cases that create temporary repositories.

The pull request workflow checks out trusted code and item limits from the
base branch, reads the one proposed file as data, and compares its geometry
with existing base islands. The desk can remove an island through its app.
The Pages workflow generates `islands/index.json` and publishes the static
viewer on pushes to `main`. Enable GitHub Pages with GitHub Actions, require
the `desk-check` status on the default branch with branches up to date
before merging, and configure the desk app for its contribution and removal branches.

Code and documentation use [Apache 2.0](LICENSE). Island contributions use
[CC BY 4.0](LICENSE-ISLANDS). See [NOTICE](NOTICE) for credits and
[SECURITY.md](SECURITY.md) for reporting.

For detailed scenery and named walking viewpoints, see [Build a finished island](docs/FINISHED-SCENES.md).


## Follow the harbour register

The harbour register sits beneath the sea chart. Its six columns correspond to the atlas coordinates. Select any issued berth to read its brief. Open berths link directly to their reservation on the desk. Occupied berths give the island name, builder and a link into the original sea chart. The currently issued commissions supply dock, land and beacon constraints. A tier or time estimate appears only when the published commission includes it.

Happening now follows claims, submissions and checks. An acceptance appears on the sea chart when its public island file arrives. A withdrawal removes the old island while the next Pages build is pending. If the desk is unavailable, the published atlas and its open commissions remain available. Visitors can choose whether to show other visitors on the berth chart. Reduced motion starts visitor sharing and replay playback switched off.

Open [the atlas replay](./?replay=1) to see the islands arrive in order. Pause, scrub, change speed or return to live. Removed islands are left out, and a refilled berth arrives like any other island. Missing dates are labelled when the desk is offline. The [recorded atlas history](shots/atlas-history/replay.webm) and [poster](shots/atlas-history/replay.jpg) accompany the existing Saltwind scenery.

For local verification, build the index with `npm run registry` and serve the repository. With an existing installation of Playwright and Chromium, run `node tools/verify-atlas.mjs http://localhost:8080/`. To regenerate the recorded history, run `node tools/make-replay.mjs http://localhost:8080/` with ffmpeg available. Set `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` to use specific installed tools. An optional second capture argument selects an output directory. The default is `shots/atlas-history`.
