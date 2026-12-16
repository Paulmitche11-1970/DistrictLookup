'use client';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Mail,
  Search,
} from 'lucide-react';
import {
  REQUIRED_OUTREACH_CC,
  splitOutreachRecipients,
  parseOutreachRecipient,
  promoteOutreachContact,
  outreachFirstName,
  outreachGreetingIssue,
  updateOutreachGreeting,
  type OutreachContact,
  type OutreachDraft,
  type OutreachDraftSeed,
} from '@/lib/outreach-draft-model';
import styles from './outreach-draft-review.module.css';
const api = '/api/admin/outreach/drafts';
const extraCc = (d: OutreachDraft) =>
  d.cc.filter((e) => e.toLowerCase() !== REQUIRED_OUTREACH_CC).join(', ');
const splitCc = splitOutreachRecipients;
const recipientKey = (s: string) => {
  try {
    return parseOutreachRecipient(s).email.toLowerCase();
  } catch {
    return s.toLowerCase();
  }
};
function EmailBody({ text }: { text: string }) {
  return (
    <div className={styles.emailBody}>
      {text.split(/(https:\/\/[^\s<>]+)/g).map((part, i) =>
        part.startsWith('https://') ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </div>
  );
}
export default function OutreachDraftReview() {
  const [seeds, setSeeds] = useState<OutreachDraftSeed[]>([]);
  const [drafts, setDrafts] = useState<OutreachDraft[]>([]);
  const [id, setId] = useState('');
  const [form, setForm] = useState<OutreachDraft | null>(null);
  const [cc, setCc] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  const saved = drafts.find((d) => d.id === id);
  const seed = seeds.find((s) => s.id === id);
  // Include both saved suggestions and contacts typed into this unsaved draft.
  const contacts = new Map<string, OutreachContact>();
  for (const c of seed ? [seed.contact, ...seed.ccCandidates] : [])
    contacts.set(recipientKey(c.email), c);
  for (const value of [form?.to || '', ...splitCc(cc)]) {
    try {
      const c = parseOutreachRecipient(value);
      if (!contacts.has(c.email.toLowerCase()))
        contacts.set(c.email.toLowerCase(), {
          name: c.name || c.email,
          email: c.email,
          title: 'Added in this draft',
          source: '',
        });
    } catch {
      // Incomplete input remains editable; saving validates all recipients.
    }
  }
  const primary = form ? contacts.get(recipientKey(form.to)) : undefined;
  const greetingIssue =
    form && primary ? outreachGreetingIssue(form.body, primary.name) : '';
  const sent = !!saved?.sentAt;
  const candidates = [...contacts.values()].filter(
    (c) =>
      recipientKey(c.email) !== recipientKey(form?.to || '') &&
      recipientKey(c.email) !== REQUIRED_OUTREACH_CC,
  );
  const dirty =
    !!form &&
    !!saved &&
    (form.to !== saved.to ||
      form.subject !== saved.subject ||
      form.body !== saved.body ||
      cc !== extraCc(saved));
  const ready = drafts.filter((d) => d.status === 'ready' && !d.sentAt).length;
  const sentCount = drafts.filter((d) => d.sentAt).length;
  const held = seeds.filter((s) => s.holdReason).length;
  const filtered = seeds.filter(
    (s) =>
      `${s.agency} ${s.contact.name} ${s.category}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'sent'
          ? !!drafts.find((d) => d.id === s.id)?.sentAt
          : filter === 'held'
            ? !!s.holdReason
            : !s.holdReason &&
              !drafts.find((d) => d.id === s.id)?.sentAt &&
              drafts.find((d) => d.id === s.id)?.status === filter)),
  );
  function choose(next: OutreachDraft) {
    setId(next.id);
    setForm(next);
    setCc(extraCc(next));
    setError('');
    setNotice('');
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch(api, { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw Error(data.error);
        return data;
      })
      .then((data) => {
        setSeeds(data.seeds);
        setDrafts(data.drafts);
        const requested = new URLSearchParams(window.location.search).get(
          'agency',
        );
        const first =
          data.drafts.find((d: OutreachDraft) => d.id === requested) ||
          data.drafts[0];
        if (first) choose(first);
        setLoaded(true);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function select(next: string) {
    if (busy || next === id) return;
    if (dirty && !window.confirm('Discard unsaved changes to this email?'))
      return;
    choose(drafts.find((d) => d.id === next)!);
    window.history.replaceState(
      null,
      '',
      '?agency=' + encodeURIComponent(next),
    );
  }
  function move(step: number) {
    const list = filtered.some((s) => s.id === id) ? filtered : seeds;
    const next = list[list.findIndex((s) => s.id === id) + step];
    if (next) select(next.id);
  }
  function makePrimary(contact: OutreachContact) {
    if (!form || busy || sent) return;
    try {
      const next = promoteOutreachContact(
        { ...form, cc: [REQUIRED_OUTREACH_CC, ...splitCc(cc)] },
        contact.email,
        drafts,
      );
      if (
        primary &&
        !outreachGreetingIssue(form.body, primary.name) &&
        !/^\s*(?:Hi|Hello|Dear)\s+(?:there|all|team|everyone)[,!]/i.test(
          form.body,
        )
      )
        next.body = updateOutreachGreeting(form.body, contact.name);
      setForm(next);
      setCc(extraCc(next));
      setError('');
      setNotice(
        `${contact.name} is now in To. The previous primary contact is in CC. Review the greeting, then save your changes.`,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function persist(
    status: 'draft' | 'ready',
    reset = false,
    advance = false,
  ) {
    if (!form || sent) return;
    if (
      reset &&
      !window.confirm(
        'Restore the original recipients, subject and email? This also returns it to Needs review.',
      )
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch(api, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          version: form.version,
          action: reset ? 'reset' : 'save',
          draft: {
            ...form,
            cc: [REQUIRED_OUTREACH_CC, ...splitCc(cc)],
            status,
          },
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      const updated = drafts.map((d) => (d.id === id ? data.draft : d));
      setDrafts(updated);
      if (data.seeds) setSeeds(data.seeds);
      choose(data.draft);
      setNotice(
        reset
          ? 'Original draft restored.'
          : status === 'ready'
            ? 'Reviewed and ready to send. No email has been sent.'
            : 'Draft saved.',
      );
      if (advance) {
        const next = seeds
          .slice(seeds.findIndex((s) => s.id === id) + 1)
          .find(
            (s) =>
              !s.holdReason &&
              updated.find((d) => d.id === s.id)?.status === 'draft',
          );
        if (next) {
          choose(updated.find((d) => d.id === next.id)!);
          window.history.replaceState(null, '', '?agency=' + next.id);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!saved || dirty || seed?.holdReason || sent || greetingIssue) return;
    try {
      await navigator.clipboard.writeText(
        `To: ${saved.to}\nCc: ${saved.cc.join(', ')}\nSubject: ${saved.subject}\n\n${saved.body}`,
      );
      setNotice('Saved email copied, including To, CC and subject.');
    } catch {
      setError(
        'Clipboard access was unavailable. Use Download .eml, or select and copy the message.',
      );
    }
  }
  async function download(format: 'eml' | 'ready') {
    setError('');
    setBusy(true);
    try {
      const r = await fetch(
        api +
          '?' +
          new URLSearchParams({ format, ...(format === 'eml' ? { id } : {}) }),
        { cache: 'no-store' },
      );
      if (!r.ok) throw Error((await r.json()).error);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'eml' ? id + '-draft.eml' : 'rp-data-reviewed-outreach.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setNotice(
        format === 'eml'
          ? 'Email draft downloaded. Open it in your mail application to review and send.'
          : 'Reviewed drafts exported for Dot. Exporting does not send the emails.',
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const selectedIndex = seeds.findIndex((s) => s.id === id);
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <a className="rp-gallery-brand" href="/admin">
          <span>RP</span> RP Data
        </a>
        <a href="/admin/outreach">
          <ArrowLeft size={16} /> Outreach activity
        </a>
      </header>
      <main className={styles.main}>
        <div className={styles.intro}>
          <div>
            <p className={styles.eyebrow}>
              AGENCY OUTREACH · EMAIL REVIEW
            </p>
            <h1>Make the introduction.</h1>
            <p>
              Review each email, make it yours, then hand the ready drafts to
              Dot.
            </p>
          </div>
          <button
            className={styles.export}
            disabled={!ready || busy || dirty}
            onClick={() => download('ready')}
          >
            <Download size={17} /> Export {ready} ready for Dot
          </button>
        </div>
        <div className={styles.progress}>
          <span>
            <strong>{drafts.length}</strong> agencies
          </span>
          <span>
            <strong>{drafts.length - ready - held - sentCount}</strong> need
            review
          </span>
          {!!held && (
            <span>
              <strong>{held}</strong> preview not ready
            </span>
          )}
          <span className={styles.ready}>
            <Check size={17} />
            <strong>{ready}</strong> ready to send
          </span>
          <span>
            <strong>{sentCount}</strong> sent
          </span>
          <p>
            Saved drafts stay here. Dot can handle sending, bounce checks and
            follow-up in your mailbox.
          </p>
        </div>
        {error && (
          <div role="alert" className={styles.error}>
            {error}
            {!form && (
              <p>
                <a href="/review-access?scope=rp&next=%2Fadmin%2Foutreach%2Fdrafts">
                  Sign in to RP administration
                </a>
              </p>
            )}
          </div>
        )}
        {notice && (
          <div role="status" className={styles.notice}>
            {notice}
          </div>
        )}
        <div className={styles.workspace}>
          <aside className={styles.sidebar} aria-label="Agency email list">
            <label className={styles.search}>
              <Search size={17} />
              <input
                aria-label="Search agencies"
                placeholder="Agency or contact…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label className={styles.filter}>
              Show
              <select
                aria-label="Review status"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">All agencies</option>
                <option value="draft">Needs review</option>
                <option value="ready">Ready to send</option>
                <option value="sent">Sent</option>
                <option value="held">Preview not ready</option>
              </select>
            </label>
            <nav>
              {filtered.map((s) => {
                const d = drafts.find((d) => d.id === s.id);
                return (
                  <button
                    key={s.id}
                    disabled={busy}
                    className={s.id === id ? styles.selected : ''}
                    aria-current={s.id === id ? 'true' : undefined}
                    onClick={() => select(s.id)}
                  >
                    <span className={styles.agencyName}>{s.agency}</span>
                    <small>{s.contact.name}</small>
                    <span
                      className={
                        d?.status === 'ready'
                          ? styles.readyTag
                          : styles.draftTag
                      }
                    >
                      {d?.sentAt
                        ? '✓ Sent'
                        : s.holdReason
                          ? 'Preview not ready'
                          : d?.status === 'ready'
                            ? '✓ Ready'
                            : 'Needs review'}
                    </span>
                  </button>
                );
              })}
            </nav>
            {!!seeds.length && !filtered.length && (
              <p>No agencies match this filter.</p>
            )}
          </aside>
          {!form || !seed ? (
            <section className={styles.paper}>
              <p>
                {error
                  ? 'Unable to load drafts.'
                  : loaded
                    ? 'No email drafts have been imported yet.'
                    : 'Loading your drafts…'}
              </p>
            </section>
          ) : (
            <section className={styles.paper} aria-label="Selected email">
              <div className={styles.paperHead}>
                <div>
                  <p className={styles.eyebrow}>
                    {selectedIndex + 1} OF {seeds.length} · {seed.category}
                  </p>
                  <h2>{seed.agency}</h2>
                  <p>
                    {primary?.name || form.to} ·{' '}
                    {primary?.title || 'Primary contact'}
                  </p>
                </div>
                {!seed.holdReason && (
                  <a
                    href={seed.previewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open preview <ExternalLink size={15} />
                  </a>
                )}
              </div>
              <div className={styles.previewInfo}>
                <span>
                  {seed.holdReason ? (
                    'Sending link and password pending'
                  ) : (
                    <>
                      Agency password <code>{seed.password}</code>
                    </>
                  )}
                </span>
                <span>
                  {seed.priorClient ? 'Prior RP client' : 'Introduction'}
                </span>
              </div>
              {seed.holdReason && (
                <div className={styles.holdNotice} role="note">
                  <strong>Preview not ready</strong>
                  <p>{seed.holdReason}</p>
                  <p>
                    This is a priority follow-up. Sending exports are disabled
                    until the preview is ready.
                  </p>
                </div>
              )}
              {sent && (
                <div className={styles.notice} role="status">
                  Sent{' '}
                  {new Date(saved.sentAt!).toLocaleString('en-US', {
                    timeZone: 'America/Los_Angeles',
                  })}{' '}
                  Pacific.{' '}
                  <a
                    href={saved.outlookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open sent email in Outlook ↗
                  </a>
                </div>
              )}
              <fieldset disabled={busy || sent} className={styles.fields}>
                <div className={styles.primaryContact}>
                  <small>PRIMARY CONTACT · TO</small>
                  <strong>{primary?.name || 'Choose a primary contact'}</strong>
                  <span>{primary?.title || ''}</span>
                  <span>{form.to}</span>
                </div>
                <label>
                  To · Primary contact
                  <input
                    type="email"
                    value={form.to}
                    onChange={(e) => setForm({ ...form, to: e.target.value })}
                    autoComplete="off"
                  />
                </label>
                <div className={styles.ccRequired}>
                  <b>CC</b>
                  <span>{REQUIRED_OUTREACH_CC}</span>
                  <small>Included in every draft and export</small>
                </div>
                <label>
                  Additional CCs
                  <input
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    placeholder="Name <email@example.org>; another@example.org"
                    autoComplete="off"
                  />
                  <small>
                    Separate contacts with commas or semicolons. Saving also
                    adds new recipients to this agency’s contact suggestions.
                  </small>
                </label>
                {!!candidates.length && (
                  <details className={styles.ccOptions}>
                    <summary>Staff contacts for this agency</summary>
                    <p>
                      Choose CC recipients, or make someone the primary contact.
                      The current primary will move to CC.
                    </p>
                    {primary && (
                      <div className={styles.contactRow}>
                        <span>
                          <b>{primary.name}</b> · {primary.title}
                          <small>{primary.email}</small>
                        </span>
                        <span className={styles.readyTag}>Primary · To</span>
                      </div>
                    )}
                    {candidates.map((c) => {
                      const inOther = drafts.find(
                        (d) =>
                          d.id !== id &&
                          [d.to, ...d.cc].some(
                            (e) => recipientKey(e) === recipientKey(c.email),
                          ),
                      );
                      const checked = splitCc(cc).some(
                        (e) => recipientKey(e) === c.email.toLowerCase(),
                      );
                      return (
                        <div key={c.email} className={styles.contactRow}>
                          <label>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!!inOther}
                              onChange={(e) =>
                                setCc(
                                  e.target.checked
                                    ? [...splitCc(cc), c.email].join(', ')
                                    : splitCc(cc)
                                        .filter(
                                          (v) =>
                                            recipientKey(v) !==
                                            c.email.toLowerCase(),
                                        )
                                        .join(', '),
                                )
                              }
                            />
                            <span>
                              <strong>{c.name}</strong> · {c.title}
                              <small>
                                {c.email}
                                {inOther
                                  ? ' · Already selected for ' +
                                    seeds.find((s) => s.id === inOther.id)
                                      ?.agency
                                  : ''}
                                {c.note ? ' · ' + c.note : ''}
                              </small>
                            </span>
                          </label>
                          <button
                            type="button"
                            disabled={!!inOther}
                            aria-label={`Make ${c.name} primary contact`}
                            onClick={() => makePrimary(c)}
                          >
                            Make primary contact
                          </button>
                        </div>
                      );
                    })}
                  </details>
                )}
                <label>
                  Subject
                  <input
                    value={form.subject}
                    maxLength={180}
                    onChange={(e) =>
                      setForm({ ...form, subject: e.target.value })
                    }
                  />
                </label>
                {!!greetingIssue && !sent && (
                  <div className={styles.error} role="alert">
                    <p>{greetingIssue}</p>
                    <button
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          body: updateOutreachGreeting(
                            form.body,
                            primary!.name,
                          ),
                        })
                      }
                    >
                      Use “Hi {outreachFirstName(primary!.name)}”
                    </button>
                  </div>
                )}
                <div className={styles.tabs}>
                  <button
                    type="button"
                    aria-pressed={!edit}
                    onClick={() => setEdit(false)}
                  >
                    Read email
                  </button>
                  <button
                    type="button"
                    aria-pressed={edit}
                    onClick={() => setEdit(true)}
                  >
                    Edit email
                  </button>
                </div>
                {edit ? (
                  <label className={styles.bodyLabel}>
                    Message
                    <textarea
                      value={form.body}
                      onChange={(e) =>
                        setForm({ ...form, body: e.target.value })
                      }
                      spellCheck
                    />
                  </label>
                ) : (
                  <EmailBody text={form.body} />
                )}
              </fieldset>
              <div className={styles.saveBar}>
                <div>
                  <strong>
                    {sent
                      ? 'Sent'
                      : dirty
                        ? 'Unsaved changes'
                        : saved?.status === 'ready'
                          ? 'Ready to send'
                          : seed.holdReason
                            ? 'Preview not ready'
                            : 'Needs review'}
                  </strong>
                  <small>
                    {dirty
                      ? 'Save changes before marking this email ready.'
                      : saved?.updatedAt
                        ? 'Saved ' + new Date(saved.updatedAt).toLocaleString()
                        : 'Original draft · not yet reviewed'}
                  </small>
                </div>
                <button
                  disabled={busy || sent || !dirty}
                  onClick={() => persist('draft')}
                >
                  Save changes
                </button>
                {saved?.status === 'ready' && !dirty ? (
                  <button
                    disabled={busy || sent}
                    onClick={() => persist('draft')}
                  >
                    Return to needs review
                  </button>
                ) : (
                  <>
                    <button
                      className={styles.primary}
                      disabled={
                        busy ||
                        sent ||
                        dirty ||
                        !!seed.holdReason ||
                        !!greetingIssue
                      }
                      onClick={() => persist('ready')}
                    >
                      <Check size={17} /> Mark ready
                    </button>
                    <button
                      disabled={
                        busy ||
                        sent ||
                        dirty ||
                        !!seed.holdReason ||
                        !!greetingIssue
                      }
                      onClick={() => persist('ready', false, true)}
                    >
                      Ready & next <ArrowRight size={15} />
                    </button>
                  </>
                )}
              </div>
              <div className={styles.handoff}>
                <button
                  disabled={
                    busy ||
                    sent ||
                    dirty ||
                    !!seed.holdReason ||
                    !!greetingIssue
                  }
                  onClick={copy}
                >
                  <Copy size={16} /> Copy email
                </button>
                <button
                  disabled={
                    busy ||
                    sent ||
                    dirty ||
                    !!seed.holdReason ||
                    !!greetingIssue
                  }
                  onClick={() => download('eml')}
                >
                  <Mail size={16} /> Download .eml draft
                </button>
                <button
                  disabled={busy || sent}
                  onClick={() => persist('draft', true)}
                >
                  Restore original
                </button>
                <small>
                  These actions do not send email. Use your mail application or
                  Dot to send and monitor delivery.
                </small>
              </div>
              <details className={styles.notes}>
                <summary>Contact sources & agency review notes</summary>
                <p>{seed.contactRecheckNote}</p>
                {seed.contact.source && (
                  <a
                    href={seed.contact.source}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Official contact source ↗
                  </a>
                )}
                {seed.contact.emailSource &&
                  seed.contact.emailSource !== seed.contact.source && (
                    <>
                      {' '}
                      ·{' '}
                      <a
                        href={seed.contact.emailSource}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Email source ↗
                      </a>
                    </>
                  )}
                <p>Internal notes below are not included in the email:</p>
                <ul>
                  {seed.reviewNotes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </details>
              <div className={styles.paging}>
                <button
                  disabled={busy || selectedIndex === 0}
                  onClick={() => move(-1)}
                >
                  <ArrowLeft size={16} /> Previous
                </button>
                <button
                  disabled={busy || selectedIndex === seeds.length - 1}
                  onClick={() => move(1)}
                >
                  Next agency <ArrowRight size={16} />
                </button>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
