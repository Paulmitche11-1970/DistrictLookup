import { requireReviewAccess } from '@/lib/review-access';
import OutreachDraftReview from '@/components/outreach-draft-review';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Review outreach emails | RP Data',
  robots: { index: false, follow: false },
};
export default async function Page() {
  await requireReviewAccess('rp', '/admin/outreach/drafts');
  return <OutreachDraftReview />;
}
