import type { FileResult, GitMutation, GitMutationOutput, GitPort } from '../../file-session';
import { gitRequestId } from '../utils/gitRequestId';
import type { ScmRanChange } from './applyScmChange';
import { scmWorkspaceOf } from './scmWorkspaceOf';

type ScmChangeMutation = Extract<GitMutation, { readonly op: ScmRanChange['op'] }>;

/** What a change did, which of a clean are the paths that are gone. */
function ranChange(mutation: ScmChangeMutation, output: GitMutationOutput): ScmRanChange {
	if (mutation.op !== 'clean' || output.kind !== 'cleaned') return mutation;
	const gone = output.items.filter(({ error }) => error === null || error.code === 'not-found');
	return { op: 'clean', paths: gone.map(({ path }) => path) };
}

/**
 * Runs a change and shows what it did as soon as it ran, as VS Code's `git.optimisticUpdate` does,
 * until a status read after it says. One that fails shows nothing, so nothing has to be taken back.
 */
export async function runScmChange(
	git: GitPort,
	mutation: ScmChangeMutation,
	signal: AbortSignal,
): Promise<FileResult<GitMutationOutput>> {
	const showRan = scmWorkspaceOf(git).expect(mutation.repository);
	const result = await git.run(gitRequestId(), mutation, signal);
	if (result.kind === 'ok') showRan(ranChange(mutation, result.value));
	return result;
}
