import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { GitCommitSummary } from '../../../../../file-session';
import { SHORT_COMMIT } from '../../../../utils/short-commit';
import styles from './GitGraphChosenCommits.module.css';

interface GitGraphChosenCommitsProps {
	readonly commits: readonly string[];
	readonly summaryOf: (commit: string) => GitCommitSummary | undefined;
}

/** How many commits are listed before the rest is counted. */
const MOST = 12;

/** The commits chosen, for what is done with all of them. */
export function GitGraphChosenCommits({
	commits,
	summaryOf,
}: GitGraphChosenCommitsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ul className={styles['root']}>
			{commits.slice(0, MOST).map((commit) => (
				<li className={styles['commit']} key={commit}>
					<span className={styles['hash']}>{commit.slice(0, SHORT_COMMIT)}</span>
					<span className={styles['subject']}>{summaryOf(commit)?.subject}</span>
				</li>
			))}
			{commits.length > MOST ? (
				<li className={styles['hash']}>
					{intl.formatMessage(gitGraphMessages.chosenMore, { count: commits.length - MOST })}
				</li>
			) : null}
		</ul>
	);
}
