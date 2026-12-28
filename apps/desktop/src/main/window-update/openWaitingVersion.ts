import { isNewerProductVersion } from '../product-version';
import { resolveOpeningVersion, type WindowStoreReading } from './window-update-offer';

export interface WaitingVersionOptions {
	/** The version whose window did not open when Orchbee last switched to it, which no opening tries. */
	readonly failed: string | null;
	/**
	 * Installs the version that waits, with no download and no question, where an opening may; `begun`
	 * hears that it does. Settles the version the opening goes on with, or null for this window's.
	 */
	readonly install: (begun: () => void) => Promise<string | null>;
	readonly ownVersion: string;
	readonly readStore: () => Promise<WindowStoreReading>;
	/** Says that Orchbee updates to `version`, for an opening that takes long. */
	readonly say: (version: string) => void;
	/** Leaves for the window of `version`; settles false when that window cannot be started. */
	readonly switchTo: (version: string) => Promise<boolean>;
}

/**
 * What an opening of Orchbee does before its first window, whose version may no longer be the one
 * to open: the version an automatic run staged is installed first, and one the store made active
 * meanwhile opens at once. Settles whether this process leaves for another version's window. An
 * opening with nothing to install reads the store's records and nothing else, and one that cannot
 * install opens this window, where Update offers the version. Changing this needs a manual
 * real-window self-test before merging; its steps are in `apps/desktop/README.md`, Window Update,
 * Manual self-test.
 */
export async function openWaitingVersion(options: WaitingVersionOptions): Promise<boolean> {
	const { failed, install, ownVersion, say, switchTo } = options;
	const waiting = resolveOpeningVersion({ failed, ownVersion, store: await options.readStore() });
	if (waiting === null) return false;
	const opens = await install(() => say(waiting));
	if (opens === null || opens === failed || !isNewerProductVersion(opens, ownVersion)) return false;
	say(opens);
	return switchTo(opens);
}
