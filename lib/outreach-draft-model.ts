import { z } from 'zod';
export const REQUIRED_OUTREACH_CC = 'info@redistrictingpartners.com';
export type OutreachContact = {
  name: string;
  title: string;
  email: string;
  source: string;
  emailSource?: string;
  checked?: string;
  note?: string;
};
export type OutreachDraftSeed = {
  id: string;
  agency: string;
  category: string;
  contact: OutreachContact;
  contactRecheckNote: string;
  previewLink: string;
  password: string;
  reviewNotes: string[];
  priorClient: boolean;
  preparedAt: string;
  ccCandidates: OutreachContact[];
  to: string;
  cc: string[];
  subject: string;
  body: string;
  holdReason?: string;
};
export type OutreachDraft = {
  id: string;
  to: string;
  cc: string[];
  subject: string;
  body: string;
  status: 'draft' | 'ready';
  version: number;
  updatedAt: string;
  reviewedAt: string | null;
};
function safeHeader(value: string) {
  for (let i = 0; i < value.length; i++)
    if (value.charCodeAt(i) < 32 || value.charCodeAt(i) === 127) return false;
  return true;
}
const email = z.string().trim().max(254).pipe(z.email()).refine(safeHeader);
export const outreachDraftInput = z
  .object({
    to: email.refine(
      (v) => v.toLowerCase() !== REQUIRED_OUTREACH_CC,
      'Use an agency recipient in To.',
    ),
    cc: z.array(email).max(25),
    subject: z.string().trim().min(1).max(180).refine(safeHeader),
    body: z.string().trim().min(40).max(30000),
    status: z.enum(['draft', 'ready']),
  })
  .transform((d) => ({
    ...d,
    cc: Array.from(
      new Map(
        [REQUIRED_OUTREACH_CC, ...d.cc]
          .filter((e) => e.toLowerCase() !== d.to.toLowerCase())
          .map((e) => [e.toLowerCase(), e]),
      ).values(),
    ),
  }));
const httpsUrl = z
  .url()
  .max(2000)
  .refine((v) => v.startsWith('https://'));
const contactSchema = z.object({
  name: z.string().min(1).max(300),
  title: z.string().min(1).max(500),
  email,
  source: httpsUrl,
  emailSource: httpsUrl.optional(),
  checked: z.string().max(40).optional(),
  note: z.string().max(3000).optional(),
});
export const outreachSeedInput = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(100),
    agency: z.string().min(1).max(300),
    category: z.string().max(100),
    contact: contactSchema,
    contactRecheckNote: z.string().max(4000),
    previewLink: z.union([httpsUrl, z.literal('')]),
    password: z.string().max(128).refine(safeHeader),
    holdReason: z.string().trim().min(1).max(4000).optional(),
    reviewNotes: z.array(z.string().max(5000)).max(40),
    priorClient: z.boolean(),
    preparedAt: z.string().max(40),
    ccCandidates: z.array(contactSchema).max(25),
    to: email,
    cc: z.array(email).max(25),
    subject: z.string().min(1).max(180).refine(safeHeader),
    body: z.string().min(40).max(30000),
  })
  .refine(
    (s) => !!s.holdReason || (!!s.previewLink && !!s.password),
    'Available previews need a sending link and password.',
  );
export function defaultOutreachDraft(seed: OutreachDraftSeed): OutreachDraft {
  return {
    id: seed.id,
    ...outreachDraftInput.parse({ ...seed, status: 'draft' }),
    version: 1,
    updatedAt: '',
    reviewedAt: null,
  };
}
export function outreachDraftIssues(
  draft: Pick<OutreachDraft, 'to' | 'cc' | 'body'>,
  seed: OutreachDraftSeed,
  others: OutreachDraft[],
) {
  const issues: string[] = [];
  if (seed.holdReason) return ['Preview not ready: ' + seed.holdReason];
  const links = draft.body.match(/https:\/\/[^\s<>]+/g) || [];
  if (
    !links.some((value) => {
      try {
        const u = new URL(value);
        return (
          u.origin === 'https://wheresmydistrict.com' &&
          u.pathname === '/preview/' + seed.id
        );
      } catch {
        return false;
      }
    })
  )
    issues.push('Include this agency’s preview link in the message.');
  if (!draft.body.includes(seed.password))
    issues.push(
      'Include this agency’s case-sensitive preview password in the message.',
    );
  const recipients = new Set(
    [draft.to, ...draft.cc]
      .map((v) => v.toLowerCase())
      .filter((v) => v !== REQUIRED_OUTREACH_CC),
  );
  for (const other of others.filter((o) => o.id !== seed.id)) {
    for (const e of [other.to, ...other.cc])
      if (recipients.has(e.toLowerCase()))
        issues.push(
          `${e} is already selected for ${other.id}. Remove the duplicate before marking this draft ready.`,
        );
  }
  return [...new Set(issues)];
}
export function outreachEml(draft: OutreachDraft) {
  const d = outreachDraftInput.parse(draft);
  const body =
    Buffer.from(d.body.replace(/\r?\n/g, '\r\n'), 'utf8')
      .toString('base64')
      .match(/.{1,76}/g)
      ?.join('\r\n') || '';
  return [
    `To: ${d.to}`,
    `Cc: ${d.cc.join(', ')}`,
    `Subject: =?UTF-8?B?${Buffer.from(d.subject).toString('base64')}?=`,
    'MIME-Version: 1.0',
    'X-Unsent: 1',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
    '',
  ].join('\r\n');
}
