import { expect, test } from 'vitest';
import { featuredXrayVersions } from '@/pages/index/update-versions';

test('featured releases include current, latest stable, latest preview, previous stable without duplicates', () => {
  const releases = [
    { version: 'v1.4.0', prerelease: true },
    { version: 'v1.3.0', prerelease: false },
    { version: 'v1.2.0', prerelease: false },
    { version: 'v1.1.0', prerelease: false },
  ];
  expect(featuredXrayVersions(releases, 'v1.1.0').map(x => x.version)).toEqual(['v1.1.0', 'v1.3.0', 'v1.4.0', 'v1.2.0']);
  expect(featuredXrayVersions(releases, 'v1.3.0').map(x => x.version)).toEqual(['v1.3.0', 'v1.4.0', 'v1.2.0']);
});
