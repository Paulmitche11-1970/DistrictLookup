import { z } from 'zod';
import path from 'node:path';
import { instanceFor } from '@/lib/instances';
import boundaryIndex from '@/data/boundaries/index.json';
import { clientPreviewPassword } from '@/lib/client-preview-token';
import { hasReviewAccess } from '@/lib/review-access';
import {
  checkOrigin,
  errorResponse,
  HttpError,
  jsonBody,
  rateLimit,
} from '@/lib/security';
import {
  createOutreachDraftStore,
  OutreachDraftError,
} from '@/lib/outreach-draft-store';
import {
  outreachEml,
  outreachDraftIssues,
  outreachSeedInput,
  outreachContactInput,
} from '@/lib/outreach-draft-model';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
};
let store: ReturnType<typeof createOutreachDraftStore> | undefined;
function drafts() {
  return (store ||= createOutreachDraftStore(
    process.env.DATA_DIR || path.join(process.cwd(), '.data'),
  ));
}
async function staff() {
  if (!(await hasReviewAccess('rp')))
    throw new HttpError(
      401,
      'Sign in with RP staff access to review outreach emails.',
    );
}
function failure(error: unknown) {
  return errorResponse(
    error instanceof OutreachDraftError
      ? new HttpError(error.status, error.message)
      : error,
  );
}
export async function GET(request: Request) {
  try {
    await staff();
    const seeds = drafts().seeds();
    const query = new URL(request.url).searchParams;
    if (query.get('format') === 'eml') {
      const d = drafts().get(query.get('id') || '');
      if (seeds.find((s) => s.id === d.id)?.holdReason)
        throw new HttpError(
          409,
          'This agency’s preview is not ready. Its email cannot be exported yet.',
        );
      return new Response(outreachEml(d), {
        headers: {
          ...headers,
          'Content-Type': 'message/rfc822',
          'Content-Disposition': `attachment; filename="${d.id}-draft.eml"`,
        },
      });
    }
    const all = drafts().list();
    if (query.get('format') === 'ready') {
      const ready = all.filter((d) => d.status === 'ready');
      if (!ready.length)
        throw new HttpError(
          400,
          'Mark at least one saved email ready before exporting.',
        );
      for (const d of ready) {
        const issues = outreachDraftIssues(
          d,
          seeds.find((s) => s.id === d.id)!,
          all,
        );
        if (issues.length)
          throw new HttpError(409, `${d.id}: ${issues.join(' ')}`);
      }
      return new Response(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            purpose:
              'Reviewed email drafts for Paul and Dot. Export does not send email or prove delivery. Monitor sends, replies and bounces in the sending mailbox.',
            requiredCc: 'info@redistrictingpartners.com',
            drafts: ready.map((d) => ({
              ...d,
              agency: seeds.find((s) => s.id === d.id)!.agency,
              previewLink: seeds.find((s) => s.id === d.id)!.previewLink,
              previewPassword: seeds.find((s) => s.id === d.id)!.password,
              deliveryStatus: 'not_sent_by_this_tool',
            })),
          },
          null,
          2,
        ),
        {
          headers: {
            ...headers,
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition':
              'attachment; filename="rp-data-reviewed-outreach.json"',
          },
        },
      );
    }
    return Response.json(
      { seeds: drafts().viewSeeds(), drafts: all },
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
const actionSchema = z.object({
  id: z.string().max(100),
  version: z.number().int().positive(),
  action: z.enum(['save', 'reset']),
  draft: z.unknown().optional(),
});
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    await staff();
    rateLimit('rp-outreach-drafts', 400, 3600);
    const raw = await jsonBody(request, 2_000_000);
    const action = z
      .object({ action: z.enum(['save', 'reset', 'import', 'contacts']) })
      .parse(raw).action;
    if (action === 'contacts') {
      const input = z
        .object({
          action: z.literal('contacts'),
          id: z.string().max(100),
          contacts: z.array(outreachContactInput).max(100),
        })
        .parse(raw);
      drafts().addContacts(input.id, input.contacts);
      return Response.json({ seeds: drafts().viewSeeds() }, { headers });
    }
    if (action === 'import') {
      const input = z
        .object({
          action: z.literal('import'),
          seeds: z.array(outreachSeedInput).min(1).max(100),
        })
        .parse(raw);
      for (const seed of input.seeds) {
        if (seed.holdReason) {
          if (
            !instanceFor(seed.id) &&
            !boundaryIndex.agencies.some((a) => a.id === seed.id)
          )
            throw new HttpError(
              400,
              'Choose an agency in the development directory.',
            );
          if (seed.previewLink || seed.password)
            throw new HttpError(
              400,
              'Held drafts must not include an unverified sending link or password.',
            );
          continue;
        }
        if (
          !instanceFor(seed.id) ||
          seed.password !== clientPreviewPassword(seed.id)
        )
          throw new HttpError(
            400,
            'Choose an existing agency and its current preview password.',
          );
        const link = new URL(seed.previewLink);
        if (
          link.origin !== 'https://wheresmydistrict.com' ||
          link.pathname !== '/preview/' + seed.id
        )
          throw new HttpError(400, 'Use this agency’s sending link.');
      }
      return Response.json(
        { inserted: drafts().importSeeds(input.seeds) },
        { headers },
      );
    }
    const data = actionSchema.parse(raw);
    const draft = drafts().save(
      data.id,
      data.version,
      data.draft,
      data.action === 'reset',
    );
    return Response.json({ draft, seeds: drafts().viewSeeds() }, { headers });
  } catch (error) {
    return failure(error);
  }
}
