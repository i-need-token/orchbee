import { gitGraphMessages, type IntlShape } from '@orchbee/i18n';

import type { FileTabGitGraphInput } from '../../file-overlay';
import { filePathName } from '../../file-session';
import { looseRulesOf } from './looseRulesOf';

/**
 * What a tab of a repository's graph shows. Where the files it reads show `several` repositories, the
 * tab's name says which one this is.
 */
export function gitGraphTabInput(
	intl: IntlShape,
	repository: string,
	several: boolean,
): FileTabGitGraphInput {
	const title = several
		? intl.formatMessage(gitGraphMessages.titleOf, {
				repository: filePathName(repository, looseRulesOf(repository)),
			})
		: undefined;
	return { kind: 'git-graph', repository, title };
}
