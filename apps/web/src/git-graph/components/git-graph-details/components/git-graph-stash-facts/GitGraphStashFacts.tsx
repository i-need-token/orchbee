import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { GitGraphStash } from '../../../../../file-session';
import type { GitGraphModel } from '../../../../model/GitGraphModel';
import { formatFullTime } from '../../../../utils/graph-time';
import { GitGraphCommitLink } from '../git-graph-commit-link/GitGraphCommitLink';
import styles from './GitGraphStashFacts.module.css';

interface GitGraphStashFactsProps {
	readonly model: GitGraphModel;
	readonly stash: GitGraphStash;
}

/** What a stash is called, when it was made and on what. */
export function GitGraphStashFacts({
	model,
	stash: { base, message, timeMs },
}: GitGraphStashFactsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<h2 className={styles['subject']}>{message}</h2>
			<time className={styles['quiet']} dateTime={new Date(timeMs).toISOString()}>
				{intl.formatMessage(gitGraphMessages.stashed, {
					time: formatFullTime(intl, timeMs, Date.now()),
				})}
			</time>
			<span className={styles['relatives']}>
				{intl.formatMessage(gitGraphMessages.madeOn)}
				<GitGraphCommitLink commit={base} model={model} quiet />
			</span>
		</div>
	);
}
