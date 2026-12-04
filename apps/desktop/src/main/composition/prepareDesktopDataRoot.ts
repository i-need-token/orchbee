import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import type { DesktopDistributionProfile } from '../../distribution';
import {
	DesktopDataRootNotPrepared,
	DesktopDataRootUnresolved,
	DesktopFolderNotCreated,
} from './data-root-failures';
import {
	DATA_ROOT_LAYOUT,
	DesktopDataRootRefusal,
	type DataRootVersionRecord,
	parseDataRootVersionRecord,
	raiseDataRootVersionRecord,
} from './data-root-version-record';

const DEVELOPMENT_SCOPE_DIGEST_VERSION = 1;
const HOME_OVERRIDE_VARIABLE = 'ORCHBEE_HOME';
// Everything Desktop keeps for itself lives under `internal/`; the top level of a data root holds
// only what a person reads, edits, or keeps.
const INTERNAL_DIRECTORY_NAME = 'internal';
const DEVELOPMENT_SCOPE_MARKER_NAME = 'development-checkout.json';
const ELECTRON_DIRECTORY_NAME = 'desktop';
const LOG_DIRECTORY_NAME = 'logs';
const NOTIFIED_DIRECTORY_NAME = 'notified';
const STATE_DIRECTORY_NAME = 'state';
const TRAY_STATE_FILE_NAME = 'desktop-tray.json';
const WINDOW_STATE_FILE_NAME = 'desktop-window.json';
const VERSION_FILE_NAME = 'version.json';

const developmentScopeMarkerSchema = z.strictObject({
	digest: z.string().regex(/^[0-9a-f]{16}$/u),
	digestVersion: z.literal(DEVELOPMENT_SCOPE_DIGEST_VERSION),
	kind: z.literal('development'),
	sourceRoot: z.string().min(1),
});

export interface DesktopDataRootInput {
	/** The Orchbee version recorded when this start creates the root. */
	readonly applicationVersion: string;
	readonly distribution: DesktopDistributionProfile;
	/**
	 * Main's environment: `ORCHBEE_HOME` names the root in place of the profile's folder below home,
	 * and home is the variable the bundled Client reads.
	 */
	readonly environment: Readonly<Record<string, string | undefined>>;
	readonly platform: NodeJS.Platform;
}

interface DesktopDataRootLocations {
	/** Electron `userData`: browser storage, Chromium caches, and the single-instance lock. */
	readonly electronDirectory: string;
	/** The daily diagnostic logs, created by the first record. */
	readonly logDirectory: string;
	/** The claims this computer's Clients make on Agent notifications, created by the first. */
	readonly notifiedDirectory: string;
	readonly path: string;
	/** Whether the one-time notification-area notice has been shown, created when it first shows. */
	readonly trayStateFile: string;
	readonly windowStateFile: string;
}

export type DesktopDataRoot = DesktopDataRootLocations &
	(
		| { readonly scope: { readonly kind: 'test' | 'release' } }
		| {
				readonly scope: {
					readonly digest: string;
					readonly kind: 'development';
					readonly sourceRoot: string;
				};
		  }
	);

interface DesktopDataRootDependencies {
	readonly exists: (filePath: string) => boolean;
	readonly readFile: (filePath: string, encoding: 'utf8') => string;
	readonly rename: (fromPath: string, toPath: string) => void;
	readonly writeFile: (
		filePath: string,
		data: string,
		options: { readonly encoding: 'utf8'; readonly flag: 'wx'; readonly mode: number },
	) => void;
}

const defaultDependencies: DesktopDataRootDependencies = {
	exists: (filePath) => existsSync(filePath),
	readFile: (filePath, encoding) => readFileSync(filePath, encoding),
	rename: (fromPath, toPath) => renameSync(fromPath, toPath),
	writeFile: (filePath, data, options) => writeFileSync(filePath, data, options),
};

/**
 * Admits the root's layout before reading anything else, throwing {@link DesktopDataRootRefusal}
 * for a higher or unreadable one. While Electron's folder is missing, `createFolders` has the
 * bundled Client create the root, `internal/` and that folder, as every Orchbee folder is created;
 * Main creates none of them itself, and throws {@link DesktopFolderNotCreated} when the folder is
 * still missing afterwards. Then it records the layout in `internal/version.json`, raising its
 * `newestVersion` to this version when this version is newer. The window state's folder is left to
 * the first save. A root no variable names throws {@link DesktopDataRootUnresolved}; any other
 * failure throws {@link DesktopDataRootNotPrepared}.
 */
export function prepareDesktopDataRoot(
	input: DesktopDataRootInput,
	createFolders: (root: string) => void,
	dependencies: DesktopDataRootDependencies = defaultDependencies,
): DesktopDataRoot {
	const resolved = resolveDesktopDataRoot(input);
	try {
		prepareResolvedRoot(resolved, input, createFolders, dependencies);
	} catch (error: unknown) {
		if (error instanceof DesktopDataRootRefusal || error instanceof DesktopFolderNotCreated) {
			throw error;
		}
		throw new DesktopDataRootNotPrepared(resolved.path, error);
	}
	return resolved;
}

function prepareResolvedRoot(
	resolved: DesktopDataRoot,
	input: DesktopDataRootInput,
	createFolders: (root: string) => void,
	dependencies: DesktopDataRootDependencies,
): void {
	const platformPath = input.platform === 'win32' ? path.win32 : path.posix;
	const internal = platformPath.join(resolved.path, INTERNAL_DIRECTORY_NAME);
	const recordPath = platformPath.join(internal, VERSION_FILE_NAME);
	let record = admitLayout(resolved.path, recordPath, dependencies);
	if (!dependencies.exists(resolved.electronDirectory)) {
		createFolders(resolved.path);
		// A Client that resolved another root reports success without creating this one.
		if (!dependencies.exists(resolved.electronDirectory)) {
			throw new DesktopFolderNotCreated(resolved.path, undefined);
		}
		// The Client records the layout of a root it creates.
		record ??= admitLayout(resolved.path, recordPath, dependencies);
	}
	if (record === undefined) ensureVersionRecord(recordPath, input, dependencies);
	else raiseNewestVersion(recordPath, record, input.applicationVersion, dependencies);
	if (resolved.scope.kind === 'development') {
		ensureDevelopmentScopeMarker(
			platformPath.join(internal, DEVELOPMENT_SCOPE_MARKER_NAME),
			resolved.scope,
			dependencies,
		);
	}
}

function resolveDesktopDataRoot(input: DesktopDataRootInput): DesktopDataRoot {
	const platformPath = input.platform === 'win32' ? path.win32 : path.posix;
	const root = resolveRootPath(input, platformPath);
	const internal = platformPath.join(root, INTERNAL_DIRECTORY_NAME);
	const locations: DesktopDataRootLocations = {
		electronDirectory: platformPath.join(internal, ELECTRON_DIRECTORY_NAME),
		logDirectory: platformPath.join(root, LOG_DIRECTORY_NAME),
		notifiedDirectory: platformPath.join(internal, NOTIFIED_DIRECTORY_NAME),
		path: root,
		trayStateFile: platformPath.join(internal, STATE_DIRECTORY_NAME, TRAY_STATE_FILE_NAME),
		windowStateFile: platformPath.join(internal, STATE_DIRECTORY_NAME, WINDOW_STATE_FILE_NAME),
	};
	if (input.distribution.dataScope.kind !== 'development') {
		return { ...locations, scope: { kind: input.distribution.dataScope.kind } };
	}
	return {
		...locations,
		scope: {
			digest: input.distribution.dataScope.digest,
			kind: 'development',
			sourceRoot: input.distribution.dataScope.sourceRoot,
		},
	};
}

/**
 * `ORCHBEE_HOME` when set, otherwise the profile's folder below home, as the bundled Client
 * resolves them: home is `USERPROFILE` on Windows and `HOME` elsewhere. Electron's home folder
 * ignores `USERPROFILE`, so it could name a root the Client never creates. Cross-runtime contract:
 * search for `data-root-home` before changing these variables.
 */
function resolveRootPath(input: DesktopDataRootInput, platformPath: typeof path.posix): string {
	const override = input.environment[HOME_OVERRIDE_VARIABLE];
	if (override !== undefined) {
		if (!platformPath.isAbsolute(override)) {
			throw new DesktopDataRootUnresolved(HOME_OVERRIDE_VARIABLE);
		}
		return normalizePath(override, input.platform);
	}
	const homeVariable = input.platform === 'win32' ? 'USERPROFILE' : 'HOME';
	const home = input.environment[homeVariable];
	if (home === undefined || !platformPath.isAbsolute(home)) {
		throw new DesktopDataRootUnresolved(homeVariable);
	}
	const normalizedHome = normalizePath(home, input.platform);
	if (input.distribution.dataScope.kind === 'development') {
		return platformPath.join(normalizedHome, `.${input.distribution.artifactStem}`);
	}
	const directoryName = input.distribution.dataRootDirectoryName;
	if (directoryName === null) {
		throw new Error('Packaged Desktop distribution requires a fixed data-root directory.');
	}
	return platformPath.join(normalizedHome, directoryName);
}

/** The root's record, `undefined` when it has none; a higher or unreadable layout is refused. */
function admitLayout(
	root: string,
	recordPath: string,
	dependencies: DesktopDataRootDependencies,
): DataRootVersionRecord | undefined {
	let text: string;
	try {
		text = dependencies.readFile(recordPath, 'utf8');
	} catch (error: unknown) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
		throw new DesktopDataRootRefusal(root, recordPath, undefined);
	}
	const record = parseDataRootVersionRecord(text);
	if (record === null) throw new DesktopDataRootRefusal(root, recordPath, undefined);
	if (record.layout > DATA_ROOT_LAYOUT) throw new DesktopDataRootRefusal(root, recordPath, record);
	return record;
}

/** Replaces the record with `newestVersion` raised, keeping every other entry. */
function raiseNewestVersion(
	recordPath: string,
	record: DataRootVersionRecord,
	version: string,
	dependencies: DesktopDataRootDependencies,
): void {
	const raised = raiseDataRootVersionRecord(record, version);
	if (raised === null) return;
	const temporaryPath = `${recordPath}.desktop-${process.pid}.tmp`;
	dependencies.writeFile(temporaryPath, raised, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
	dependencies.rename(temporaryPath, recordPath);
}

/** Writes the layout record when it is absent; another writer's record stays as it is. */
function ensureVersionRecord(
	recordPath: string,
	input: DesktopDataRootInput,
	dependencies: DesktopDataRootDependencies,
): void {
	const record = { layout: DATA_ROOT_LAYOUT, newestVersion: input.applicationVersion };
	try {
		dependencies.writeFile(recordPath, `${JSON.stringify(record)}\n`, {
			encoding: 'utf8',
			flag: 'wx',
			mode: 0o600,
		});
	} catch (error: unknown) {
		if (!isAlreadyExistsError(error)) throw error;
	}
}

function ensureDevelopmentScopeMarker(
	markerPath: string,
	scope: Extract<DesktopDataRoot['scope'], { readonly kind: 'development' }>,
	dependencies: DesktopDataRootDependencies,
): void {
	const marker = developmentScopeMarkerSchema.parse({
		digest: scope.digest,
		digestVersion: DEVELOPMENT_SCOPE_DIGEST_VERSION,
		kind: 'development',
		sourceRoot: scope.sourceRoot,
	});
	const encoded = `${JSON.stringify(marker, null, 2)}\n`;
	try {
		dependencies.writeFile(markerPath, encoded, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
		return;
	} catch (error: unknown) {
		if (!isAlreadyExistsError(error)) throw error;
	}
	const current = developmentScopeMarkerSchema.safeParse(
		JSON.parse(dependencies.readFile(markerPath, 'utf8')),
	);
	if (!current.success || JSON.stringify(current.data) !== JSON.stringify(marker)) {
		throw new Error('Development Desktop data root belongs to another source checkout.');
	}
}

function normalizePath(value: string, platform: NodeJS.Platform): string {
	if (platform === 'win32') {
		const normalized = path.win32.normalize(value).normalize('NFC');
		return /^[A-Z]:/u.test(normalized)
			? `${normalized[0]?.toLowerCase() ?? ''}${normalized.slice(1)}`
			: normalized;
	}
	return path.posix.normalize(value).normalize('NFC');
}

function isAlreadyExistsError(error: unknown): boolean {
	return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}
