import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VisuallyHidden } from './VisuallyHidden';

describe('VisuallyHidden', () => {
  it('renders a <div> with the sr-only clip class by default', () => {
    render(<VisuallyHidden data-testid="vh">hidden</VisuallyHidden>);
    const el = screen.getByTestId('vh');
    expect(el.tagName).toBe('DIV');
    expect(el).toHaveClass('sr-only');
  });

  it('keeps wrapped content in the accessibility tree (a table stays queryable)', () => {
    render(
      <VisuallyHidden data-testid="vh">
        <table>
          <caption>Caption</caption>
          <tbody>
            <tr>
              <th scope="row">Row</th>
              <td>1</td>
            </tr>
          </tbody>
        </table>
      </VisuallyHidden>,
    );
    // The table semantics are preserved — it is NOT the sr-only element itself,
    // which is exactly what stops a <table> from escaping and overflowing the page.
    const table = screen.getByRole('table');
    expect(table.tagName).toBe('TABLE');
    expect(table).not.toHaveClass('sr-only');
    expect(within(table).getByText('Row')).toBeInTheDocument();
  });

  it('honors the `as` prop and merges extra class names', () => {
    render(
      <VisuallyHidden as="span" className="extra" data-testid="vh">
        x
      </VisuallyHidden>,
    );
    const el = screen.getByTestId('vh');
    expect(el.tagName).toBe('SPAN');
    expect(el).toHaveClass('sr-only', 'extra');
  });
});
