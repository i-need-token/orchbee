/**
 * The rules that decide what the window updates to: where it runs from, what the release store
 * names, and which version a fallback start came back from. Each is a pure function of its inputs,
 * so the window's switch and its Update offer follow only from them.
 */
import path from 'node:path';

import { z } from 'zod';

import { isNewerProductVersion } from '../product-version';

/**
 * The switch a window launcher adds when it starts the previous window version after a failure, in
 * the spelling of releases from 0.1.0-beta.25 on and in the earlier one of releases up to
 * 0.1.0-beta.24; a window reads either.
 */
// Cross-build contract: every window launcher from the window self-update release on passes it.
const FALLBACK_FROM_SWITCHES = ['--fallback-from=', '--fallback-from-v1='] as const;
const VERSIONS_DIRECTORY = 'versions';
const DESKTOP_DIRECTORY = 'desktop';
/** The bounds of the macOS and Linux store root rule (`crates/local-runtime/src/release_store.rs`). */
const STORE_ROOT_LIMIT = 1024;
const STORE_ROOT_REFUSED = /[:$`\\"'\p{Cc}]/u;

const NUMERIC_IDENTIFIER = '(?:0|[1-9]\\d*)';
const PRE_RELEASE_IDENTIFIER = `(?:${NUMERIC_IDENTIFIER}|\\d*[A-Za-z-][0-9A-Za-z-]*)`;
/**
 * A release version as the store writes one: `major.minor.patch`, an optional pre-release, no build
 * metadata, at most 64 characters (`crates/release-records/src/tokens.rs`).
 */
const RELEASE_VERSION = new RegExp(
	`^${NUMERIC_IDENTIFIER}\\.${NUMERIC_IDENTIFIER}\\.${NUMERIC_IDENTIFIER}` +
		`(?:-${PRE_RELEASE_IDENTIFIER}(?:\\.${PRE_RELEASE_IDENTIFIER})*)?$`,
	'u',
);

const ReleaseVersionSchema = z.string().max(64).regex(RELEASE_VERSION);

const PointerEntrySchema = z.strictObject({
	manifest: z.string().regex(/^[0-9a-f]{64}$/u),
	product: ReleaseVersionSchema,
});

/**
 * A pointer in the store's format 1 (`crates/release-records/src/pointer.rs`): the store's
 * `active.json` and the window store's `desktop\active.json`, whose `active` names the active
 * runtime and window version.
 */
const ReleasePointerSchema = z.strictObject({
	active: PointerEntrySchema,
	extensions: z.record(z.string(), z.unknown()).optional(),
	previous: PointerEntrySchema.optional(),
	version: z.literal(1),
});

/** At most `limit` strings that each match `item`, each named once. */
function distinctList(item: z.ZodString, limit: number) {
	return z
		.array(item)
		.max(limit)
		.refine((items) => new Set(items).size === items.length);
}

const ActivationIdSchema = z.string().regex(/^[0-9a-f]{32}$/u);
const CountSchema = z.number().int().nonnegative();

/**
 * The store pointer's fallback record (`crates/release-records/src/fallback.rs`), closed as the
 * crate reads it: the versions it holds back, which nothing may make active again, and its last
 * move. A record of another shape holds nothing.
 */
const FallbackRecordSchema = z.strictObject({
	held: distinctList(ReleaseVersionSchema, 8),
	move: z.strictObject({
		back: z.boolean(),
		client: z.strictObject({ failures: CountSchema.max(3), since: CountSchema }).optional(),
		entry: PointerEntrySchema,
		restore: z.literal(true).optional(),
		session: z
			.strictObject({
				failed: distinctList(ActivationIdSchema, 3),
				since: CountSchema,
				starts: distinctList(ActivationIdSchema, 8),
			})
			.refine((window) => window.failed.every((failure) => window.starts.includes(failure)))
			.optional(),
	}),
});

/**
 * What an opening of Orchbee last installed by itself, or tried to, which the store pointer keeps
 * (`crates/release-records/src/pointer.rs`); a record of another shape is none.
 */
const OpeningRecordSchema = z.strictObject({
	installed: z.boolean(),
	version: ReleaseVersionSchema,
});

/** What {@link parseReleasePointer} reads of a pointer. */
export interface ReleasePointerReading {
	readonly active: string;
	readonly held: readonly string[];
	readonly opening: z.infer<typeof OpeningRecordSchema> | null;
}

/**
 * The ready record `ready.json` beside the store pointer (`crates/local-runtime/src/release_store/
 * ready.rs`): the version an automatic run staged, which nothing has activated yet, and its window
 * part, of the same version, when that is staged too.
 */
const ReadyRecordSchema = z.strictObject({
	ready: PointerEntrySchema,
	version: z.literal(1),
	window: PointerEntrySchema.optional(),
});

/**
 * What the window reads of its release store: the active window version, the active runtime
 * version a click's install runs, the versions a fallback holds back, whether the window store
 * holds this window's own version, the version an opening of Orchbee last installed by itself, the
 * text of the release notes it keeps, and the ready version whose window part is staged; each null,
 * empty or false where the store names none.
 */
export interface WindowStoreReading {
	readonly activeRuntime: string | null;
	readonly activeWindow: string | null;
	readonly held: readonly string[];
	readonly holdsOwn: boolean;
	readonly installedOnOpening: string | null;
	readonly notes: string | null;
	readonly ready: string | null;
}

/**
 * The release store root on macOS and Linux, by the rule the Client reads: `ORCHBEE_INSTALL_DIR`,
 * or `$HOME/.local/share/<stem>`, which is `orchbee` for release. Null without `HOME`, and for a
 * path the rule refuses: a relative one, one that spells a `.` or `..` component, or one longer
 * than 1024 bytes or holding `:`, `$`, a backquote, a backslash, a quote or a control character.
 */
export function resolvePosixReleaseStoreRoot(
	environment: Readonly<Record<string, string | undefined>>,
	artifactStem: string,
): string | null {
	const configured = environment['ORCHBEE_INSTALL_DIR'];
	const home = environment['HOME'];
	let root: string;
	if (configured !== undefined) root = configured;
	else if (home === undefined) return null;
	else root = path.posix.join(home, '.local', 'share', artifactStem);
	return path.posix.isAbsolute(root) &&
		new TextEncoder().encode(root).length <= STORE_ROOT_LIMIT &&
		!STORE_ROOT_REFUSED.test(root) &&
		!root.split('/').some((part) => part === '.' || part === '..')
		? root
		: null;
}

/**
 * The application bundle a macOS window runs from, `<name>.app` when its program is
 * `<name>.app/Contents/MacOS/<program>`; null for any other path.
 */
export function locateApplicationBundle(executablePath: string): string | null {
	const programs = path.posix.dirname(executablePath);
	const contents = path.posix.dirname(programs);
	const bundle = path.posix.dirname(contents);
	return path.posix.isAbsolute(executablePath) &&
		path.posix.basename(programs) === 'MacOS' &&
		path.posix.basename(contents) === 'Contents' &&
		path.posix.extname(bundle) === '.app'
		? bundle
		: null;
}

/**
 * The resources folder of a window version under `desktop`: `versions\<version>\resources` on
 * Windows, and on macOS the resources of the application bundle the version folder holds,
 * `versions/<version>/<application>.app/Contents/Resources`.
 */
export function windowVersionResources(input: {
	readonly applicationName: string;
	readonly desktopRoot: string;
	readonly platform: NodeJS.Platform;
	readonly version: string;
}): string {
	const paths = input.platform === 'win32' ? path.win32 : path.posix;
	const version = paths.join(input.desktopRoot, VERSIONS_DIRECTORY, input.version);
	return input.platform === 'darwin'
		? paths.join(version, `${input.applicationName}.app`, 'Contents', 'Resources')
		: paths.join(version, 'resources');
}

/**
 * The window's `desktop` folder, the only place a window can switch versions from, and null for a
 * development build. On Windows the window must run from `desktop\versions\<its own version>\`, so
 * a flat layout or a build's output folder offers nothing. On macOS the application bundle is the
 * entry: a window in a bundle reads `desktop` under the store root, `storeRoot`, unless the bundle
 * is one of the store's own copies there, which the launcher would otherwise replace. On Linux a
 * window in `desktop/versions/<its own version>/` reads that `desktop`, as on Windows, and a window
 * outside the store's `desktop`, such as the AppImage's or the Debian package's, reads the store's,
 * whose entry it relaunches through.
 */
export function locateWindowDesktopRoot(input: {
	readonly development: boolean;
	readonly executablePath: string;
	readonly ownVersion: string;
	readonly platform: NodeJS.Platform;
	/** On macOS and Linux, the store root (`resolvePosixReleaseStoreRoot`); unused on Windows. */
	readonly storeRoot: string | null;
}): string | null {
	if (input.development) return null;
	if (input.platform === 'darwin') {
		const application = locateApplicationBundle(input.executablePath);
		if (input.storeRoot === null || application === null) return null;
		const desktopRoot = path.posix.join(input.storeRoot, DESKTOP_DIRECTORY);
		// APFS compares names without letter case by default.
		const relative = path.posix.relative(desktopRoot.toLowerCase(), application.toLowerCase());
		const outside = relative === '..' || relative.startsWith('../');
		return outside ? desktopRoot : null;
	}
	const paths = input.platform === 'win32' ? path.win32 : path.posix;
	const sameName = (name: string, expected: string): boolean =>
		input.platform === 'win32' ? name.toLowerCase() === expected : name === expected;
	if (!paths.isAbsolute(input.executablePath)) return null;
	const versionDirectory = paths.dirname(input.executablePath);
	const versionsDirectory = paths.dirname(versionDirectory);
	const desktopRoot = paths.dirname(versionsDirectory);
	if (
		paths.basename(versionDirectory) === input.ownVersion &&
		sameName(paths.basename(versionsDirectory), VERSIONS_DIRECTORY) &&
		sameName(paths.basename(desktopRoot), DESKTOP_DIRECTORY)
	) {
		return desktopRoot;
	}
	if (input.platform !== 'linux' || input.storeRoot === null) return null;
	const storeDesktopRoot = path.posix.join(input.storeRoot, DESKTOP_DIRECTORY);
	const relative = path.posix.relative(storeDesktopRoot, input.executablePath);
	return relative === '..' || relative.startsWith('../') ? storeDesktopRoot : null;
}

/**
 * Where the release store whose window store is `desktopRoot` keeps the Client `clientName` of
 * runtime version `version`; null for a version the store never writes, which names no folder.
 */
export function storedVersionClient(
	desktopRoot: string,
	version: string,
	clientName: string,
): string | null {
	return ReleaseVersionSchema.safeParse(version).success
		? path.join(path.dirname(desktopRoot), VERSIONS_DIRECTORY, version, clientName)
		: null;
}

/**
 * The version the first `--fallback-from=<version>` argument, in either spelling, names, or null
 * without a valid one.
 */
export function readFallbackFromVersion(argumentsList: readonly string[]): string | null {
	for (const argument of argumentsList) {
		const prefix = FALLBACK_FROM_SWITCHES.find((spelling) => argument.startsWith(spelling));
		if (prefix === undefined) continue;
		const version = ReleaseVersionSchema.safeParse(argument.slice(prefix.length));
		return version.success ? version.data : null;
	}
	return null;
}

/**
 * The active version a pointer names, the versions its fallback record holds back above it, and
 * what an opening of Orchbee last installed; null when the text is no format-1 pointer.
 */
export function parseReleasePointer(text: string): ReleasePointerReading | null {
	const pointer = ReleasePointerSchema.safeParse(parseJson(text));
	if (!pointer.success) return null;
	const active = pointer.data.active.product;
	const fallback = FallbackRecordSchema.safeParse(pointer.data.extensions?.['fallback']);
	const held = fallback.success ? fallback.data.held : [];
	const opening = OpeningRecordSchema.safeParse(pointer.data.extensions?.['opening']);
	return {
		active,
		held: held.filter((version) => isNewerProductVersion(version, active)),
		opening: opening.success ? opening.data : null,
	};
}

/**
 * The version a ready record names, and whether it names that version's window part too; null when
 * the text is no such record, as when its window part names another version.
 */
export function parseReadyRecord(
	text: string,
): { readonly version: string; readonly window: boolean } | null {
	const record = ReadyRecordSchema.safeParse(parseJson(text));
	if (!record.success) return null;
	const { ready, window } = record.data;
	if (window !== undefined && window.product !== ready.product) return null;
	return { version: ready.product, window: window !== undefined };
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/**
 * The active window version this window switches to by itself: one higher than its own by Semantic
 * Versioning precedence, or any other once the store moved off its own version, which the window
 * store holds or a fallback holds back, as a downgrade or a fallback does. Never a held one;
 * otherwise null.
 */
export function resolveWindowSwitchTarget(input: {
	readonly ownVersion: string;
	readonly store: WindowStoreReading;
}): string | null {
	const { ownVersion, store } = input;
	const active = store.activeWindow;
	if (active === null || store.held.includes(active)) return null;
	const movedOff = active !== ownVersion && (store.holdsOwn || store.held.includes(ownVersion));
	return isNewerProductVersion(active, ownVersion) || movedOff ? active : null;
}

/**
 * The ready version Update offers to install: one whose window part is staged, higher than both
 * this window's own version and the active window version, and not held back; otherwise null.
 */
export function resolveWindowInstallOffer(input: {
	readonly ownVersion: string;
	readonly store: WindowStoreReading;
}): string | null {
	const { ownVersion, store } = input;
	const ready = store.ready;
	if (ready === null || store.held.includes(ready)) return null;
	const newer =
		isNewerProductVersion(ready, ownVersion) &&
		(store.activeWindow === null || isNewerProductVersion(ready, store.activeWindow));
	return newer ? ready : null;
}

/**
 * The version an opening of Orchbee may go on with in place of this window's, as far as the store
 * says: the ready version Update would offer, or else the active window version this window would
 * switch to, as a macOS application or an AppImage that a TUI updated finds one. Only one newer than
 * this window's, and never `failed`, the version a switch last came back from; otherwise null.
 */
export function resolveOpeningVersion(input: {
	readonly failed: string | null;
	readonly ownVersion: string;
	readonly store: WindowStoreReading;
}): string | null {
	const { failed, ownVersion } = input;
	const version = resolveWindowInstallOffer(input) ?? resolveWindowSwitchTarget(input);
	return version !== null && version !== failed && isNewerProductVersion(version, ownVersion)
		? version
		: null;
}
