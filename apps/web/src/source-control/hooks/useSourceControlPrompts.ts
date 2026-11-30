import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { ScmPromptPresenter } from '../model/ScmPromptPresenter';
import type {
	SourceControlGitSessions,
	SourceControlQuickInput,
} from '../types/source-control-ports';

/**
 * Asks Git's questions in the window's quick input, for the session the window shows and those
 * operations keep, whether or not Source Control shows. A new locale reaches the next question
 * without following the relay afresh, since a relay that stops even briefly loses its questions to
 * another window or an empty answer.
 */
export function useSourceControlPrompts(
	gitSessions: SourceControlGitSessions,
	quickInput: SourceControlQuickInput,
): void {
	const intl = useOrchbeeIntl();
	const currentIntl = useMemoizedFn(() => intl);
	React.useEffect(() => {
		const presenter = new ScmPromptPresenter({ intl: currentIntl, quickInput });
		return gitSessions.each(({ git }) => presenter.follow(git));
	}, [currentIntl, gitSessions, quickInput]);
}
