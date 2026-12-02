// Softened forms for island pieces. These helpers never change a piece's size:
// a rounded box keeps its exact outer extent, and a bevelled prism keeps its
// exact base, apex and depth. Only the hard edges are eased.

// Segments per rounded edge. A box built with BoxGeometry(w,h,d,n,n,n) where
// n = edgeSegments(seg) has the vertex grid that roundBox expects.
export const edgeSegments = seg => 2*seg + 1;

// Corner radius for a part: a fraction of its smallest dimension, capped so
// small trim stays crisp and large land blocks get a gentle shoulder.
export function cornerRadius([w, h, d], kind = 'part') {
  const smallest = Math.min(w, h, d);
  return kind === 'land' ? Math.min(.7, smallest*.32) : Math.min(.2, smallest*.14);
}

// Pull a segmented box's vertices onto a rounded box of the same size.
// positions/normals are flat xyz arrays of the box geometry, edited in place.
export function roundBox(positions, normals, [w, h, d], radius, seg) {
  const n = edgeSegments(seg);
  const half = [w/2, h/2, d/2];
  const r = Math.max(0, Math.min(radius, ...half));
  for (let i = 0; i < positions.length; i += 3) {
    const inner = [0, 0, 0], dir = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      const H = half[a];
      const index = Math.round((positions[i+a]/(2*H) + .5) * n);
      if (index <= seg) {
        const u = seg ? index/seg : 1;
        inner[a] = -(H - r); dir[a] = -(1 - u);
      } else {
        const u = seg ? (n - index)/seg : 1;
        inner[a] = H - r; dir[a] = 1 - u;
      }
    }
    // Directions within the flat middle of a face have zero length on that axis.
    const length = Math.hypot(...dir) || 1;
    for (let a = 0; a < 3; a++) {
      const unit = dir[a]/length;
      positions[i+a] = inner[a] + unit*r;
      normals[i+a] = unit;
    }
  }
}

// Triangle profile of a prism (base w on x, apex at the top of h), shrunk about
// its incentre by the bevel so that bevelling it back out lands on the original
// outline. Returns the inset points and the incentre.
export function insetTriangle(w, h, bevel) {
  const pts = [[-w/2, -h/2], [w/2, -h/2], [0, h/2]];
  const side = Math.hypot(w/2, h);
  const perimeter = w + 2*side;
  const area = w*h/2;
  const inradius = 2*area/perimeter;
  // Incentre weights are the lengths of the opposite sides.
  const weights = [side, side, w];
  const cx = (weights[0]*pts[0][0] + weights[1]*pts[1][0] + weights[2]*pts[2][0]) / perimeter;
  const cy = (weights[0]*pts[0][1] + weights[1]*pts[1][1] + weights[2]*pts[2][1]) / perimeter;
  const b = Math.min(bevel, inradius*.45);
  const k = (inradius - b) / inradius;
  return { points: pts.map(([x, y]) => [cx + (x-cx)*k, cy + (y-cy)*k]), bevel: b, inradius };
}

// Map a geometry's vertices so its bounding box is exactly the given size,
// centred on the origin. Used after bevelling, whose sharp-corner mitres are
// clamped by the extruder and would otherwise leave a roof a little short.
export function fitToSize(positions, size) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], positions[i+a]); max[a] = Math.max(max[a], positions[i+a]);
  }
  for (let i = 0; i < positions.length; i += 3) for (let a = 0; a < 3; a++) {
    const span = max[a] - min[a] || 1;
    positions[i+a] = ((positions[i+a] - min[a]) / span - .5) * size[a];
  }
}

// Soft occlusion pad under a part that stands on the ground: the footprint grown
// a little so the darkening reaches past the walls. Sizes follow the piece data.
export function footprint(part) {
  const [a, b, c] = part.size;
  if (part.shape === 'cylinder') return [2*Math.max(a, b), 2*Math.max(a, b)];
  if (part.shape === 'cone' || part.shape === 'sphere') return [2*a, 2*a];
  return [a, c];
}
