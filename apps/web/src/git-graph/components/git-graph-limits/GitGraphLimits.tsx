import { gitGraphMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GitGraphModel, GraphFindState } from '../../model/GitGraphModel';
import type { GraphViewOptions } from '../../model/graph-view-options';
import styles from './GitGraphLimits.module.css';

interface GitGraphLimitsProps {
	readonly find: GraphFindState | null;
	/** What the repository's main branch is called; null where none can be told. */
	readonly main: string | null;
	readonly model: GitGraphModel;
	readonly options: GraphViewOptions;
}

interface GraphLimit {
	/** Takes it away. */
	readonly end: () => void;
	readonly label: string;
}

/**
 * What keeps parts of the history out of sight now. A person who set it long ago, or by a slip, must see
 * that something is missing, so each stands here until it is taken away.
 */
function limitsOf(
	intl: IntlShape,
	{ find, main, model, options }: GitGraphLimitsProps,
): readonly GraphLimit[] {
	const { foldMerges, hidden, ownCommits, remotes, scope } = options;
	const limits: GraphLimit[] = [];
	if (find?.asks === true && find.only) {
		limits.push({
			end: () => model.showOnlyFound(false),
			label: intl.formatMessage(gitGraphMessages.limitOnly),
		});
	}
	if (scope.kind === 'all' && !remotes) {
		limits.push({
			end: () => model.setOptions({ remotes: true }),
			label: intl.formatMessage(gitGraphMessages.limitRemotes),
		});
	}
	if (scope.kind === 'all' && hidden.length > 0) {
		limits.push({
			end: () => model.setOptions({ hidden: [] }),
			label: intl.formatMessage(gitGraphMessages.limitHidden, { count: hidden.length }),
		});
	}
	if (ownCommits && main !== null) {
		limits.push({
			end: () => model.setOptions({ ownCommits: false }),
			label: intl.formatMessage(gitGraphMessages.limitOwn, { branch: main }),
		});
	}
	if (foldMerges) {
		limits.push({
			end: () => model.setOptions({ foldMerges: false }),
			label: intl.formatMessage(gitGraphMessages.limitFold),
		});
	}
	return limits;
}

/** What the graph leaves out, each with the way back; nothing while it shows everything. */
export function GitGraphLimits(props: GitGraphLimitsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { find, model } = props;
	const limits = limitsOf(intl, props);
	const hiddenMatches = find?.hidden ?? 0;
	if (limits.length === 0 && hiddenMatches === 0) return null;
	return (
		<div className={styles['root']}>
			{limits.map(({ end, label }) => (
				<span className={styles['limit']} key={label}>
					<ProductIcon name='filter' />
					{label}
					<button
						aria-label={intl.formatMessage(gitGraphMessages.limitEnd, { limit: label })}
						className={styles['end']}
						type='button'
						onClick={end}
					>
						<ProductIcon name='close' />
					</button>
				</span>
			))}
			{hiddenMatches === 0 ? null : (
				<span className={styles['matches']}>
					{intl.formatMessage(gitGraphMessages.findHidden, { count: hiddenMatches })}
					<Button size='xs' variant='secondary' onClick={() => model.showEverything()}>
						{intl.formatMessage(gitGraphMessages.showEverything)}
					</Button>
				</span>
			)}
		</div>
	);
}
