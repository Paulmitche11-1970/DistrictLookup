import { z } from 'zod';
import { inAgency } from '@/lib/agency-scope';
import { instanceFor } from '@/lib/instances';
import { hasReviewAccess } from '@/lib/review-access';
import { boundedBody, checkOrigin, errorResponse, HttpError, jsonBody, rateLimit } from '@/lib/security';
import { downloadPhoto, MAX_PHOTO_BYTES } from '@/lib/remote-photo';
import { currentPhotoAgency, photoWorkspaceAgencies, photoVersion, sourceForOfficial, readPhotoSource, importPhotoSource, savePreparedPhoto } from '@/lib/photo-workspace';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
async function staff() {
  if (!(await hasReviewAccess('rp'))) throw new HttpError(401, 'Sign in with RP staff access to manage photos.');
}
function agencyId(value: unknown) {
  if (typeof value !== 'string' || !instanceFor(value)) throw new HttpError(400, 'Choose an available agency.');
  return instanceFor(value)!.id;
}
export async function GET(request: Request) {
  try {
    await staff();
    const params = new URL(request.url).searchParams;
    if (!params.has('agency')) return Response.json({ agencies: photoWorkspaceAgencies() }, { headers });
    return await inAgency(agencyId(params.get('agency')), async () => {
      if (params.has('source')) {
        const image = await readPhotoSource(params.get('source')!);
        return new Response(image, { headers: { ...headers, 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' } });
      }
      const agency = currentPhotoAgency();
      const official = agency.officials.find(o => o.id === params.get('official'));
      if (!official) throw new HttpError(404, 'This official is no longer in the prepared roster.');
      return Response.json({ agency, official, version: photoVersion(official, agency.ratio), source: sourceForOfficial(official) || null }, { headers });
    });
  } catch (error) { return errorResponse(error); }
}
const saveSchema = z.object({
  action: z.literal('save'), agency: z.string(), official: z.string(),
  version: z.string().regex(/^[a-f0-9]{64}$/), source: z.string().regex(/^[a-f0-9]{32}$/),
  crop: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), zoom: z.number().min(1).max(3) }),
});
export async function POST(request: Request) {
  try {
    checkOrigin(request); await staff();
    rateLimit('rp-photo-workspace', 200, 3600);
    if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      const body = await boundedBody(request, MAX_PHOTO_BYTES + 20_000);
      const form = await new Response(body, { headers: { 'Content-Type': request.headers.get('content-type')! } }).formData();
      return await inAgency(agencyId(form.get('agency')), async () => {
        const agency = currentPhotoAgency();
        const official = agency.officials.find(o => o.id === form.get('official'));
        if (!official) throw new HttpError(404, 'Official not found. Reload the workspace.');
        if (form.get('version') !== photoVersion(official, agency.ratio)) throw new HttpError(409, 'This official changed. Close the editor and open it again.');
        const file = form.get('photo');
        const url = form.get('url');
        let input: Buffer;
        try {
          if (file instanceof File && file.size > 0) {
            if (file.size > MAX_PHOTO_BYTES) throw Error('Choose an image smaller than 5 MB.');
            input = Buffer.from(await file.arrayBuffer());
          } else if (typeof url === 'string' && url.trim()) input = await downloadPhoto(url.trim());
          else throw Error('Choose a file or enter a direct image URL.');
          const source = await importPhotoSource(input, official);
          return Response.json({ source }, { headers });
        } catch (error) { throw new HttpError(400, (error as Error).message); }
      });
    }
    const data = saveSchema.parse(await jsonBody(request, 8000));
    return await inAgency(agencyId(data.agency), async () => {
      try {
        const agency = await savePreparedPhoto(data.official, data.version, data.source, data.crop);
        return Response.json({ agency }, { headers });
      } catch (error) { throw new HttpError(409, (error as Error).message); }
    });
  } catch (error) { return errorResponse(error); }
}
