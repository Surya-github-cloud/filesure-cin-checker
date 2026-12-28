// Small helpers shared by the checker, the data files and the page.

/** Escape text for safe use inside HTML. */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Damerau-Levenshtein distance (optimal string alignment): counts a swap of two
 * neighbouring characters as one change, so "HM" is one step from "MH".
 */
export function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (a === b) return 0;
  if (m === 0) return n;
  if (n === 0) return m;
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) d[i][0] = i;
  for (let j = 0; j <= n; j += 1) d[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[m][n];
}

/**
 * Return the closest candidates within a small distance, best first.
 *
 * Ties go to a swapped pair (HM -> MH) before a one-letter typo (HM -> HP),
 * and then to the candidate that keeps more letters in their original place.
 * @param {string} value
 * @param {string[]} candidates
 * @param {number} maxDistance
 */
export function nearest(value, candidates, maxDistance = 1) {
  let bestScore = Infinity;
  let found = [];
  for (const c of candidates) {
    const dist = editDistance(value, c);
    if (dist > maxDistance) continue;
    const bonus = isSwap(value, c) ? 0 : 10;
    const score = dist * 100 + bonus - samePlace(value, c);
    if (score < bestScore) {
      bestScore = score;
      found = [c];
    } else if (score === bestScore) {
      found.push(c);
    }
  }
  return found;
}

function samePlace(a, b) {
  const len = Math.min(a.length, b.length);
  let same = 0;
  for (let i = 0; i < len; i += 1) if (a[i] === b[i]) same += 1;
  return same;
}

/** True when b is the same letters as a with two neighbouring letters swapped. */
function isSwap(a, b) {
  if (a.length !== b.length || a === b) return false;
  return a.split('').sort().join('') === b.split('').sort().join('');
}

/** English list join: ["A"] -> "A", ["A","B"] -> "A and B". */
export function joinWords(words) {
  if (words.length <= 1) return words.join('');
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Format a line-number list compactly: [1,2,3,7] -> "1-3, 7". */
export function formatRanges(numbers) {
  if (!numbers.length) return '';
  const sorted = [...numbers].sort((a, b) => a - b);
  const out = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    out.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = cur;
    prev = cur;
  }
  return out.join(', ');
}

/** Current year in India (IST), used for the latest allowed incorporation year. */
export function currentYearIST(now = new Date()) {
  const ist = new Date(now.getTime() + (5 * 60 + 30) * 60 * 1000);
  return ist.getUTCFullYear();
}

/** Last day of the current year, for "1900-2026" style labels. */
export const EARLIEST_CIN_YEAR = 1850;
