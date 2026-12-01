/**
 * Checks that Gemini still gives usable answers, before the poll endpoint retries a
 * video that failed, and after a content failure (#355). Without it, a change to
 * the answer format could push every new video to the quarantine limit.
 *
 * Like `./extract`, this is free of `server-only` and `@/db/client`.
 */
import { type ExtractInput, type ExtractOptions, extractStreamMetadata } from './extract';

/**
 * An invented, ordinary solo stream. Keep it fixed, so that a failed check points to
 * Gemini, its settings or our code, not to a different video. Never use a real video:
 * it could be one that Gemini blocks.
 */
export const ANSWER_CHECK_VIDEO: Readonly<ExtractInput> = {
  title: '【雑談】お茶を飲みながらのんびりおしゃべり',
  description: '最近あったことをのんびり話す配信です。コメントもお待ちしています。',
  durationMin: 60,
};

/**
 * Send the check video through the same code as real videos, and throw if that
 * fails for any reason. The host and roster are real, so the prompt changes with
 * them. This only checks that the answer is usable, not that its labels are right.
 *
 * It normally sends 1 prompt, and at most 4 prompts or 36 HTTP requests.
 */
export async function checkAnswers(
  hostId: string,
  roster: Map<string, string>,
  options: ExtractOptions,
): Promise<void> {
  await extractStreamMetadata(ANSWER_CHECK_VIDEO, hostId, roster, options);
}
