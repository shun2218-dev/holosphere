import { describe, expect, it } from 'vitest';

import {
  isExtractionContentFailure,
  isQuarantined,
  isQuotaExhausted,
  QUARANTINE_AFTER_ATTEMPTS,
  UnusableAnswerError,
} from './quarantine';
import { HttpError } from './retry';

describe('isQuarantined', () => {
  it('allows 5 recorded failures', () => {
    expect(QUARANTINE_AFTER_ATTEMPTS).toBe(5);
  });

  it('does not quarantine below the threshold', () => {
    expect(isQuarantined(0)).toBe(false);
    expect(isQuarantined(QUARANTINE_AFTER_ATTEMPTS - 1)).toBe(false);
  });

  it('quarantines at and beyond the threshold', () => {
    expect(isQuarantined(QUARANTINE_AFTER_ATTEMPTS)).toBe(true);
    expect(isQuarantined(QUARANTINE_AFTER_ATTEMPTS + 3)).toBe(true);
  });
});

describe('isExtractionContentFailure', () => {
  it('counts a 422 (blocked / empty content) as a content failure', () => {
    expect(
      isExtractionContentFailure(
        new HttpError(422, 'Gemini blocked the prompt (finishReason: PROHIBITED_CONTENT)'),
      ),
    ).toBe(true);
  });

  // They may come from a wrong API key or model name, which affects every video.
  it.each([400, 401, 403, 404])('does not count an HTTP %i', (status) => {
    expect(isExtractionContentFailure(new HttpError(status, `HTTP ${status}`))).toBe(false);
  });

  it('counts an unusable answer (#355)', () => {
    expect(isExtractionContentFailure(new UnusableAnswerError('not valid JSON'))).toBe(true);
  });

  it('does not count other errors, which may be our own bugs', () => {
    expect(isExtractionContentFailure(new Error('not valid JSON'))).toBe(false);
    expect(isExtractionContentFailure(new SyntaxError('not valid JSON'))).toBe(false);
  });

  it('does not count transport or quota errors — they are environmental', () => {
    expect(isExtractionContentFailure(new HttpError(402, 'credits gone'))).toBe(false);
    expect(isExtractionContentFailure(new HttpError(429, 'hard cap'))).toBe(false);
    expect(isExtractionContentFailure(new HttpError(429, 'throttle', 30_000))).toBe(false);
    expect(isExtractionContentFailure(new HttpError(500, 'server fault'))).toBe(false);
    expect(isExtractionContentFailure(new TypeError('fetch failed'))).toBe(false);
  });
});

describe('isQuotaExhausted', () => {
  it('flags a 429 with no server-advised delay (daily quota / billing)', () => {
    expect(isQuotaExhausted(new HttpError(429, 'hard cap'))).toBe(true);
  });

  it('flags a 402: the prepaid credits are gone (#645)', () => {
    expect(isQuotaExhausted(new HttpError(402, 'payment required'))).toBe(true);
  });

  it('does not flag a transient per-minute throttle or other errors', () => {
    expect(isQuotaExhausted(new HttpError(429, 'throttle', 30_000))).toBe(false);
    expect(isQuotaExhausted(new HttpError(422, 'blocked'))).toBe(false);
    expect(isQuotaExhausted(new TypeError('fetch failed'))).toBe(false);
  });
});
