import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
	locateWindowDesktopRoot,
	parseReadyRecord,
	parseReleasePointer,
	readFallbackFromVersion,
	resolveOpeningVersion,
	resolvePosixReleaseStoreRoot,
	resolveWindowInstallOffer,
	resolveWindowSwitchTarget,
	type WindowStoreReading,
} from '../window-update-offer';

const ROOT = 'C:\\Users\\a\\AppData\\Local\\Programs\\Orchbee\\desktop';
const STORE = '/Users/a/.local/share/orchbee';

function locate(executablePath: string, overrides: { development?: boolean } = {}) {
	return locateWindowDesktopRoot({
		development: overrides.development ?? false,
		executablePath,
		ownVersion: '0.2.0',
		platform: 'win32',
		storeRoot: null,
	});
}

function locateMac(executablePath: string, storeRoot: string | null = STORE) {
	return locateWindowDesktopRoot({
		development: false,
		executablePath,
		ownVersion: '0.2.0',
		platform: 'darwin',
		storeRoot,
	});
}

describe('locateWindowDesktopRoot', () => {
	it('finds desktop\\ only for a window in the version folder of its own version', () => {
		expect(locate(`${ROOT}\\versions\\0.2.0\\orchbee-desktop.exe`)).toBe(ROOT);
		expect(locate(`${ROOT.toUpperCase()}\\VERSIONS\\0.2.0\\orchbee-desktop.exe`)).toBe(
			ROOT.toUpperCase(),
		);
	});

	it('never offers from a flat layout, another version folder, a build folder, or a development build', () => {
		expect(locate(`${ROOT}\\orchbee-desktop.exe`)).toBeNull();
		expect(locate(`${ROOT}\\versions\\0.1.0\\orchbee-desktop.exe`)).toBeNull();
		expect(locate('C:\\src\\orchbee\\apps\\desktop\\out\\0.2.0\\orchbee-desktop.exe')).toBeNull();
		expect(locate('C:\\elsewhere\\versions\\0.2.0\\orchbee-desktop.exe')).toBeNull();
		expect(locate('versions\\0.2.0\\orchbee-desktop.exe')).toBeNull();
		expect(
			locate(`${ROOT}\\versions\\0.2.0\\orchbee-desktop.exe`, { development: true }),
		).toBeNull();
	});

	// The macOS launcher replaces the bundle the window runs from, so the rule decides what it renames.
	it('on macOS reads the store for a window in any application bundle outside the store', () => {
		expect(locateMac('/Applications/Orchbee.app/Contents/MacOS/Orchbee')).toBe(`${STORE}/desktop`);
		expect(locateMac('/Users/a/Applications/Orchbee Test.app/Contents/MacOS/Orchbee Test')).toBe(
			`${STORE}/desktop`,
		);
	});

	it('on macOS never offers outside a bundle, without a store root, or from the store’s own copies', () => {
		expect(locateMac('/Applications/Orchbee')).toBeNull();
		expect(locateMac('/Applications/Orchbee.app/Contents/Resources/Orchbee')).toBeNull();
		expect(locateMac('/Applications/Orchbee.app/Contents/MacOS/Orchbee', null)).toBeNull();
		expect(
			locateMac(`${STORE}/desktop/versions/0.2.0/Orchbee.app/Contents/MacOS/Orchbee`),
		).toBeNull();
		expect(
			locateMac(`${STORE.toUpperCase()}/DESKTOP/versions/0.2.0/Orchbee.app/Contents/MacOS/Orchbee`),
		).toBeNull();
	});
});

describe('locateWindowDesktopRoot on Linux', () => {
	const store = '/home/a/.local/share/orchbee';
	const locateLinux = (executablePath: string) =>
		locateWindowDesktopRoot({
			development: false,
			executablePath,
			ownVersion: '0.2.0',
			platform: 'linux',
			storeRoot: store,
		});

	// The AppImage and the Debian package relaunch through the store's entry.
	it('reads its own version folder’s desktop, or the store’s from outside the store', () => {
		expect(locateLinux('/opt/orchbee/orchbee-desktop')).toBe(`${store}/desktop`);
		expect(locateLinux(`${store}/desktop/versions/0.2.0/orchbee-desktop`)).toBe(`${store}/desktop`);
		expect(locateLinux('/srv/o/desktop/versions/0.2.0/orchbee-desktop')).toBe('/srv/o/desktop');
		expect(locateLinux('/tmp/.mount_Orchbe1/orchbee-desktop')).toBe(`${store}/desktop`);
	});

	it('never offers from another place inside the store’s desktop', () => {
		expect(locateLinux(`${store}/desktop/versions/0.1.0/orchbee-desktop`)).toBeNull();
		expect(locateLinux(`${store}/desktop/orchbee-desktop`)).toBeNull();
		expect(locateLinux('orchbee-desktop')).toBeNull();
	});
});

describe('resolvePosixReleaseStoreRoot', () => {
	it('follows the Client’s rule and refuses what it refuses', () => {
		expect(resolvePosixReleaseStoreRoot({ HOME: '/Users/a' }, 'orchbee')).toBe(STORE);
		expect(resolvePosixReleaseStoreRoot({ HOME: '/Users/a' }, 'ob-test-0123456789abcdef')).toBe(
			'/Users/a/.local/share/ob-test-0123456789abcdef',
		);
		expect(
			resolvePosixReleaseStoreRoot({ HOME: '/Users/a', ORCHBEE_INSTALL_DIR: '/opt/ob' }, 'orchbee'),
		).toBe('/opt/ob');
		for (const configured of ['relative', '/a/../b', '/a/./b', '/a:b', '/a$b', '/a\nb']) {
			expect(
				resolvePosixReleaseStoreRoot({ ORCHBEE_INSTALL_DIR: configured }, 'orchbee'),
			).toBeNull();
		}
		expect(resolvePosixReleaseStoreRoot({}, 'orchbee')).toBeNull();
	});
});

describe('readFallbackFromVersion', () => {
	it('reads the version a fallback start came back from, and nothing else', () => {
		expect(readFallbackFromVersion(['orchbee-desktop.exe', '--fallback-from=0.3.0'])).toBe('0.3.0');
		// A launcher up to 0.1.0-beta.24 sends the earlier spelling.
		expect(readFallbackFromVersion(['orchbee-desktop.exe', '--fallback-from-v1=0.3.0'])).toBe(
			'0.3.0',
		);
		expect(readFallbackFromVersion(['orchbee-desktop.exe'])).toBeNull();
		expect(readFallbackFromVersion(['--fallback-from=not-a-version'])).toBeNull();
		expect(readFallbackFromVersion(['--fallback-from=0.3.0+build'])).toBeNull();
	});
});

/** The pointer samples every reader of the format shares (`crates/release-records`). */
const POINTER_SAMPLES = z
	.strictObject({
		cases: z.array(
			z.strictObject({
				active: z.string().nullable(),
				held: z.array(z.string()),
				name: z.string(),
				opening: z.strictObject({ installed: z.boolean(), version: z.string() }).optional(),
				pointer: z.unknown().optional(),
				text: z.string().optional(),
			}),
		),
	})
	.parse(
		JSON.parse(
			readFileSync(
				new URL('../../../../../../crates/release-records/fixtures/pointers.json', import.meta.url),
				'utf8',
			),
		),
	).cases;

describe('parseReleasePointer', () => {
	it.each(POINTER_SAMPLES)('reads "$name" as the release records crate does', (sample) => {
		const pointer = parseReleasePointer(sample.text ?? JSON.stringify(sample.pointer));
		expect(pointer?.active ?? null).toBe(sample.active);
		expect(pointer?.held ?? []).toEqual(sample.held);
		expect(pointer?.opening ?? undefined).toEqual(sample.opening);
	});

	it('holds back only versions above the active one', () => {
		const pointer = {
			active: { manifest: 'a'.repeat(64), product: '0.3.0' },
			extensions: {
				fallback: {
					held: ['0.2.0', '0.4.0'],
					move: { back: true, entry: { manifest: 'a'.repeat(64), product: '0.3.0' } },
				},
			},
			version: 1,
		};
		expect(parseReleasePointer(JSON.stringify(pointer))?.held).toEqual(['0.4.0']);
	});
});

describe('parseReadyRecord', () => {
	const entry = (product: string) => ({ manifest: 'b'.repeat(64), product });

	it('reads the ready version and whether its window part is staged', () => {
		expect(parseReadyRecord(JSON.stringify({ ready: entry('0.3.0'), version: 1 }))).toEqual({
			version: '0.3.0',
			window: false,
		});
		expect(
			parseReadyRecord(
				JSON.stringify({ ready: entry('0.3.0'), version: 1, window: entry('0.3.0') }),
			),
		).toEqual({ version: '0.3.0', window: true });
	});

	it('reads nothing from a window part of another version, another member, or another format', () => {
		expect(
			parseReadyRecord(
				JSON.stringify({ ready: entry('0.3.0'), version: 1, window: entry('0.2.0') }),
			),
		).toBeNull();
		expect(
			parseReadyRecord(JSON.stringify({ other: 1, ready: entry('0.3.0'), version: 1 })),
		).toBeNull();
		expect(parseReadyRecord(JSON.stringify({ ready: entry('0.3.0'), version: 2 }))).toBeNull();
		expect(parseReadyRecord('{')).toBeNull();
	});
});

/** A store reading as the window takes it in, with this window on 0.2.0 unless named. */
function storeOf(overrides: Partial<WindowStoreReading> = {}): WindowStoreReading {
	return {
		activeRuntime: '0.2.0',
		activeWindow: '0.2.0',
		held: [],
		holdsOwn: true,
		installedOnOpening: null,
		notes: null,
		ready: null,
		...overrides,
	};
}

describe('resolveWindowSwitchTarget', () => {
	const target = (reading: WindowStoreReading) =>
		resolveWindowSwitchTarget({ ownVersion: '0.2.0', store: reading });

	it('switches to an active window version newer than its own', () => {
		expect(target(storeOf({ activeWindow: '0.3.0-beta.1' }))).toBe('0.3.0-beta.1');
		expect(target(storeOf({ activeWindow: '0.2.0' }))).toBeNull();
		expect(target(storeOf({ activeWindow: null }))).toBeNull();
	});

	it('follows the store off its own version, and an older window outside the store stays', () => {
		expect(target(storeOf({ activeWindow: '0.1.0' }))).toBe('0.1.0');
		expect(target(storeOf({ activeWindow: '0.1.0', holdsOwn: false }))).toBeNull();
		expect(target(storeOf({ activeWindow: '0.1.0', held: ['0.2.0'], holdsOwn: false }))).toBe(
			'0.1.0',
		);
	});

	it('never switches to a held version', () => {
		expect(target(storeOf({ activeWindow: '0.3.0', held: ['0.3.0'] }))).toBeNull();
	});
});

describe('resolveWindowInstallOffer', () => {
	const offer = (reading: WindowStoreReading) =>
		resolveWindowInstallOffer({ ownVersion: '0.2.0', store: reading });

	it('offers a staged ready version newer than its own and the active one', () => {
		expect(offer(storeOf({ ready: '0.3.0' }))).toBe('0.3.0');
		expect(offer(storeOf({ activeWindow: '0.3.0', ready: '0.3.0' }))).toBeNull();
		expect(offer(storeOf({ ready: '0.2.0' }))).toBeNull();
	});

	it('never offers a held ready version', () => {
		expect(offer(storeOf({ held: ['0.3.0'], ready: '0.3.0' }))).toBeNull();
	});
});

describe('resolveOpeningVersion', () => {
	const opens = (reading: WindowStoreReading, failed: string | null = null) =>
		resolveOpeningVersion({ failed, ownVersion: '0.2.0', store: reading });

	it('goes on with the ready version, else with a newer active one, and never goes back', () => {
		expect(opens(storeOf())).toBeNull();
		expect(opens(storeOf({ ready: '0.3.0' }))).toBe('0.3.0');
		// A macOS application or an AppImage that a TUI updated.
		expect(opens(storeOf({ activeWindow: '0.3.0' }))).toBe('0.3.0');
		expect(opens(storeOf({ activeWindow: '0.3.0', ready: '0.4.0' }))).toBe('0.4.0');
		// An open window follows a downgrade, which waits for that one.
		expect(opens(storeOf({ activeWindow: '0.1.0' }))).toBeNull();
	});

	// Otherwise a version that cannot open would be tried again, and wait, at every opening.
	it('leaves a version whose window did not open to a press, but not a newer one', () => {
		expect(opens(storeOf({ activeWindow: '0.3.0' }), '0.3.0')).toBeNull();
		expect(opens(storeOf({ ready: '0.3.0' }), '0.3.0')).toBeNull();
		expect(opens(storeOf({ activeWindow: '0.3.0', ready: '0.4.0' }), '0.3.0')).toBe('0.4.0');
	});
});
