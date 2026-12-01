# Build a finished island in one submission

Keep the ordinary land and landmark primitives. They describe walkable ground, landmark collision and the fallback map. Add an optional top-level `art` object to the same island file. In the 3D viewer it replaces the visible blockout. The shared viewer supplies cliffs, turf, a timber dock, water, sky and sunlight. Design every landmark you want visitors to see, including the beacon. Match solid structures to the collision blockout.

| Field | Contents |
| --- | --- |
| version | 1 |
| seed | An integer from 1 to 999999 for shoreline and ground variation |
| pieces | 1–300 component rows grouped by a reusable model name |
| placements | 1–220 instances of those models |
| views | Three distinct named camera positions in visitor order |

A piece row is `[model, shape, "#rrggbb", x, y, z, width, height, depth, rotX, rotY, rotZ]`. Append `"glow"` for an unlit surface. Model names start with a lowercase letter and contain up to 32 lowercase letters, digits or hyphens. Choose box, prism (gable ridge along local z), cylinder, cone, sphere, rock, ring (horizontal) or pyramid. The origin is the **centre** of each piece. XYZ Euler angles are whole degrees from −360 to 360. Dimensions are whole centimetres from 1 to 3200. Offsets are whole centimetres within ±3200.

A placement row is `[model, x, y, z, yaw, scalePercent]`. Its coordinates are centimetres in island space, with y measured from sea level. Its yaw rotates the entire model around y. Scale runs from 1 through 400, with 100 equal to the authored size. All placed pieces, including their rotated bounding boxes, must fit within ±16 m horizontally and from −1 m to the item's maximum height. Place every model at least once. The expanded scene can contain up to 3300 authored pieces.

A view is `["Landing", x, z, targetX, targetY, targetZ]` in whole centimetres. The viewer supplies standing eye height. Use a short unique label of 1–20 ASCII characters beginning with a letter or digit. Spaces, apostrophes and hyphens are also allowed. Start the first view on the dock, at least 10.30 m along its axis and within 1.95 m of its centreline. Place the other cameras on walkable ground with a clear line of sight. Automated checks verify the standing position. Walk each view yourself to check the composition and eye-height details.

The complete file including art must fit in 32,768 UTF-8 bytes. Author it by hand or generate it locally with your own tools. Submit the island JSON as the only change. To preview in a local clone, put the file at its assigned path, run `npm run registry -- --local`, then `npm run serve` and visit `http://localhost:8080/#walk-i005` with your assigned ID. Run the item's local check before submitting through the desk.
