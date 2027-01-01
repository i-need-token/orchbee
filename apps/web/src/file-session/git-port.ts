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

/** What a commit changed; a merge's is its first parent's diff. */
export interface GitStatistics {
	readonly deletions: number;
	readonly files: number;
	readonly insertions: number;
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
	readonly statistics: GitStatistics | null;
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

/** A branch, remote branch or tag of a graph. */
export interface GitGraphRef {
	/** The commit it names; a tag's peeled one. */
	readonly commit: string;
	/** Whether the branch follows a remote one that is gone. */
	readonly gone: boolean;
	/** The full name, such as `refs/heads/main`. */
	readonly name: string;
	/** An annotated tag's own object; null for any other reference. */
	readonly object: string | null;
	/** When its commit was made. */
	readonly timeMs: number;
	/** The full name of the remote branch a branch follows, while that exists. */
	readonly upstream: string | null;
	/** The working tree that has the branch checked out, this one included. */
	readonly worktree: string | null;
}

export interface GitGraphRemote extends GitRemote {
	/** The full name of its default branch here, such as `refs/remotes/origin/main`. */
	readonly head: string | null;
}

export interface GitGraphStash {
	/** The commit it was made on. */
	readonly base: string;
	readonly commit: string;
	/** Its place in the list, which names it only while the list stays as it is. */
	readonly index: number;
	readonly message: string;
	readonly timeMs: number;
	/** The commit that holds its untracked files; null for none. */
	readonly untracked: string | null;
}

/** Every commit of a walk by its row, in no promised order: whoever shows them sorts them. */
export interface GitGraphCommits {
	readonly count: number;
	/** The bytes of one name: 20, or 32 in a SHA-256 repository. */
	readonly nameLength: number;
	/** The names, one after another. */
	readonly names: Uint8Array;
	/** The rows of the parents, first parent first; -1 for one the walk did not reach. */
	readonly parents: Int32Array;
	/** Where each row's parents start in `parents`; one longer than `count`. */
	readonly parentStarts: Int32Array;
	/** When each was committed, in seconds since 1970. */
	readonly times: Float64Array;
}

/** The shape of a repository's history, all of it read from one listing of its references. */
export interface GitGraph {
	readonly commits: GitGraphCommits;
	/** The full name of the branch and the commit; no branch when detached, no commit while unborn. */
	readonly head: { readonly branch: string | null; readonly commit: string | null };
	readonly kind: 'graph';
	/** Whether older commits than the walk's bound allowed were left out. */
	readonly more: boolean;
	readonly refs: readonly GitGraphRef[];
	readonly refsTruncated: boolean;
	readonly remotes: readonly GitGraphRemote[];
	/** Whether the clone is shallow, so that older history is not on this machine. */
	readonly shallow: boolean;
	readonly stashes: readonly GitGraphStash[];
	/** Names what was read, for a later request to compare with. */
	readonly state: string;
	/** The local branches HEAD was on in this working tree, by full name, the latest visit first. */
	readonly visited: readonly { readonly name: string; readonly timeMs: number }[];
}

/** What a row of a graph says of its commit. */
export interface GitCommitSummary {
	readonly authorEmail: string;
	readonly authorName: string;
	readonly authorTimeMs: number;
	/** Whether the message says more than its subject. */
	readonly body: boolean;
	readonly commit: string;
	readonly commitTimeMs: number;
	readonly statistics: GitStatistics | null;
	readonly subject: string;
}

export interface GitCommitDetails {
	readonly authorEmail: string;
	readonly authorName: string;
	readonly authorTimeMs: number;
	readonly commit: string;
	readonly commitTimeMs: number;
	readonly committerEmail: string;
	readonly committerName: string;
	readonly message: string;
	/** Whether the message was longer than what `message` holds. */
	readonly messageTruncated: boolean;
	/** What Git's notes say of it; null for none. */
	readonly notes: string | null;
	readonly parents: readonly string[];
	readonly statistics: GitStatistics | null;
}

export interface GitTagDetails {
	readonly commit: string;
	/** The message and who made the tag; null for a lightweight one. */
	readonly message: string | null;
	/** Whether the message was longer than what `message` holds. */
	readonly messageTruncated: boolean;
	readonly object: string;
	readonly taggerEmail: string | null;
	readonly taggerName: string | null;
	readonly timeMs: number | null;
}

/** One path that changed between two versions, with how many lines did; null for a binary file. */
export interface GitComparedChange extends GitCommitChange {
	readonly deletions: number | null;
	readonly insertions: number | null;
}

/** What to find in a whole history; what is given must all hold. */
export interface GitCommitSearch {
	/** Matched against the author's name and address. */
	readonly author?: string | undefined;
	readonly caseSensitive?: boolean | undefined;
	/**
	 * Only commits that changed the file or folder at this path of the repository, written with a `/` in
	 * front, or any whose path holds this, in which `*` stands for any text.
	 */
	readonly path?: string | undefined;
	/**
	 * Looks for part of a path in the files there are now alone, and finds nothing where a great many hold
	 * it: a first answer soon where all of it takes long.
	 */
	readonly quick?: boolean | undefined;
	readonly regex?: boolean | undefined;
	readonly sinceMs?: number | undefined;
	/** Matched against the messages. */
	readonly text?: string | undefined;
	readonly untilMs?: number | undefined;
}

/** Whether a merge would conflict, as computed without touching the working tree. */
export interface GitMergePreview {
	/** How many paths would. */
	readonly count: number;
	/** The first of the paths. */
	readonly paths: readonly string[];
	/** `unsupported` for a Git too old to tell. */
	readonly state: 'clean' | 'conflicts' | 'unsupported';
}

/** Where a reference was. */
export interface GitReflogEntry {
	readonly commit: string;
	/** What moved it there, as Git says it, such as `rebase (finish): …`. */
	readonly message: string;
	/** When it got there. */
	readonly timeMs: number;
}

/** A working tree of a repository. */
export interface GitWorktree {
	/** Whether it is the main one of a bare repository, which has no files. */
	readonly bare: boolean;
	/** The full name of the branch it has checked out; null when detached. */
	readonly branch: string | null;
	/** How many paths of it changed, when asked and its status could be read. */
	readonly changes: GitRepositorySummary['counts'] | null;
	readonly commit: string | null;
	readonly locked: boolean;
	readonly path: string;
	/** Whether its folder is gone, so that Git would forget it. */
	readonly prunable: boolean;
}

/** How many lines one uncommitted change adds and removes. */
export interface GitLineCount {
	readonly deletions: number;
	readonly insertions: number;
	/** The path the status lists the change under, a rename's new one. */
	readonly path: string;
}

/** One reference a push changes on a remote. */
export interface GitPushedRef {
	/**
	 * With `lease`, the object the target must still be at; absent, it must not exist. A tag's object is
	 * its own, not its commit.
	 */
	readonly expected?: string | undefined;
	/** The full name of a branch or tag here, or a commit; absent, the target is deleted. */
	readonly source?: string | undefined;
	/** The full name on the remote. */
	readonly target: string;
}

/** One commit of a rewrite, in the order they are to be applied. */
export interface GitRewriteStep {
	readonly action: 'drop' | 'fixup' | 'pick' | 'reword' | 'squash';
	readonly commit: string;
	/** The new message of a `reword`, or the combined one of a `squash`. */
	readonly message?: string | undefined;
}

/** New Git Output text since a cursor; `dropped` counts text the bounded log lost meanwhile. */
interface GitOutputPage {
	readonly cursor: string;
	readonly dropped: number;
	readonly text: string;
}

/**
 * A Git change, which runs at most once per request ID. The changes of commits, branches, stashes,
 * tags and remotes, from `checkout` on, need `files-history`, and those a graph adds `files-graph`.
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
	  }
	| GitGraphMutation;

/**
 * The changes `files-graph` adds. Where one names `head`, `from` or a stash's `commit`, that must still
 * be so when it runs; otherwise it fails as `stale-revision` and changes nothing.
 */
export type GitGraphMutation =
	| {
			readonly commit: string;
			readonly head: string;
			/** What becomes of the changes: `keep` refuses to touch a file that has its own. */
			readonly mode: 'hard' | 'keep' | 'mixed' | 'soft';
			readonly op: 'reset';
			readonly repository: string;
	  }
	| {
			/** Whether each makes its commit, or all stay as staged changes. */
			readonly commit: boolean;
			/** In the order they are applied. */
			readonly commits: readonly string[];
			/** Which parent of a merge, from 1, the change is taken against. */
			readonly mainline?: number | undefined;
			readonly op: 'revert';
			readonly repository: string;
	  }
	| {
			readonly commit: boolean;
			readonly commits: readonly string[];
			readonly mainline?: number | undefined;
			readonly op: 'pick';
			/** Says in each message which commit it came from. */
			readonly recordOrigin: boolean;
			readonly repository: string;
	  }
	| {
			/** Stashes the uncommitted changes meanwhile and brings them back. */
			readonly autostash: boolean;
			readonly commit: boolean;
			readonly fastForward: 'allow' | 'never' | 'only';
			readonly message?: string | undefined;
			readonly op: 'merge-with';
			readonly repository: string;
			readonly revision: string;
			readonly squash: boolean;
	  }
	| {
			/** Stashes the uncommitted changes meanwhile and brings them back. */
			readonly autostash: boolean;
			readonly onto: string;
			readonly op: 'rebase-onto';
			readonly repository: string;
			/** Moves only the commits after this one; absent, those `onto` lacks. */
			readonly upstream?: string | undefined;
	  }
	| {
			readonly autostash: boolean;
			/** The commit before the first one rewritten; absent, the history is rewritten from its root. */
			readonly base?: string | undefined;
			readonly head: string;
			readonly op: 'rewrite';
			readonly repository: string;
			/** The oldest commits after `base`; the ones after them stay as they are. */
			readonly steps: readonly GitRewriteStep[];
	  }
	| {
			readonly action: 'abort' | 'continue' | 'skip';
			readonly op: 'sequence';
			readonly operation: 'cherry-pick' | 'merge' | 'rebase' | 'revert';
			readonly repository: string;
	  }
	| {
			readonly commit: string;
			readonly from: string;
			readonly name: string;
			/** Moves a branch that is checked out nowhere. */
			readonly op: 'branch-move';
			readonly repository: string;
	  }
	| {
			readonly from: string;
			readonly op: 'branch-rename-from';
			readonly repository: string;
			readonly to: string;
	  }
	| {
			/** The remote's branch. */
			readonly branch: string;
			/** The local branch that follows it forward without being checked out. */
			readonly into: string;
			readonly op: 'branch-fetch';
			readonly remote: string;
			readonly repository: string;
	  }
	| {
			readonly name: string;
			readonly op: 'branch-upstream';
			readonly repository: string;
			/** The full name of the remote branch it follows from now on; absent, none. */
			readonly upstream?: string | undefined;
	  }
	| {
			/** `lease` overwrites only what each reference expects. */
			readonly force: 'force' | 'lease' | 'none';
			readonly op: 'push-refs';
			/** From one to 100. */
			readonly refs: readonly GitPushedRef[];
			readonly remote: string;
			readonly repository: string;
			/** Has each branch follow its target from now on; only when every source is a branch. */
			readonly setUpstream: boolean;
	  }
	| {
			readonly commit: string;
			readonly index: number;
			readonly name: string;
			readonly op: 'stash-branch';
			readonly repository: string;
	  }
	| {
			readonly commit: string;
			readonly message: string;
			/** Puts a dropped stash back on top of the list. */
			readonly op: 'stash-store';
			readonly repository: string;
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
	/** Everything a commit says of itself; only with `files-graph`. */
	commitDetails(
		request: { readonly commit: string; readonly repository: string },
		signal: AbortSignal,
	): Promise<FileResult<GitCommitDetails>>;
	/**
	 * What rows say of commits, in the order asked and without those the repository does not hold; only
	 * with `files-graph`.
	 */
	commits(
		request: {
			readonly commits: readonly string[];
			readonly repository: string;
			readonly statistics?: boolean | undefined;
		},
		signal: AbortSignal,
	): Promise<FileResult<readonly GitCommitSummary[]>>;
	commitTemplate(repository: string, signal: AbortSignal): Promise<FileResult<GitCommitTemplate>>;
	/**
	 * Every path that differs between two commits, or between a commit and the working tree; without
	 * `from`, every path `to` holds; only with `files-graph`.
	 */
	compare(
		request: {
			readonly from: string | null;
			readonly repository: string;
			/** Null for the working tree. */
			readonly to: string | null;
		},
		signal: AbortSignal,
	): Promise<FileResult<readonly GitComparedChange[]>>;
	/** The names of the commits a search finds in the whole history; only with `files-graph`. */
	findCommits(
		request: GitCommitSearch & {
			readonly cursor?: string | undefined;
			readonly limit: number;
			readonly repository: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<{ readonly commits: readonly string[]; readonly cursor: string | null }>>;
	/**
	 * Tells the backend whether the window has focus while it shows this Workspace: automatic status
	 * refreshes after file changes wait for a focused Client.
	 */
	focus(focused: boolean): void;
	/**
	 * The shape of the whole history, or `unchanged` while it is what `previous` holds; only with
	 * `files-graph`.
	 */
	graph(
		request: {
			/** How many commits at most; one that went on from `previous` may hold more. */
			readonly commits: number;
			/**
			 * The graph an equal request read before, from which this one goes on: the commits both hold
			 * are not read again.
			 */
			readonly previous?: GitGraph | undefined;
			readonly repository: string;
			/** Walks these, at most 256, instead of every reference and `HEAD`. */
			readonly revisions?: readonly string[] | undefined;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitGraph | { readonly kind: 'unchanged' }>>;
	/**
	 * How many lines each staged change adds and removes, or each unstaged one with the untracked
	 * files, without those Git does not count and those past the service's bounds; only with
	 * `files-line-counts`.
	 */
	lineCounts(
		request: { readonly repository: string; readonly staged: boolean },
		signal: AbortSignal,
	): Promise<FileResult<readonly GitLineCount[]>>;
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
	/**
	 * Whether merging `theirs` into `ours` would conflict, or with `base` whether picking or reverting
	 * a commit would; only with `files-graph`.
	 */
	previewMerge(
		request: {
			readonly base?: string | undefined;
			readonly ours: string;
			readonly repository: string;
			readonly theirs: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<GitMergePreview>>;
	/** Where `HEAD` or a branch was, the latest first; only with `files-graph`. */
	reflog(
		request: {
			/** At most 500. */
			readonly limit: number;
			/** `HEAD`, or a branch's full name. */
			readonly reference: string;
			readonly repository: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<readonly GitReflogEntry[]>>;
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
	/** Who made a tag and what they said, by its full name; only with `files-graph`. */
	tagDetails(
		request: { readonly name: string; readonly repository: string },
		signal: AbortSignal,
	): Promise<FileResult<GitTagDetails>>;
	userConfig(
		repository: string,
		signal: AbortSignal,
	): Promise<FileResult<{ readonly email: string | null; readonly name: string | null }>>;
	/** A repository's working trees, the main one first, at most 100; only with `files-graph`. */
	worktrees(
		request: {
			/** Counts what changed in each, which reads the status of every one. */
			readonly changes?: boolean | undefined;
			readonly repository: string;
		},
		signal: AbortSignal,
	): Promise<FileResult<readonly GitWorktree[]>>;
}
