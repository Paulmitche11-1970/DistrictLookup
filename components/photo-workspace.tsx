'use client';
import { useEffect, useState, type CSSProperties, type ClipboardEvent } from 'react';
import { ArrowLeft, Check, ClipboardPaste, Download, ImagePlus, Link as LinkIcon, Search, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Portrait } from './official-portrait';
import { defaultPhotoCrop, portraitRatioLabel, type PhotoCrop } from '@/lib/portrait-shape';
import type { PhotoWorkspaceAgency, PhotoSource } from '@/lib/photo-workspace';
import type { Official } from '@/lib/model';
import styles from './photo-workspace.module.css';

type Editor = { agency: PhotoWorkspaceAgency; official: Official; version: string; source: PhotoSource | null };
const endpoint = '/api/admin/photos';
const shape = (ratio: number) => ({ '--official-photo-ratio': ratio } as CSSProperties);
const seat = (agency: PhotoWorkspaceAgency, official: Official) => official.district ? `${agency.districtLabel} ${official.district}` : 'At large';
const sourceUrl = (agency: string, id: string) => endpoint + '?' + new URLSearchParams({ agency, source: id });
async function result(response: Response) {
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Please try again.');
  return data;
}
export default function PhotoWorkspace() {
  const [agencies, setAgencies] = useState<PhotoWorkspaceAgency[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [agencyId, setAgencyId] = useState('');
  const [missingOnly, setMissingOnly] = useState(true);
  const [limit, setLimit] = useState(36);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [crop, setCrop] = useState<PhotoCrop>({ ...defaultPhotoCrop });
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    fetch(endpoint).then(result).then(data => setAgencies(data.agencies))
      .catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);
  const entries = agencies.flatMap(agency => agency.officials.map(official => ({ agency, official })));
  const missing = entries.filter(({ agency, official }) => !agency.sandbox && !official.photo);
  const filtered = entries.filter(({ agency, official }) =>
    (!agencyId ? !agency.sandbox : agency.id === agencyId) &&
    (!missingOnly || !official.photo) &&
    `${agency.name} ${official.name} ${official.title} ${seat(agency, official)}`.toLowerCase().includes(query.toLowerCase().trim()));
  useEffect(() => setLimit(36), [query, agencyId, missingOnly]);
  async function open(agency: PhotoWorkspaceAgency, official: Official) {
    setBusy(true); setError(''); setNotice('');
    try {
      const data: Editor = await result(await fetch(endpoint + '?' + new URLSearchParams({ agency: agency.id, official: official.id })));
      setAgencies(items => items.map(a => a.id === data.agency.id ? data.agency : a));
      setEditor(data); setUrl('');
      setCrop(data.source?.crop ? JSON.parse(data.source.crop) : { ...defaultPhotoCrop });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function importPhoto(file?: File) {
    if (!editor) return;
    setBusy(true); setError('');
    try {
      if (file && file.size > 5 * 1024 * 1024) throw Error('Choose an image smaller than 5 MB.');
      const body = new FormData();
      body.set('agency', editor.agency.id); body.set('official', editor.official.id); body.set('version', editor.version);
      if (file) body.set('photo', file); else body.set('url', url);
      const data = await result(await fetch(endpoint, { method: 'POST', body }));
      setEditor({ ...editor, source: data.source }); setCrop({ ...defaultPhotoCrop });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function pasteImage(event: ClipboardEvent<HTMLDivElement>) {
    if (!editor) return;
    const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'));
    // Let normal text/URL pasting continue in the URL field.
    if (!image) return;
    event.preventDefault();
    if (!busy) void importPhoto(image);
  }
  async function readClipboardImage() {
    if (!editor || busy) return;
    setBusy(true); setError('');
    try {
      if (!navigator.clipboard?.read) throw Error('keyboard-paste');
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(type => ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type));
        if (!type) continue;
        const image = await item.getType(type);
        await importPhoto(new File([image], 'clipboard-photo.' + type.split('/')[1], { type }));
        return;
      }
      setError('No image found on the clipboard. Use “Copy image” on the photo, then paste again. If you copied an image address, paste it into the URL field above.');
    } catch {
      setError('To paste your copied image, press Ctrl+V (⌘V on Mac) while this photo editor is open.');
    } finally { setBusy(false); }
  }
  async function save() {
    if (!editor?.source) return;
    setBusy(true); setError('');
    try {
      const data = await result(await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        action: 'save', agency: editor.agency.id, official: editor.official.id, version: editor.version, source: editor.source.id, crop,
      }) }));
      setAgencies(items => items.map(a => a.id === data.agency.id ? data.agency : a));
      setNotice(`${editor.official.name}’s photo is saved across all four layouts. Prepared preview defaults are updated too.`);
      setEditor(null);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function exportMissing() {
    const cell = (value: string) => '"' + (/^[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';
    const csv = [['Agency', 'Name', 'Title', 'District', 'Photo workspace'], ...missing.map(({ agency, official }) => [agency.name, official.name, official.title, seat(agency, official), window.location.origin + '/admin/photos'])]
      .map(row => row.map(cell).join(',')).join('\r\n');
    const blob = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = blob; link.download = 'RP-Data-missing-photos-' + new Date().toISOString().slice(0, 10) + '.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(blob), 1000);
  }
  return <div className={styles.page}>
    <header className={styles.header}><a href="/admin" className="rp-gallery-brand"><span>RP</span> RP Data</a><a href="/admin"><ArrowLeft size={16} /> Administration</a></header>
    <main className={styles.main}>
      <div className={styles.intro}><div><p className="eyebrow">THE PEOPLE BEHIND THE DISTRICTS</p><h1>Official photos</h1><p>Add a missing face. We’ll match the photo shape to the rest of the board.</p></div>
        <button className="btn" onClick={exportMissing} disabled={loading}><Download size={16} /> Download missing-photo list</button></div>
      <div className={styles.stats} aria-live="polite"><div><strong>{loading ? '—' : missing.length}</strong><span>Photos still needed</span></div><div><strong>{loading ? '—' : new Set(missing.map(e => e.agency.id)).size}</strong><span>Agencies needing photos</span></div><div><strong>4 layouts</strong><span>One photo updates them all</span></div></div>
      <div className={styles.filters}>
        <label className="field"><span><Search size={15} /> Search people or agencies</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, agency, or district…" /></label>
        <label className="field">Agency<select aria-label="Agency" value={agencyId} onChange={e => setAgencyId(e.target.value)}><option value="">All agencies</option>{agencies.map(a => <option key={a.id} value={a.id}>{a.name}{a.sandbox ? ' (test city)' : ''}</option>)}</select></label>
        <label className={styles.toggle}><input type="checkbox" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /> Missing photos only</label>
      </div>
      {notice && <p className={styles.success} role="status"><Check size={18} />{notice}</p>}
      {error && !editor && <p className="notice error" role="alert">{error}</p>}
      <p className="small muted" role="status">{loading ? 'Loading agency rosters…' : `${filtered.length} ${filtered.length === 1 ? 'official' : 'officials'} shown${missingOnly ? ' needing a photo' : ''}.`}</p>
      <div className={styles.grid}>{filtered.slice(0, limit).map(({ agency, official }) => <article className={styles.card} key={agency.id + official.id}>
        <div className={styles.person} style={shape(agency.ratio)}><Portrait official={official} className={styles.thumb} /><div><p className={styles.agency}>{agency.name}</p><h2>{official.name}</h2><p>{official.title} · {seat(agency, official)}</p></div></div>
        <div className={styles.cardActions}>
          <button className="btn" disabled={busy} onClick={() => void open(agency, official)}><ImagePlus size={17} />{official.photo ? 'Replace / adjust photo' : 'Add photo'}</button>
          <a className="btn" href={'https://www.google.com/search?' + new URLSearchParams({ q: `${official.name} ${agency.name}` })} target="_blank" rel="noopener noreferrer" aria-label={`Search Google for ${official.name}, ${agency.name} (opens in a new tab)`}><Search size={16} /> Search Google</a>
        </div>
      </article>)}</div>
      {!loading && !filtered.length && <div className={styles.empty}><Check size={32} /><h2>No missing photos in this selection</h2><p>Clear your search or turn off “Missing photos only” to replace an existing portrait.</p></div>}
      {filtered.length > limit && <button className={'btn ' + styles.more} onClick={() => setLimit(n => n + 36)}>Show more officials</button>}
    </main>
    <Dialog open={!!editor} onOpenChange={open => { if (!open && !busy) { setEditor(null); setError(''); } }}>
      <DialogContent className={styles.dialog} onPaste={pasteImage}>
        <DialogHeader><DialogTitle>{editor ? `Photo for ${editor.official.name}` : 'Official photo'}</DialogTitle><DialogDescription>{editor?.agency.name} · {editor && seat(editor.agency, editor.official)}</DialogDescription></DialogHeader>
        {editor && <>
          <div className={styles.imports}>
            <label className={'btn ' + styles.upload}><Upload size={18} /> Upload photo<input className="sr-only" type="file" aria-label="Upload official photo" disabled={busy} accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => { const file = e.target.files?.[0]; if (file) void importPhoto(file); e.target.value = ''; }} /></label>
            <span className="muted">or</span>
            <form onSubmit={e => { e.preventDefault(); void importPhoto(); }}><label className="sr-only" htmlFor="photo-image-url">Direct image URL</label><input id="photo-image-url" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste a direct image URL" disabled={busy} required /><button className="btn" disabled={busy || !url.trim()}><LinkIcon size={16} /> Load image</button></form>
          </div>
          <p className="small muted">JPG, PNG, WebP or GIF · up to 5 MB. For a URL, use “Copy image address” on the original photo. GIFs use the first frame.</p>
          <button type="button" className={styles.pasteBox} disabled={busy} onClick={() => void readClipboardImage()}>
            <ClipboardPaste size={24} />
            <span><strong>Paste image</strong><span>Copy a photo, then click here or press Ctrl+V (⌘V on Mac).</span></span>
          </button>
          <div className={styles.framing}>
            <div><div className={styles.stage} style={shape(editor.agency.ratio)}><Portrait official={{ ...editor.official,
              ...(editor.source ? { photo: sourceUrl(editor.agency.id, editor.source.id), photoCrop: crop } : {}),
            }} className={styles.preview} /></div><p className={styles.caption}>Agency photo shape: <strong>{portraitRatioLabel(editor.agency.ratio)}</strong>{editor.source && <><br />Source: {editor.source.width} × {editor.source.height} pixels</>}</p></div>
            <div className={styles.controls}>
              <h3>Make it fit</h3><p>The frame matches this agency’s other officials. Adjust the position and zoom to keep the face in view. Photos are cropped, never stretched.</p>
              {(['x', 'y', 'zoom'] as const).map(key => <label className="field" key={key} htmlFor={'photo-' + key}>
                <span>{key === 'x' ? 'Horizontal position' : key === 'y' ? 'Vertical position' : 'Zoom'} <output htmlFor={'photo-' + key}>{key === 'zoom' ? crop[key].toFixed(2) + '×' : Math.round(crop[key] * 100) + '%'}</output></span>
                <input id={'photo-' + key} type="range" min={key === 'zoom' ? 1 : 0} max={key === 'zoom' ? 3 : 1} step="0.01" value={crop[key]} disabled={busy || !editor.source} onChange={e => setCrop({ ...crop, [key]: Number(e.target.value) })} />
              </label>)}
              <button className="btn" disabled={busy || !editor.source} onClick={() => setCrop({ ...defaultPhotoCrop })}>Reset framing</button>
              {editor.source && (Math.min(editor.source.width, editor.source.height) / crop.zoom < 300) && <p className={styles.warning}>This is a small image. It will fit the frame, but a larger original will look sharper.</p>}
              <div className={styles.neighbors} style={shape(editor.agency.ratio)}>{editor.agency.officials.filter(o => o.id !== editor.official.id && o.photo).slice(0, 3).map(o => <div key={o.id}><Portrait official={o} className={styles.neighbor} /><span>{o.name}</span></div>)}</div>
            </div>
          </div>
          <p className={styles.saveNote}>Save updates all four layouts and the prepared preview defaults. Other pending edits and client-supplied photo replacements stay intact. The original remains available here for re-cropping.</p>
          {error && <p className="notice error" role="alert">{error}</p>}
          <div className={styles.actions}><span role="status">{busy ? 'Processing photo…' : ''}</span><button className="btn" disabled={busy} onClick={() => { setEditor(null); setError(''); }}>Cancel</button><button className={'btn ' + styles.save} disabled={busy || !editor.source} onClick={() => void save()}>Save photo to all layouts</button></div>
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
