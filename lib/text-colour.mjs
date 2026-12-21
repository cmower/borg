// Shared by clipboard import and document validation. Keep colours portable
// without depending on CSS variables or styles from the source website.
export function validTextColour(value) {
  return typeof value === 'string' && /^(#[\da-f]{3,8}|[a-z]{1,30}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\))$/i.test(value);
}
