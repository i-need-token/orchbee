import { sourceControlMessages } from '@orchbee/i18n';

import { scmGraphReferenceOf } from '../graph/scm-graph-references';
import type { scmBranchCommands } from './scmBranchCommands';
import type { scmCheckoutCommands } from './scmCheckoutCommands';
import { SCM_GIT_UNCHANGED } from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';
import type { ScmGraphGitCommandKind, ScmGraphGitRun } from './scm-graph-git-actions';
import type { scmTagCommands } from './scmTagCommands';

interface ScmGraphGitParts {
	readonly branches: ReturnType<typeof scmBranchCommands>;
	readonly checkouts: ReturnType<typeof scmCheckoutCommands>;
	readonly tags: ReturnType<typeof scmTagCommands>;
}

/** VS Code's Git commands of a commit in its graph. */
export function scmGraphGitRuns(
	git: ScmGitCommandContext,
	{ branches, checkouts, tags }: ScmGraphGitParts,
): Readonly<Record<ScmGraphGitCommandKind, ScmGraphGitRun>> {
	return {
		checkout: async (context, { reference, repository }) => {
			const named = scmGraphReferenceOf(reference ?? '');
			return named === null
				? SCM_GIT_UNCHANGED
				: checkouts.checkOutReference(context, repository, named);
		},
		'checkout-detached': (context, { commit, repository }) =>
			checkouts.checkOut(context, {
				detached: true,
				op: 'checkout',
				repository,
				revision: commit,
				track: false,
			}),
		'cherry-pick': async (context, { commit, repository }) => {
			const mutation = { op: 'cherry-pick', repository, revision: commit } as const;
			return git.completed(await git.run(context, mutation, 'running'));
		},
		'create-branch': (context, { commit, repository }) =>
			checkouts.createBranch(context, repository, { start: { commit }, typed: '' }),
		'create-tag': (context, { commit, repository }) => tags.createTag(context, repository, commit),
		// Neither the current branch nor the one it follows.
		'delete-branch': async (context, { reference, repository }) => {
			const summary = git.summaryOf(repository);
			const named = scmGraphReferenceOf(reference ?? '');
			if (summary === null || named === null) return SCM_GIT_UNCHANGED;
			const { name, type } = named;
			switch (type) {
				case 'head':
					return name === summary.head.branch
						? git.tell(sourceControlMessages.branchDeleteActive, 'info')
						: branches.deleteBranch(context, repository, name);
				case 'remote-head':
					return name === summary.upstream?.name
						? git.tell(sourceControlMessages.branchDeleteActiveRemote, 'info')
						: branches.deleteRemoteBranch(context, repository, name);
				case 'tag':
					return SCM_GIT_UNCHANGED;
			}
		},
		'delete-tag': async (context, { reference, repository }) => {
			const named = scmGraphReferenceOf(reference ?? '');
			return named?.type === 'tag'
				? tags.deleteTag(context, repository, named.name)
				: SCM_GIT_UNCHANGED;
		},
	};
}
