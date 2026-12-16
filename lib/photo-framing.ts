import type { Content, Official } from './model';
import type { PhotoCrop } from './portrait-shape';

// Same geometry as object-fit: cover, object-position and transform-origin in
// OfficialPortrait. The browser preview and the saved raster use the same crop.
export function photoRectangle(width: number, height: number, ratio: number, crop: PhotoCrop) {
  if (![width, height, ratio, crop.x, crop.y, crop.zoom].every(Number.isFinite) ||
      width < 1 || height < 1 || ratio < 0.4 || ratio > 2.5 ||
      crop.x < 0 || crop.x > 1 || crop.y < 0 || crop.y > 1 || crop.zoom < 1 || crop.zoom > 3)
    throw Error('Invalid photo framing.');
  const w = Math.max(1, Math.min(width, Math.round(Math.min(width, height * ratio) / crop.zoom)));
  const h = Math.max(1, Math.min(height, Math.round(Math.min(height, width / ratio) / crop.zoom)));
  return { left: Math.round((width - w) * crop.x), top: Math.round((height - h) * crop.y), width: w, height: h };
}
export function samePhotoPerson(a: Official, b: Official) {
  return a.id === b.id && a.name === b.name && a.district === b.district && !a.vacant && !b.vacant;
}
export function replacePreparedPhoto(raw: string, before: Official, photo: string) {
  const content = JSON.parse(raw) as Content;
  const official = content.officials.find(o => samePhotoPerson(o, before));
  // Keep client-supplied replacements and newly elected successors intact.
  if (!official || official.photo !== before.photo ||
      JSON.stringify(official.photoCrop) !== JSON.stringify(before.photoCrop)) return raw;
  official.photo = photo;
  official.photoCrop = { x: 0.5, y: 0.5, zoom: 1 };
  return JSON.stringify(content);
}
