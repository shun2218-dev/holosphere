import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { BRAND_LOGO_NAMES, BrandLogo, type BrandLogoName } from './BrandLogo';

/*
 * No data, so no empty state. What matters is that each logo is the official one, in the
 * official colour for the background it is on.
 */
const meta = {
  title: 'UI/BrandLogo',
  component: BrandLogo,
} satisfies Meta<typeof BrandLogo>;

export default meta;
type Story = StoryObj<typeof meta>;

const USES: Record<BrandLogoName, { meaning: string; light?: boolean }> = {
  youtube: { meaning: 'YouTube へのリンク。暗い背景' },
  'youtube-black': { meaning: 'YouTube へのリンク。明るい背景のボタン', light: true },
  x: { meaning: 'X へのリンク。後ろにアカウント名を書く' },
};

/** Every logo, on the background it is for. */
export const AllLogos: Story = {
  args: { name: 'youtube' },
  render: () => (
    <ul className="flex flex-col gap-5 p-8">
      {BRAND_LOGO_NAMES.map((name) => (
        <li key={name} className="flex items-center gap-4">
          <span className={USES[name].light ? 'flex bg-accent p-3' : 'flex p-3'}>
            <BrandLogo name={name} />
          </span>
          <span className="text-sm">
            <span className="block">{name}</span>
            <span className="block text-muted text-xs">{USES[name].meaning}</span>
          </span>
        </li>
      ))}
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of BRAND_LOGO_NAMES) {
      const logo = canvas.getByTestId(`brand-logo-${name}`);
      await expect(logo).toHaveAttribute('aria-hidden', 'true');
      // YouTube allows 12 to 22px on a site that uses its API.
      await expect(logo.getBoundingClientRect().height).toBe(16);
    }
  },
};
