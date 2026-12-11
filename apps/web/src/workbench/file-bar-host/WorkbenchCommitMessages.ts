import {
	fileTabId,
	type FileOverlayStore,
	type FileTab,
	type FileTabCommitMessageInput,
} from '../../file-overlay';
import {
	filePathKey,
	readFilePathRules,
	type FileWorkspaceSession,
	type GitPrompt,
	type GitPromptAnswer,
	type GitRelayEvent,
} from '../../file-session';

interface WorkbenchCommitMessagesOptions {
	/**
	 * Opens a message's tab in its Workspace's overlay, with the keys while the Workspace shows, where
	 * its session reads its files.
	 */
	readonly open: (
		workspaceId: string,
		input: FileTabCommitMessageInput,
		place: Pick<FileTab, 'machine' | 'terminal'>,
	) => void;
	readonly storeOf: (workspaceId: string) => FileOverlayStore;
	/** The machine a Workspace's tabs of the files on a machine name: none for the Workspace's own. */
	readonly tabMachine: (workspaceId: string, machine: string) => string | undefined;
}

/** One session's message prompts, while the window follows them. */
interface FollowedSession {
	readonly abort: AbortController;
	/** The prompts Git waits on, by ID. */
	readonly prompts: Map<string, GitPrompt>;
	readonly session: FileWorkspaceSession;
	/** The prompts each message's tab answers as it closes, by the tab. */
	readonly tabs: Map<string, Set<string>>;
	unfollowTabs: (() => void) | null;
}

/** Git reads the message from its file. */
const WRITTEN: GitPromptAnswer = { kind: 'value', value: '' };
/** Git's editor fails, so Git abandons the message. */
const ABANDONED: GitPromptAnswer = { kind: 'cancelled' };

/**
 * The window's commit messages: each file Git's editor is asked to write, which the relay routes to
 * this window, in a tab of its Workspace's overlay, as VS Code's Git opens `COMMIT_EDITMSG`. Git waits
 * until the tab leaves the row, however it closes, and reads the file then; a prompt Git stops waiting
 * on leaves its tab as it is. A commit keeps its session, so a message outlasts a switch to another
 * Workspace and an overlay out of sight. Another window takes the prompts of a session this one stops
 * following.
 */
export class WorkbenchCommitMessages {
	readonly #options: WorkbenchCommitMessagesOptions;

	constructor(options: WorkbenchCommitMessagesOptions) {
		this.#options = options;
	}

	/** Follows a session's message prompts until the returned call. */
	follow(session: FileWorkspaceSession): () => void {
		const followed: FollowedSession = {
			abort: new AbortController(),
			prompts: new Map(),
			session,
			tabs: new Map(),
			unfollowTabs: null,
		};
		const unsubscribe = session.git.subscribeRelay((event) => this.#onRelay(followed, event));
		return () => {
			followed.abort.abort();
			unsubscribe();
			followed.unfollowTabs?.();
			followed.prompts.clear();
		};
	}

	#onRelay(followed: FollowedSession, event: GitRelayEvent): void {
		if (event.kind === 'closed') {
			followed.prompts.delete(event.id);
			return;
		}
		if (event.prompt.kind !== 'editor') return;
		followed.prompts.set(event.prompt.id, event.prompt);
		void this.#open(followed, event.prompt);
	}

	async #open(followed: FollowedSession, prompt: GitPrompt): Promise<void> {
		const { abort, prompts, session, tabs } = followed;
		const { id, path } = prompt;
		const rules = path === null ? null : await readFilePathRules(session, abort.signal);
		// Git stopped waiting meanwhile, or another window took the prompt.
		if (!prompts.has(id)) return;
		if (path === null || rules === null) {
			this.#answer(followed, id, ABANDONED);
			return;
		}
		const input = {
			kind: 'commit-message',
			resource: { key: filePathKey(path, rules), path },
		} as const;
		const machine = this.#options.tabMachine(session.workspaceId, session.machine);
		const tabId = fileTabId(input, machine);
		const waiting = tabs.get(tabId) ?? new Set();
		const terminal = session.terminal ?? undefined;
		this.#options.open(session.workspaceId, input, { machine, terminal });
		tabs.set(tabId, waiting.add(id));
		followed.unfollowTabs ??= this.#options
			.storeOf(session.workspaceId)
			.state.subscribe(({ tabs: row }) => {
				const open = new Set(row.tabs.map((tab) => tab.id));
				for (const [closed, answered] of tabs) {
					if (open.has(closed)) continue;
					tabs.delete(closed);
					for (const each of answered) this.#answer(followed, each, WRITTEN);
				}
			});
	}

	#answer(followed: FollowedSession, id: string, answer: GitPromptAnswer): void {
		if (!followed.prompts.delete(id)) return;
		// A refused answer needs nothing more: Git stopped waiting, or the session ended.
		void followed.session.git.answer(id, answer, new AbortController().signal);
	}
}
