import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { FileWorkspaceSession, GitRepositorySummary } from '../../file-session';
import type { GraphWords } from './describe/graphWords';
import { mergedNames } from './facts/merge-sides';
import { UnmergedFiles, type UnmergedState } from './UnmergedFiles';
import { operationWord, type StoppingOperation } from './utils/operationWord';

const messages = gitGraphOperationsMessages;

/** An operation that was started here and has not come to its end. */
export interface StartedOperation {
	/** The full name of the branch it changes. */
	readonly branch: string;
	/** What is said once it is finished; null for one that speaks for itself. */
	readonly done: string | null;
	/** Where the branch was before it. */
	readonly from: string;
	readonly operation: StoppingOperation;
	/** What is going on, for the banner to say. */
	readonly title: string;
}

/** The operation in progress, as the banner shows it. */
export interface GraphOperation {
	/** Whether Git goes on with it, or gives it up, now. */
	readonly busy: boolean;
	/** How many files the person has to decide about still. */
	readonly conflicts: number;
	/** Whether it goes through several commits, of which one can be left out. */
	readonly skips: boolean;
	/** What is going on, as a sentence without its end. */
	readonly title: string;
}

/** How Git words the message of a commit that takes another one back. */
const REVERTED = /^Revert "(?<subject>.*)"$/u;

/**
 * The operation in progress in a repository, whoever started it: one started here is told by what it
 * is about, and one from a terminal by the message Git prepared for it.
 */
export class GraphOperations {
	readonly #files: UnmergedFiles;
	readonly #listeners = new Set<() => void>();
	readonly #repository: string;
	readonly #session: () => FileWorkspaceSession;
	readonly #words: GraphWords;
	/** Stops looking into the files with conflicts. */
	#looking: AbortController | null = null;
	/** The first line of the message Git prepared; null while it is not known. */
	#prepared: string | null = null;
	#reading: AbortController | null = null;
	/** Whether the status has shown the operation started here. */
	#seen = false;
	#shown: GraphOperation | null = null;
	#started: StartedOperation | null = null;
	#summary: GitRepositorySummary | null = null;

	public constructor(session: () => FileWorkspaceSession, repository: string, words: GraphWords) {
		this.#files = new UnmergedFiles(session, repository);
		this.#repository = repository;
		this.#session = session;
		this.#words = words;
	}

	/** The same object until it says something else, be it only in another language. */
	public readonly state = (): GraphOperation | null => {
		const shown = this.#describe();
		if (JSON.stringify(shown) !== JSON.stringify(this.#shown)) this.#shown = shown;
		return this.#shown;
	};

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		// The person may come back from the files they had to decide about.
		if (this.#listeners.size === 1) void this.#look();
		return () => this.#listeners.delete(listener);
	};

	/** Remembers what was started, for the banner to name and for its end to be undone. */
	public start(started: StartedOperation): void {
		this.#started = started;
		this.#seen = this.#summary?.operation === started.operation;
		this.#show();
	}

	/** What was started here and is in progress; null for an operation from elsewhere. */
	public started(): StartedOperation | null {
		return this.#started?.operation === this.#summary?.operation ? this.#started : null;
	}

	/** Takes what the repository's status says now. */
	public update(summary: GitRepositorySummary | null): void {
		const before = this.#summary;
		this.#summary = summary;
		const operation = summary?.operation ?? 'none';
		if (operation === 'none') {
			if (this.#seen) this.#started = null;
			this.#reading?.abort();
			this.#prepared = null;
			this.goesOn();
		} else {
			if (this.#started !== null) this.#seen = true;
			if (operation !== (before?.operation ?? 'none')) void this.#readPrepared();
			if (summary?.revision !== before?.revision) void this.#look();
		}
		this.#show();
	}

	/** The files with conflicts as they are at this moment; null while they cannot be read. */
	public async files(signal: AbortSignal): Promise<UnmergedState | null> {
		const summary = this.#summary;
		if (summary === null || summary.counts.merge === 0) return { left: [], settled: [] };
		const state = await this.#files.read(summary, signal);
		this.#show();
		return state;
	}

	/** Lets go of the files it stopped at: the operation goes on to others, or is over. */
	public goesOn(): void {
		this.#looking?.abort();
		this.#files.forget();
	}

	public dispose(): void {
		this.#looking?.abort();
		this.#reading?.abort();
		this.#listeners.clear();
	}

	/** Looks which of the files with conflicts are settled. */
	async #look(): Promise<void> {
		const summary = this.#summary;
		this.#looking?.abort();
		if (summary === null || summary.operation === 'none' || summary.counts.merge === 0) return;
		const controller = new AbortController();
		this.#looking = controller;
		await this.files(controller.signal);
	}

	async #readPrepared(): Promise<void> {
		this.#reading?.abort();
		const controller = new AbortController();
		this.#reading = controller;
		const { git } = this.#session();
		const result = await git.commitTemplate(this.#repository, controller.signal);
		if (controller.signal.aborted || result.kind === 'error') return;
		this.#prepared = result.value.message.split('\n', 1)[0] ?? '';
		this.#show();
	}

	/** What an operation from elsewhere is about, by its message; null where that does not tell. */
	#preparedName(operation: StoppingOperation): string | null {
		const prepared = this.#prepared ?? '';
		const quoted = (subject: string | undefined): string | null =>
			subject === undefined || subject === ''
				? null
				: this.#words.say(messages.commitName, { subject });
		switch (operation) {
			case 'cherry-pick':
				return quoted(prepared);
			case 'merge': {
				const { from } = mergedNames(prepared);
				return from === null ? null : this.#words.name(from);
			}
			// It prepares the message of one commit only, which is not what it is about.
			case 'rebase':
				return null;
			case 'revert':
				return quoted(REVERTED.exec(prepared)?.groups?.['subject']);
		}
	}

	#title(operation: StoppingOperation): string {
		const started = this.started();
		if (started !== null) return started.title;
		const word = operationWord(operation);
		const branch = this.#summary?.head.branch ?? null;
		const name = this.#preparedName(operation);
		return branch === null || name === null
			? this.#words.say(messages.bannerPlain, { operation: word })
			: this.#words.say(messages.bannerTitle, { branch, name, operation: word });
	}

	#show(): void {
		const before = this.#shown;
		if (this.state() === before) return;
		for (const listener of this.#listeners) listener();
	}

	#describe(): GraphOperation | null {
		if (this.#summary === null || this.#summary.operation === 'none') return null;
		const { busy, counts, operation } = this.#summary;
		return {
			busy: busy !== null && busy !== 'fetch',
			conflicts: Math.min(counts.merge, this.#files.state?.left.length ?? counts.merge),
			skips: operation !== 'merge',
			title: this.#title(operation),
		};
	}
}
