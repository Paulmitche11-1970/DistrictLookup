import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { instances, apiPath } from './instances';
import { currentInstance, currentAgencyId, inAgency } from './agency-scope';
import { database, dataDir, state } from './store';
import type { Content, Official } from './model';
import { portraitRatio, type PhotoCrop } from './portrait-shape';
import { photoRectangle, replacePreparedPhoto } from './photo-framing';

export type PhotoWorkspaceAgency = {
  id: string; name: string; kind: string; sandbox: boolean; ratio: number;
  districtLabel: string; website: string; bodyName: string; officials: Official[];
  review?: { checkedAt: string; sourceUrl: string; note: string };
};
const shapes = JSON.parse(readFileSync(path.join(process.cwd(), 'data/portrait-shapes.json'), 'utf8')) as Record<string, { ratio: number }>;
const reviews = JSON.parse(readFileSync(path.join(process.cwd(), 'data/agency-photo-reviews.json'), 'utf8')) as Record<string, PhotoWorkspaceAgency['review']>;
function view(content: Content): PhotoWorkspaceAgency {
  const instance = currentInstance();
  return {
    id: instance.id, name: instance.name, kind: instance.kind,
    sandbox: !!instance.sandbox, districtLabel: instance.districtLabel || 'District',
    website: /^https?:\/\//i.test(content.agency.website || '') ? content.agency.website : '',
    bodyName: instance.bodyName || 'Board members',
    review: reviews[instance.id],
    ratio: portraitRatio({ ...content.agency, sourcePhotoAspectRatio: shapes[instance.id]?.ratio }),
    officials: content.officials.filter(o => !o.vacant && o.name),
  };
}
export function currentPhotoAgency() { return view(state().published); }

// A directory visit must not import every agency's address database. Read only
// the published roster, initializing/migrating a single agency when it is edited.
export function photoWorkspaceAgencies() {
  return instances.map(instance => inAgency(instance.id, () => {
    const filename = path.join(dataDir(), 'district-lookup.sqlite');
    let raw: string | undefined;
    if (existsSync(filename)) {
      const connection = new DatabaseSync(filename, { readOnly: true });
      try { raw = (connection.prepare('SELECT published FROM app_state WHERE id=1').get() as { published: string } | undefined)?.published; }
      finally { connection.close(); }
    }
    raw ||= readFileSync(path.join(process.cwd(), 'data', instance.seedDirectory, 'seed.json'), 'utf8');
    return view(JSON.parse(raw));
  })).sort((a, b) => a.name.localeCompare(b.name));
}
export function photoVersion(official: Official, ratio: number) {
  return createHash('sha256').update(JSON.stringify([
    official.id, official.name, official.district, official.vacant,
    official.photo, official.photoCrop, ratio,
  ])).digest('hex');
}
function sourceTable() {
  const db = database();
  db.exec(`CREATE TABLE IF NOT EXISTS staff_photo_sources (
    id TEXT PRIMARY KEY, official_id TEXT NOT NULL, person TEXT NOT NULL,
    width INTEGER NOT NULL, height INTEGER NOT NULL, created_at TEXT NOT NULL,
    photo TEXT, crop TEXT);
    CREATE INDEX IF NOT EXISTS staff_photo_person ON staff_photo_sources(official_id);`);
  return db;
}
const sourceDirectory = () => path.join(dataDir(), 'photo-sources');
export type PhotoSource = { id: string; official_id: string; person: string; width: number; height: number; created_at: string; photo: string | null; crop: string | null };
const identity = (official: Official) => JSON.stringify([official.id, official.name, official.district]);
export function sourceForOfficial(official: Official) {
  return sourceTable().prepare('SELECT * FROM staff_photo_sources WHERE official_id=? AND person=? AND photo=? ORDER BY created_at DESC LIMIT 1')
    .get(official.id, identity(official), official.photo) as PhotoSource | undefined;
}
export function photoSource(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw Error('Image not found.');
  const row = sourceTable().prepare('SELECT * FROM staff_photo_sources WHERE id=?').get(id) as PhotoSource | undefined;
  if (!row) throw Error('Image not found. Upload it again.');
  return row;
}
export async function readPhotoSource(id: string) {
  photoSource(id);
  return readFile(path.join(sourceDirectory(), id + '.webp'));
}
export async function importPhotoSource(input: Buffer, official: Official) {
  let result;
  try {
    const image = sharp(input, { limitInputPixels: 25_000_000, animated: false, failOn: 'warning' });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'gif', 'webp'].includes(metadata.format || '')) throw Error('Unsupported image.');
    result = await image.rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 95 }).toBuffer({ resolveWithObject: true });
  } catch { throw Error('Use a JPG, PNG, GIF or WebP photo, up to 25 megapixels. A web page link is not an image.'); }
  const db = sourceTable();
  // Discard abandoned imports after two days. Saved originals stay available.
  const abandoned = db.prepare('SELECT id FROM staff_photo_sources WHERE photo IS NULL AND created_at<?').all(new Date(Date.now() - 172800000).toISOString()) as { id: string }[];
  for (const item of abandoned) {
    await unlink(path.join(sourceDirectory(), item.id + '.webp')).catch(() => {});
    db.prepare('DELETE FROM staff_photo_sources WHERE id=? AND photo IS NULL').run(item.id);
  }
  const id = randomBytes(16).toString('hex');
  await mkdir(sourceDirectory(), { recursive: true });
  await writeFile(path.join(sourceDirectory(), id + '.webp'), result.data, { flag: 'wx' });
  db.prepare('INSERT INTO staff_photo_sources(id,official_id,person,width,height,created_at) VALUES(?,?,?,?,?,?)')
    .run(id, official.id, identity(official), result.info.width, result.info.height, new Date().toISOString());
  return photoSource(id);
}
export async function savePreparedPhoto(officialId: string, version: string, sourceId: string, crop: PhotoCrop) {
  const agency = currentPhotoAgency();
  const official = agency.officials.find(o => o.id === officialId);
  if (!official || photoVersion(official, agency.ratio) !== version)
    throw Error('This official or photo shape changed. Close the editor and open it again.');
  const source = photoSource(sourceId);
  if (source.person !== identity(official)) throw Error('This image belongs to a different official.');
  const rectangle = photoRectangle(source.width, source.height, agency.ratio, crop);
  const output = await sharp(await readPhotoSource(sourceId)).extract(rectangle)
    .resize({ width: Math.min(800, rectangle.width), height: Math.max(1, Math.round(Math.min(800, rectangle.width) / agency.ratio)), fit: 'cover' })
    .webp({ quality: 90 }).toBuffer();
  const id = randomBytes(16).toString('hex');
  const photo = apiPath(currentAgencyId()) + '/photos/' + id;
  const filename = path.join(dataDir(), 'uploads', id + '.webp');
  await mkdir(path.dirname(filename), { recursive: true });
  await writeFile(filename, output, { flag: 'wx' });
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const now = new Date().toISOString();
    const latest = currentPhotoAgency();
    const current = latest.officials.find(o => o.id === officialId);
    if (!current || photoVersion(current, latest.ratio) !== version) throw Error('Another photo was saved. Reload before trying again.');
    db.prepare('INSERT INTO photos(id,mime,created_at) VALUES(?,?,?)').run(id, 'image/webp', now);
    for (const table of ['app_state', 'client_preview_state'] as const) {
      if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) continue;
      const row = db.prepare(`SELECT * FROM ${table} WHERE id=1`).get() as { draft: string; published: string; baseline?: string } | undefined;
      if (!row) continue;
      const draft = replacePreparedPhoto(row.draft, current, photo);
      const published = replacePreparedPhoto(row.published, current, photo);
      const baseline = row.baseline === undefined ? undefined : replacePreparedPhoto(row.baseline, current, photo);
      if (draft === row.draft && published === row.published && baseline === row.baseline) continue;
      if (baseline === undefined)
        db.prepare(`UPDATE ${table} SET draft=?,published=?,revision=revision+1,published_revision=revision+1,published_at=? WHERE id=1`).run(draft, published, now);
      else db.prepare(`UPDATE ${table} SET draft=?,published=?,baseline=?,revision=revision+1,published_revision=revision+1,published_at=? WHERE id=1`).run(draft, published, baseline, now);
    }
    db.prepare('UPDATE staff_photo_sources SET photo=?,crop=? WHERE id=?').run(photo, JSON.stringify(crop), sourceId);
    db.prepare('INSERT INTO audit(actor,action,detail,created_at) VALUES(?,?,?,?)')
      .run('RP photo workspace', 'Updated official photo', `${official.name}; matched agency photo shape; saved source ${sourceId}`, now);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    await unlink(filename).catch(() => {});
    throw error;
  }
  return currentPhotoAgency();
}
