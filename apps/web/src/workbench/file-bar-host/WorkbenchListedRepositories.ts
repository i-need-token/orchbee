import {
	isFileTabChangeList,
	type FileOverlayChanges,
	type FileOverlayListChanges,
} from '../../file-overlay';
import {
	WorkbenchListedRepository,
	type WorkbenchListedRepositoryPlace,
} from './WorkbenchListedRepository';

/** The repositories whose changes the tabs of one Workspace list, each found once for all its tabs. */
export class WorkbenchListedRepositories {
	#followed: string | null = null;
	readonly #place: WorkbenchListedRepositoryPlace;
	/** By the machine and the repository. */
	readonly #repositories = new Map<string, WorkbenchListedRepository>();

	constructor(place: Omit<WorkbenchListedRepositoryPlace, 'followed'>) {
		this.#place = { ...place, followed: () => this.#followed };
	}

	/** Tells that the File Bar shows a terminal's files, or for null the Workspace's own. */
	follow(terminal: string | null): void {
		this.#followed = terminal;
		for (const repository of this.#repositories.values()) repository.look();
	}

	/** The changes of the repository a tab lists; null for a tab that lists none. */
	readonly of: FileOverlayChanges['list'] = ({
		input,
		machine,
		terminal,
	}): FileOverlayListChanges | null => {
		if (!isFileTabChangeList(input)) return null;
		const key = JSON.stringify([machine, input.repository]);
		let repository = this.#repositories.get(key);
		if (repository === undefined) {
			repository = new WorkbenchListedRepository(this.#place, machine, input.repository);
			this.#repositories.set(key, repository);
		}
		if (terminal !== undefined) repository.openedThrough(terminal);
		return repository;
	};
}
