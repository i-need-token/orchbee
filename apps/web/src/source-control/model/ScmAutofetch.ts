import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileRecordStorage, FileWorkspaceSession, GitSummary } from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import type { SourceControlNotifications } from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import { scmRemoteOperationsOf } from './scmRemoteOperationsOf';
import type { ScmRemoteOperations } from './ScmRemoteOperations';
import {
	isSourceControlQuestionAnswered,
	keepSourceControlQuestionAnswered,
} from './source-control-questions-storage';

/** VS Code's `git.autofetchPeriod`, in milliseconds. */
const PERIOD_MS = 180_000;
/** Git's failure after which VS Code fetches a repository no more until the setting changes. */
const AUTHENTICATION_FAILED = 'authentication-failed';

/** The question's answers, in the order its card shows them. */
const ANSWERS = [
	sourceControlMessages.noticeAutofetchYes,
	sourceControlMessages.noticeAutofetchNo,
	sourceControlMessages.noticeAutofetchLater,
] as const;
const YES = 0;
const ASK_LATER = 2;

/** What autofetch keeps in the window's run, which outlives each session it follows. */
interface ScmAutofetchMemory {
	/** Whether the question was answered in this run, or shows, as one card asks for every repository. */
	question: 'answered' | 'open' | 'unasked';
	/** When each repository's last background fetch ended, by its machine and path. */
	readonly fetched: Map<string, number>;
	/** The repositories whose first operation on a remote ended well in this run. */
	readonly operated: Set<string>;
}

/** What of the window lets background fetches run. */
interface ScmAutofetchWindow {
	isFocused(): boolean;
	/** Whether the connection costs by what it carries. */
	isMetered(): boolean;
	/** Calls `listener` whenever either may have changed, until the function returned runs. */
	subscribe(listener: () => void): () => void;
}

interface ScmAutofetchOptions {
	/** The window's current locale, read as the question shows. */
	readonly intl: () => IntlShape;
	readonly memory: ScmAutofetchMemory;
	readonly notifications: Pick<SourceControlNotifications, 'notify'>;
	readonly session: FileWorkspaceSession;
	readonly settings: UserSettingsControl;
	readonly storage: FileRecordStorage | undefined;
	readonly window: ScmAutofetchWindow;
}

/**
 * VS Code's autofetch for one session's repositories. While `git.autofetch` is on, each is fetched
 * from its default remote at once and three minutes after every fetch, with the window focused and
 * no change of it running; a metered connection pauses it, and a refused credential ends it for that
 * repository until the setting is turned on again. Nothing shows of a fetch, and it asks for nothing.
 * While the setting is off, the first operation on a remote that ends well in a repository asks whether
 * to turn it on, once; Ask Me Later leaves it to another repository's, or to the next run.
 */
export class ScmAutofetch {
	/** A run's memory, which every session's autofetch in the window shares. */
	static createMemory(): ScmAutofetchMemory {
		return { fetched: new Map(), operated: new Set(), question: 'unasked' };
	}

	readonly #abort = new AbortController();
	/** Whether the last look found fetches allowed; null before the first. */
	#allowed: boolean | null = null;
	readonly #operations: ScmRemoteOperations;
	readonly #options: ScmAutofetchOptions;
	/** The repositories whose remote refused its credential. */
	readonly #refused = new Set<string>();
	readonly #running = new Set<string>();
	#summary: GitSummary | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;
	readonly #unsubscribe: readonly (() => void)[];

	constructor(options: ScmAutofetchOptions) {
		const { session, settings, window } = options;
		this.#options = options;
		this.#operations = scmRemoteOperationsOf(session.git);
		this.#unsubscribe = [
			session.git.subscribe((event) => {
				if (event.kind !== 'summary') return;
				this.#summary = event.summary;
				this.#review();
			}),
			settings.subscribe(() => this.#review()),
			window.subscribe(() => this.#review()),
			this.#operations.subscribe(({ repository }) => this.#operated(repository)),
		];
	}

	dispose(): void {
		if (this.#abort.signal.aborted) return;
		this.#abort.abort();
		this.#stopTimer();
		for (const unsubscribe of this.#unsubscribe) unsubscribe();
	}

	/** The setting; null until the settings arrive. */
	#enabled(): boolean | null {
		const { snapshot } = this.#options.settings.getSnapshot();
		return snapshot === null ? null : readSetting(snapshot, 'git.autofetch');
	}

	#key(repository: string): string {
		return `${this.#options.session.machine}\0${repository}`;
	}

	/** Fetches every repository that is due, and looks again once the next one is. */
	#review(): void {
		const summary = this.#summary;
		const enabled = this.#enabled();
		if (this.#abort.signal.aborted || summary === null || enabled === null) return;
		const { memory, window } = this.#options;
		this.#stopTimer();
		const allowed = enabled && !window.isMetered();
		const before = this.#allowed;
		this.#allowed = allowed;
		if (!allowed) {
			this.#refused.clear();
			return;
		}
		// Turned on, it fetches at once; a Workspace shown again keeps the time it last fetched at.
		if (before === false) {
			for (const { repository } of summary.repositories) {
				memory.fetched.delete(this.#key(repository));
			}
		}
		const now = Date.now();
		let next = Number.POSITIVE_INFINITY;
		for (const { busy, repository } of summary.repositories) {
			if (this.#refused.has(repository) || this.#running.has(repository)) continue;
			const fetched = memory.fetched.get(this.#key(repository));
			const due = fetched === undefined ? now : fetched + PERIOD_MS;
			if (due > now) next = Math.min(next, due);
			// One that has to wait is looked at again as the summary or the focus changes.
			else if (busy === null && window.isFocused()) void this.#fetch(repository);
		}
		if (next !== Number.POSITIVE_INFINITY) {
			this.#timer = setTimeout(() => this.#review(), next - now);
		}
	}

	async #fetch(repository: string): Promise<void> {
		const { memory, session } = this.#options;
		const { signal } = this.#abort;
		const mutation = {
			background: true,
			op: 'fetch',
			prune: false,
			remote: { kind: 'default' },
			repository,
		} as const;
		this.#running.add(repository);
		const result = await this.#operations.fetch(repository, () =>
			session.git.run(gitRequestId(), mutation, signal),
		);
		this.#running.delete(repository);
		if (signal.aborted) return;
		memory.fetched.set(this.#key(repository), Date.now());
		if (result.kind === 'error' && result.error.gitErrorCode === AUTHENTICATION_FAILED) {
			this.#refused.add(repository);
		}
		this.#review();
	}

	#operated(repository: string): void {
		const enabled = this.#enabled();
		const { memory, storage } = this.#options;
		const key = this.#key(repository);
		if (enabled === null || memory.operated.has(key)) return;
		memory.operated.add(key);
		if (memory.question !== 'unasked') return;
		if (isSourceControlQuestionAnswered(storage, 'autofetch')) return;
		if (enabled) this.#answered();
		else void this.#ask(key);
	}

	#answered(): void {
		const { memory, storage } = this.#options;
		memory.question = 'answered';
		keepSourceControlQuestionAnswered(storage, 'autofetch');
	}

	async #ask(key: string): Promise<void> {
		const { memory, notifications, settings } = this.#options;
		const { signal } = this.#abort;
		const intl = this.#options.intl();
		memory.question = 'open';
		const outcome = await notifications.notify({
			buttons: ANSWERS.map((answer) => intl.formatMessage(answer)),
			message: intl.formatMessage(sourceControlMessages.noticeAutofetch),
			severity: 'info',
			signal,
		});
		if (signal.aborted) {
			// Leaving the Workspace withdraws the question, which its next operation asks again.
			memory.question = 'unasked';
			memory.operated.delete(key);
			return;
		}
		if (outcome.kind === 'chosen' && outcome.index === ASK_LATER) {
			memory.question = 'unasked';
			return;
		}
		// Closing the card is VS Code's No.
		this.#answered();
		if (outcome.kind === 'chosen' && outcome.index === YES) {
			void settings.set('git.autofetch', true);
		}
	}

	#stopTimer(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
	}
}
