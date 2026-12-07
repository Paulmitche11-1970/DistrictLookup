'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { designs } from '@/lib/designs';
export function ImplementationForm({
  agency,
  revision,
  initialLayout,
}: {
  agency: string;
  revision: number;
  initialLayout: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestKey, setRequestKey] = useState('');
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    const key = requestKey || crypto.randomUUID();
    setRequestKey(key);
    try {
      const result = await fetch('/api/implementation/' + agency, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...Object.fromEntries(data),
          requestKey: key,
          revision,
        }),
      });
      if (!result.ok)
        throw new Error(
          (await result.json()).error || 'Unable to submit. Please try again.',
        );
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form className="implementation-form" onSubmit={submit}>
      <fieldset className="implementation-card">
        <legend>1 · Choose your experience</legend>
        <label className="field">
          Preferred layout
          <select name="layout" defaultValue={initialLayout}>
            {designs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          How would you like to use it?
          <select name="delivery" defaultValue="both">
            <option value="both">
              Both an embed code and a dedicated link
            </option>
            <option value="embed">Embedded in our website</option>
            <option value="hosted">A dedicated link hosted by RP</option>
            <option value="help">Help us decide</option>
          </select>
        </label>
        <label className="field">
          Adjustments, timing, or features you’d like
          <textarea name="notes" rows={4} maxLength={4000} />
        </label>
        <p className="small muted">
          We’ll save a copy of your current preview (revision {revision}) with
          this request so your choices are clear.
        </p>
      </fieldset>
      <fieldset className="implementation-card">
        <legend>2 · Who should we work with?</legend>
        <div className="implementation-grid">
          <label className="field">
            Your name
            <input
              name="name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={150}
            />
          </label>
          <label className="field">
            Your title
            <input
              name="title"
              autoComplete="organization-title"
              required
              minLength={2}
              maxLength={150}
            />
          </label>
          <label className="field">
            Work email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={250}
            />
          </label>
          <label className="field">
            Phone (optional)
            <input name="phone" autoComplete="tel" maxLength={80} />
          </label>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? 'Submitting…' : 'Confirm selection & request implementation'}
      </button>
    </form>
  );
}
