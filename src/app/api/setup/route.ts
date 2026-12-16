import { providerConfigured } from '@/lib/server/config';
export const dynamic = 'force-dynamic';
export function GET() {
  const localReview = process.env.NEXT_PUBLIC_LOCAL_REVIEW === '1';
  return Response.json({
    notion: !localReview && providerConfigured('notion'),
    pinterest: !localReview && providerConfigured('pinterest'),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
