import path from 'node:path';

/** Names the data root in place of the profile's folder below home, as it does for the Client. */
export const HOME_OVERRIDE_VARIABLE = 'ORCHBEE_HOME';

/** The longest value, in UTF-8 bytes, the bundled Client takes for a folder variable. */
const FOLDER_VARIABLE_LIMIT = 4096;
/** A drive root such as `C:\` or `C:/`, either one verbatim, or the bare verbatim disk `\\?\C:`. */
const WINDOWS_DRIVE_ROOT = /^(?:\\\\\?\\)?[A-Za-z]:[\\/]|^\\\\\?\\[A-Za-z]:$/u;
const UNPAIRED_SURROGATE = /[\uD800-\uDFFF]/u;
/**
 * What Node reads in place of the bytes of an environment value it cannot decode. The Clients Main
 * starts inherit that spelling, while one started elsewhere reads the original value, so the
 * bundled Client refuses this character and the value it stands for alike.
 */
const REPLACEMENT_CHARACTER = '\uFFFD';

type DesktopEnvironment = Readonly<Record<string, string | undefined>>;

/**
 * The variable that names home for the bundled Client: `USERPROFILE` on Windows and `HOME`
 * elsewhere. Electron's home folder ignores `USERPROFILE`, so Main never takes home from it while
 * this variable names one. Cross-runtime contract: search for `data-root-home` before changing it.
 */
export function homeVariable(platform: NodeJS.Platform): 'HOME' | 'USERPROFILE' {
	return platform === 'win32' ? 'USERPROFILE' : 'HOME';
}

/**
 * The folder `value` names when the bundled Client takes it as absolute, keeping its drive letter
 * as given; null for any value the Client refuses. Windows takes only a path from a drive root, so
 * `\foo`, `C:foo` and a network path are refused, and elsewhere a path with a `..` part is; a value
 * holding U+FFFD, which may stand for bytes that were not Unicode, is refused everywhere.
 * Cross-runtime contract: search for `data-root-home` before changing this rule.
 */
export function admitAbsoluteFolder(value: string, platform: NodeJS.Platform): string | null {
	if (
		value === '' ||
		value.includes('\0') ||
		UNPAIRED_SURROGATE.test(value) ||
		value.includes(REPLACEMENT_CHARACTER) ||
		Buffer.byteLength(value, 'utf8') > FOLDER_VARIABLE_LIMIT
	) {
		return null;
	}
	if (platform === 'win32') {
		return WINDOWS_DRIVE_ROOT.test(value) ? path.win32.normalize(value) : null;
	}
	return value.startsWith('/') && !value.split('/').includes('..')
		? path.posix.normalize(value)
		: null;
}

/** Home as the bundled Client reads it; null when its variable is missing or names no such folder. */
export function resolveDesktopHome(
	environment: DesktopEnvironment,
	platform: NodeJS.Platform,
): string | null {
	const value = environment[homeVariable(platform)];
	return value === undefined ? null : admitAbsoluteFolder(value, platform);
}
