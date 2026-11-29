import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Backdrop } from './Backdrop';

type Rgb = [number, number, number];
const NAVY: Rgb = [11, 18, 38];

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The W3C `color` blend: the tint's hue and saturation at the backdrop's luma. */
const luma = ([r, g, b]: Rgb) => 0.3 * r + 0.59 * g + 0.11 * b;
const colorBlend = (tint: Rgb, under: Rgb): Rgb => {
  const shift = luma(under) - luma(tint);
  const c = tint.map((v) => v + shift) as Rgb;
  const l = luma(c);
  const max = Math.max(...c);
  const min = Math.min(...c);
  if (min < 0) return c.map((v) => l + ((v - l) * l) / (l - min)) as Rgb;
  if (max > 255) return c.map((v) => l + ((v - l) * (255 - l)) / (max - l)) as Rgb;
  return c;
};
const mix = (over: Rgb, under: Rgb, alpha: number) =>
  over.map((v, i) => v * alpha + under[i] * (1 - alpha)) as Rgb;

describe('Backdrop', () => {
  it('shows only the active artwork', () => {
    render(
      <Backdrop
        art={[
          { videoId: 'a', vertical: true },
          { videoId: 'b', vertical: false },
        ]}
        active={1}
      />,
    );
    const [first, second] = Array.from(screen.getByTestId('backdrop').children);
    expect(first).toHaveClass('opacity-0');
    expect(second).toHaveClass('opacity-[0.42]');
  });

  it('renders nothing without artwork', () => {
    render(<Backdrop art={[]} />);
    expect(screen.queryByTestId('backdrop')).toBeNull();
  });

  it('keeps text readable over a pure white picture', () => {
    const dimmed = [255, 255, 255].map((v) => v * 0.55) as Rgb;
    const tinted = mix(colorBlend([0x1f, 0x55, 0xd6], dimmed), dimmed, 0.75);
    const worst = mix(tinted, NAVY, 0.42);
    expect(contrast([255, 255, 255], worst)).toBeGreaterThan(4.5);
    expect(contrast([195, 205, 226], worst)).toBeGreaterThan(4.5); // muted
    expect(contrast([143, 227, 255], worst)).toBeGreaterThan(4.5); // accent
  });
});
