import {
	fileTabId,
	type FileOverlayStore,
	type FileTabCommitMessageInput,
} from '../../file-overlay';
import {
	filePathKey,
	readFilePathRules,
	type FileSessionRegistry,
	type FileWorkspaceSession,
	type GitPrompt,
	type GitPromptAnswer,
	type GitRelayEvent,
} from '../../file-session';
import type { SourceControlCommitMessages } from '../../source-control';

interface WorkbenchCommitMessagesOptions {
	/** Opens a message's tab in its Workspace's overlay, with the keys while the Workspace shows. */
	readonly open: (workspaceId: string, input: FileTabCommitMessageInput) => void;
	readonly sessions: FileSessionRegistry | null;
	readonly storeOf: (workspaceId: string) => FileOverlayStore;
}

/** One session's message prompts, while anything follows them. */
interface FollowedSession {
	readonly abort: AbortController;
	/** The window while it shows the session's Workspace, and each commit that keeps it. */
	followers: number;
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
 * on leaves its tab as it is. The window follows the session it shows, and each commit keeps its own
 * followed, so a message outlasts a switch to another Workspace and an overlay out of sight. Another
 * window takes the prompts of a session this one stops following.
 */
export class WorkbenchCommitMessages implements SourceControlCommitMessages {
	readonly #followed = new Map<FileWorkspaceSession, FollowedSession>();
	readonly #options: WorkbenchCommitMessagesOptions;

	constructor(options: WorkbenchCommitMessagesOptions) {
		this.#options = options;
	}

	/** Follows a session's message prompts until the returned call. */
	follow(session: FileWorkspaceSession): () => void {
		let followed = this.#followed.get(session);
		if (followed === undefined) {
			followed = this.#start(session);
			this.#followed.set(session, followed);
		}
		const current = followed;
		current.followers += 1;
		let left = false;
		return () => {
			if (left) return;
			left = true;
			current.followers -= 1;
			if (current.followers === 0) current.abort.abort();
		};
	}

	keep(session: FileWorkspaceSession): () => void {
		const hold = this.#options.sessions?.hold(session.workspaceId);
		const leave = this.follow(session);
		return () => {
			leave();
			hold?.release();
		};
	}

	#start(session: FileWorkspaceSession): FollowedSession {
		const followed: FollowedSession = {
			abort: new AbortController(),
			followers: 0,
			prompts: new Map(),
			session,
			tabs: new Map(),
			unfollowTabs: null,
		};
		const unsubscribe = session.git.subscribeRelay((event) => this.#onRelay(followed, event));
		followed.abort.signal.addEventListener(
			'abort',
			() => {
				unsubscribe();
				followed.unfollowTabs?.();
				followed.prompts.clear();
				this.#followed.delete(session);
			},
			{ once: true },
		);
		return followed;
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
		const tabId = fileTabId(input);
		const waiting = tabs.get(tabId) ?? new Set();
		this.#options.open(session.workspaceId, input);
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
