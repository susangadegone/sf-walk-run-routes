/** Color for a slope, by how steep it is in either direction. */
export function gradeColor(g: number): string {
  const a = Math.abs(g)
  if (a < 0.03) return '#3f8f63'
  if (a < 0.08) return '#d9a233'
  if (a < 0.14) return '#e0702f'
  return '#c2362b'
}
export const GRADE_LEGEND = [
  { label: 'Flat', color: '#3f8f63' },
  { label: 'Gentle', color: '#d9a233' },
  { label: 'Steep', color: '#e0702f' },
  { label: 'Very steep', color: '#c2362b' },
]
