import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmPostCommit } from './scm-action-button';

/**
 * The Git commands of a repository and their titles, named after the VS Code commands they stand
 * for: `commit-staged-amend` is `git.commitStagedAmend`.
 */
export const SCM_GIT_COMMAND_TITLES = {
	'add-remote': sourceControlMessages.addRemote,
	branch: sourceControlMessages.branch,
	'branch-from': sourceControlMessages.branchFrom,
	checkout: sourceControlMessages.checkout,
	commit: sourceControlMessages.buttonCommit,
	'commit-all': sourceControlMessages.commitAll,
	'commit-all-amend': sourceControlMessages.commitAllAmend,
	'commit-all-signed': sourceControlMessages.commitAllSigned,
	'commit-amend': sourceControlMessages.buttonCommitAmend,
	'commit-empty': sourceControlMessages.commitEmpty,
	'commit-signed': sourceControlMessages.commitSigned,
	'commit-staged': sourceControlMessages.commitStaged,
	'commit-staged-amend': sourceControlMessages.commitStagedAmend,
	'commit-staged-signed': sourceControlMessages.commitStagedSigned,
	'create-tag': sourceControlMessages.createTag,
	'create-worktree': sourceControlMessages.createWorktree,
	'delete-branch': sourceControlMessages.deleteBranch,
	'delete-remote-branch': sourceControlMessages.deleteRemoteBranch,
	'delete-remote-tag': sourceControlMessages.deleteRemoteTag,
	'delete-tag': sourceControlMessages.deleteTag,
	'delete-worktree': sourceControlMessages.deleteWorktree,
	fetch: sourceControlMessages.fetch,
	'fetch-all': sourceControlMessages.fetchAll,
	'fetch-prune': sourceControlMessages.fetchPrune,
	merge: sourceControlMessages.merge,
	'open-worktree': sourceControlMessages.openWorktree,
	publish: sourceControlMessages.publish,
	pull: sourceControlMessages.pull,
	'pull-from': sourceControlMessages.pullFrom,
	'pull-rebase': sourceControlMessages.pullRebase,
	push: sourceControlMessages.push,
	'push-tags': sourceControlMessages.pushTags,
	'push-to': sourceControlMessages.pushTo,
	rebase: sourceControlMessages.rebase,
	'rebase-abort': sourceControlMessages.rebaseAbort,
	refresh: sourceControlMessages.refresh,
	'remove-remote': sourceControlMessages.removeRemote,
	'rename-branch': sourceControlMessages.renameBranch,
	'restore-commit-template': sourceControlMessages.restoreCommitTemplate,
	stash: sourceControlMessages.stash,
	'stash-apply': sourceControlMessages.stashApply,
	'stash-apply-latest': sourceControlMessages.stashApplyLatest,
	'stash-drop': sourceControlMessages.stashDrop,
	'stash-drop-all': sourceControlMessages.stashDropAll,
	'stash-include-untracked': sourceControlMessages.stashIncludeUntracked,
	'stash-pop': sourceControlMessages.stashPop,
	'stash-pop-latest': sourceControlMessages.stashPopLatest,
	'stash-staged': sourceControlMessages.stashStaged,
	'stash-view': sourceControlMessages.stashView,
	sync: sourceControlMessages.sync,
	'undo-commit': sourceControlMessages.undoCommit,
} as const satisfies Record<string, MessageDescriptor>;

export type ScmGitCommandKind = keyof typeof SCM_GIT_COMMAND_TITLES;

/** The Action that runs a Git command. */
export function scmGitActionId(kind: ScmGitCommandKind): `source-control.${string}` {
	return `source-control.${kind}`;
}

/** The commands that need `files-history`, which a machine may lack. */
export const SCM_GIT_HISTORY_COMMANDS: ReadonlySet<ScmGitCommandKind> = new Set([
	'add-remote',
	'branch',
	'branch-from',
	'checkout',
	'create-tag',
	'delete-branch',
	'delete-remote-branch',
	'delete-remote-tag',
	'delete-tag',
	'merge',
	'rebase',
	'rebase-abort',
	'remove-remote',
	'rename-branch',
	'stash',
	'stash-apply',
	'stash-apply-latest',
	'stash-drop',
	'stash-drop-all',
	'stash-include-untracked',
	'stash-pop',
	'stash-pop-latest',
	'stash-staged',
	'undo-commit',
]);

/** A Git command of a repository as the view's controls run it. */
export interface ScmGitCommand {
	readonly kind: ScmGitCommandKind;
	/** What runs after a `commit` or `commit-empty`; absent, what the action button remembers. */
	readonly post?: ScmPostCommit | undefined;
	/** Whether a `commit-empty` signs off. */
	readonly signoff?: boolean | undefined;
}
