import { z } from 'zod';
export const REQUIRED_OUTREACH_CC = 'info@redistrictingpartners.com';
export function excludedOutreachRecipient(value: string) {
  try {
    return parseOutreachRecipient(value)
      .email.toLowerCase()
      .endsWith('@demographers.com');
  } catch {
    return false;
  }
}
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
  sentAt?: string;
  outlookMessageId?: string;
  outlookUrl?: string;
};
export function outreachFirstName(name: string) {
  const clean = name.replace(/^(?:(?:Mr|Mrs|Ms|Dr|Hon)\.?\s+)+/i, '').trim();
  return clean.includes('@') ? '' : clean.split(/\s+/)[0] || '';
}
const normalizeName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
function greetingMatches(name: string, expected: string) {
  const a = normalizeName(name),
    b = normalizeName(expected);
  return a === b || (a.length >= 3 && b.startsWith(a));
}
export function outreachGreetingIssue(body: string, name: string) {
  const greeting = body.match(
    /^\s*(?:Hi|Hello|Dear)\s+([^\n,!:]+)[,!:]?\s*(?:\n|$)/i,
  );
  const first = outreachFirstName(name);
  if (
    !greeting ||
    !first ||
    /^(there|all|team|everyone)$/i.test(greeting[1].trim())
  )
    return '';
  if (greetingMatches(greeting[1], first) || greetingMatches(greeting[1], name))
    return '';
  return `The greeting says “${greeting[1].trim()},” but the primary contact is ${name}. Update the greeting before marking this email ready.`;
}
export function updateOutreachGreeting(body: string, name: string) {
  const first = outreachFirstName(name);
  return first
    ? body.replace(
        /^(\s*)(Hi|Hello|Dear)\s+[^\n,!:]+([,!:]?)(?=\s*(?:\n|$))/i,
        (_all, space, salutation, punctuation) =>
          `${space}${salutation} ${first}${punctuation || ','}`,
      )
    : body;
}
function safeHeader(value: string) {
  for (let i = 0; i < value.length; i++)
    if (value.charCodeAt(i) < 32 || value.charCodeAt(i) === 127) return false;
  return true;
}
const email = z.string().trim().max(254).pipe(z.email()).refine(safeHeader);
export function parseOutreachRecipient(value: string) {
  const text = value.trim();
  if (!safeHeader(text))
    throw new Error('Enter a valid name and email address.');
  const match = text.match(/^(.+?)\s*<([^<>]+)>$/);
  return {
    email: email.parse(match ? match[2] : text),
    name: match
      ? match[1]
          .trim()
          .replace(/^"(.*)"$/, '$1')
          .slice(0, 200)
      : '',
  };
}
export function splitOutreachRecipients(value: string) {
  const parts: string[] = [];
  let start = 0,
    quoted = false,
    angle = false;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '"') quoted = !quoted;
    if (!quoted && value[i] === '<') angle = true;
    if (!quoted && value[i] === '>') angle = false;
    if (!quoted && !angle && (value[i] === ',' || value[i] === ';')) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}
/** Move a contact to To, retaining the former primary and other CCs. */
export function promoteOutreachContact(
  draft: OutreachDraft,
  recipient: string,
  others: OutreachDraft[],
): OutreachDraft {
  const selected = parseOutreachRecipient(recipient);
  const key = selected.email.toLowerCase();
  if (excludedOutreachRecipient(selected.email))
    throw new Error('This email domain has been excluded from outreach.');
  if (key === REQUIRED_OUTREACH_CC)
    throw new Error(
      'Keep the RP info address in CC. Choose an agency contact.',
    );
  if (
    others.some(
      (d) =>
        d.id !== draft.id &&
        [d.to, ...d.cc].some(
          (value) =>
            value.trim() &&
            parseOutreachRecipient(value).email.toLowerCase() === key,
        ),
    )
  )
    throw new Error('This contact is already selected for another agency.');
  const cc = new Map<string, string>();
  for (const value of [REQUIRED_OUTREACH_CC, ...draft.cc, draft.to]) {
    if (!value.trim()) continue;
    const email = parseOutreachRecipient(value).email.toLowerCase();
    if (email !== key && !cc.has(email)) cc.set(email, value);
  }
  return {
    ...draft,
    to: selected.email,
    cc: [...cc.values()],
    status: 'draft',
  };
}
const recipientEmail = z
  .string()
  .max(600)
  .transform((v, ctx) => {
    try {
      return parseOutreachRecipient(v).email;
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Use an email address or Name <email@example.org>.',
      });
      return z.NEVER;
    }
  })
  .refine(
    (value) => !excludedOutreachRecipient(value),
    'This email domain has been excluded from outreach.',
  );
export const outreachDraftInput = z
  .object({
    to: z
      .union([recipientEmail, z.literal('')])
      .refine(
        (v) => v.toLowerCase() !== REQUIRED_OUTREACH_CC,
        'Use an agency recipient in To.',
      ),
    cc: z.array(recipientEmail).max(25),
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
export const outreachContactInput = contactSchema.extend({
  source: z.union([httpsUrl, z.literal('')]),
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
  if (!draft.to)
    issues.push('Choose a primary contact before marking this email ready.');
  const contact = [seed.contact, ...seed.ccCandidates].find(
    (c) => c.email.toLowerCase() === draft.to.toLowerCase(),
  );
  if (contact) {
    const greetingIssue = outreachGreetingIssue(draft.body, contact.name);
    if (greetingIssue) issues.push(greetingIssue);
  }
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
  if (!d.to)
    throw new Error('Choose a primary contact before exporting this email.');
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
