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
  const [view, setView] = useState<'agencies' | 'people'>('agencies');
  const [minimumMissing, setMinimumMissing] = useState(2);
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
  const agencyGroups = agencies.map(agency => ({ agency, missing: agency.officials.filter(o => !o.photo) }))
    .filter(({ agency, missing }) => (!agencyId ? !agency.sandbox : agency.id === agencyId) && missing.length >= minimumMissing &&
      `${agency.name} ${missing.map(o => `${o.name} ${o.title} ${seat(agency, o)}`).join(' ')}`.toLowerCase().includes(query.toLowerCase().trim()))
    .sort((a, b) => b.missing.length - a.missing.length || a.agency.name.localeCompare(b.agency.name));
  useEffect(() => setLimit(36), [query, agencyId, missingOnly, view, minimumMissing]);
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
    const csv = [['Agency', 'Name', 'Title', 'District', 'Last photo review', 'Review notes', 'Official board or council page', 'Photo workspace'], ...missing.map(({ agency, official }) => [agency.name, official.name, official.title, seat(agency, official), agency.review?.checkedAt || '', agency.review?.note || '', agency.review?.sourceUrl || '', window.location.origin + '/admin/photos'])]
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
      <div className={styles.viewSwitch} role="group" aria-label="Photo workspace view">
        <button type="button" aria-pressed={view === 'agencies'} onClick={() => setView('agencies')}>By agency</button>
        <button type="button" aria-pressed={view === 'people'} onClick={() => setView('people')}>By person</button>
      </div>
      <div className={styles.filters}>
        <label className="field"><span><Search size={15} /> Search people or agencies</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, agency, or district…" /></label>
        <label className="field">Agency<select aria-label="Agency" value={agencyId} onChange={e => setAgencyId(e.target.value)}><option value="">All agencies</option>{agencies.map(a => <option key={a.id} value={a.id}>{a.name}{a.sandbox ? ' (test city)' : ''}</option>)}</select></label>
        {view === 'people' ? <label className={styles.toggle}><input type="checkbox" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /> Missing photos only</label>
          : <label className="field">Photos missing<select aria-label="Minimum missing photos" value={minimumMissing} onChange={e => setMinimumMissing(Number(e.target.value))}><option value={1}>1 or more</option><option value={2}>2 or more</option><option value={3}>3 or more</option><option value={5}>5 or more</option></select></label>}
      </div>
      {notice && <p className={styles.success} role="status"><Check size={18} />{notice}</p>}
      {error && !editor && <p className="notice error" role="alert">{error}</p>}
      <p className="small muted" role="status">{loading ? 'Loading agency rosters…' : view === 'agencies'
        ? `${agencyGroups.length} ${agencyGroups.length === 1 ? 'agency' : 'agencies'} with ${minimumMissing} or more missing photos. Largest photo gaps first.`
        : `${filtered.length} ${filtered.length === 1 ? 'official' : 'officials'} shown${missingOnly ? ' needing a photo' : ''}.`}</p>
      {view === 'agencies' ? <>
        <div className={styles.agencyGrid}>{agencyGroups.slice(0, limit).map(({ agency, missing }) => <article className={styles.agencyCard} key={agency.id}>
          <div className={styles.agencyHeading}><h2>{agency.name}</h2><span className={styles.missingBadge}>{missing.length} of {agency.officials.length} photos needed</span></div>
          {agency.review && <div className={styles.review}><strong>Photo review · {agency.review.checkedAt}</strong><p>{agency.review.note}</p><a href={agency.review.sourceUrl} target="_blank" rel="noopener noreferrer">Official board / council page ↗</a></div>}
          <ul className={styles.missingPeople}>{missing.map(official => <li key={official.id}><div><strong>{official.name}</strong><span>{official.title} · {seat(agency, official)}</span></div>
            <button className="btn" disabled={busy} onClick={() => void open(agency, official)} aria-label={`Add photo for ${official.name}, ${agency.name}`}><ImagePlus size={16} /> Add photo</button>
          </li>)}</ul>
          <div className={styles.cardActions}>
            <a className="btn" href={'https://www.google.com/search?' + new URLSearchParams({ q: `${agency.name} ${agency.bodyName} photos` })} target="_blank" rel="noopener noreferrer"><Search size={16} /> Find board photos</a>
            {agency.website && <a className="btn" href={agency.website} target="_blank" rel="noopener noreferrer">Agency website ↗</a>}
            <button className="btn" onClick={() => { setAgencyId(agency.id); setQuery(''); setMissingOnly(false); setView('people'); }}>View all officials</button>
          </div>
        </article>)}</div>
        {!loading && !agencyGroups.length && <div className={styles.empty}><Check size={32} /><h2>No agencies match these filters</h2><p>Try “1 or more” missing photos, clear your search, or choose “By person” to view existing portraits.</p></div>}
        {agencyGroups.length > limit && <button className={'btn ' + styles.more} onClick={() => setLimit(n => n + 36)}>Show more agencies</button>}
      </> : <>
      <div className={styles.grid}>{filtered.slice(0, limit).map(({ agency, official }) => <article className={styles.card} key={agency.id + official.id}>
        <div className={styles.person} style={shape(agency.ratio)}><Portrait official={official} className={styles.thumb} /><div><p className={styles.agency}>{agency.name}</p><h2>{official.name}</h2><p>{official.title} · {seat(agency, official)}</p></div></div>
        <div className={styles.cardActions}>
          <button className="btn" disabled={busy} onClick={() => void open(agency, official)}><ImagePlus size={17} />{official.photo ? 'Replace / adjust photo' : 'Add photo'}</button>
          <a className="btn" href={'https://www.google.com/search?' + new URLSearchParams({ q: `${official.name} ${agency.name}` })} target="_blank" rel="noopener noreferrer" aria-label={`Search Google for ${official.name}, ${agency.name} (opens in a new tab)`}><Search size={16} /> Search Google</a>
        </div>
      </article>)}</div>
      {!loading && !filtered.length && <div className={styles.empty}><Check size={32} /><h2>No missing photos in this selection</h2><p>Clear your search or turn off “Missing photos only” to replace an existing portrait.</p></div>}
      {filtered.length > limit && <button className={'btn ' + styles.more} onClick={() => setLimit(n => n + 36)}>Show more officials</button>}
      </>}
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
