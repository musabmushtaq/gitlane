// Graph layout: puts each commit in a lane and computes the line segments drawn in its row. Pure, no I/O.

const DEFAULT_COLORS = 8;

// Returns the palette size from options, falling back to the default for missing or invalid values.
function paletteSize(colors) {
  return Number.isInteger(colors) && colors > 0 ? colors : DEFAULT_COLORS;
}

// Returns the parent hashes of a commit without duplicates, keeping their order.
function uniqueParents(parents) {
  if (!Array.isArray(parents)) return [];
  if (parents.length < 2) return parents;
  return parents.filter((p, i) => parents.indexOf(p) === i);
}

// Returns the leftmost lane index waiting for hash, or -1.
function findLane(lanes, hash) {
  for (let k = 0; k < lanes.length; k += 1) {
    const lane = lanes[k];
    if (lane !== null && lane.hash === hash) return k;
  }
  return -1;
}

// Returns the leftmost free lane index, or lanes.length when every lane is taken.
function freeSlot(lanes) {
  for (let k = 0; k < lanes.length; k += 1) {
    if (lanes[k] === null) return k;
  }
  return lanes.length;
}

// Creates a color picker that rotates through the palette and avoids colors already near a new lane.
function colorPicker(size) {
  const near = new Uint8Array(size);
  const active = new Uint8Array(size);
  let cursor = 0;

  // Picks a color for a lane opening at slot: not used by its neighbours or `avoid`, then not used by any lane.
  return function pick(lanes, slot, avoid) {
    near.fill(0);
    active.fill(0);
    if (slot > 0 && lanes[slot - 1]) near[lanes[slot - 1].color] = 1;
    if (slot + 1 < lanes.length && lanes[slot + 1]) near[lanes[slot + 1].color] = 1;
    if (avoid >= 0) near[avoid] = 1;
    for (const lane of lanes) if (lane !== null) active[lane.color] = 1;
    let chosen = -1;
    for (let i = 0; i < size && chosen < 0; i += 1) {
      const c = (cursor + i) % size;
      if (!near[c] && !active[c]) chosen = c;
    }
    for (let i = 0; i < size && chosen < 0; i += 1) {
      const c = (cursor + i) % size;
      if (!near[c]) chosen = c;
    }
    if (chosen < 0) chosen = cursor;
    cursor = (chosen + 1) % size;
    return chosen;
  };
}

// Computes the lane, color, track and line segments of every commit. See docs/graph-layout.md.
export function computeLayout(commits, options = {}) {
  const list = Array.isArray(commits) ? commits : [];
  const pickColor = colorPicker(paletteSize(options.colors));
  const rows = new Array(list.length);
  const lanes = [];
  let maxLane = -1;
  let nextTrack = 0;

  for (let i = 0; i < list.length; i += 1) {
    const hash = list[i].hash;
    const parents = uniqueParents(list[i].parents);
    const lines = [];

    let node = findLane(lanes, hash);
    let color;
    let track;
    if (node >= 0) {
      color = lanes[node].color;
      track = lanes[node].track;
    } else {
      node = freeSlot(lanes);
      color = pickColor(lanes, node, -1);
      track = nextTrack++;
    }

    for (let k = 0; k < lanes.length; k += 1) {
      const lane = lanes[k];
      if (lane === null) continue;
      if (lane.hash === hash) {
        lines.push({ from: k, to: node, half: "top", color: lane.color, track: lane.track });
        lanes[k] = null;
      } else {
        lines.push({ from: k, to: k, half: "top", color: lane.color, track: lane.track });
      }
    }

    const targets = [];
    const opened = [];
    if (parents.length > 0) {
      while (lanes.length <= node) lanes.push(null);
      lanes[node] = { hash: parents[0], color, track };
      for (let p = 1; p < parents.length; p += 1) {
        let k = findLane(lanes, parents[p]);
        if (k < 0) {
          k = freeSlot(lanes);
          const laneColor = pickColor(lanes, k, color);
          if (k === lanes.length) lanes.push(null);
          lanes[k] = { hash: parents[p], color: laneColor, track: nextTrack++ };
          opened.push(k);
        }
        targets.push(k);
      }
    }

    for (let k = 0; k < lanes.length; k += 1) {
      const lane = lanes[k];
      if (lane === null || opened.includes(k)) continue;
      lines.push({ from: k, to: k, half: "bottom", color: lane.color, track: lane.track });
    }
    for (const k of targets) {
      lines.push({ from: node, to: k, half: "bottom", color: lanes[k].color, track: lanes[k].track });
    }

    if (node > maxLane) maxLane = node;
    if (lanes.length - 1 > maxLane) maxLane = lanes.length - 1;
    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();

    rows[i] = { hash, lane: node, color, track, lines };
  }

  return { rows, laneCount: maxLane + 1 };
}
