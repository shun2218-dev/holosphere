import { rootCardParams, rootCardResponse } from '@/og/root-card-route';

/** The default `summary_large_image` card for X: the same card as Open Graph (#439). */
export function generateStaticParams() {
  return rootCardParams();
}

export function GET(_request: Request, { params }: { params: Promise<{ lang: string }> }) {
  return rootCardResponse(params);
}
