// Store a small, predictable colour value, including an explicit clear value
// which also overrides the default shading of legacy header cells.
export function cellColour(value) {
  if (typeof value !== 'string') return null;
  const colour = value.trim().toLowerCase();
  if (colour === 'transparent' || /^#[0-9a-f]{6}$/.test(colour)) return colour;
  if (/^#[0-9a-f]{3}$/.test(colour)) return '#' + [...colour.slice(1)].map(c => c + c).join('');
  const rgb = colour.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  if (rgb && rgb.slice(1).every(v => Number(v) <= 255)) return '#' + rgb.slice(1).map(v => Number(v).toString(16).padStart(2,'0')).join('');
  return null;
}
