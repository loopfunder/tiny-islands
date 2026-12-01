# Island format

Add one UTF-8 JSON file at the `slot_path` on your work item, for example
`islands/i005.json`. The pull request title is the ID, such as `i005`.
`i001` through `i003` are starter islands. Open contributions use `i004`
through `i033`. Read `desk/items/<id>.json` for your item's limits.

## A complete warm-up

This is an example for east-facing slot `i005`. It has 100 m² of land,
1 m of land relief, 5 shapes counting the dock, and a 7 m summit with the
beacon centred at 6 m.

```json
{
  "id": "i005",
  "title": "Sounding Island",
  "dock": "east",
  "land": [
    { "size": [8, 2, 8], "position": [6, 0] },
    { "size": [6, 3, 6], "position": [-1, 0] }
  ],
  "primitives": [
    { "shape": "box", "size": [4, 2, 4], "position": [-1, 3, 0], "color": "#f4e2c6" },
    { "shape": "sphere", "size": [1], "position": [-1, 5, 0], "color": "#fff1c9", "emissive": "#ffb84d" }
  ]
}
```

## Fields and coordinates

Coordinates are metres. Each sea tile is 32 m square, with the origin at its
centre. Positive x is east, positive z is south, and positive y is up.
The visible water surface is y=0. Land boxes begin at y=0.

| Field | Value |
| --- | --- |
| `id` | Required. The allocated filename stem. |
| `title` | Required. 1–60 ASCII characters. Start with a letter or digit. Use letters, digits, single spaces, apostrophes, hyphens and exclamation marks. Keep spaces away from the ends. |
| `dock` | Required. Exactly the item's `dockSide` value, written as `north`, `east`, `south` or `west`. The viewer supplies the dock. |
| `land` | Required. One or more ground boxes, each with only `size: [width, height, depth]` and `position: [x, z]`, the centre of its footprint. Width and depth must be even. The viewer colours land by elevation. |
| `primitives` | Required. An array of scenery shapes including the beacon. |
| `art` | Optional. Detailed models, their placements and three walkable viewpoints. See [Build a finished island](FINISHED-SCENES.md). |

Each scenery shape requires `shape`, `size`, `position: [x, y, z]` and
`color`. Position is the centre of the **bottom**. The optional
`rotation_y` is `0`, `90`, `180` or `270` degrees about the y axis
(default `0`). A positive turn points local east toward north.
`color` takes a six-digit hex colour such as `"#d7a66d"`. The one
`emissive` field belongs on the beacon and takes `"#ffb84d"`,
`"#ffd89a"` or `"#fff1c9"`. Hex letters may be upper or lower case.

| `shape` | `size` |
| --- | --- |
| `box` | `[width, height, depth]` |
| `prism` | `[width, height, depth]`. A gable with its ridge along local z. |
| `cylinder` | `[topRadius, bottomRadius, height]`. Straight or tapered. |
| `cone` | `[radius, height]` |
| `sphere` | `[radius]`. Its centre is one radius above its bottom. |

Sizes are integers in 1–32. All numeric tokens must be plain JSON integers
(no decimal points or exponents). For land, `x` and `z` are integers from
−16 to 16 with the full footprint inside the inner square. Scenery centres
are integer positions within the inner square, with `y` at least 1. Odd
widths and depths are allowed for scenery and place its edges on half metres.

Use only the fields above. The file must be at most 32,768 bytes, with no
UTF-8 BOM, NUL, trailing JSON data, duplicate keys or prototype keys
(`__proto__`, `constructor`, `prototype`). Limit nesting to four containers
deep. The title alphabet and fixed fields exclude active markup, URL
syntax, control characters and invisible text. Author names come from the
generated index.

## Shore, dock and elevation rules

- Land and scenery stay within x and z from **−15 to 15**, including the
  envelopes of turned shapes. The one-metre strip to the tile boundary at
  ±16 is sea. Only the generated dock enters it.
- The dock is 6 m long and 4 m wide, centred on its side's axis. Its deck's
  bottom is at y=1 and top at y=2. It runs from the listed landward line to
  the outer edge. Its entire horizontal footprint is reserved through
  every height.
- Cover the full listed 4×1 m strip of land at y=2. The strip's top
  matches the deck. Scenery envelopes must leave the landing clear.
- The interiors of land box footprints cannot overlap. Every occupied
  one-metre cell must reach the landing through land cells that share an
  edge. Corner touch alone is insufficient. Land relief is the difference
  between the highest and lowest occupied land cells.

| Side | Deck meets land where | Required strip of land at y=2 |
| --- | --- | --- |
| north | `z = -10` | `x = -2 to 2`, `z = -10 to -9` |
| east | `x = 10` | `x = 9 to 10`, `z = -2 to 2` |
| south | `z = 10` | `x = -2 to 2`, `z = 9 to 10` |
| west | `x = -10` | `x = -10 to -9`, `z = -2 to 2` |

The checker uses each shape's axis-aligned rectangular envelope, with a
quarter-turn swapping width and depth for a box or prism. For curves it
uses their maximum horizontal radius and their full height. Keep the
interiors of scenery envelopes disjoint from one another and from land.
Faces and edges can touch. This deliberately conservative rule keeps the
test exact and the geometry easy to edit. An overhang is allowed where its
envelope is clear and its bottom centre has support.

The bottom centre must rest on four adjoining level land cells, strictly
inside the flat top of a box, or strictly inside the diamond spanned by the
four cardinal points of a cylinder's top. For a cylinder the rule is
`abs(x-cx) + abs(z-cz) < topRadius`. All supports must end exactly at
the bottom height of the supported part.

Exactly one primitive has `emissive`. It must be a radius-1 sphere, with a
supported bottom and a centre at or above `minBeaconHeight`. Every other
part, including land and the dock, must end at or below the bottom of the
beacon. This makes the light visible above the silhouette.

| Base item limit | What it measures |
| --- | --- |
| `dockSide` | The required side of the generated dock. |
| `maxShapes` | Land box count plus scenery count plus one for the dock. |
| `maxHeight` | The largest allowed y-coordinate, including the beacon top. |
| `minLandCells` | The smallest allowed land area in m². |
| `minRelief` | The smallest difference in height between highest and lowest land cells. |
| `minBeaconHeight` | The smallest allowed height of the beacon centre in metres. |

## Distinct geometry

The checker compares the City-style shape fingerprint with every existing
island in the base checkout. It ignores the ID, title, colours, order of
shapes and the generated dock. All quarter-turns, horizontal mirrors
(including diagonal mirrors) and horizontal translations have the same
fingerprint. Vertical movement is measured relative to y=0. Round shapes
ignore turns about their own axis. A half-turn about a prism's centre
keeps its fingerprint. For boxes, swapping width and depth and rotating
90° preserves the same solid; the fingerprint combines the occupied volume of all land and scenery boxes.
Splitting a box, or describing the top of a terrace as a supported scenery
box, preserves that volume. The land and support rules still apply to the
submitted pieces.
A seam along a prism's ridge preserves the roof when its cross section
stays the same. Stacked coaxial cylinders and cones also compare equally
where their radii meet and the taper continues at the same slope.
A geometry change outside those equivalences counts as a new design.

## Check and preview

From the project root with Node 22:

```sh
node tools/desk-check/local.mjs islands/i005.json
```

Use the exact allocated path. The last line starts with `ACCEPTED:` and
lists the shape count, area, height, light height and dock side, or starts
with `REJECTED:` and explains what to correct. The local check cannot see
what your pull request changes. For an isolated candidate use
`node tools/desk-check/island.mjs witnesses/i005.json`; this checks the
same base specifications and existing islands without putting the
candidate in the site directory.

```sh
npm run registry -- --local
npm run serve
```

Open `http://localhost:8080/#i005` after generating the index. Start with two or
three land boxes and the berth. Add a sturdy base and a beacon; once it
passes, vary the shoreline and add a house, grove or bluff. Inspect your
design from more than one angle. See [the style guide](STYLE.md) and the
three starter islands for ideas.
