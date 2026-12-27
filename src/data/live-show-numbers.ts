/**
 * Until v1.33.0, `?show=2` on a live's page named the second show of its setlist. These are
 * the shows as they stood then, by `key`, so those links keep opening the same one (#596).
 * Never change this, also when a show is added: new links have the key instead. A live or
 * a show added later doesn't belong here.
 */
export const RELEASED_SHOW_NUMBERS: Readonly<Record<string, readonly string[] | undefined>> = {
  'everyday-of-light': ['matinee', 'evening'],
  'once-upon-a-stellar': ['yokohama-september-9', 'fukuoka-november-12'],
  'drawn-to-dawn': ['day1', 'day2'],
  '7th-fes': ['stage1', 'stage2', 'stage3', 'stage4'],
  'operation-heartful-cuties': ['day1', 'day2'],
  '6th-fes': ['stage1', 'stage2', 'creators-stage', 'stage3'],
  'all-for-one': ['day1', 'day2'],
  'world-tour-25': ['sydney', 'hong-kong', 'vancouver', 'seoul', 'kuala-lumpur', 'taipei'],
  'ahoy-youre-all-pirates': ['day1', 'day2'],
  'spectra-of-nova': ['saitama', 'osaka', 'fukuoka'],
  'breaking-dimensions': ['day1', 'day2'],
  'world-tour-24': ['jakarta', 'singapore', 'atlanta', 'kuala-lumpur', 'taipei'],
  'kowairo-entropy': ['yokohama-matinee', 'yokohama-evening'],
  '5th-fes': ['hololive-stage1', 'hololive-stage2', 'honeyworks-stage', 'hololive-stage3'],
  'first-gravity': ['matinee', 'evening'],
  serendipity: ['day1', 'day2'],
  'role-play': ['matinee', 'evening'],
  '2nd-fes': ['stage1', 'stage2'],
  '4th-fes': ['hololive-stage-day1', 'holo27-stage', 'hololive-stage-day2'],
  'sora-5th-anniversary-live': ['matinee', 'evening'],
  '3rd-fes': ['day1', 'day2'],
};
