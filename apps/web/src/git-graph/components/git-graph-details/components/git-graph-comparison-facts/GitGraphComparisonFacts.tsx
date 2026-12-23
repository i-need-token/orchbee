import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { GitCommitSummary } from '../../../../../file-session';
import type { GitGraphModel } from '../../../../model/GitGraphModel';
import type { GraphComparison } from '../../../../model/graphSubject';
import type { ReadHistory } from '../../../../model/shown-history';
import { SHORT_COMMIT } from '../../../../utils/short-commit';
import { GitGraphCommitLink } from '../git-graph-commit-link/GitGraphCommitLink';
import styles from './GitGraphComparisonFacts.module.css';

interface GitGraphComparisonFactsProps {
	readonly comparison: GraphComparison;
	readonly history: ReadHistory;
	readonly model: GitGraphModel;
	readonly summaryOf: (commit: string) => GitCommitSummary | undefined;
}

/** The two versions a comparison lies between, by the names people know them by. */
export function GitGraphComparisonFacts({
	comparison: { from, to },
	history: { references },
	model,
	summaryOf,
}: GitGraphComparisonFactsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const version = (commit: string): ReactNode => (
		<>
			<GitGraphCommitLink
				commit={commit}
				model={model}
				text={references.labels.get(commit)?.[0]?.reference.short ?? commit.slice(0, SHORT_COMMIT)}
			/>
			<span className={styles['subject']}>{summaryOf(commit)?.subject}</span>
		</>
	);
	return (
		<dl className={styles['root']}>
			<dt>{intl.formatMessage(gitGraphMessages.compareFrom)}</dt>
			<dd className={styles['version']}>{version(from)}</dd>
			<dt>{intl.formatMessage(gitGraphMessages.compareTo)}</dt>
			<dd className={styles['version']}>
				{to === null ? intl.formatMessage(gitGraphMessages.compareNow) : version(to)}
			</dd>
		</dl>
	);
}
