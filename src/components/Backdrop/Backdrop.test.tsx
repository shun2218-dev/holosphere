import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';
import {
  contrastRatio,
  LIGHTEST_BACKDROP,
  talentNameColor,
  talentTheme,
} from '@/domain/talent/talent-theme';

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
    // `talentNameColor` counts on this colour, and rounding mustn't make it darker.
    const assumed = [1, 3, 5].map((at) =>
      Number.parseInt(LIGHTEST_BACKDROP.slice(at, at + 2), 16),
    ) as Rgb;
    expect(luminance(assumed)).toBeGreaterThanOrEqual(luminance(worst));
    expect(luminance(assumed)).toBeCloseTo(luminance(worst), 3);
  });

  // Colours that exist only in the production database can't be listed here, so
  // a grid over every hue, lightness and saturation stands in for them.
  const STEPS = [0, 51, 102, 153, 204, 255];
  const synthetic = STEPS.flatMap((r) =>
    STEPS.flatMap((g) =>
      STEPS.map((b) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`),
    ),
  );

  it.each([
    ...TALENTS.map((talent) => [talent.id, talent.color] as const),
    ...synthetic.map((color) => ['synthetic', color] as const),
  ])('keeps the name of %s (%s) readable on the page and over any picture', (_, color) => {
    const name = talentNameColor(color);
    if (!name) throw new Error('no colour');
    expect(contrastRatio(name, LIGHTEST_BACKDROP)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(name, '#0b1226')).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ...TALENTS.map((talent) => [talent.id, talent.color] as const),
    ...synthetic.map((color) => ['synthetic', color] as const),
  ])('keeps text readable over a pure white picture in the colours of %s (%s)', (_, color) => {
    const theme = talentTheme(color);
    if (!theme) throw new Error('no theme');
    const rgb = (hex: string) =>
      [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;
    const white: Rgb = [255, 255, 255];
    const muted = rgb(theme.muted);
    const accent = rgb(theme.accent);
    const dimmed = white.map((v) => v * 0.55) as Rgb;
    const page = mix(dimmed, rgb(theme.base), 0.1);
    const card = mix(white, page, 0.05);

    const pairs: [string, Rgb, Rgb][] = [
      ['white on page', white, page],
      ['muted on page', muted, page],
      ['accent on page', accent, page],
      ['white on card', white, card],
      ['muted on card', muted, card],
      ['accent on card', accent, card],
      ['70% white on card', mix(white, card, 0.7), card],
      // A hovered row in `OshiSongTop`: 3% white, then 2%.
      ['accent on a hovered song', accent, mix(white, mix(white, page, 0.03), 0.02)],
      // `bg-inset` chips, and `bg-line` when pointed at.
      ['white on a hovered chip', white, mix(white, page, 0.16)],
      ['muted on an inset in a card', muted, mix(white, card, 0.12)],
      // The chosen chapter in `ReplayStatic`, and a badge in `SongHistoryTimeline`.
      ['muted on the chosen chapter', muted, mix(accent, card, 0.1)],
      ['white on an accent badge', white, mix(accent, page, 0.15)],
      ['text on the accent', rgb(theme.onAccent), accent],
      // Fixed colours: `WordCloud`, the canvas labels in `ResonanceReplayPlayer`,
      // and `Badge`, whose story checks that these are what it really paints.
      ['fuchsia word', rgb('#f0abfc'), card],
      ['sky word', rgb('#38bdf8'), card],
      ['amber word', rgb('#fbbf24'), card],
      ['grey word', rgb('#d4d4d4'), card],
      ['replay value', mix(white, card, 0.62), card],
      ['amber badge', rgb('#fee685'), mix(rgb('#ffd230'), page, 0.15)],
      ['emerald badge', rgb('#a4f4cf'), mix(rgb('#5ee9b5'), page, 0.15)],
      ['rose badge', rgb('#ffccd3'), mix(rgb('#ffa1ad'), page, 0.15)],
      ['ink badge', white, mix(white, page, 0.12)],
      // `DevotionMeter`: the glow at its strongest, and a lit dot behind the text.
      ['muted on the glow', muted, mix([251, 113, 133], mix(white, card, 0.02), 0.4)],
      ['rose on the glow', rgb('#ffe4e6'), mix([251, 113, 133], mix(white, card, 0.02), 0.4)],
      ['muted on a dot', muted, mix(rgb('#22d3ee'), mix(white, card, 0.02), 0.3)],
      ['cyan on a dot', rgb('#cefafe'), mix(rgb('#22d3ee'), mix(white, card, 0.02), 0.3)],
    ];
    for (const [name, text, behind] of pairs) {
      expect(contrast(text, behind), name).toBeGreaterThanOrEqual(4.5);
    }
    // Graphics need 3:1: past years' bars, and the markers in `CelebrationCalendar`
    // (on its card, next to their own ring, and in its tooltips and dialog).
    const graphics: [string, Rgb, Rgb][] = [
      ['past bars', mix(white, page, 0.42), page],
      ['marker on card', accent, card],
      ["a marker's line on card", mix(accent, card, 0.75), card],
      ['marker beside its ring', accent, rgb(theme.base)],
      ['marker in a tooltip or the dialog', accent, rgb('#15151f')],
    ];
    for (const [name, mark, behind] of graphics) {
      expect(contrast(mark, behind), name).toBeGreaterThanOrEqual(3);
    }
  });
});
