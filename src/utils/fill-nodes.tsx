import { Fragment, type ReactNode } from 'react';

/**
 * {@link fillTemplate} for values that are elements: a headline sentence whose
 * figures are set large (`配信がいちばん多いのは {day}。…`). The words stay in the
 * dictionary and in their order for each language; only the values are styled.
 * Unknown tokens resolve to nothing.
 */
export function fillNodes(template: string, values: Record<string, ReactNode>): ReactNode {
  const parts = template.split(/\{(\w+)\}/);
  return parts.map((part, index) => (
    // Odd parts are token names, even parts the text around them.
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts never reorder.
    <Fragment key={index}>{index % 2 === 1 ? (values[part] ?? null) : part}</Fragment>
  ));
}
