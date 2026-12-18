import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { instanceFor } from './instances';

// Server-only preview credentials. These grant no access to live administration.
const prefixes: Record<string, string> = {
  'san-jose-evergreen': 'SJECCD',
  'barstow-college': 'BARSTOW',
  'placer-union-high-school': 'PUHSD',
  'california-city': 'CALCITY',
  'olivenhain-water': 'OMWD',
  galt: 'GALT',
  martinez: 'MARTINEZ',
  arpeeville: 'ARPEEVILLE',
  'solano-county': 'SOLANO',
  'san-mateo': 'SANMATEO',
  burlingame: 'BURLINGAME',
  millbrae: 'MILLBRAE',
  carpinteria: 'CARPINTERIA',
  'diamond-bar': 'DIAMONDBAR',
  'butte-county': 'BUTTE',
  'yolo-county': 'YOLO',
  belmont: 'BELMONT',
  'midpeninsula-water': 'MPWD',
  petaluma: 'PETALUMA',
  'santa-rosa': 'SANTAROSA',
  'imperial-county': 'IMPERIAL',
  'coastside-county-water-district': 'CCWD',
  'belmont-redwood-shores-school-district': 'BRSSD',
  'san-mateo-county-harbor-district': 'SMHARBOR',
  'montara-water-and-sanitary-district': 'MWSD',
  'laguna-niguel': 'LN',
  'valley-water': 'VALLEYWATER',
  'orange-county-education': 'OCBE',
  'santa-ana': 'SANTAANA',
  anaheim: 'ANAHEIM',
  irvine: 'IRVINE',
  'garden-grove': 'GARDENGROVE',
  'coast-community-college-district': 'COAST',
  'rancho-santiago-community-college-district': 'RSCCD',
  'buena-park': 'BUENAPARK',
  fullerton: 'FULLERTON',
  'dana-point': 'DANAPOINT',
  'la-palma': 'LAPALMA',
  placentia: 'PLACENTIA',
  stanton: 'STANTON',
  'lake-forest': 'LAKEFOREST',
  'mission-viejo': 'MISSIONVIEJO',
  'los-alamitos': 'LOSALAMITOS',
  'rancho-santa-margarita': 'RSM',
  'aliso-viejo': 'ALISOVIEJO',
  'laguna-hills': 'LAGUNAHILLS',
  'san-juan-capistrano': 'SJC',
  tustin: 'TUSTIN',
  'anaheim-elementary-school-district': 'AESD',
  'cypress-school-district': 'CYPSD',
  'huntington-beach-city-school-district': 'HBCSD',
  'irvine-unified-school-district': 'IUSD',
  'fullerton-school-district': 'FSD',
  'ocean-view-school-district': 'OVSD',
  'magnolia-school-district': 'MAGSD',
  'santa-ana-unified-school-district': 'SAUSD',
  'tustin-unified-school-district': 'TUSD',
  'anaheim-union-high-school-district': 'AUHSD',
  'saddleback-valley-unified-school-district': 'SVUSD',
  'garden-grove-unified-school-district': 'GGUSD',
  'newport-mesa-unified-school-district': 'NMUSD',
  'la-habra-city-school-district': 'LHCSD',
  'brea-olinda-unified-school-district': 'BOUSD',


  'compton-community-college-district': 'COMPTON',
  'long-beach-community-college-district': 'LBCCD',
  'cabrillo-community-college-district': 'CABRILLO',
  'cerritos-community-college-district': 'CERRITOS',
  'pasadena-area-community-college-district': 'PCC',
  'mt-san-antonio-community-college-district': 'MTSAC',
  'rio-hondo-community-college-district': 'RIOHONDO',
  'coastside-fire-district': 'CFPD',
  'north-coast-county-water-district': 'NCCWD',
  'sequoia-healthcare-district': 'SEQHD',
  'westborough-water-district': 'WWD',
  'foothill-de-anza-community-college-district': 'FHDA',
  'santa-clara-valley-open-space-authority': 'SCVOSA',
  'santa-clara-county': 'SCC',
  'san-jose': 'SJ',
  'gilroy': 'GILROY',
  'cypress': 'CYPRESS',
  'orange': 'ORANGE',
  'grossmont-cuyamaca-community-college-district': 'GCCCD',
  'san-luis-obispo-county-community-college-district-cuesta': 'CUESTA',
  'los-rios-community-college-district': 'LRCCD',
  'poway': 'POWAY',
  'san-marcos': 'SANMARCOS',
  'encinitas': 'ENCINITAS',
  'santee': 'SANTEE',
  'carlsbad': 'CARLSBAD',
  'escondido': 'ESCONDIDO',
  'oceanside': 'OCEANSIDE',
  'el-cajon': 'ELCAJON',
  'southwestern-community-college-district': 'SOUTHWESTERN',
  'ramona-municipal-water-district': 'RAMONA',
  'rincon-del-diablo-municipal-water-district': 'RINCON',
  'vista-fire-protection-district': 'VISTAFIRE',
  'imperial-beach': 'IMPERIALBEACH',
  'national-city': 'NATIONALCITY',
  'solana-beach': 'SOLANABEACH',
  'vista': 'VISTA',
  'san-clemente': 'SANCLEMENTE',
  'costa-mesa': 'COSTAMESA',
  'westminster': 'WESTMINSTER',
  'san-luis-obispo-county': 'SANLUISOBISPOCOUNTY',
  'napa': 'NAPA',
  'napa-county': 'NAPACOUNTY',
  'foster-city': 'FOSTERCITY',
  'redwood-city': 'REDWOODCITY',
  'davis': 'DAVIS',
  'healdsburg': 'HEALDSBURG',
  'sonoma': 'SONOMA',
  'el-cerrito': 'ELCERRITO',
  'novato-fire-protection-district': 'NOVATOFIRE',
  'goleta-water-district': 'GOLETAWATER',
  'humboldt-county': 'HUMBOLDT',
  'siskiyou-county': 'SISKIYOU',
  'los-altos': 'LOSALTOS',
  'cosumnes-community-services-district': 'COSUMNES',
  'sacramento-metropolitan-fire-district': 'METROFIRE',
  'monterey': 'MONTEREY',
  'ojai': 'OJAI',
  'victorville': 'VICTORVILLE',
  'victor-valley-community-college-district': 'VVCCD',
  'san-bernardino-community-college-district': 'SBCCD',
  'inland-empire-utilities-agency': 'IEUA',
  'new-haven-unified-school-district': 'NHUSD',
  'hayward-area-recreation-and-park-district': 'HARD',
  'alameda-county-board-of-education': 'ACOE',
  'parlier': 'PARLIER',
  'sacramento': 'SACRAMENTO',
  'elk-grove': 'ELKGROVE',
  'folsom': 'FOLSOM',
  'coalinga': 'COALINGA',
  'kingsburg': 'KINGSBURG',
  'clovis': 'CLOVIS',
  'fresno': 'FRESNO',
  'central-unified-school-district': 'CENTRALUSD',
  'glenn-county': 'GLENN',
  'long-beach': 'LONGBEACH',
  'modesto': 'MODESTO',
  'oakland': 'OAKLAND',
  'oakland-unified-school-district': 'OUSD',
  'riverside': 'RIVERSIDE',
  'san-diego-county': 'SDCOUNTY',
  'san-luis-obispo-county-board-of-education': 'SLOCOE',
  'los-angeles-county': 'LACOUNTY',
  'placentia-yorba-linda-unified-school-district': 'PYLUSD',
  'capistrano-unified-school-district': 'CAPOUSD',
  'san-bernardino-county': 'SBCOUNTY',
  'clay-joint-elementary-school-district': 'CLAY',
  'riverdale-joint-unified-school-district': 'RIVERDALE',
  'napa-county-board-of-education': 'NCOE',
  'napa-valley-community-college-district': 'NVC',
  'chula-vista': 'CHULA',
  'los-alamitos-unified-school-district': 'LOSALUSD',
  'ventura': 'VENTURA',
  'camarillo': 'CAMARILLO',
  'moorpark': 'MOORPARK',
  'santa-paula': 'SANTAPAULA',
  'simi-valley': 'SIMIVALLEY',
  'thousand-oaks': 'THOUSANDOAKS',
  'calleguas-water': 'CALLEGUAS',
  'pleasant-valley-recreation': 'PVRPD',
  'rancho-simi-recreation': 'RSRPD',
  'visalia': 'VISALIA',
  'porterville': 'PORTERVILLE',
  'tulare-county': 'TULARE',
  'tulare': 'TULARECITY',
  'conejo-recreation': 'CONEJO',
  'casitas-water': 'CASITAS',
  'ojai-unified-school-district': 'OJAIUSD',
  'hueneme-elementary-school-district': 'HUENEME',
  'briggs-elementary-school-district': 'BRIGGS',
  'clovis-unified-school-district': 'CLOVISUSD',
  'fowler-unified-school-district': 'FOWLERUSD',
  'selma-unified-school-district': 'SELMAUSD',
  'washington-unified-school-district-fresno': 'WUSDFresno',
  'fresno-unified-school-district': 'FRESNOUSD',
  'dinuba-unified-school-district': 'DINUBAUSD',
  'dinuba': 'DINUBA',
  'siskiyou-joint-community-college-district': 'SJCCD',
  'nevada-irrigation-district': 'NID',
  'exeter': 'EXETER',
  'claremont': 'CLAREMONT',
  'reedley': 'REEDLEY',
  'newport-beach': 'NEWPORT',
  'orange-unified-school-district': 'OUSD',
  'camrosa-water': 'CAMROSA',
  'lompoc-unified-school-district': 'LUSD',
  'riverside-county-board-of-education': 'RCOE',
  'santa-barbara-unified-school-district': 'SBUSD',
  'santa-maria-joint-union-high-school-district': 'SMJUHSD',
  'glendora': 'GLENDORA',
  'san-dimas': 'SANDIMAS',
  'la-verne': 'LAVERNE',
  'arcadia': 'ARCADIA',
  'lakewood': 'LAKEWOOD',
  'la-mirada': 'LAMIRADA',
  'south-pasadena': 'SOUTHPASADENA',
  'torrance': 'TORRANCE',
  'monterey-park': 'MONTEREYPARK',
  'west-covina': 'WESTCOVINA',
  'duarte': 'DUARTE',
  'lowell-joint-school-district': 'LOWELL',
  'azusa-unified-school-district': 'AZUSAUSD',
  'rowland-unified-school-district': 'ROWLANDUSD',
  'abc-unified-school-district': 'ABCUSD',
  'fullerton-joint-union-high-school-district': 'FJUHSD',
  'ventura-county-board-of-education': 'VCOE',
  'west-sacramento': 'WESTSAC',
  'los-angeles': 'LACITY',
  'san-francisco': 'SF',
  'kern-community-college-district': 'KERNCCD',
};
export const clientPreviewCookie = (id: string) => `client_preview_${id}`;
export function clientPreviewPassword(id: string) {
  if (!instanceFor(id) || !prefixes[id]) return '';
  return (
    process.env[
      'AGENCY_PREVIEW_PASSWORD_' + id.replaceAll('-', '_').toUpperCase()
    ] || prefixes[id] + 'Preview'
  );
}
export function matchesClientPreviewPassword(id: string, password: string) {
  const expected = clientPreviewPassword(id);
  if (!expected || password.length > 128) return false;
  if (matchesStaffPreviewPassword(password)) return true;
  const supplied = Buffer.from(password);
  return (
    !!expected &&
    supplied.length === Buffer.byteLength(expected) &&
    timingSafeEqual(supplied, Buffer.from(expected))
  );
}
export function matchesStaffPreviewPassword(password: string) {
  const expected = process.env.STAFF_PREVIEW_PASSWORD;
  if (!expected || !password || password.length > 128) return false;
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(password), hash(expected));
}
function signature(id: string, expiry: string, staff = false) {
  const secret = process.env.APP_SECRET;
  if (!secret || secret.length < 32 || !clientPreviewPassword(id)) return '';
  if (staff && !process.env.STAFF_PREVIEW_PASSWORD) return '';
  const revision =
    process.env[
      'AGENCY_PREVIEW_REVISION_' + id.replaceAll('-', '_').toUpperCase()
    ] || '1';
  return createHmac('sha256', secret)
    .update(
      `client-preview-editor:v1:${id}:${expiry}:${revision}:${clientPreviewPassword(id)}` +
        (staff ? `:staff:${process.env.STAFF_PREVIEW_PASSWORD}` : ''),
    )
    .digest('hex');
}
export const previewSessionSeconds = 7 * 24 * 60 * 60;
export function createClientPreviewToken(
  id: string,
  now = Date.now(),
  staff = false,
) {
  const expiry = String(now + previewSessionSeconds * 1000);
  const sig = signature(id, expiry, staff);
  if (!sig) throw Error('Preview access is not configured.');
  return `${staff ? 'staff:' : ''}${expiry}:${sig}`;
}
export function validClientPreviewToken(
  id: string,
  token?: string,
  now = Date.now(),
) {
  const parts = (token || '').split(':');
  const staff = parts[0] === 'staff';
  if (parts.length !== (staff ? 3 : 2)) return false;
  const [expiry, supplied] = staff ? parts.slice(1) : parts;
  if (
    !/^\d{13}$/.test(expiry || '') ||
    !/^[a-f0-9]{64}$/.test(supplied || '') ||
    Number(expiry) <= now ||
    Number(expiry) > now + previewSessionSeconds * 1000
  )
    return false;
  const expected = signature(id, expiry, staff);
  return (
    !!expected && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  );
}

export function clientPreviewActivity(
  id: string,
  token?: string,
  now = Date.now(),
) {
  const valid = validClientPreviewToken(id, token, now);
  return {
    valid,
    staff: valid && token!.startsWith('staff:'),
    authId: valid
      ? createHash('sha256').update(`preview-activity:v1:${id}:${token}`).digest('hex')
      : '',
    // The signed expiry binds the password session's original issue time. This
    // also preserves evidence for returning visitors with pre-upgrade cookies.
    passwordAt: valid
      ? Number(token!.split(':').at(-2)) - previewSessionSeconds * 1000
      : 0,
  };
}
