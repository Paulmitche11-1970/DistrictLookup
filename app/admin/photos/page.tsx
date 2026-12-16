import { requireReviewAccess } from '@/lib/review-access';
import PhotoWorkspace from '@/components/photo-workspace';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Official photos | RP Data', robots: { index: false, follow: false } };
export default async function Page() {
  await requireReviewAccess('rp', '/admin/photos');
  return <PhotoWorkspace />;
}
