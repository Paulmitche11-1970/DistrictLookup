import type { Agency, Content, Official } from './model';
import { agencyLabels } from './agency-labels';
import {
  atLargeOfficials,
  constituencyLabel,
  hasTitle,
  titlesFor,
} from './representation';

const officerRanks: Record<string, number> = {
  mayor: 0,
  president: 0,
  chair: 0,
  chairperson: 0,
  chairman: 0,
  chairwoman: 0,
  'vice mayor': 1,
  'deputy mayor': 1,
  'mayor pro tem': 1,
  'mayor pro tempore': 1,
  'vice president': 1,
  'first vice president': 1,
  'vice chair': 1,
  'vice chairperson': 1,
  'vice chairman': 1,
  'vice chairwoman': 1,
  'second vice president': 2,
  clerk: 3,
  secretary: 3,
  treasurer: 4,
};

function titleRank(title: string) {
  // Match complete titles so former/past presidents and ordinary trustees
  // never acquire an officer rank simply by containing a keyword.
  return Math.min(
    ...title.split(/[/·,&]/).map((part) => {
      const key = part
        .trim()
        .toLowerCase()
        .replace(/[-–—]/g, ' ')
        .replace(
          /^board(?: of (?:directors|trustees|education|supervisors))?\s+/,
          '',
        )
        .replace(/\s+/g, ' ');
      return officerRanks[key] ?? 10;
    }),
  );
}

export function leadershipTitle(official: Official) {
  if (official.vacant) return undefined;
  return titlesFor(official)
    .filter((title) => titleRank(title) < 10)
    .sort((a, b) => titleRank(a) - titleRank(b))[0];
}

export function rosterOfficials(content: Content) {
  const officials = [
    ...atLargeOfficials(content),
    ...content.officials.filter(
      (o) =>
        o.district !== null &&
        content.districtElections?.[o.district]?.status !== 'transition',
    ),
  ];
  if (content.agency.officialSort !== 'title-district') return officials;
  return officials.sort((a, b) => {
    const rank = (o: Official) => titleRank(leadershipTitle(o) || '');
    return (
      rank(a) - rank(b) ||
      (a.district === null
        ? b.district === null
          ? 0
          : -1
        : b.district === null
          ? 1
          : a.district.localeCompare(b.district, undefined, { numeric: true }))
    );
  });
}

export function rosterSeatLabel(
  official: Official,
  agency: Agency,
  presentation = false,
) {
  const seat = presentation
    ? official.district !== null
      ? `${agencyLabels(agency).presentationDistrict} ${official.district}${agency.electionSystem === 'residence-district' ? ' (residence)' : ''}`
      : hasTitle(official, 'Mayor')
        ? 'Mayor'
        : 'At Large'
    : constituencyLabel(official, agency);
  const title =
    agency.officialSort === 'title-district' && leadershipTitle(official);
  if (!title) return seat;
  return `${title} — ${official.district === null ? 'At Large' : seat}`;
}
