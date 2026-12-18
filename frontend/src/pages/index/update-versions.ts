export interface CoreRelease {
  version: string;
  prerelease: boolean;
}

/** Select current, latest stable, latest prerelease and previous stable, without duplicates. */
export function featuredXrayVersions(releases: CoreRelease[], current: string): CoreRelease[] {
  const unique = Array.from(
    new Map(releases.map((release) => [release.version, release])).values(),
  );
  const result: CoreRelease[] = [];
  const add = (release?: CoreRelease) => {
    if (release && !result.some((item) => item.version === release.version)) result.push(release);
  };
  add(unique.find((release) => release.version === current));
  const stable = unique.filter((release) => !release.prerelease);
  add(stable[0]);
  add(unique.find((release) => release.prerelease));
  add(stable[1]);
  return result;
}

/** Only stable, strictly newer numeric releases qualify for the ordinary updater. */
export function compareReleaseVersions(a: string, b: string): number | undefined {
  const parse = (v: string) => /^(?:core-)?v?(\d+)\.(\d+)\.(\d+)(?:-(\d+))?$/.exec(v);
  const x = parse(a),
    y = parse(b);
  if (!x || !y) return undefined;
  for (let i = 1; i <= 4; i++) {
    const delta = Number(x[i] || 0) - Number(y[i] || 0);
    if (delta) return Math.sign(delta);
  }
  return 0;
}
export function latestStable(releases: CoreRelease[]): string | undefined {
  return releases
    .filter((r) => !r.prerelease && compareReleaseVersions(r.version, r.version) === 0)
    .sort((a, b) => compareReleaseVersions(b.version, a.version) ?? 0)[0]?.version;
}
