import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmGitCommandKind } from './scm-git-command';

/** A row of the Git menu: a command, or a submenu of groups of commands. */
export type ScmGitMenuRow =
	| ScmGitCommandKind
	| {
			readonly groups: readonly (readonly ScmGitCommandKind[])[];
			readonly id: string;
			readonly title: MessageDescriptor;
	  };

/**
 * Git's rows of VS Code's `scm/title` and `scm/repository` menus, in groups with a separator between
 * each two. Restore Commit Template, which VS Code offers no menu for, closes the Commit submenu.
 */
export const SCM_GIT_MENU: readonly (readonly ScmGitMenuRow[])[] = [
	['pull', 'push', 'fetch'],
	[
		{
			groups: [
				['commit', 'commit-staged', 'commit-all'],
				['commit-amend', 'commit-staged-amend', 'commit-all-amend'],
				['commit-signed', 'commit-staged-signed', 'commit-all-signed'],
				['restore-commit-template'],
			],
			id: 'menu.commit',
			title: sourceControlMessages.commitMenu,
		},
	],
];
