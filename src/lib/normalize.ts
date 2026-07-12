// Name hygiene for messy Google Form data: trailing spaces, ALL CAPS,
// "Dr." prefixes, double spaces — all map to one dedupe key.

export function normKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(dr|prof|mr|mrs|ms|smt|shri)\.?\s*/g, '')
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanName(name: string): string {
  const t = name.replace(/\s+/g, ' ').trim();
  // Preserve honorifics but fix ALL-CAPS shouting
  if (t === t.toUpperCase() && t.length > 3) {
    return t
      .toLowerCase()
      .split(' ')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
      .join(' ')
      .replace(/\bDr\b\.?/i, 'Dr.');
  }
  return t;
}

// "Dr. Sunanda Mitra Roy" → "SMR". Dept disambiguation is appended by the
// caller only when two teachers collide, e.g. "SM (Eco)".
export function autoInitials(name: string): string {
  const words = name
    .replace(/\b(dr|prof|mr|mrs|ms|smt|shri)\.?\s*/gi, '')
    .split(/\s+/)
    .filter(Boolean);
  return words.map((w) => w[0].toUpperCase()).join('');
}

let counter = 0;
export function uid(prefix = 'id'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}
