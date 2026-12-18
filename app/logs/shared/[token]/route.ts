import {
  validSharedLogsToken,
  sharedLogsFilters,
  sharedLogsReport,
  SharedLogsFilterError,
} from '@/lib/shared-logs';
import { sharedLogsHtml, sharedLogsUrl } from '@/lib/shared-logs-html';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
// No session cookies, redirects, public analytics, scripts, or mutation methods.
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  if (!validSharedLogsToken(token))
    return Response.json(
      { error: 'This activity link is unavailable.' },
      { status: 404, headers },
    );
  try {
    const url = new URL(request.url);
    const filters = sharedLogsFilters(url.searchParams);
    const report = sharedLogsReport(filters);
    const path = '/logs/shared/' + token;
    if (url.searchParams.get('format') === 'json')
      return Response.json(
        {
          ...report,
          pagination: {
            ...report.pagination,
            next: report.pagination.nextPage
              ? sharedLogsUrl(path, filters, report.pagination.nextPage)
              : null,
          },
        },
        { headers },
      );
    return new Response(sharedLogsHtml(report, filters, path), {
      headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch (error) {
    if (error instanceof SharedLogsFilterError)
      return Response.json({ error: error.message }, { status: 400, headers });
    console.error('Could not read shared activity report.');
    return Response.json(
      { error: 'Activity is temporarily unavailable. Please retry.' },
      { status: 503, headers },
    );
  }
}
