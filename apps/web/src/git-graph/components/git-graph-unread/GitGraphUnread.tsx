import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphAwayMachine } from '../../types/git-graph-host';
import { GitGraphAway } from '../git-graph-away/GitGraphAway';
import { GitGraphNotice } from '../git-graph-notice/GitGraphNotice';
import styles from './GitGraphUnread.module.css';

export interface GitGraphUnreadProps {
	readonly away: GraphAwayMachine | null;
	/** What Git said as the history could not be read; null while nothing went wrong. */
	readonly failure: { readonly detail: string; readonly onRetry: () => void } | null;
	/** Whether no session shows the repository any more. */
	readonly gone: boolean;
	/** Gives the keys back to the graph. */
	readonly onLeave: () => void;
	/** The repository's top folder. */
	readonly repository: string;
}

/** What stands in the graph's place before there is one. */
export function GitGraphUnread({
	away,
	failure,
	gone,
	onLeave,
	repository,
}: GitGraphUnreadProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (away !== null) return <GitGraphAway away={away} read={false} onLeave={onLeave} />;
	if (gone) {
		return (
			<p className={styles['gone']} role='status'>
				{intl.formatMessage(gitGraphMessages.gone, { path: repository })}
			</p>
		);
	}
	return failure === null ? (
		<p aria-live='polite' className={styles['reading']}>
			{intl.formatMessage(gitGraphMessages.loading)}
		</p>
	) : (
		<GitGraphNotice detail={failure.detail} title={intl.formatMessage(gitGraphMessages.failed)}>
			<Button size='sm' variant='secondary' onClick={failure.onRetry}>
				{intl.formatMessage(gitGraphMessages.retry)}
			</Button>
		</GitGraphNotice>
	);
}
