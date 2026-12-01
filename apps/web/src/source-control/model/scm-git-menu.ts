import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmGitCommandKind } from './scm-git-command';
import type { ScmGroupId } from './scm-resource';

/** A command of every change in a group, which the group's own row offers too. */
export interface ScmGitMenuGroupCommand {
	readonly command: 'clean-all' | 'stage-all' | 'unstage-all';
	readonly group: ScmGroupId;
}

type ScmGitMenuCommand = ScmGitCommandKind | ScmGitMenuGroupCommand;

/** A row of the Git menu that opens groups of commands. */
interface ScmGitSubmenu {
	readonly groups: readonly (readonly ScmGitMenuCommand[])[];
	readonly id: string;
	readonly title: MessageDescriptor;
}

const COMMIT: ScmGitSubmenu = {
	groups: [
		['commit', 'commit-staged', 'commit-all', 'undo-commit', 'rebase-abort'],
		['commit-amend', 'commit-staged-amend', 'commit-all-amend'],
		['commit-signed', 'commit-staged-signed', 'commit-all-signed'],
		['restore-commit-template'],
	],
	id: 'menu.commit',
	title: sourceControlMessages.commitMenu,
};

const CHANGES: ScmGitSubmenu = {
	groups: [
		[
			{ command: 'stage-all', group: 'workingTree' },
			{ command: 'unstage-all', group: 'index' },
			{ command: 'clean-all', group: 'workingTree' },
		],
	],
	id: 'menu.changes',
	title: sourceControlMessages.changesMenu,
};

const PULL_PUSH: ScmGitSubmenu = {
	groups: [
		['sync'],
		['pull', 'pull-rebase', 'pull-from'],
		['push', 'push-to'],
		['fetch', 'fetch-prune', 'fetch-all'],
	],
	id: 'menu.pull-push',
	title: sourceControlMessages.pullPushMenu,
};

const BRANCH: ScmGitSubmenu = {
	groups: [
		['merge', 'rebase'],
		['branch', 'branch-from'],
		['rename-branch', 'delete-branch', 'delete-remote-branch'],
		['publish'],
	],
	id: 'menu.branch',
	title: sourceControlMessages.branchMenu,
};

const REMOTE: ScmGitSubmenu = {
	groups: [['add-remote', 'remove-remote']],
	id: 'menu.remote',
	title: sourceControlMessages.remoteMenu,
};

const STASH: ScmGitSubmenu = {
	groups: [
		['stash', 'stash-include-untracked', 'stash-staged'],
		['stash-apply-latest', 'stash-apply'],
		['stash-pop-latest', 'stash-pop'],
		['stash-drop', 'stash-drop-all'],
		['stash-view'],
	],
	id: 'menu.stash',
	title: sourceControlMessages.stashMenu,
};

const TAGS: ScmGitSubmenu = {
	groups: [['create-tag', 'delete-tag', 'delete-remote-tag'], ['push-tags']],
	id: 'menu.tags',
	title: sourceControlMessages.tagsMenu,
};

const WORKTREES: ScmGitSubmenu = {
	groups: [['open-worktree'], ['create-worktree', 'delete-worktree']],
	id: 'menu.worktrees',
	title: sourceControlMessages.worktreesMenu,
};

/**
 * Git's rows of VS Code's `scm/title` and `scm/repository` menus, in groups with a separator between
 * each two. Restore Commit Template, which VS Code offers no menu for, closes the Commit submenu;
 * Sync (Rebase), which VS Code's menu hides on a context key nothing sets, and Open Worktree in
 * Current Window, as no Workspace takes another folder, are left out.
 */
export const SCM_GIT_MENU: readonly (readonly (ScmGitMenuCommand | ScmGitSubmenu)[])[] = [
	['pull', 'push', 'checkout', 'fetch'],
	[COMMIT, CHANGES, PULL_PUSH, BRANCH, REMOTE, STASH, TAGS, WORKTREES],
];
