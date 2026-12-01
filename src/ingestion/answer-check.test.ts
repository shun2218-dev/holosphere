import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ extract: vi.fn() }));

vi.mock('./extract', () => ({ extractStreamMetadata: h.extract }));

import { ANSWER_CHECK_VIDEO, checkAnswers } from './answer-check';
import { HttpError } from './retry';

const roster = new Map([['pekora', 'Usada Pekora']]);
const options = { apiKey: 'test-key', model: 'some-model' };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('checkAnswers', () => {
  it('sends the fixed video once, with the real host, roster and options', async () => {
    h.extract.mockResolvedValue({ participantIds: ['pekora'], tags: ['chatting'] });

    await expect(checkAnswers('pekora', roster, options)).resolves.toBeUndefined();

    // Written out, so that changing the video by accident fails this test.
    expect(h.extract.mock.calls).toEqual([
      [
        {
          title: '【雑談】お茶を飲みながらのんびりおしゃべり',
          description: '最近あったことをのんびり話す配信です。コメントもお待ちしています。',
          durationMin: 60,
        },
        'pekora',
        roster,
        options,
      ],
    ]);
    expect(h.extract.mock.calls[0]?.[0]).toBe(ANSWER_CHECK_VIDEO);
  });

  it('accepts any usable answer, whatever its labels are', async () => {
    h.extract.mockResolvedValue({ participantIds: ['someone-else'], tags: ['game'] });
    await expect(checkAnswers('pekora', roster, options)).resolves.toBeUndefined();
  });

  it('passes every error on', async () => {
    const error = new HttpError(503, 'Gemini HTTP 503');
    h.extract.mockRejectedValue(error);
    await expect(checkAnswers('pekora', roster, options)).rejects.toBe(error);
  });
});
