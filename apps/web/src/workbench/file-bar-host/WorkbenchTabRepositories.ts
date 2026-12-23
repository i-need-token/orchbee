import { isFileTabChangeList, type FileOverlayChanges } from '../../file-overlay';
import {
	WorkbenchTabRepository,
	type WorkbenchTabRepositoryPlace,
	type WorkbenchTabRepositorySubject,
} from './WorkbenchTabRepository';

type RepositoryTab = Parameters<FileOverlayChanges['git']>[0];

/** How many stay known, with the session that showed each last, once no tab follows them. */
const KNOWN_MOST = 100;

/** The repository a tab lists, draws or compares a version of, or else the file its editor shows. */
function subjectOf({ input }: RepositoryTab): WorkbenchTabRepositorySubject | null {
	if (isFileTabChangeList(input) || input.kind === 'git-graph') return input.repository;
	if (input.kind === 'file') return input.resource;
	if (input.kind !== 'change') return null;
	const version = [input.right, input.left].find((side) => side?.kind === 'git');
	if (version?.kind === 'git') return version.repository;
	return input.right.kind === 'file' ? input.right.resource : null;
}

/** The repositories whose Git the tabs of one Workspace show, each found once for all its tabs. */
export class WorkbenchTabRepositories implements Pick<FileOverlayChanges, 'git' | 'list'> {
	#followed: string | null = null;
	readonly #place: WorkbenchTabRepositoryPlace;
	/** By the machine and the subject, the first asked for first. */
	readonly #repositories = new Map<string, WorkbenchTabRepository>();

	constructor(place: Omit<WorkbenchTabRepositoryPlace, 'followed'>) {
		this.#place = { ...place, followed: () => this.#followed };
	}

	/** Tells that the File Bar shows a terminal's files, or for null the Workspace's own. */
	follow(terminal: string | null): void {
		this.#followed = terminal;
		for (const repository of this.#repositories.values()) repository.look();
	}

	readonly git = (tab: RepositoryTab): WorkbenchTabRepository | null =>
		isFileTabChangeList(tab.input) || tab.input.kind === 'git-graph' ? null : this.of(tab);

	readonly list = (tab: RepositoryTab): WorkbenchTabRepository | null =>
		isFileTabChangeList(tab.input) ? this.of(tab) : null;

	/** The repository whose Git a tab shows; null for a tab that shows none. */
	of(tab: RepositoryTab): WorkbenchTabRepository | null {
		const subject = subjectOf(tab);
		if (subject === null) return null;
		const { machine, terminal } = tab;
		const named = typeof subject === 'string' ? { repository: subject } : { file: subject.key };
		const key = JSON.stringify([machine, named]);
		let repository = this.#repositories.get(key);
		if (repository === undefined) {
			repository = new WorkbenchTabRepository(this.#place, machine, subject);
			this.#repositories.set(key, repository);
			this.#forget();
		}
		if (terminal !== undefined) repository.openedThrough(terminal);
		return repository;
	}

	/** Lets go of the first that no tab follows, where there are many. */
	#forget(): void {
		if (this.#repositories.size <= KNOWN_MOST) return;
		for (const [key, { followed }] of this.#repositories) {
			if (followed) continue;
			this.#repositories.delete(key);
			return;
		}
	}
}
