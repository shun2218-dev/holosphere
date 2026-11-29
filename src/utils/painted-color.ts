/**
 * The colour a browser really paints for any CSS colour, as sRGB bytes. For stories:
 * computed values keep their own colour space (`oklch(…)`, `oklab(… / 0.15)`).
 */
export function paintedColor(css: string, under = '#000000'): number[] {
  const context = Object.assign(document.createElement('canvas'), {
    width: 1,
    height: 1,
  }).getContext('2d');
  if (!context) throw new Error('no canvas');
  for (const color of [under, css]) {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
  }
  return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
}
