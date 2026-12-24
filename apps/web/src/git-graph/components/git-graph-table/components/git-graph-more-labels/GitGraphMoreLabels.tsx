import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphLabel } from '../../../../model/graphReferences';
import styles from './GitGraphMoreLabels.module.css';

interface GitGraphMoreLabelsProps {
	/** The labels their row leaves out; none where it shows them all since someone asked for them. */
	readonly leftOut: readonly GraphLabel[];
}

/** How many names the tooltip lists. */
const MOST = 20;

/**
 * How many more branches and tags are on a commit than its row shows: its tooltip names them and a
 * press shows them in the row, where another one leaves them out again.
 */
export function GitGraphMoreLabels({ leftOut }: GitGraphMoreLabelsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const count = leftOut.length;
	if (count === 0) {
		return (
			<button
				aria-expanded
				className={styles['root']}
				data-row-labels=''
				tabIndex={-1}
				type='button'
			>
				{intl.formatMessage(gitGraphMessages.fewerLabels)}
			</button>
		);
	}
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-expanded={false}
						aria-label={intl.formatMessage(gitGraphMessages.moreLabels, { count })}
						className={styles['root']}
						data-row-labels=''
						tabIndex={-1}
						type='button'
					/>
				}
			>
				+{count}
			</TooltipTrigger>
			<TooltipContent>
				<ul className={styles['names']}>
					{leftOut.slice(0, MOST).map(({ reference: { name, short } }) => (
						<li key={name}>{short}</li>
					))}
					{count > MOST ? <li>…</li> : null}
				</ul>
			</TooltipContent>
		</Tooltip>
	);
}
