import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import { commitHolders } from '../../../../model/commitHolders';
import type { GitGraphModel } from '../../../../model/GitGraphModel';
import type { GraphDetailsView } from '../../../../model/GraphDetailsView';
import type { GraphReference } from '../../../../model/graphReferences';
import type { ReadHistory } from '../../../../model/shown-history';
import { REFERENCE_ICONS } from '../../../../utils/reference-icons';
import styles from './GitGraphHolders.module.css';

interface GitGraphHoldersProps {
	readonly commit: string;
	readonly history: ReadHistory;
	readonly model: GitGraphModel;
	/** How the commit's details were left. */
	readonly view: GraphDetailsView;
}

/** How many branches show before the rest is counted, and how many at most once it is not. */
const FEW = 3;
const MOST = 100;

/**
 * Which branches have a commit and since which release, each leading to its own row and named as its
 * label in the graph is, for the menu that label has.
 */
export function GitGraphHolders({ commit, history, model, view }: GitGraphHoldersProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { branches, firstTag, missingIn } = useMemo(
		() => commitHolders(history, commit),
		[commit, history],
	);
	const { whole } = useSyncExternalStore(view.subscribe, view.asked);
	const shown = branches.slice(0, whole ? MOST : FEW);
	const more = branches.length - shown.length;
	const holder = ({ kind, name, short }: GraphReference): ReactNode => (
		<button
			className={styles['holder']}
			data-reference={name}
			key={name}
			type='button'
			onClick={() => model.goToReference(name)}
		>
			<ProductIcon name={REFERENCE_ICONS[kind]} />
			<span className={styles['name']}>{short}</span>
		</button>
	);
	return (
		<div className={styles['root']}>
			{missingIn === null ? null : (
				<span>{intl.formatMessage(gitGraphMessages.notMerged, { branch: missingIn })}</span>
			)}
			{shown.map(holder)}
			{more > 0 ? (
				<button
					aria-label={intl.formatMessage(gitGraphMessages.moreLabels, { count: more })}
					className={styles['more']}
					disabled={whole}
					type='button'
					onClick={() => view.ask({ whole: true })}
				>
					+{more}
				</button>
			) : null}
			{firstTag === null ? null : (
				<span className={styles['release']}>
					{intl.formatMessage(gitGraphMessages.firstRelease, {
						tag: holder(firstTag),
					})}
				</span>
			)}
		</div>
	);
}
