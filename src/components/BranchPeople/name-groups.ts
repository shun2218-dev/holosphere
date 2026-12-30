/** Small kana and 「ー」 belong to the letter before them, and so does 「・」. */
const FOLLOWS = /^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮー・]$/;

const lettersIn = (text: string) => [...text.replaceAll('・', '')].length;

/**
 * One word of a name in groups of two to four letters. A line may only end between two
 * groups, so it never has a single letter, whatever the font (#651).
 */
export function nameGroups(word: string): string[] {
  const letters: string[] = [];
  for (const letter of word) {
    if (letters.length > 0 && FOLLOWS.test(letter)) letters[letters.length - 1] += letter;
    else letters.push(letter);
  }
  // From the end, so the last line reads well: 「イオ」「フィフ」「ティーン」.
  const groups: string[] = [];
  for (const letter of letters.reverse()) {
    if (groups.length > 0 && lettersIn(groups[0]) < 2) groups[0] = letter + groups[0];
    else groups.unshift(letter);
  }
  if (groups.length > 1 && lettersIn(groups[0]) < 2) {
    const joined = groups[0] + groups[1];
    // 「ネリッサ・」 is too wide for a phone: two and two.
    const parts = lettersIn(joined) < 4 ? [joined] : [joined.slice(0, 2), joined.slice(2)];
    groups.splice(0, 2, ...parts);
  }
  return groups;
}
