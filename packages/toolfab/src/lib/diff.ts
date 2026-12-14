import { _required } from './validation.js';
/**
 * Minimal unified-style line diff (old to new), no external dependency.
 * Standard LCS-based diff; scripts are expected to be small (single-purpose
 * tools per the authoring checklist), so the O(n*m) table is fine. Used for
 * the promotion review surface (docs/toolfab/staged-live-split.md
 * §Promotion, step 2): preview a revision as a diff against live. Apply rereads
 * staging separately and is not bound to the preview.

 * @internal
 */
export function _unifiedLineDiff(oldText: string, newText: string): string {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    const row = _required(lcs[i]);
    const next = _required(lcs[i + 1]);
    for (let j = m - 1; j >= 0; j--) {
      row[j] = a[i] === b[j] ? _required(next[j + 1]) + 1 : Math.max(_required(next[j]), _required(row[j + 1]));
    }
  }
  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      lines.push(`  ${_required(a[i])}`);
      i++;
      j++;
    } else if (_required(_required(lcs[i + 1])[j]) >= _required(_required(lcs[i])[j + 1])) {
      lines.push(`- ${_required(a[i])}`);
      i++;
    } else {
      lines.push(`+ ${_required(b[j])}`);
      j++;
    }
  }
  while (i < n) {
    lines.push(`- ${_required(a[i])}`);
    i++;
  }
  while (j < m) {
    lines.push(`+ ${_required(b[j])}`);
    j++;
  }
  return lines.join("\n");
}
