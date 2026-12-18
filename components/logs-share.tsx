'use client';
import { useState } from 'react';
export function LogsShare({
  initial,
}: {
  initial: { active: boolean; createdAt: string | null };
}) {
  const [status, setStatus] = useState(initial);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function change(method: 'POST' | 'DELETE') {
    if (
      status.active &&
      !window.confirm(
        method === 'POST'
          ? 'Replace Dot’s access link? The previous link will stop working.'
          : 'Disable Dot’s activity access link?',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/logs-share', { method });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || 'Could not update activity access.');
      setStatus(data);
      setLink(data.path ? location.origin + data.path : '');
      setMessage(
        data.path
          ? 'Copy this link now. Only its secure hash is saved; you can replace the link later.'
          : 'Activity access disabled.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not update activity access.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="logs-panel" aria-label="Dot activity access">
      <h2>Dot’s read-only activity link</h2>
      <p>
        Share a private link without a password. It opens only agency activity,
        with a JSON feed for regular checks. It cannot open administration,
        drafts or contact lists.
      </p>
      <p className="logs-note">
        {status.active
          ? `Active · Created ${new Date(status.createdAt!).toLocaleDateString('en-US')}`
          : 'No activity access link is active.'}{' '}
        Replacing or disabling the link immediately revokes the old one.
      </p>
      <div className="logs-actions">
        <button className="btn" disabled={busy} onClick={() => change('POST')}>
          {status.active ? 'Replace access link' : 'Create access link'}
        </button>
        {status.active && (
          <button
            className="btn"
            disabled={busy}
            onClick={() => change('DELETE')}
          >
            Disable access link
          </button>
        )}
      </div>
      {link && (
        <label className="field">
          Private activity link
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <a href={link} target="_blank" rel="noreferrer">
            Open activity view
          </a>
        </label>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
