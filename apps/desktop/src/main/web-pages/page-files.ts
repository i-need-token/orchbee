import {
	DesktopWebPageFileUrlSchema,
	opensDesktopWebPageFileOutside,
} from '@orchbee/desktop-client-protocol';

/** What tells whose document a frame shows, as Electron's `WebFrameMain` says it. */
export interface PageFrame {
	readonly origin: string;
	readonly parent: PageFrame | null;
	readonly url: string;
}

/** A `%` that begins no escape, which Chromium keeps in an address and opens as itself. */
const STRAY_PERCENT = /%(?![\da-f]{2})/giu;
/** An address of a file on a drive of a Windows computer, and one of a file on any other computer. */
const DRIVE_FILE = /^file:\/\/\/[a-z]:\//iu;
const ROOT_FILE = /^file:\/\/(?:localhost)?\/(?!\/)/u;

/** Whether `address` is of a file, on whatever computer. */
export function isFileAddress(address: string): boolean {
	return URL.canParse(address) && new URL(address).protocol === 'file:';
}

/**
 * The address the Workbench keeps for the file at `address`, as Chromium writes one, and without the
 * query and fragment where only they make it too long; none for one on another computer's share, or
 * whose path the Workbench keeps no address for.
 */
export function keptFileAddress(address: string): string | undefined {
	const [path = ''] = address.split(/[?#]/u, 1);
	const kept = path.replace(/^file:\/\/localhost\//u, 'file:///').replaceAll(STRAY_PERCENT, '%25');
	for (const candidate of [`${kept}${address.slice(path.length)}`, kept]) {
		const parsed = DesktopWebPageFileUrlSchema.safeParse(candidate);
		if (parsed.success) return parsed.data;
	}
	return undefined;
}

/**
 * Whether `address` names a file of this computer by itself. On Windows an address with a host is a
 * network share, and asking for one hands whoever owns the host the person's sign-in; so does a
 * shortcut to one, which Chromium follows, and an address without a drive is of no file.
 */
export function isOwnFile(address: string): boolean {
	if (process.platform !== 'win32') return ROOT_FILE.test(address);
	const path = address
		.replace(/[?#].*$/u, '')
		.replaceAll(/%([\da-f]{2})/giu, (_escape, byte: string) =>
			String.fromCodePoint(Number.parseInt(byte, 16)),
		);
	return DRIVE_FILE.test(address) && !/\.lnk[\\/]*$/iu.test(path);
}

/** Whether a page may go to the file at `address`: one of this computer the Workbench can keep. */
export function mayShowFile(address: string): boolean {
	return isOwnFile(address) && keptFileAddress(address) !== undefined;
}

/** Whether the person's own program for the file at `address` may open it. */
export function opensFileOutside(address: string): boolean {
	return mayShowFile(address) && opensDesktopWebPageFileOutside(address);
}

/**
 * Whether the document of `frame` is a file's: one loaded from it, or one that such a document made
 * and that shares its origin, or would, were it not sandboxed.
 */
export function showsFile(frame: PageFrame | null | undefined): boolean {
	try {
		for (let current = frame ?? null; current !== null; current = current.parent) {
			const { origin, url } = current;
			if (origin === 'file://' || url.startsWith('file:')) return true;
			if (origin !== 'null' || !url.startsWith('about:')) return false;
		}
	} catch {
		// Electron answers nothing about a frame that is gone.
	}
	return false;
}
