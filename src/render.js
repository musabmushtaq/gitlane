// Pure rendering helpers: SVG lane paths, row markup, ref pills, dates and filtering. No DOM access.

export const ROW_HEIGHT = 28;
export const LANE_WIDTH = 14;
export const MAX_LANES_SHOWN = 24;

const REF_ORDER = { head: 0, current: 1, branch: 2, remote: 3, tag: 4 };

// Escapes text for safe use inside HTML element content and attribute values.
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Formats a number for SVG output with at most two decimals and no trailing zeros.
function num(n) {
  return String(Math.round(n * 100) / 100);
}

// Returns the x coordinate of the centre of a lane.
export function laneX(lane, laneWidth = LANE_WIDTH) {
  return lane * laneWidth + laneWidth / 2;
}

// Returns the SVG path for one layout line: straight when it stays in its lane, a smooth curve when it moves.
export function lanePath(line, laneWidth = LANE_WIDTH, rowHeight = ROW_HEIGHT) {
  const x0 = laneX(line.from, laneWidth);
  const x1 = laneX(line.to, laneWidth);
  const y0 = line.half === "top" ? 0 : rowHeight / 2;
  const y1 = line.half === "top" ? rowHeight / 2 : rowHeight;
  if (line.from === line.to) return `M${num(x0)} ${num(y0)} L${num(x1)} ${num(y1)}`;
  const ym = (y0 + y1) / 2;
  return `M${num(x0)} ${num(y0)} C${num(x0)} ${num(ym)} ${num(x1)} ${num(ym)} ${num(x1)} ${num(y1)}`;
}

// Returns the width in pixels of the lane column for a given number of lanes.
export function lanesWidth(laneCount, laneWidth = LANE_WIDTH) {
  return Math.max(1, Math.min(laneCount, MAX_LANES_SHOWN)) * laneWidth + 4;
}

// Returns the width of the lane column: every lane when it fits, otherwise at most 40% of the
// available width (never fewer than six lanes), so wide histories leave room for the messages.
export function laneColumnWidth(laneCount, available, laneWidth = LANE_WIDTH) {
  const full = lanesWidth(laneCount, laneWidth);
  const cap = Math.max(lanesWidth(6, laneWidth), Math.floor(Math.max(0, Number(available) || 0) * 0.4));
  return Math.min(full, cap);
}

// Returns the SVG markup for one row: its lines and its commit node. Only numbers and class names go in.
export function rowSvg(row, laneCount, options = {}) {
  const laneWidth = options.laneWidth ?? LANE_WIDTH;
  const rowHeight = options.rowHeight ?? ROW_HEIGHT;
  const radius = options.radius ?? 4;
  const width = lanesWidth(laneCount, laneWidth);
  const color = (c) => Number(c) & 7;
  const track = (t) => Math.max(0, Math.trunc(Number(t) || 0));
  const paths = (row.lines ?? [])
    .map((line) => `<path class="ln c${color(line.color)}" data-t="${track(line.track)}" d="${lanePath(line, laneWidth, rowHeight)}"/>`)
    .join("");
  const cx = num(laneX(row.lane, laneWidth));
  const cy = num(rowHeight / 2);
  const kind = options.merge ? "node merge" : "node";
  const t = track(row.track);
  let node = `<circle class="${kind} c${color(row.color)}" data-t="${t}" cx="${cx}" cy="${cy}" r="${radius}"/>`;
  if (options.head) node = `<circle class="halo c${color(row.color)}" data-t="${t}" cx="${cx}" cy="${cy}" r="${radius + 3}"/>` + node;
  return `<svg class="lanes" width="${width}" height="${rowHeight}" viewBox="0 0 ${width} ${rowHeight}" aria-hidden="true" focusable="false">${paths}${node}</svg>`;
}

// Returns the sort key of a ref: HEAD, the current branch, branches, remotes, then tags.
function refRank(ref) {
  if (ref.type === "branch" && ref.current) return REF_ORDER.current;
  return REF_ORDER[ref.type] ?? 5;
}

// Sorts refs for display without changing the input; ties keep their original order.
export function sortRefs(refs) {
  return (refs ?? [])
    .map((ref, i) => ({ ref, i }))
    .sort((a, b) => refRank(a.ref) - refRank(b.ref) || a.i - b.i)
    .map((x) => x.ref);
}

// Returns escaped HTML for the ref pills of a commit. HEAD folds into the current branch when it has one.
export function refPills(refs) {
  const sorted = sortRefs(refs);
  const hasCurrent = sorted.some((r) => r.type === "branch" && r.current);
  return sorted
    .filter((r) => !(r.type === "head" && hasCurrent))
    .map((r) => {
      const current = r.type === "branch" && r.current;
      const cls = current ? "pill pill-branch pill-current" : `pill pill-${escapeHtml(r.type)}`;
      const title = current ? `HEAD -> ${r.name}` : `${r.type}: ${r.name}`;
      return `<span class="${cls}" title="${escapeHtml(title)}">${escapeHtml(r.name)}</span>`;
    })
    .join("");
}

// Returns a short human description of how long ago a unix time was, relative to `now` (unix seconds).
export function relativeTime(ts, now) {
  const d = Math.floor(now - ts);
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (d < 60) return "just now";
  if (d < 3600) return plural(Math.floor(d / 60), "minute");
  if (d < 86400) return plural(Math.floor(d / 3600), "hour");
  if (d < 2 * 86400) return "yesterday";
  if (d < 7 * 86400) return plural(Math.floor(d / 86400), "day");
  if (d < 30 * 86400) return plural(Math.floor(d / (7 * 86400)), "week");
  if (d < 365 * 86400) return plural(Math.max(1, Math.floor(d / (30 * 86400))), "month");
  return plural(Math.floor(d / (365 * 86400)), "year");
}

// Returns the local date and time for a unix time, for tooltips and the details panel.
export function absoluteTime(ts) {
  return new Date(ts * 1000).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

// Returns a short local date for a unix time, for the date column.
export function shortDate(ts) {
  return new Date(ts * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// Returns the first seven characters of a hash.
export function shortHash(hash) {
  return String(hash ?? "").slice(0, 7);
}

// Tells whether a commit matches a filter by subject, author, hash prefix or ref name (case-insensitive).
export function matchesFilter(commit, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return true;
  if (commit.hash.toLowerCase().startsWith(q)) return true;
  if (commit.subject.toLowerCase().includes(q)) return true;
  if (commit.author.toLowerCase().includes(q)) return true;
  return commit.refs.some((r) => r.name.toLowerCase().includes(q));
}

// Returns the range of row positions to render for a scroll position, with a buffer on both sides.
export function visibleRange(scrollTop, viewportHeight, rowHeight, total, buffer = 10) {
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const count = Math.ceil(viewportHeight / rowHeight) + 1;
  const start = Math.max(0, first - buffer);
  const end = Math.min(total, first + count + buffer);
  return { start, end: Math.max(start, end) };
}

// Returns the CSS that brings one track forward while the graph has the "tracing" class.
export function trackCss(track) {
  const t = Math.max(0, Math.trunc(Number(track) || 0));
  return `.graph.tracing .lanes [data-t="${t}"]{opacity:1}.graph.tracing .lanes .ln[data-t="${t}"]{stroke-width:2.5}`;
}

// Returns the first letter of a git file status such as "M", "A", "D" or "R100".
export function statusLetter(status) {
  const s = String(status ?? "").trim().toUpperCase();
  return s ? s[0] : "?";
}
