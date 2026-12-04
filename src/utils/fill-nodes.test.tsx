import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { fillNodes } from './fill-nodes';

describe('fillNodes', () => {
  it('puts elements where the tokens are, keeping the words around them', () => {
    const { container } = render(
      <p>
        {fillNodes('いちばん多いのは {day}。どの曜日も {hour}', {
          day: <b>土曜</b>,
          hour: <b>22時台</b>,
        })}
      </p>,
    );
    expect(container.textContent).toBe('いちばん多いのは 土曜。どの曜日も 22時台');
    expect([...container.querySelectorAll('b')].map((b) => b.textContent)).toEqual([
      '土曜',
      '22時台',
    ]);
  });

  it('leaves out unknown tokens', () => {
    const { container } = render(<p>{fillNodes('a{missing}b', {})}</p>);
    expect(container.textContent).toBe('ab');
  });
});
