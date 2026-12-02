// One count line for the whole site. Founding islands are published islands that are
// not desk berths. Everything about berths (built by contributors, open, total) comes
// from the desk's public board, read when the page loads. Without the board the line
// states only what the published files show and never a local total of openings.

export function boardSummary(reply) {
  if (!Array.isArray(reply?.items)) return null;
  const ids = new Set(), merged = new Set();
  let open = 0;
  for (const row of reply.items) {
    if (typeof row?.item_id !== 'string') continue;
    ids.add(row.item_id);
    if (row.state === 'merged') merged.add(row.item_id);
    if (row.state === 'open') open++;
  }
  return {ids, merged, open, tickets: ids.size};
}

const isBerth = (id, berthIds, board) => berthIds.has(id) || Boolean(board?.ids.has(id));

// A founding island always shows as built. A berth island shows as built only once the board says merged.
export function builtIslands(islands, berthIds, board) {
  if (!board) return islands;
  return islands.filter(i => !isBerth(i.id, berthIds, board) || board.merged.has(i.id));
}

export function countParts(islands, berthIds, board) {
  const founding = islands.filter(i => !isBerth(i.id, berthIds, board)).length;
  const contributed = board ? board.merged.size : islands.length - founding;
  return {founding, contributed, built: founding + contributed,
    open: board ? board.open : null, tickets: board ? board.tickets : null};
}

export function countLine(islands, berthIds, board) {
  const {founding, contributed, built, open, tickets} = countParts(islands, berthIds, board);
  const head = `${built} ${built === 1 ? 'island' : 'islands'} built: ${founding} founding, ${contributed} by contributors`;
  return board ? `${head} · ${open} open of ${tickets} berths` : head;
}
