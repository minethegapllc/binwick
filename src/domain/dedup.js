// Part-number normalization. Every comparison of part numbers goes through
// dedupKey, so "PN-100", " pn-100 " and "Pn-100" are always the same part.
// The number is displayed as the user typed it (minus stray spaces).

export function normalizePartNumber(raw) {
  return String(raw ?? "").trim().replace(/\s+/g, " ");
}

export function dedupKey(raw) {
  return normalizePartNumber(raw).toLowerCase();
}

export function samePartNumber(a, b) {
  return dedupKey(a) === dedupKey(b);
}
