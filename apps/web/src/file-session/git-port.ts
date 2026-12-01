import type { FileContent, FileReadOptions } from './file-content-port';
import type { FileError, FileResult } from './file-error';

/** The Git change a repository runs, which keeps conflicting changes from starting. */
type GitBusyOperation =
	| 'clean'
	| 'commit'
	| 'discard'
	| 'fetch'
	| 'pull'
	| 'push'
	| 'stage'
	| 'stage-content'
	| 'sync'
	| 'unstage';

/** The submodules a repository declares: how many there are, and the paths of the first of them. */
interface GitSubmodules {
	readonly count: number;
	readonly paths: readonly string[];
}

/** A repository the Workspace's discovery found, as the SCM summary reports it. */
export interface GitRepositorySummary {
	/** The Git change of this repository that runs now, from any window; null while none does. */
	readonly busy: GitBusyOperation | null;
	/** The Git directory a linked worktree shares with its main working tree; null for any other. */
	readonly commonDirectory: string | null;
	readonly counts: {
		readonly index: number;
		readonly merge: number;
		readonly untracked: number;
		readonly workingTree: number;
	};
	readonly head: {
		readonly branch: string | null;
		readonly commit: string | null;
		readonly detached: boolean;
		readonly unborn: boolean;
	};
	/** How discovery reached it: the root itself, below it, above it, or through an opened file. */
	readonly kind: 'file' | 'nested' | 'parent' | 'root';
	readonly operation: 'cherry-pick' | 'merge' | 'none' | 'rebase' | 'revert';
	/** The canonical toplevel path, which names the repository in every Git request. */
	readonly repository: string;
	/** The status this summary counts; a status page names it and fails after a newer one. */
	readonly revision: number;
	/** The status is older than the working tree, while a refresh is due. */
	readonly stale: boolean;
	/** The submodules it declares; null for none. */
	readonly submodules: GitSubmodules | null;
	/** The status stopped at its bound, so the counts are lower bounds. */
	readonly truncated: boolean;
	readonly upstream: {
		readonly ahead: number;
		readonly behind: number;
		/** The commit it is at, while the branch lacks some of its commits; null otherwise. */
		readonly commit: string | null;
		readonly name: string;
	} | null;
	/** A status of it was read, so its head, counts and status pages hold. */
	readonly warm: boolean;
}

/** The Workspace's whole Source Control state; every update carries all of it. */
export interface GitSummary {
	/** Parent repositories that wait for the person's consent. */
	readonly candidates: readonly string[];
	readonly git: { readonly state: 'missing' | 'ok' | 'too-old'; readonly version: string | null };
	readonly repositories: readonly GitRepositorySummary[];
	readonly repositoriesTruncated: boolean;
	/** Repositories Git refuses as unsafe until the person marks them safe. */
	readonly unsafe: readonly string[];
}

/** One record of the Workspace's Source Control stream. */
export type GitSummaryEvent =
	/** Records were lost; the next summary is whole, so nothing needs to be asked again. */
	| { readonly kind: 'gap' }
	| { readonly kind: 'summary'; readonly sequence: number; readonly summary: GitSummary };

/** One changed path in porcelain order: `x` is the index's status letter, `y` the working tree's. */
export interface GitStatusEntry {
	/** The source of a rename or copy. */
	readonly original: string | null;
	readonly path: string;
	readonly submodule: boolean;
	readonly x: string;
	readonly y: string;
}

/** One page of a repository's status at one revision. */
interface GitStatusPage {
	/** Present while more pages follow. */
	readonly cursor: string | null;
	readonly entries: readonly GitStatusEntry[];
}

/** A branch, remote branch or tag, by VS Code's `RefType`. */
export interface GitRef {
	readonly commit: string;
	/** The commit's details, when they were asked for. */
	readonly details: {
		readonly authorName: string;
		readonly commitTimeMs: number;
		readonly subject: string;
	} | null;
	readonly name: string;
	/** How far a branch is from its upstream, when details were asked for and it has one. */
	readonly tracking: { readonly ahead: number; readonly behind: number } | null;
	readonly type: 'head' | 'remote-head' | 'tag';
	readonly upstream: string | null;
}

/** A tag a remote holds, with the object it names. */
export interface GitRemoteTag {
	readonly commit: string;
	readonly name: string;
}

export interface GitRemote {
	readonly fetchUrl: string | null;
	readonly name: string;
	readonly pushUrl: string | null;
}

interface GitRefsPage {
	readonly cursor: string | null;
	readonly refs: readonly GitRef[];
	readonly remotes: readonly GitRemote[];
}

/** One commit of a page of `log`. */
export interface GitLogCommit {
	readonly authorEmail: string;
	readonly authorName: string;
	readonly authorTimeMs: number;
	readonly commit: string;
	readonly commitTimeMs: number;
	/** The raw message without its last line end, cut when it is very long. */
	readonly message: string;
	readonly parents: readonly string[];
	/** The followed file's path in this commit; null when Git reports none. */
	readonly path: string | null;
	/**
	 * The references on it as Git decorates them in full, such as `HEAD -> refs/heads/main` and
	 * `tag: refs/tags/v1`.
	 */
	readonly refs: readonly string[];
	/** What it changed, when the page asked; a merge's are its first parent's diff. */
	readonly statistics: {
		readonly deletions: number;
		readonly files: number;
		readonly insertions: number;
	} | null;
}

/** Commits, each above its parents. */
interface GitLogPage {
	readonly commits: readonly GitLogCommit[];
	/** Present while more pages follow. */
	readonly cursor: string | null;
}

/** One path that changed between two commits. */
export interface GitCommitChange {
	/** A renamed path's path in the earlier commit. */
	readonly original: string | null;
	/** Its path in the later commit; a deleted path's in the earlier one. */
	readonly path: string;
	readonly type: 'added' | 'deleted' | 'modified' | 'renamed';
}

interface GitChangesPage {
	readonly changes: readonly GitCommitChange[];
	readonly cursor: string | null;
}

/** Lines that one commit last changed, numbered from 1 in the blamed version, both ends included. */
export interface GitBlameRange {
	readonly commit: string;
	readonly end: number;
	readonly start: number;
}

/** A commit that blamed lines come from. */
export interface GitBlameCommit {
	readonly authorEmail: string;
	readonly authorName: string;
	readonly authorTimeMs: number;
	readonly commit: string;
	/** The first line of its message. */
	readonly summary: string;
}

interface GitBlamePage {
	/** Each commit the page's ranges name, once. */
	readonly commits: readonly GitBlameCommit[];
	readonly cursor: string | null;
	readonly ranges: readonly GitBlameRange[];
}

/** A stash, which its index names only while the list stays as it is. */
export interface GitStash {
	/** The branch it was made on; empty when its message names none. */
	readonly branch: string;
	readonly commit: string;
	readonly commitTimeMs: number;
	readonly description: string;
	readonly index: number;
	/** The commit it was made on, its index's, and its untracked files' when it holds any. */
	readonly parents: readonly string[];
}

interface GitStashesPage {
	readonly cursor: string | null;
	readonly stashes: readonly GitStash[];
}

/** New Git Output text since a cursor; `dropped` counts text the bounded log lost meanwhile. */
interface GitOutputPage {
	readonly cursor: string;
	readonly dropped: number;
	readonly text: string;
}

/**
 * A Git change, which runs at most once per request ID. The changes of commits, branches, stashes,
 * tags and remotes, from `checkout` on, need `files-history`.
 */
export type GitMutation =
	| {
			readonly op: 'discard' | 'stage' | 'unstage';
			readonly paths: readonly string[];
			readonly repository: string;
	  }
	| {
			/** Starts UTF-8 with a byte order mark, as a write's does. */
			readonly bom: boolean;
			/** The encoding the index takes the text in. */
			readonly encoding: string;
			readonly op: 'stage-content';
			readonly path: string;
			readonly repository: string;
			/** The content the index takes for the path, as from Unstage Selected Ranges. */
			readonly text: string;
	  }
	| {
			readonly mode: 'permanent' | 'trash';
			readonly op: 'clean';
			readonly paths: readonly string[];
			readonly repository: string;
	  }
	| {
			readonly all: 'all' | 'none' | 'tracked';
			/** Commits without a change too. */
			readonly allowEmpty: boolean;
			readonly amend: boolean;
			/** The message, or `editor` to write it in a `COMMIT_EDITMSG` tab through the relay. */
			readonly message:
				| { readonly kind: 'editor' }
				| { readonly kind: 'text'; readonly text: string };
			readonly noVerify: boolean;
			readonly op: 'commit';
			readonly repository: string;
			readonly signoff: boolean;
	  }
	| {
			/** A background fetch never prompts, and runs beside the writes. */
			readonly background: boolean;
			readonly op: 'fetch';
			readonly prune: boolean;
			readonly remote:
				| { readonly kind: 'all' }
				| { readonly kind: 'default' }
				| { readonly kind: 'named'; readonly name: string };
			readonly repository: string;
	  }
	| {
			/** The branch pulled; absent, the upstream. */
			readonly from?: { readonly branch: string; readonly remote: string } | undefined;
			readonly op: 'pull';
			readonly rebase: boolean;
			readonly repository: string;
	  }
	| { readonly op: 'sync'; readonly rebase: boolean; readonly repository: string }
	| {
			readonly branch: string | null;
			readonly force: 'force' | 'lease' | 'none';
			readonly op: 'push';
			readonly remote: string | null;
			readonly repository: string;
			/** Publish: set the pushed branch's upstream. */
			readonly setUpstream: boolean;
			readonly tags: boolean;
	  }
	| { readonly op: 'init' | 'mark-safe'; readonly path: string }
	| {
			/** Leaves HEAD at the commit, on no branch. */
			readonly detached: boolean;
			readonly op: 'checkout';
			readonly repository: string;
			readonly revision: string;
			/** Creates the branch that tracks the remote one named. */
			readonly track: boolean;
	  }
	| {
			readonly checkout: boolean;
			readonly name: string;
			readonly op: 'branch-create';
			readonly repository: string;
			/** What it starts at; absent, HEAD. */
			readonly start?: string | undefined;
	  }
	| {
			/** Deletes it though its commits are on no other branch. */
			readonly force: boolean;
			readonly name: string;
			readonly op: 'branch-delete';
			readonly repository: string;
	  }
	| {
			readonly name: string;
			/** Renames the current branch, or deletes the tag or the remote. */
			readonly op: 'branch-rename' | 'remote-remove' | 'tag-delete';
			readonly repository: string;
	  }
	| {
			readonly name: string;
			readonly op: 'branch-delete-remote' | 'tag-delete-remote';
			readonly remote: string;
			readonly repository: string;
	  }
	| {
			readonly op: 'cherry-pick' | 'merge' | 'rebase';
			readonly repository: string;
			readonly revision: string;
	  }
	| {
			readonly op: 'abort';
			readonly operation: 'cherry-pick' | 'merge' | 'rebase';
			readonly repository: string;
	  }
	| {
			/** The commit HEAD must still be at. */
			readonly commit: string;
			readonly op: 'undo-commit';
			readonly repository: string;
	  }
	| {
			readonly message?: string | undefined;
			readonly op: 'stash-push';
			readonly repository: string;
			/** Only what the index holds. */
			readonly staged: boolean;
			readonly untracked: boolean;
	  }
	| {
			/** The commit the index must still name. */
			readonly commit: string;
			readonly index: number;
			readonly op: 'stash-apply' | 'stash-pop';
			readonly repository: string;
			/** Restores the index as it was too. */
			readonly staged: boolean;
	  }
	| {
			readonly commit: string;
			readonly index: number;
			readonly op: 'stash-drop';
			readonly repository: string;
	  }
	| { readonly op: 'stash-clear'; readonly repository: string }
	| {
			/** Annotates the tag; absent, the tag is lightweight. */
			readonly message?: string | undefined;
			readonly name: string;
			readonly op: 'tag-create';
			readonly repository: string;
			/** What it names; absent, HEAD. */
			readonly target?: string | undefined;
	  }
	| {
			readonly name: string;
			readonly op: 'remote-add';
			readonly repository: string;
			readonly url: string;
	  };

/** What a Git change returned. */
export type GitMutationOutput =
	| {
			readonly items: readonly { readonly error: FileError | null; readonly path: string }[];
			readonly kind: 'cleaned';
	  }
	| { readonly commit: string; readonly kind: 'committed' }
	| { readonly kind: 'done' }
	| { readonly kind: 'initialized'; readonly repository: string };

/** What a commit's message starts with; a text is empty for none. */
export interface GitCommitTemplate {
	/** What an empty message takes: what Git left for a merge or a squash, or else the template. */
	readonly message: string;
	/** The text of the file `commit.template` names. */
	readonly template: string;
}

/** What the backend knows of a request ID it was sent. */
export type GitRequestOutcome =
	| { readonly result: FileResult<GitMutationOutput>; readonly state: 'completed' }
	| { readonly state: 'running' }
	/** Never received, or no longer remembered: it is safe to send again with the same ID. */
	| { readonly state: 'unknown' };

/** A question Git asked through the relay, for the window viewing its Workspace. */
export interface GitPrompt {
	readonly id: string;
	readonly kind: 'editor' | 'host-key' | 'passphrase' | 'password' | 'username';
	/** The file an `editor` prompt names inside the repository's Git directory. */
	readonly path: string | null;
	readonly repository: string;
	/** Git's own question, shown verbatim. */
	readonly text: string;
}

/** One record of the Workspace's relay stream. */
export type GitRelayEvent =
	| { readonly id: string; readonly kind: 'closed' }
	| { readonly kind: 'prompt'; readonly prompt: GitPrompt };

export type GitPromptAnswer =
	| { readonly kind: 'cancelled' }
	| { readonly kind: 'value'; readonly value: string };

/** Source Control for one Workspace: its summary, status, contents at a reference and changes. */
export interface GitPort {
	answer(promptId: string, answer: GitPromptAnswer, signal: AbortSignal): Promise<FileResult<null>>;
	/** The commit that last changed each line of a file as `commit` holds it; only with `files-history`. */
	blame(
		request: {
			readonly commit: string;
			readonly cursor?: string | undefined;
			readonly path: string;
			readonly repository: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitBlamePage>>;
	/**
	 * The paths that changed from a commit's merge base with a later one to that one, or every path
	 * the later one holds without an earlier one; only with `files-history`.
	 */
	changes(
		request: {
			readonly cursor?: string | undefined;
			readonly from: string | null;
			readonly repository: string;
			readonly to: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitChangesPage>>;
	checkIgnore(
		request: { readonly paths: readonly string[]; readonly repository: string },
		signal: AbortSignal,
	): Promise<FileResult<readonly string[]>>;
	/**
	 * Whether the current branch looks rebased since its upstream got its commits: the newest one the
	 * branch lacks of it is on the branch as another commit with the same changes.
	 */
	checkRebased(repository: string, signal: AbortSignal): Promise<FileResult<boolean>>;
	commitTemplate(repository: string, signal: AbortSignal): Promise<FileResult<GitCommitTemplate>>;
	/**
	 * Tells the backend whether the window has focus while it shows this Workspace: automatic status
	 * refreshes after file changes wait for a focused Client.
	 */
	focus(focused: boolean): void;
	/** The commits HEAD, or the references asked for, reach; only with `files-history`. */
	log(
		request: {
			/** Walks every branch, remote branch and tag instead of HEAD. */
			readonly all?: boolean | undefined;
			readonly cursor?: string | undefined;
			/** Follows the file at `path` through renames, and says its path in each commit. */
			readonly follow?: boolean | undefined;
			readonly limit: number;
			/** Lists only the commits that changed this file or folder. */
			readonly path?: string | undefined;
			readonly repository: string;
			/** Walks these revisions, at most 256, instead of HEAD. */
			readonly revisions?: readonly string[] | undefined;
			readonly statistics?: boolean | undefined;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitLogPage>>;
	/** The best common ancestor of two revisions, or null for histories that never meet. */
	mergeBase(
		request: { readonly first: string; readonly repository: string; readonly second: string },
		signal: AbortSignal,
	): Promise<FileResult<string | null>>;
	/** Answers whether a change sent with this ID ran, so an uncertain one is never repeated. */
	outcome(requestId: string, signal: AbortSignal): Promise<FileResult<GitRequestOutcome>>;
	output(cursor: string | null, signal: AbortSignal): Promise<FileResult<GitOutputPage>>;
	/** Has a repository's status read again now, as VS Code's Refresh does. */
	refresh(repository: string, signal: AbortSignal): Promise<FileResult<null>>;
	/** A repository's references and remotes; with details, the newest commits' references first. */
	refs(
		request: {
			readonly cursor?: string | undefined;
			readonly details?: boolean | undefined;
			readonly repository: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitRefsPage>>;
	/** Asks a remote for its tags; only with `files-history`. */
	remoteTags(
		request: {
			readonly remote: string;
			readonly repository: string;
			readonly requestId: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<readonly GitRemoteTag[]>>;
	/** Runs a change once: a repeated request ID returns the recorded outcome without running. */
	run(
		requestId: string,
		mutation: GitMutation,
		signal: AbortSignal,
	): Promise<FileResult<GitMutationOutput>>;
	/** Reads a path at `HEAD`, the index or a commit, as a file read does. */
	show(
		request: FileReadOptions & {
			readonly path: string;
			readonly ref: string;
			readonly repository: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<FileContent>>;
	/** A repository's stashes, the newest first; only with `files-history`. */
	stashes(
		request: { readonly cursor?: string | undefined; readonly repository: string },
		signal: AbortSignal,
	): Promise<FileResult<GitStashesPage>>;
	statusPage(
		request: {
			readonly cursor?: string | undefined;
			readonly repository: string;
			readonly revision: number;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitStatusPage>>;
	/** Follows the Source Control stream: the current summary first, then every new one. */
	subscribe(listener: (event: GitSummaryEvent) => void): () => void;
	/** Follows the relay: Git's prompts for this Workspace and their closing. */
	subscribeRelay(listener: (event: GitRelayEvent) => void): () => void;
	userConfig(
		repository: string,
		signal: AbortSignal,
	): Promise<FileResult<{ readonly email: string | null; readonly name: string | null }>>;
}
