import { sourceControlMessages } from '@orchbee/i18n';

import { scmBranchName } from '../model/scm-git-names';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

/**
 * VS Code's prompt for a branch's name, which says when a branch has it already and how Git takes it
 * when that differs; null when it is dismissed or names nothing.
 */
export async function askScmBranchName(
	git: ScmGitCommandContext,
	repository: string,
	signal: AbortSignal,
	initial = '',
): Promise<string | null> {
	const { intl } = git;
	// A name is checked against the branches once they are read, and goes to Git unchecked before.
	const branches = git.readRefs(repository, signal).then((result) => {
		const refs = result.kind === 'ok' ? result.value.refs : [];
		return new Set(refs.flatMap(({ name, type }) => (type === 'head' ? [name] : [])));
	});
	const outcome = await git.quickInput.input({
		ignoreFocusOut: true,
		placeholder: intl.formatMessage(sourceControlMessages.branchName),
		prompt: intl.formatMessage(sourceControlMessages.branchNamePrompt),
		signal,
		validate: async (value) => {
			const branch = scmBranchName(value);
			if (branch === '') return null;
			if ((await branches).has(branch)) {
				const message = intl.formatMessage(sourceControlMessages.branchExists, { branch });
				return { message, severity: 'error' };
			}
			if (branch === value) return null;
			const message = intl.formatMessage(sourceControlMessages.branchNew, { branch });
			return { message, severity: 'info' };
		},
		value: initial,
	});
	const name = outcome.kind === 'accepted' ? scmBranchName(outcome.value) : '';
	return name === '' ? null : name;
}
