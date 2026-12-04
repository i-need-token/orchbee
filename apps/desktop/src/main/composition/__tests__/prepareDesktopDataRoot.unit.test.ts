import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	createDesktopDevelopmentScope,
	resolveDesktopDistributionProfile,
} from '../../../distribution';
import { DesktopDataRootUnresolved, DesktopFolderNotCreated } from '../data-root-failures';
import { DesktopDataRootRefusal } from '../data-root-version-record';
import { prepareDesktopDataRoot } from '../prepareDesktopDataRoot';

type DataRootDependencies = NonNullable<Parameters<typeof prepareDesktopDataRoot>[2]>;

const temporaryDirectories: string[] = [];

/** Stands in for the bundled Client, which leaves the root with Electron's folder. */
function createFolders(root: string): void {
	mkdirSync(path.join(root, 'internal', 'desktop'), { recursive: true });
}

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { force: true, recursive: true });
	}
});

describe('prepareDesktopDataRoot', () => {
	it('uses the fixed hidden root for release Desktop and keeps its own state internal', () => {
		const root = prepareWithoutFileSystem({
			distribution: resolveDesktopDistributionProfile('release'),
			environment: { HOME: '/Users/person' },
			platform: 'darwin',
		});
		expect(root.path).toBe('/Users/person/.orchbee');
		expect(root.scope).toEqual({ kind: 'release' });
		for (const location of [root.electronDirectory, root.windowStateFile]) {
			expect(location.startsWith('/Users/person/.orchbee/internal/')).toBe(true);
		}
	});

	it('takes home from the variable the bundled Client reads, and refuses what it refuses', () => {
		const prepare = (environment: Readonly<Record<string, string>>, platform: NodeJS.Platform) =>
			prepareWithoutFileSystem({
				distribution: resolveDesktopDistributionProfile('release'),
				environment,
				platform,
			});
		// Electron's home folder ignores USERPROFILE, which names the Client's home on Windows; the
		// drive letter keeps the case Windows gives it.
		expect(prepare({ HOME: 'D:\\other', USERPROFILE: 'C:\\Users\\person' }, 'win32').path).toBe(
			'C:\\Users\\person\\.orchbee',
		);
		expect(prepare({ HOME: '/Users/person', USERPROFILE: '/other' }, 'darwin').path).toBe(
			'/Users/person/.orchbee',
		);
		// The Client takes a Windows home only from a drive root, and nowhere one holding U+FFFD,
		// which is how Node reads a value that is not Unicode.
		for (const environment of [
			{ HOME: 'C:\\Users\\person' },
			{ USERPROFILE: '' },
			{ USERPROFILE: 'Users\\person' },
			{ USERPROFILE: '\\Users\\person' },
			{ USERPROFILE: '\\\\server\\share\\person' },
			{ USERPROFILE: 'C:\\Users\\person\uFFFD' },
		]) {
			expect(() => prepare(environment, 'win32')).toThrow(
				new DesktopDataRootUnresolved('USERPROFILE'),
			);
		}
		expect(() => prepare({ HOME: '/Users/person\uFFFD' }, 'darwin')).toThrow(
			new DesktopDataRootUnresolved('HOME'),
		);
	});

	it('takes the root from ORCHBEE_HOME only when it names an absolute folder', () => {
		const prepare = (homeOverride: string) =>
			prepareWithoutFileSystem({
				distribution: developmentDistribution('/source/orchbee'),
				environment: { HOME: '/Users/person', ORCHBEE_HOME: homeOverride },
				platform: 'darwin',
			});
		expect(prepare('/Volumes/data/orchbee').path).toBe('/Volumes/data/orchbee');
		for (const homeOverride of [
			'relative/orchbee',
			'/Volumes/data/../orchbee',
			'/Volumes/data\uFFFD/orchbee',
		]) {
			expect(() => prepare(homeOverride)).toThrow(new DesktopDataRootUnresolved('ORCHBEE_HOME'));
		}
	});

	it('derives a stable development root from the canonical checkout path', () => {
		const first = prepareWithoutFileSystem({
			distribution: developmentDistribution('/source/orchbee-worktrees/feature'),
			environment: { HOME: '/Users/person' },
			platform: 'darwin',
		});
		const second = prepareWithoutFileSystem({
			distribution: developmentDistribution('/source/orchbee-worktrees/feature'),
			environment: { HOME: '/Users/person' },
			platform: 'darwin',
		});
		expect(first).toEqual(second);
	});

	it('isolates different development checkouts', () => {
		const resolve = (sourceRoot: string) =>
			prepareWithoutFileSystem({
				distribution: developmentDistribution(sourceRoot),
				environment: { HOME: '/Users/person' },
				platform: 'darwin',
			});
		expect(resolve('/source/one').path).not.toBe(resolve('/source/two').path);
	});

	it('creates and reuses an agreeing development scope marker', () => {
		const home = temporaryDirectory();
		const input = {
			applicationVersion: '1.2.3',
			distribution: developmentDistribution(realpathSync.native(home), process.platform),
			environment: { HOME: home, USERPROFILE: home },
			platform: process.platform,
		} as const;
		const first = prepareDesktopDataRoot(input, createFolders);
		const second = prepareDesktopDataRoot({ ...input, applicationVersion: '2.0.0' }, createFolders);
		expect(second).toEqual(first);
		const internal = path.join(first.path, 'internal');
		expect(
			JSON.parse(readFileSync(path.join(internal, 'development-checkout.json'), 'utf8')),
		).toMatchObject(input.distribution.dataScope);
	});

	it('keeps the newest version current and refuses a higher or unreadable layout untouched', () => {
		const home = temporaryDirectory();
		const input = {
			applicationVersion: '1.2.3',
			distribution: developmentDistribution(realpathSync.native(home), process.platform),
			environment: { HOME: home, USERPROFILE: home },
			platform: process.platform,
		} as const;
		const root = prepareDesktopDataRoot(input, createFolders);
		const record = path.join(root.path, 'internal', 'version.json');
		writeFileSync(record, '{"layout":1,"newestVersion":"1.2.3","later":[1]}\n');
		for (const applicationVersion of ['2.0.0-beta.2', '2.0.0', '1.9.0', '2.0.0-beta.10']) {
			prepareDesktopDataRoot({ ...input, applicationVersion }, createFolders);
		}
		expect(JSON.parse(readFileSync(record, 'utf8'))).toEqual({
			later: [1],
			layout: 1,
			newestVersion: '2.0.0',
		});
		for (const text of ['{"layout":2,"newestVersion":"9.0.0"}', '{"layout":"1"}']) {
			writeFileSync(record, text);
			expect(() => prepareDesktopDataRoot(input, createFolders)).toThrow(DesktopDataRootRefusal);
			expect(readFileSync(record, 'utf8')).toBe(text);
		}
	});

	it('refuses a root the bundled Client did not create, writing nothing in it', () => {
		const home = temporaryDirectory();
		const elsewhere = temporaryDirectory();
		const input = {
			applicationVersion: '1.2.3',
			distribution: developmentDistribution(realpathSync.native(home), process.platform),
			environment: { HOME: home, USERPROFILE: home },
			platform: process.platform,
		} as const;
		// A Client that read another home succeeds without creating this root.
		expect(() => prepareDesktopDataRoot(input, () => createFolders(elsewhere))).toThrow(
			DesktopFolderNotCreated,
		);
		expect(readdirSync(home)).toEqual([]);
	});

	it('rejects a development marker for another checkout', () => {
		const home = temporaryDirectory();
		const dependencies: DataRootDependencies = {
			exists: vi.fn<DataRootDependencies['exists']>(() => true),
			readFile: vi.fn<DataRootDependencies['readFile']>((filePath) => {
				if (filePath.endsWith('version.json')) throw missingFile();
				return JSON.stringify({
					digest: '0'.repeat(16),
					digestVersion: 1,
					kind: 'development',
					sourceRoot: '/another/checkout',
				});
			}),
			rename: vi.fn<DataRootDependencies['rename']>(),
			writeFile: vi.fn<DataRootDependencies['writeFile']>(() => {
				const error = new Error('exists');
				Object.assign(error, { code: 'EEXIST' });
				throw error;
			}),
		};
		expect(() =>
			prepareDesktopDataRoot(
				{
					applicationVersion: '1.2.3',
					distribution: developmentDistribution(home, process.platform),
					environment: { HOME: home, USERPROFILE: home },
					platform: process.platform,
				},
				vi.fn(),
				dependencies,
			),
		).toThrow(
			expect.objectContaining({
				cause: expect.objectContaining({
					message: expect.stringContaining('belongs to another source checkout'),
				}),
				name: 'DesktopDataRootNotPrepared',
			}),
		);
	});
});

function prepareWithoutFileSystem(
	input: Omit<Parameters<typeof prepareDesktopDataRoot>[0], 'applicationVersion'>,
): ReturnType<typeof prepareDesktopDataRoot> {
	let created = false;
	return prepareDesktopDataRoot(
		{ applicationVersion: '1.2.3', ...input },
		() => {
			created = true;
		},
		{
			exists: () => created,
			readFile: (filePath) => {
				if (filePath.endsWith('version.json')) throw missingFile();
				throw new Error('Unexpected marker read.');
			},
			rename: () => undefined,
			writeFile: () => undefined,
		},
	);
}

function missingFile(): Error {
	return Object.assign(new Error('missing'), { code: 'ENOENT' });
}

function developmentDistribution(sourceRoot: string, platform: NodeJS.Platform = 'darwin') {
	return resolveDesktopDistributionProfile(
		'dev',
		createDesktopDevelopmentScope(sourceRoot, platform),
	);
}

function temporaryDirectory(): string {
	const directory = mkdtempSync(path.join(tmpdir(), 'orchbee-data-root-'));
	temporaryDirectories.push(directory);
	return directory;
}
