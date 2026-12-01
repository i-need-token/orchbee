import type { GitPort } from '../../file-session';
import { scmGraphHead } from '../graph/scm-graph-references';
import { readGitRefs } from '../model/readGitRefs';
import { scmWorkspaceOf } from '../model/scmWorkspaceOf';
import { scmGitHubRepositoryUrl } from '../utils/scmGitHubRepositoryUrl';

/**
 * The GitHub page of a commit's repository; null without one, and while the commit is only here: not
 * on the branch that the current one is published to, or else is based on.
 */
export async function readScmCommitPage(
	git: GitPort,
	{ commit, repository }: { readonly commit: string; readonly repository: string },
	signal: AbortSignal,
): Promise<string | null> {
	const summary = scmWorkspaceOf(git).state.repositories.find(
		(each) => each.summary.repository === repository,
	)?.summary;
	if (summary === undefined) return null;
	const read = await readGitRefs(git, { repository }, signal);
	if (read.kind === 'error') return null;
	const page = scmGitHubRepositoryUrl(read.value.remotes);
	if (page === null || summary.upstream?.ahead === 0) return page;
	const { base, remote } = scmGraphHead(summary, read.value.refs);
	const published = (remote ?? base)?.commit ?? null;
	if (published === null) return page;
	const common = await git.mergeBase({ first: commit, repository, second: published }, signal);
	return common.kind === 'ok' && common.value === commit ? page : null;
}
