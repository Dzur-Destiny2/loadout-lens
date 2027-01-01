import { bungieGet, BungieError } from './bungie.js';
import { current } from './session.js';

interface DestinyMembership {
  membershipType: number;
  membershipId: string;
  displayName: string;
  crossSaveOverride: number;
}

interface MembershipsResponse {
  destinyMemberships: DestinyMembership[];
  primaryMembershipId?: string;
}

interface ProfileResponse {
  profile?: {
    data?: {
      userInfo: { bungieGlobalDisplayName?: string; bungieGlobalDisplayNameCode?: number; displayName: string };
      currentGuardianRank?: number;
    };
  };
  characters?: {
    data?: Record<
      string,
      {
        characterId: string;
        classType: number;
        raceType: number;
        light: number;
        emblemBackgroundPath: string;
        dateLastPlayed: string;
      }
    >;
  };
}

const CLASSES = ['Titan', 'Hunter', 'Warlock'];
const RACES = ['Human', 'Awoken', 'Exo'];
const PLATFORMS: Record<number, string> = { 1: 'Xbox', 2: 'PlayStation', 3: 'Steam', 5: 'Stadia', 6: 'Epic', 10: 'Demon', 254: 'Bungie' };

export interface Character {
  id: string;
  className: string;
  race: string;
  light: number;
  emblemBackground: string;
  lastPlayed: string;
}

export interface Account {
  displayName: string;
  platform: string;
  membershipType: number;
  membershipId: string;
  characters: Character[];
  /** For Journeys. Undefined when Bungie leaves it out. */
  guardianRank?: number;
}

/** With cross save on, only one membership is the "real" one. Pick that. */
async function destinyMembership(): Promise<DestinyMembership> {
  const cache = current().cache;
  if (cache.membership) return cache.membership as DestinyMembership;
  const res = await bungieGet<MembershipsResponse>('/User/GetMembershipsForCurrentUser/');
  const all = res.destinyMemberships ?? [];
  const pick =
    all.find((m) => m.membershipId === res.primaryMembershipId) ??
    all.find((m) => m.crossSaveOverride === 0 || m.crossSaveOverride === m.membershipType);
  if (!pick) throw new BungieError('No Destiny 2 account found on this Bungie account.');
  cache.membership = pick;
  return pick;
}

export function clearAccountCache(): void {
  delete current().cache.membership;
}

export async function getAccount(): Promise<Account> {
  const m = await destinyMembership();
  // 100 = profile, 200 = characters
  const profile = await bungieGet<ProfileResponse>(
    `/Destiny2/${m.membershipType}/Profile/${m.membershipId}/?components=100,200`,
  );

  const info = profile.profile?.data?.userInfo;
  const displayName = info?.bungieGlobalDisplayName
    ? `${info.bungieGlobalDisplayName}#${String(info.bungieGlobalDisplayNameCode ?? 0).padStart(4, '0')}`
    : (info?.displayName ?? m.displayName);

  const characters = Object.values(profile.characters?.data ?? {})
    .sort((a, b) => Date.parse(b.dateLastPlayed) - Date.parse(a.dateLastPlayed))
    .map((c) => ({
      id: c.characterId,
      className: CLASSES[c.classType] ?? 'Unknown',
      race: RACES[c.raceType] ?? 'Unknown',
      light: c.light,
      emblemBackground: c.emblemBackgroundPath ? `https://www.bungie.net${c.emblemBackgroundPath}` : '',
      lastPlayed: c.dateLastPlayed,
    }));

  return {
    displayName,
    platform: PLATFORMS[m.membershipType] ?? `Platform ${m.membershipType}`,
    membershipType: m.membershipType,
    membershipId: m.membershipId,
    characters,
    guardianRank: profile.profile?.data?.currentGuardianRank,
  };
}
