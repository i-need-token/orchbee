import { resolveOrchbeeLocale, type IntlShape } from '@orchbee/i18n';

import type { FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import { readExplorerExpansion, writeExplorerExpansion } from './explorer-expansion-storage';
import { ExplorerPlace } from './ExplorerPlace';
import { ExplorerTree } from './ExplorerTree';
import { ExplorerViewMemory } from './ExplorerViewMemory';

/** Workspaces whose Explorer memory stays for the window, the one shown longest ago going first. */
const REMEMBERED_WORKSPACES = 50;

interface ExplorerPlacesOptions {
	readonly intl: IntlShape;
	/** The user's settings; without them each keeps its default. */
	readonly settings: UserSettingsControl | undefined;
	/** Where each Workspace's expanded folders are saved between runs; without it they are not. */
	readonly storage: FileRecordStorage | undefined;
}

/**
 * Opens what the Explorer shows of a session's files, sorted for `intl`'s locale. Whoever opens a
 * place keeps it as long as they want; what outlasts it for the next one of its Workspace is here,
 * which the Workspace's terminals on its machine share, as a root move does.
 */
export class ExplorerPlaces {
	/** By the Workspace and its files' machine, where the same path is another folder. */
	readonly #memories = new Map<string, ExplorerViewMemory>();
	readonly #options: ExplorerPlacesOptions;

	constructor(options: ExplorerPlacesOptions) {
		this.#options = options;
	}

	/** What the Explorer shows of the session's files, which it lists once a view shows them. */
	open(session: FileWorkspaceSession): ExplorerPlace {
		const { intl, settings } = this.#options;
		return new ExplorerPlace({
			open: (reportUnreadable) =>
				new ExplorerTree({
					excludesGitIgnore: readSetting(
						settings?.getSnapshot().snapshot ?? null,
						'explorer.exclude_git_ignore',
					),
					locale: resolveOrchbeeLocale([intl.locale]),
					memory: this.#memoryOf(session),
					reportUnreadable,
					session,
				}),
			session,
		});
	}

	#memoryOf({ machine, workspaceId }: FileWorkspaceSession): ExplorerViewMemory {
		const { storage } = this.#options;
		// A terminal on another machine than its Workspace's files has paths of its own, which the
		// Explorer remembers for the run alone.
		const own = storage === undefined || storage.scopeOf(workspaceId).machine === machine;
		const key = `${workspaceId} ${machine}`;
		const memory =
			this.#memories.get(key) ??
			new ExplorerViewMemory(
				own
					? {
							read: () => readExplorerExpansion(storage, workspaceId),
							write: (expanded) => writeExplorerExpansion(storage, workspaceId, expanded),
						}
					: null,
			);
		this.#memories.delete(key);
		this.#memories.set(key, memory);
		for (const remembered of this.#memories.keys()) {
			if (this.#memories.size <= REMEMBERED_WORKSPACES) break;
			this.#memories.delete(remembered);
		}
		return memory;
	}
}
