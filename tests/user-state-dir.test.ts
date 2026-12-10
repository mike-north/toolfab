/** The CLI and bundled hooks must agree on the user's configuration root on every platform. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { _userStateDir } from '../packages/toolfab/src/lib/scope.js';
import { userStateDir } from '../plugins/toolfab/src/user-state-dir.ts';

it('documents the state layout and the retained same-file guard', () => {
  const registration = readFileSync('docs/toolfab/registration-emission.md', 'utf8');
  const stagedLive = readFileSync('docs/toolfab/staged-live-split.md', 'utf8');
  expect(registration).not.toContain('$HOME`-rooted sessions resolve the two registries to one file');
  expect(stagedLive).toMatch(/user tools from the legacy directory.*re-draft/is);
});

describe.each([['CLI', _userStateDir], ['hooks', userStateDir]] as const)('%s user state directory', (_component, resolveState) => {
  it.each([
    { home: '/home/person', env: { XDG_CONFIG_HOME: '/config' }, platform: 'linux', expected: '/config/toolfab' },
    { home: '/home/person', env: { XDG_CONFIG_HOME: 'relative/config' }, platform: 'linux', expected: '/home/person/.config/toolfab' },
    { home: 'C:\\Users\\person', env: { XDG_CONFIG_HOME: 'D:\\config', APPDATA: 'C:\\Roaming' }, platform: 'win32', expected: 'D:\\config\\toolfab' },
    { home: 'C:\\Users\\person', env: { XDG_CONFIG_HOME: 'relative', APPDATA: 'C:\\Roaming' }, platform: 'win32', expected: 'C:\\Roaming\\toolfab' },
    { home: 'C:\\Users\\person', env: {}, platform: 'win32', expected: 'C:\\Users\\person\\.config\\toolfab' },
    { home: 'C:\\Users\\person', env: { APPDATA: 'relative' }, platform: 'win32', expected: 'C:\\Users\\person\\.config\\toolfab' },
    { home: 'C:\\Users\\person', env: { XDG_CONFIG_HOME: '\\config', APPDATA: 'D:\\Roaming' }, platform: 'win32', expected: 'D:\\Roaming\\toolfab' },
    { home: 'C:\\Users\\person', env: { XDG_CONFIG_HOME: 'D:config', APPDATA: '/roaming' }, platform: 'win32', expected: 'C:\\Users\\person\\.config\\toolfab' },
    { home: 'C:\\Users\\person', env: { XDG_CONFIG_HOME: '\\\\server\\share\\config' }, platform: 'win32', expected: '\\\\server\\share\\config\\toolfab' },
    { home: '/home/person', env: { APPDATA: '/roaming' }, platform: 'darwin', expected: '/home/person/.config/toolfab' },
    { home: '/home/person', env: {}, platform: 'linux', expected: '/home/person/.config/toolfab' },
  ] as const)('selects $expected on $platform for $env', ({ home, env, platform, expected }) => {
    expect(resolveState(home, env, platform)).toBe(expected);
  });
});
