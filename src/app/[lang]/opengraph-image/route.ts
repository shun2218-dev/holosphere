import { rootCardParams, rootCardResponse } from '@/og/root-card-route';

/** The default share card for Open Graph, in the page's language (#439). */
export function generateStaticParams() {
  return rootCardParams();
}

export function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  return rootCardResponse(params);
}
