import { lookup } from 'node:dns/promises';
import { isIP, BlockList } from 'node:net';
import http from 'node:http';
import https from 'node:https';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const blocked = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10],
  ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) blocked.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
] as const) blocked.addSubnet(address, prefix, 'ipv6');

export function publicPhotoAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  // Only global unicast IPv6. This also excludes mapped IPv4, loopback,
  // unique-local, link-local and multicast addresses.
  if (family === 6 && /^[23][0-9a-f]{3}:/i.test(address))
    return !blocked.check(address, 'ipv6');
  return false;
}
export function photoUrl(value: string) {
  if (value.length > 4096) throw Error('That image URL is too long.');
  let url: URL;
  try { url = new URL(value); } catch { throw Error('Enter a complete https:// image URL.'); }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      (url.port && !['443', '80'].includes(url.port)) ||
      hostname === 'localhost' || hostname.endsWith('.localhost') ||
      (isIP(hostname) && !publicPhotoAddress(hostname)))
    throw Error('Use a publicly accessible image URL.');
  return url;
}

// Resolve and pin each connection; never fetch again with an unchecked DNS
// lookup. Every redirect receives the same validation, limits and deadline.
export async function downloadPhoto(value: string): Promise<Buffer> {
  const deadline = Date.now() + 15_000;
  let url = photoUrl(value);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const addresses = await Promise.race([
      lookup(hostname, { all: true, order: 'verbatim' }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error('Image server timed out.')), Math.max(1, deadline - Date.now())); }),
    ]).finally(() => clearTimeout(timer));
    if (!addresses.length || addresses.some(a => !publicPhotoAddress(a.address)))
      throw Error('Use a publicly accessible image URL.');
    const address = addresses[0];
    const result = await new Promise<Buffer | URL>((resolve, reject) => {
      const request = (url.protocol === 'https:' ? https : http).get(url, {
        agent: false,
        family: address.family,
        lookup: (_name, _options, callback) => callback(null, address.address, address.family),
        headers: { Accept: 'image/jpeg, image/png, image/webp, image/gif', 'User-Agent': 'RPData-Photo-Import/1.0' },
      }, response => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode || 0)) {
          response.destroy();
          try {
            if (!response.headers.location) throw Error('Image redirect has no destination.');
            resolve(photoUrl(new URL(response.headers.location, url).href));
          } catch (e) { reject(e); }
          return;
        }
        if (response.statusCode !== 200) {
          response.destroy(); reject(Error('That image could not be downloaded. Try uploading the file instead.')); return;
        }
        if (Number(response.headers['content-length']) > MAX_PHOTO_BYTES) {
          response.destroy(); reject(Error('Choose an image smaller than 5 MB.')); return;
        }
        const chunks: Buffer[] = []; let bytes = 0;
        response.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > MAX_PHOTO_BYTES) {
            response.destroy(); reject(Error('Choose an image smaller than 5 MB.'));
          } else chunks.push(chunk);
        });
        response.on('end', () => resolve(Buffer.concat(chunks)));
        response.on('error', reject);
      });
      const timeout = setTimeout(() => request.destroy(Error('Image server timed out.')), Math.max(1, deadline - Date.now()));
      request.on('close', () => clearTimeout(timeout));
      request.on('error', reject);
    });
    if (Buffer.isBuffer(result)) return result;
    url = result;
  }
  throw Error('That image URL redirects too many times. Try uploading the file instead.');
}
