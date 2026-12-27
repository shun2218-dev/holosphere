'use client';

import type { ComponentProps } from 'react';

import { jumpToSection } from './jump-to-section';

export interface SectionLinkProps extends Omit<ComponentProps<'a'>, 'href' | 'onClick'> {
  /** The id of a section on the same page. */
  section: string;
}

/**
 * A link to a section of the page it is on. Use it for every in-page jump, so they all
 * scroll the same way (`jumpToSection`). Without JavaScript it is a plain `#id` link.
 */
export function SectionLink({ section, ...rest }: SectionLinkProps) {
  return <a {...rest} href={`#${section}`} onClick={(event) => jumpToSection(event, section)} />;
}
