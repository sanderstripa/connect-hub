import { expect, test } from 'vitest';
import { featuredXrayVersions } from '@/pages/index/update-versions';

test('featured releases include current, latest stable, latest preview, previous stable without duplicates', () => {
  const releases = [
    { version: 'v1.4.0', prerelease: true },
    { version: 'v1.3.0', prerelease: false },
    { version: 'v1.2.0', prerelease: false },
    { version: 'v1.1.0', prerelease: false },
  ];
  expect(featuredXrayVersions(releases, 'v1.1.0').map((x) => x.version)).toEqual([
    'v1.1.0',
    'v1.3.0',
    'v1.4.0',
    'v1.2.0',
  ]);
  expect(featuredXrayVersions(releases, 'v1.3.0').map((x) => x.version)).toEqual([
    'v1.3.0',
    'v1.4.0',
    'v1.2.0',
  ]);
});

import { compareReleaseVersions, latestStable } from '@/pages/index/update-versions';
test('ordinary update selects only newest stable releases and never offers downgrades', () => {
  expect(
    latestStable([
      { version: 'v1.1.0', prerelease: false },
      { version: 'v2.0.0', prerelease: true },
      { version: 'v1.10.0', prerelease: false },
    ]),
  ).toBe('v1.10.0');
  expect(compareReleaseVersions('core-v0.7.2', 'core-v0.7.1')).toBe(1);
  expect(compareReleaseVersions('v0.5.2-2', 'v0.5.2-1')).toBe(1);
  expect(compareReleaseVersions('v1.0.0', 'v2.0.0')).toBe(-1);
  expect(compareReleaseVersions('v1.0.0', 'unknown')).toBeUndefined();
});
