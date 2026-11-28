import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { GitPort } from '../../file-session';
import { ScmPromptPresenter } from '../model/ScmPromptPresenter';
import type { SourceControlQuickInput } from '../types/source-control-ports';

/**
 * Asks Git's questions for a session's Workspace in the window's quick input while the caller
 * keeps the session, whether or not Source Control shows. A new locale reaches the next question
 * without following the relay afresh, since a relay that stops even briefly loses its questions to
 * another window or an empty answer.
 */
export function useSourceControlPrompts(
	git: GitPort | null,
	quickInput: SourceControlQuickInput,
): void {
	const intl = useOrchbeeIntl();
	const currentIntl = useMemoizedFn(() => intl);
	React.useEffect(() => {
		if (git === null) return undefined;
		const presenter = new ScmPromptPresenter({ git, intl: currentIntl, quickInput });
		return () => presenter.dispose();
	}, [currentIntl, git, quickInput]);
}
