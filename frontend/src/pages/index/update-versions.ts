export interface CoreRelease {
  version: string;
  prerelease: boolean;
}

/** Select current, latest stable, latest prerelease and previous stable, without duplicates. */
export function featuredXrayVersions(releases: CoreRelease[], current: string): CoreRelease[] {
  const unique = Array.from(new Map(releases.map(release => [release.version, release])).values());
  const result: CoreRelease[] = [];
  const add = (release?: CoreRelease) => {
    if (release && !result.some(item => item.version === release.version)) result.push(release);
  };
  add(unique.find(release => release.version === current));
  const stable = unique.filter(release => !release.prerelease);
  add(stable[0]);
  add(unique.find(release => release.prerelease));
  add(stable[1]);
  return result;
}
