import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmPostCommit } from './scm-action-button';

/**
 * The Git commands of a repository and their titles, named after the VS Code commands they stand
 * for: `commit-staged-amend` is `git.commitStagedAmend`.
 */
export const SCM_GIT_COMMAND_TITLES = {
	commit: sourceControlMessages.buttonCommit,
	'commit-all': sourceControlMessages.commitAll,
	'commit-all-amend': sourceControlMessages.commitAllAmend,
	'commit-all-signed': sourceControlMessages.commitAllSigned,
	'commit-amend': sourceControlMessages.buttonCommitAmend,
	'commit-signed': sourceControlMessages.commitSigned,
	'commit-staged': sourceControlMessages.commitStaged,
	'commit-staged-amend': sourceControlMessages.commitStagedAmend,
	'commit-staged-signed': sourceControlMessages.commitStagedSigned,
	fetch: sourceControlMessages.fetch,
	publish: sourceControlMessages.publish,
	pull: sourceControlMessages.pull,
	push: sourceControlMessages.push,
	'restore-commit-template': sourceControlMessages.restoreCommitTemplate,
	sync: sourceControlMessages.sync,
} as const satisfies Record<string, MessageDescriptor>;

export type ScmGitCommandKind = keyof typeof SCM_GIT_COMMAND_TITLES;

/** A Git command of a repository as the view's controls run it. */
export type ScmGitCommand =
	| {
			readonly kind: 'commit';
			/** What runs after the commit; absent, what the action button remembers. */
			readonly post?: ScmPostCommit | undefined;
	  }
	| { readonly kind: Exclude<ScmGitCommandKind, 'commit'> };
