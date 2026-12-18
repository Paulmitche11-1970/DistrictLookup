import { hasReviewAccess } from '@/lib/review-access';
import { checkOrigin, errorResponse, HttpError } from '@/lib/security';
import {
  sharedLogsStatus,
  replaceSharedLogsLink,
  revokeSharedLogsLink,
} from '@/lib/shared-logs';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};
async function staff() {
  if (!(await hasReviewAccess('rp')))
    throw new HttpError(401, 'RP staff sign-in required.');
}
export async function GET() {
  try {
    await staff();
    return Response.json(sharedLogsStatus(), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    await staff();
    checkOrigin(request);
    return Response.json(replaceSharedLogsLink(), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request) {
  try {
    await staff();
    checkOrigin(request);
    return Response.json(revokeSharedLogsLink(), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
