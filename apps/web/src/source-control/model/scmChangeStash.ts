import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileOverlayStashCommand } from '../../file-overlay';
import type { FileWorkspaceSession, GitMutation } from '../../file-session';
import type { SourceControlQuestions } from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import { readGitStashes } from './readGitStashes';
import type { scmGitRun } from './scm-git-run';

interface ScmChangeStashOptions {
	readonly git: ReturnType<typeof scmGitRun>;
	readonly intl: IntlShape;
	readonly questions: SourceControlQuestions;
	readonly session: FileWorkspaceSession;
}

/**
 * Runs a button of VS Code's stash editor on the stash its commit names, wherever the list has it
 * now; a stash that is gone stays as it is. The editor closes before its changes come back, and after
 * it was dropped, which asks first.
 */
export async function scmChangeStash(
	{ git, intl, questions, session }: ScmChangeStashOptions,
	command: FileOverlayStashCommand,
	stash: { readonly commit: string; readonly repository: string },
	context: Pick<ActionExecutionContext, 'markCommitted' | 'signal'>,
	close: () => void,
): Promise<ActionResult<void>> {
	const { commit, repository } = stash;
	const { signal } = context;
	const read = await readGitStashes(session.git, repository, signal);
	if (read.kind === 'error') return git.settle(read.error);
	const found = read.value.find((each) => each.commit === commit);
	if (found === undefined) return { kind: 'unchanged' };
	const { description, index } = found;
	const run = async (mutation: GitMutation): Promise<ActionResult<void>> => {
		const result = await session.git.run(gitRequestId(), mutation, signal);
		return git.settle(result.kind === 'error' ? result.error : null);
	};
	if (command === 'apply') {
		context.markCommitted();
		close();
		return run({ commit, index, op: 'stash-apply', repository, staged: false });
	}
	const answer = await questions.ask(
		{
			answers: [intl.formatMessage(sourceControlMessages.stashDropYes)],
			cancel: intl.formatMessage(sourceControlMessages.questionCancel),
			detail: '',
			message: intl.formatMessage(sourceControlMessages.stashDropQuestion, { stash: description }),
		},
		signal,
	);
	if (answer === null) return { kind: 'cancelled' };
	context.markCommitted();
	const result = await run({ commit, index, op: 'stash-drop', repository });
	if (result.kind === 'completed') close();
	return result;
}
