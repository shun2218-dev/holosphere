import { expect, userEvent, within } from 'storybook/test';

/** The same size on every page (#632). */
export async function checkSearchSize(form: HTMLElement) {
  const wide = window.innerWidth >= 768;
  const field = within(form).getByRole('searchbox');
  await expect(getComputedStyle(field).fontSize).toBe(wide ? '28px' : '20px');
  await expect(form.getBoundingClientRect().height).toBe(wide ? 64 : 54);
  const button = form.querySelector('button[type="submit"]') as HTMLElement;
  await expect(button.getBoundingClientRect().height).toBe(44);
}

/**
 * Typing makes the underline thicker and moves nothing; the buttons have a ring of their
 * own, and the line stays thin. Ends with the focus in the field.
 */
export async function checkSearchFocus(form: HTMLElement) {
  const field = within(form).getByRole('searchbox');
  const line = () => getComputedStyle(form).boxShadow;
  const place = () => JSON.stringify([form, field].map((one) => one.getBoundingClientRect()));
  const before = place();
  await expect(line()).toBe('none');

  await userEvent.click(field);
  await expect(line()).toContain('0px 3px 0px 0px');
  await expect(place()).toBe(before);
  // Seen only with forced colours, which draw it in a colour of their own.
  await expect(getComputedStyle(field).outlineStyle).toBe('solid');
  await expect(getComputedStyle(field).outlineColor).toBe('rgba(0, 0, 0, 0)');

  for (const button of within(form).getAllByRole('button')) {
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await expect(getComputedStyle(button).outlineStyle).toBe('solid');
    await expect(line()).toBe('none');
  }
  await userEvent.click(field);
}
