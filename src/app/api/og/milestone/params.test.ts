import { describe, expect, it } from 'vitest';

import { MILESTONE_OG_SIZE, parseMilestoneOgParams } from './params';

const parse = (query: string) => parseMilestoneOgParams(new URLSearchParams(query));

describe('parseMilestoneOgParams', () => {
  it('reads name, label, value and maps a known kind to its accent + tag', () => {
    const p = parse(
      'name=Pekora&label=Most-viewed stream&value=1.2M views&kind=most_viewed_stream',
    );
    expect(p.name).toBe('Pekora');
    expect(p.label).toBe('Most-viewed stream');
    expect(p.value).toBe('1.2M views');
    expect(p.kind).toBe('most_viewed_stream');
    expect(p.accent).toBe('#fbbf24');
    expect(p.tag).toBe('TOP STREAM');
  });

  it('accepts `title` as an alias for `label`', () => {
    expect(parse('title=Test').label).toBe('Test');
  });

  it('falls back to a neutral style + label so the card is never blank', () => {
    const p = parse('');
    expect(p.label).toBe('Milestone');
    expect(p.name).toBe('');
    expect(p.value).toBeNull();
    expect(p.kind).toBe('default');
    expect(p.accent).toBe('#8fe3ff');
  });

  it('treats an unknown kind as the default style, never trusting the input', () => {
    const p = parse('kind=ranked_first_overall');
    expect(p.kind).toBe('default');
    expect(p.accent).toBe('#8fe3ff');
    expect(p.tag).toBe('MILESTONE');
  });

  it.each([
    '__proto__',
    'constructor',
    'toString',
  ])('treats a name every object has (%s) as an unknown kind', (kind) => {
    expect(parse(`kind=${kind}`)).toEqual(parse('kind=ranked_first_overall'));
  });

  it('clamps an over-long label and appends an ellipsis', () => {
    const long = 'x'.repeat(200);
    const p = parse(`label=${long}`);
    expect(p.label.length).toBe(90);
    expect(p.label.endsWith('…')).toBe(true);
  });

  it('preserves Japanese text (talent names / labels)', () => {
    const p = parse(
      `name=${encodeURIComponent('兎田ぺこら')}&label=${encodeURIComponent('100回目のマイクラ配信')}`,
    );
    expect(p.name).toBe('兎田ぺこら');
    expect(p.label).toBe('100回目のマイクラ配信');
  });

  it('knows Japanese; an unknown language, or none, is English', () => {
    expect(parse('lang=ja').lang).toBe('ja');
    expect(parse('lang=fr').lang).toBe('en');
    expect(parse('').lang).toBe('en');
  });

  it('exposes the standard 1200×630 OG size', () => {
    expect(MILESTONE_OG_SIZE).toEqual({ width: 1200, height: 630 });
  });
});
