import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import {
  checkPendingAvatar,
  inDimmedPage,
  shownOpacity,
} from '@/components/LinkPendingRing/pending-avatar-checks';
import { TALENTS } from '@/data/hololive';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { sharedChannelNote } from '@/i18n/talent-name';

import { CollabEgo } from './CollabEgo';
import { egoFixture, SUISEI_PARTNERS } from './ego-fixture';

const meta = {
  title: 'Collab/CollabEgo',
  component: CollabEgo,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-[1280px] px-5 py-8 md:px-10">
        <Story />
      </div>
    ),
  ],
  args: {
    ...egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS),
    labels: ja.collabView.ego,
    locale: 'ja',
  },
} satisfies Meta<typeof CollabEgo>;

export default meta;
type Story = StoryObj<typeof meta>;

const overlaps = (a: DOMRect, b: DOMRect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** No partner's name covers the one in the middle or the rings' counts. */
const labelsClear = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const middle = canvas.getByTestId('collab-ego-centre').getBoundingClientRect();
  for (const label of canvasElement.querySelectorAll('[data-label-side]')) {
    const box = label.getBoundingClientRect();
    await expect(overlaps(box, middle)).toBe(false);
    // Nor the rings' counts.
    for (const ring of canvas.getAllByTestId('collab-ego-ring')) {
      await expect(overlaps(box, ring.getBoundingClientRect())).toBe(false);
    }
  }
};

/**
 * On the narrowest phone, no partner's name box touches any アバター — its own,
 * a neighbour's or the one in the middle — nor another name (#422).
 */
const namesClearOfAvatars = async (canvasElement: HTMLElement) => {
  await expect(window.innerWidth).toBe(320);
  const canvas = within(canvasElement);
  const avatars = [
    canvas.getByTestId('collab-ego-centre'),
    ...canvasElement.querySelectorAll('[data-testid^="collab-ego-partner-"]'),
  ].map((avatar) => avatar.getBoundingClientRect());
  const names = [...canvasElement.querySelectorAll('[data-label-side]')].map((label) =>
    label.getBoundingClientRect(),
  );
  await expect(names.length).toBe(avatars.length - 1);
  for (const [index, name] of names.entries()) {
    await expect(name.width).toBeGreaterThan(0);
    for (const avatar of avatars) await expect(overlaps(name, avatar)).toBe(false);
    for (const other of names.slice(index + 1)) await expect(overlaps(name, other)).toBe(false);
  }
};

/** No part of the page is wider than the screen. */
const fitsTheScreen = async () => {
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/** Suisei in the middle, her eight around her: the map, the numbers and the list. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-name')).toHaveTextContent('星街すいせい');
    // Nobody is missing from her map, so nothing explains it (#541).
    await expect(canvas.queryByTestId('collab-ego-partners-note')).toBeNull();
    // On a PC, how to read the map.
    await expect(
      canvas.getByText(/^一緒に出た企画が多いタレントほど、近くに並びます。アバターを選ぶと、/),
    ).toBeInTheDocument();
    // The partner with the most shared streams is the nearest to the middle.
    const middle = canvas.getByTestId('collab-ego-centre').getBoundingClientRect();
    const distance = (id: string) => {
      const box = canvas.getByTestId(`collab-ego-partner-${id}`).getBoundingClientRect();
      return Math.hypot(
        box.x + box.width / 2 - (middle.x + middle.width / 2),
        box.y + box.height / 2 - (middle.y + middle.height / 2),
      );
    };
    await expect(distance('miko')).toBeLessThan(distance('nekomata-okayu'));
    await labelsClear(canvasElement);
    // A partner on the map puts them in the middle; a row's name goes to their page;
    // every count goes to the two's page (HPL-pc).
    await expect(canvas.getByTestId('collab-ego-partner-miko')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab&talent=miko&from=hoshimachi-suisei',
    );
    await expect(canvas.getByTestId('collab-ego-row-miko')).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
    for (const id of ['collab-ego-pair-miko', 'collab-ego-row-pair-miko']) {
      const count = canvas.getByTestId(id);
      await expect(count).toBeVisible();
      await expect(count).toHaveAttribute('href', '/ja/talents/hoshimachi-suisei/with/miko');
    }
    await expect(canvas.getByTestId('collab-ego-pair-miko')).toHaveTextContent('641回');
    // Each count is 44px to tap in its own box, clear of the name's and the avatar's
    // links, so a press never opens the other page (#448).
    const overlap = (a: DOMRect, b: DOMRect) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    for (const pair of canvasElement.querySelectorAll('[data-testid^="collab-ego-pair-"]')) {
      const box = pair.getBoundingClientRect();
      await expect(box.height).toBeGreaterThanOrEqual(44);
      const name = pair.previousElementSibling?.getBoundingClientRect();
      const avatar = pair.parentElement?.previousElementSibling?.getBoundingClientRect();
      await expect(name && overlap(box, name)).toBe(false);
      await expect(avatar && overlap(box, avatar)).toBe(false);
    }
    // Nor do two counts' boxes meet, now that the caret makes them wider (#526).
    const counts = [...canvasElement.querySelectorAll('[data-testid^="collab-ego-pair-"]')].map(
      (pair) => pair.getBoundingClientRect(),
    );
    for (const [i, box] of counts.entries()) {
      for (const other of counts.slice(i + 1)) await expect(overlap(box, other)).toBe(false);
    }
    // 「選び直す」 goes back to nobody chosen (#491).
    const reselect = canvas.getByTestId('collab-ego-reselect');
    await expect(reselect).toHaveTextContent('選び直す');
    await expect(reselect).toHaveAttribute('href', '/ja/talents?view=collab');
    await fitsTheScreen();
  },
};

const suisei = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei');
const FROM_SUISEI = {
  ...egoFixture(TALENTS, 'miko', [
    ['fubuki', 376],
    ['hoshimachi-suisei', 361],
    ['oozora-subaru', 240],
    ['mio', 220],
    ['towa', 200],
    ['noel', 180],
    ['watame', 150],
    ['omaru-polka', 120],
  ]),
  from: {
    person: {
      id: 'hoshimachi-suisei',
      name: '星街すいせい',
      color: suisei?.color ?? '#50E5F9',
      picture: egoFixture(TALENTS, 'hoshimachi-suisei', []).centre.picture,
    },
    sessions: 361,
  },
};

/**
 * After さくらみこ was chosen on 星街すいせい's map (HPL「みこを真ん中にしたあと」): the
 * row above the map, to the two's page and back to すいせい.
 */
export const AfterChoosingAPartner: Story = {
  args: FROM_SUISEI,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-from')).toHaveTextContent(
      '星街すいせいとさくらみこ361回2人が出た企画を見る\u2060',
    );
    await expect(canvas.getByTestId('collab-ego-from-pair')).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei/with/miko',
    );
    await expect(canvas.getByTestId('collab-ego-from-back')).toHaveAttribute(
      'href',
      '/ja/talents?view=collab&talent=hoshimachi-suisei',
    );
    await fitsTheScreen();
  },
};

/** The same on a phone (HPL-sp ②): the row above the name, links 44px to tap. */
export const AfterChoosingAPartnerPhone: Story = {
  args: FROM_SUISEI,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const id of ['collab-ego-from-pair', 'collab-ego-from-back']) {
      await expect(canvas.getByTestId(id).getBoundingClientRect().height).toBeGreaterThanOrEqual(
        44,
      );
    }
    // Before the name in the middle.
    await expect(
      canvas.getByTestId('collab-ego-from').getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(canvas.getByTestId('collab-ego-name').getBoundingClientRect().top);
    await fitsTheScreen();
  },
};

/** On a phone: name first, then the map, then five rows and 「8人をすべて見る」. */
export const Phone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = within(canvas.getByTestId('collab-ego-partners'));
    await expect(rows.getByTestId('collab-ego-row-noel')).toBeVisible();
    await expect(rows.getByTestId('collab-ego-row-watame')).not.toBeVisible();
    await labelsClear(canvasElement);
    await namesClearOfAvatars(canvasElement);
    await userEvent.click(canvas.getByText('8人をすべて見る'));
    const more = within(canvas.getByTestId('collab-ego-more'));
    await expect(more.getByTestId('collab-ego-more-row-watame')).toBeVisible();
    // The control stays, now saying 「閉じる」, and closes the list again.
    const toggle = canvas.getByTestId('collab-ego-more-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveTextContent('閉じる');
    await userEvent.click(toggle);
    await expect(more.getByTestId('collab-ego-more-row-watame')).not.toBeVisible();
    await fitsTheScreen();
  },
};

/** The widest phone the site is checked at. */
export const PhoneWide: Story = {
  globals: { viewport: { value: 'mobile2' } },
  play: fitsTheScreen,
};

/** Nobody found who streamed with them: the map has only them, and the page says so. */
export const NoPartners: Story = {
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [], 'ja', {
    guestAppearances: 0,
    hostedStreams: 12,
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-none')).toHaveTextContent('星街すいせい');
    await expect(canvas.queryByTestId('collab-ego-partners')).not.toBeInTheDocument();
    await expect(canvas.getByTestId('collab-ego-talent-page')).toBeInTheDocument();
  },
};

/** One partner, one ring. */
export const OnePartner: Story = {
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [['miko', 1]]),
};

/** The longest names on the map and in the heading. */
export const LongNames: Story = {
  args: egoFixture(TALENTS, 'laplus', [
    ['takane-lui', 512],
    ['hakui-koyori', 498],
    ['sakamata-chloe', 470],
    ['kazama-iroha', 430],
    ['aki-rosenthal', 120],
    ['hakos-baelz', 40],
    ['ceres-fauna', 33],
    ['ouro-kronii', 25],
  ]),
  play: fitsTheScreen,
};

/** The same on the narrowest phone. */
export const LongNamesPhone: Story = {
  ...LongNames,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await namesClearOfAvatars(canvasElement);
    await fitsTheScreen();
  },
};

/** Ten at most: rings at 10 and 5, never four or five crowded rings. */
export const MaxTen: Story = {
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [
    ['miko', 10],
    ['fubuki', 8],
    ['towa', 7],
    ['noel', 5],
    ['oozora-subaru', 4],
    ['omaru-polka', 3],
    ['watame', 2],
    ['nekomata-okayu', 1],
  ]),
  play: async ({ canvasElement }) => {
    // The rings' counts, written straight up.
    const rings = [...canvasElement.querySelectorAll('[data-testid="collab-ego-ring"]')].map(
      (ring) => ring.textContent,
    );
    await expect(rings).toEqual(['10回', '5回']);
  },
};

/** A hundred at most: rings at 100 and 50. */
export const MaxHundred: Story = {
  play: async ({ canvasElement }) => {
    const rings = [...canvasElement.querySelectorAll('[data-testid="collab-ego-ring"]')].map(
      (ring) => ring.textContent,
    );
    await expect(rings).toEqual(['100回', '50回']);
  },
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [
    ['miko', 100],
    ['fubuki', 82],
    ['towa', 64],
    ['noel', 51],
    ['oozora-subaru', 40],
    ['omaru-polka', 22],
    ['watame', 13],
    ['nekomata-okayu', 6],
  ]),
};

/**
 * Eight near-equal counts on the narrowest phone: all eight sit on one ring, so the
 * names in the upper half go above their avatars, clear of the one in the middle,
 * and a name that would reach over the next アバター slides sideways (#422).
 */
export const NearlyEqualPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: egoFixture(TALENTS, 'hoshimachi-suisei', [
    ['miko', 300],
    ['fubuki', 299],
    ['towa', 298],
    ['noel', 297],
    ['oozora-subaru', 296],
    ['omaru-polka', 295],
    ['watame', 294],
    ['nekomata-okayu', 293],
  ]),
  play: async ({ canvasElement }) => {
    await labelsClear(canvasElement);
    await namesClearOfAvatars(canvasElement);
    // Only the names that would touch a neighbour move.
    const moved = [...canvasElement.querySelectorAll('[data-label-shift]')].filter(
      (label) => label.getAttribute('data-label-shift') !== '0',
    );
    await expect(moved.length).toBeGreaterThan(0);
    await expect(moved.length).toBeLessThan(8);
    await fitsTheScreen();
  },
};

/**
 * The most crowded the map gets: eight near-equal counts, all with long names, on the
 * narrowest phone. Every name still clears every アバター and every other name.
 */
export const CrowdedLongNamesPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: egoFixture(TALENTS, 'laplus', [
    ['aki-rosenthal', 300],
    ['hakos-baelz', 299],
    ['ceres-fauna', 298],
    ['ouro-kronii', 297],
    ['sakamata-chloe', 296],
    ['hakui-koyori', 295],
    ['kazama-iroha', 294],
    ['takane-lui', 293],
  ]),
  play: async ({ canvasElement }) => {
    await labelsClear(canvasElement);
    await namesClearOfAvatars(canvasElement);
    await fitsTheScreen();
  },
};

/** Partner avatars are small on a phone, but each is at least 44px to tap. */
export const PhoneTapTargets: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByTestId('collab-ego-partner-nekomata-okayu');
    const after = getComputedStyle(link, '::after');
    await expect(Number.parseFloat(after.width)).toBeGreaterThanOrEqual(44);
    await expect(Number.parseFloat(after.height)).toBeGreaterThanOrEqual(44);
    // A phone's map has no counts; the list's count buttons are 44px high.
    await expect(canvas.getByTestId('collab-ego-pair-miko')).not.toBeVisible();
    const count = canvas.getByTestId('collab-ego-row-pair-miko');
    await expect(count.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.getByTestId('collab-ego-note')).toHaveTextContent(
      /^名前は相手のページへ。数を押すと、2人が出た企画の一覧へ。/,
    );
  },
};

/** In English. */
export const English: Story = {
  args: {
    ...egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS, 'en'),
    labels: en.collabView.ego,
    locale: 'en',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-ego-name')).toHaveTextContent('Hoshimachi Suisei');
    await expect(canvas.getByTestId('collab-ego-partner-miko')).toHaveAttribute(
      'href',
      '/en/talents?view=collab&talent=miko&from=hoshimachi-suisei',
    );
  },
};

/**
 * In English on a phone: the line under the name has the affiliation and how
 * often they were on others' streams (`profilePhone`), and the note has a space
 * before "Choose someone else" (#431, #491).
 */
export const EnglishPhone: Story = {
  ...English,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("JP Gen 0 · On other people's streams: 1,101")).toBeVisible();
    await expect(canvas.queryByText('JP Gen 0')).not.toBeVisible();
    // The phone's note, then a space before "Choose someone else".
    await expect(canvas.getByText(en.collabView.ego.notePhone)).toBeVisible();
    await expect(canvas.getByText(en.collabView.ego.note)).not.toBeVisible();
    await expect(canvas.getByTestId('collab-ego-note').textContent).toMatch(
      /collabs\. Choose someone else$/,
    );
    await namesClearOfAvatars(canvasElement);
    await fitsTheScreen();
  },
};

/** Someone in two groups in the middle (#654): both are in the line under the name. */
const FUBUKI_PARTNERS = [
  ['mio', 520],
  ['hoshimachi-suisei', 431],
  ['korone', 390],
  ['nekomata-okayu', 377],
  ['miko', 240],
] as const;

export const TwoGroups: Story = {
  args: egoFixture(TALENTS, 'fubuki', FUBUKI_PARTNERS),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('JP 1期生・ゲーマーズ')).toBeVisible();
  },
};

export const TwoGroupsPhone: Story = {
  ...TwoGroups,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText('JP 1期生・ゲーマーズ・ほかの人の配信・動画への出演 1,101本'),
    ).toBeVisible();
    await fitsTheScreen();
  },
};

export const TwoGroupsEnglishPhone: Story = {
  args: {
    ...egoFixture(TALENTS, 'fubuki', FUBUKI_PARTNERS, 'en'),
    labels: en.collabView.ego,
    locale: 'en',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("JP Gen 1 & Gamers · On other people's streams: 1,101"),
    ).toBeVisible();
    await fitsTheScreen();
  },
};

const NEARLY_EQUAL_EN = egoFixture(
  TALENTS,
  'hoshimachi-suisei',
  [
    ['miko', 300],
    ['fubuki', 299],
    ['towa', 298],
    ['noel', 297],
    ['oozora-subaru', 296],
    ['omaru-polka', 295],
    ['watame', 294],
    ['nekomata-okayu', 293],
  ],
  'en',
);

/**
 * Names in capitals are wider than the same letters in lower case ("FUWAMOCO"): eight
 * near-equal counts, every name a short word in capitals, on the narrowest phone in
 * English. Every
 * name still clears every アバター and every other name (#422).
 */
export const UppercaseNamesPhone: Story = {
  args: {
    ...NEARLY_EQUAL_EN,
    map: {
      ...NEARLY_EQUAL_EN.map,
      // Short enough not to be cut at 6em: "SAKURA", "SHIRAKAMI", "TOKOYAMI", …
      partners: NEARLY_EQUAL_EN.map.partners.map((p) => ({
        ...p,
        name: p.name.split(' ')[0].toUpperCase(),
      })),
    },
    labels: en.collabView.ego,
    locale: 'en',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await labelsClear(canvasElement);
    await namesClearOfAvatars(canvasElement);
    await fitsTheScreen();
  },
};

/**
 * Pressed (#490, #524): a dark veil and a ring cover the アバター of the partner someone
 * chose, while the map with them in the middle loads.
 */
export const PendingPartner: Story = {
  play: async ({ canvasElement }) => {
    await checkPendingAvatar(within(canvasElement).getByTestId('collab-ego-partner-miko'));
    await fitsTheScreen();
  },
};

/** The same on a phone, where the アバター are smaller. */
export const PendingPartnerPhone: Story = {
  ...PendingPartner,
  globals: { viewport: { value: 'mobile1' } },
};

/** Pressing the name goes to the same place, so the アバター shows it too. */
export const PendingFromTheName: Story = {
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('collab-ego-partner-miko');
    const person = avatar.closest('[data-nav-person]') as HTMLElement;
    await checkPendingAvatar(within(person).getByText('さくらみこ'));
  },
};

/**
 * As on the site, where the rest of the page dims too: the one pressed stays bright,
 * with the name and the count.
 */
export const PendingInADimmedPage: Story = {
  ...inDimmedPage,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const person = await checkPendingAvatar(canvas.getByTestId('collab-ego-partner-miko'));
    await expect(shownOpacity(person.querySelector('.link-pending-avatar'))).toBe(1);
    await expect(shownOpacity(within(person).getByText('さくらみこ'))).toBe(1);
    await expect(shownOpacity(canvas.getByTestId('collab-ego-pair-miko'))).toBe(1);
    // The rest, once and never twice.
    const centre = canvas.getByTestId('collab-ego-centre');
    for (const other of [
      canvas.getByTestId('collab-ego-partner-fubuki'),
      centre.firstElementChild,
      canvas.getByTestId('collab-ego-partners'),
      canvas.getByTestId('collab-ego-talent-page'),
    ]) {
      await waitFor(() => expect(shownOpacity(other)).toBeCloseTo(0.55, 2));
    }
    // The lines never show through the faces: the disc under each stays solid.
    const page = getComputedStyle(document.documentElement).backgroundColor;
    for (const disc of canvasElement.querySelectorAll('[data-nav-solid]')) {
      await expect(shownOpacity(disc)).toBe(1);
      await expect(getComputedStyle(disc).backgroundColor).toBe(page);
    }
  },
};

/**
 * The hardest one to read: the smallest アバター at 320px, all white. The ring still
 * shows, inside the circle and off the name.
 */
export const PendingSmallestWhitePhone: Story = {
  args: (() => {
    const fixture = egoFixture(TALENTS, 'hoshimachi-suisei', SUISEI_PARTNERS);
    const smallest = Math.min(...fixture.map.partners.map((p) => p.size));
    return {
      ...fixture,
      map: {
        ...fixture.map,
        partners: fixture.map.partners.map((p) =>
          p.size === smallest ? { ...p, color: '#ffffff', picture: undefined } : p,
        ),
      },
    };
  })(),
  decorators: inDimmedPage.decorators,
  beforeEach: inDimmedPage.beforeEach,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement, args }) => {
    const smallest = args.map.partners.toSorted((a, b) => a.size - b.size)[0];
    await checkPendingAvatar(
      within(canvasElement).getByTestId(`collab-ego-partner-${smallest.id}`),
    );
    await fitsTheScreen();
  },
};

/** The eight they stream with most, apart from each other. */
const FUWAWA_PARTNERS = [
  ['koseki-bijou', 190],
  ['nerissa-ravencroft', 172],
  ['shiori-novella', 150],
  ['hakos-baelz', 60],
  ['ouro-kronii', 44],
  ['ceres-fauna', 38],
  ['takanashi-kiara', 30],
  ['mori-calliope', 25],
] as const;

/** The note is right under the one on how to read the map, in the same small text. */
const expectPartnersNote = async (canvasElement: HTMLElement, text: string) => {
  const canvas = within(canvasElement);
  const note = canvas.getByTestId('collab-ego-partners-note');
  const reading = canvas.getByTestId('collab-ego-note');
  await expect(note).toBeVisible();
  await expect(note).toHaveTextContent(text);
  await expect(reading.nextElementSibling).toBe(note);
  const look = (element: Element) => {
    const { color, fontSize } = getComputedStyle(element);
    return { color, fontSize };
  };
  await expect(look(note)).toEqual(look(reading));
  await fitsTheScreen();
};

/**
 * Fuwawa in the middle: the two share one channel, so Mococo isn't on the map, and a note
 * says why (#541).
 */
export const SharedChannel: Story = {
  args: {
    ...egoFixture(TALENTS, 'fuwawa-abyssgard', FUWAWA_PARTNERS),
    partnersNote: sharedChannelNote(ja.talent.frame.notCollab, TALENTS, 'ja', 'fuwawa-abyssgard'),
  },
  play: async ({ canvasElement }) => {
    await expectPartnersNote(
      canvasElement,
      'モココ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
    );
  },
};

/** Mococo in the middle, on the narrowest phone. */
export const SharedChannelPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...egoFixture(TALENTS, 'mococo-abyssgard', FUWAWA_PARTNERS),
    partnersNote: sharedChannelNote(ja.talent.frame.notCollab, TALENTS, 'ja', 'mococo-abyssgard'),
  },
  play: async ({ canvasElement }) => {
    await expectPartnersNote(
      canvasElement,
      'フワワ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
    );
  },
};

/** The same in English: one note for both. */
export const SharedChannelEnglish: Story = {
  args: {
    ...egoFixture(TALENTS, 'fuwawa-abyssgard', FUWAWA_PARTNERS, 'en'),
    labels: en.collabView.ego,
    locale: 'en',
    partnersNote: sharedChannelNote(en.talent.frame.notCollab, TALENTS, 'en', 'fuwawa-abyssgard'),
  },
  play: async ({ canvasElement }) => {
    await expectPartnersNote(
      canvasElement,
      "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
    );
  },
};

/** Nobody else found: the note still says why the other one isn't there. */
export const SharedChannelNoPartners: Story = {
  args: {
    ...SharedChannel.args,
    ...egoFixture(TALENTS, 'fuwawa-abyssgard', [], 'ja', {
      guestAppearances: 0,
      hostedStreams: 12,
    }),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('collab-ego-none')).toBeVisible();
    await expectPartnersNote(
      canvasElement,
      'モココ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
    );
  },
};
