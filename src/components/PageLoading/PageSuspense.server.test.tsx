// @vitest-environment node
import { use } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';

import { PageSuspense } from './PageSuspense';

const never = new Promise<never>(() => {});
function Waiting() {
  return use(never);
}

it.each(['main', 'div'] as const)('is a quiet <%s> in the HTML of a first visit (#618)', (as) => {
  const html = renderToString(
    <PageSuspense as={as}>
      <Waiting />
    </PageSuspense>,
  );
  // Nothing in it: no bars or boxes, and no link that would lose focus.
  expect(html).toMatch(
    new RegExp(
      `<${as} class="min-h-dvh[^"]*" aria-busy="true" data-loading-placeholder=""></${as}>`,
    ),
  );
});
