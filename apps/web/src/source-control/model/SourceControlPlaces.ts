import { resolveOrchbeeLocale, type IntlShape } from '@orchbee/i18n';

import {
	fileNameComparer,
	type FileRecordStorage,
	type FileWorkspaceSession,
} from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';
import { SCM_STATUS_MESSAGES } from '../constants/scm-status-messages';
import { ScmGraphModel } from '../graph/ScmGraphModel';
import type { ScmResourceStatus } from './scm-resource';
import { ScmClosedRepositories } from './ScmClosedRepositories';
import { ScmCommitInputs } from './ScmCommitInputs';
import { SourceControlModel, type ScmViewMemory } from './SourceControlModel';
import { SourceControlPlace } from './SourceControlPlace';

/** Workspaces whose view and commit inputs stay for the window, the one shown longest ago going first. */
const REMEMBERED_WORKSPACES = 50;

interface SourceControlPlacesOptions {
	readonly intl: IntlShape;
	/** The user's settings; without them the Git settings keep their defaults. */
	readonly settings: UserSettingsControl | undefined;
	readonly storage: FileRecordStorage | undefined;
}

/**
 * Opens what Source Control shows of a session's files, said in `intl`'s locale. Whoever opens a
 * place keeps it as long as they want; what outlasts it for the next one of its Workspace is here:
 * where the Changes tree was, the commit inputs and the repositories closed.
 */
export class SourceControlPlaces {
	readonly #closed: ScmClosedRepositories;
	readonly #compareNames: (one: string, other: string) => number;
	/** By the Workspace and its files' machine, where the same path is another repository. */
	readonly #memories = new Map<string, ScmViewMemory>();
	readonly #settings: UserSettingsControl | undefined;
	readonly #statusText: (status: ScmResourceStatus) => string;
	readonly #storage: FileRecordStorage | undefined;

	constructor({ intl, settings, storage }: SourceControlPlacesOptions) {
		this.#closed = new ScmClosedRepositories(storage);
		this.#compareNames = fileNameComparer(resolveOrchbeeLocale([intl.locale]));
		this.#settings = settings;
		this.#statusText = (status) => intl.formatMessage(SCM_STATUS_MESSAGES[status]);
		this.#storage = storage;
	}

	/** What Source Control shows of the session's files, which its views have yet to read. */
	open(session: FileWorkspaceSession): SourceControlPlace {
		const model = new SourceControlModel({
			closed: this.#closed,
			compareNames: this.#compareNames,
			memory: this.#memoryOf(session),
			session,
			settings: this.#settings,
			statusText: this.#statusText,
			storage: this.#storage,
		});
		const graph = new ScmGraphModel({ sourceControl: model, storage: this.#storage });
		return new SourceControlPlace({ closed: this.#closed, graph, model });
	}

	/** Keeps the commit inputs' messages, which outlast the window only once they are kept. */
	save(): void {
		for (const { inputs } of this.#memories.values()) inputs.save();
	}

	/** Lets go of what the commit inputs' editors left with them, once no place shows any longer. */
	release(): void {
		this.save();
		for (const { inputs } of this.#memories.values()) inputs.release();
		this.#memories.clear();
	}

	#memoryOf({ machine, workspaceId }: FileWorkspaceSession): ScmViewMemory {
		const key = `${workspaceId} ${machine}`;
		const memory = this.#memories.get(key) ?? {
			changes: null,
			discovered: [],
			inputs: new ScmCommitInputs(this.#storage, workspaceId),
		};
		this.#memories.delete(key);
		this.#memories.set(key, memory);
		for (const [remembered, { inputs }] of this.#memories) {
			if (this.#memories.size <= REMEMBERED_WORKSPACES) break;
			this.#memories.delete(remembered);
			inputs.save();
			inputs.release();
		}
		return memory;
	}
}
