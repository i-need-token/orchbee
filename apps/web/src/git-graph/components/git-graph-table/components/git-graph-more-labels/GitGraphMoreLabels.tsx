import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphLabel } from '../../../../model/graphReferences';
import styles from './GitGraphMoreLabels.module.css';

interface GitGraphMoreLabelsProps {
	/** The labels their row has no room for. */
	readonly labels: readonly GraphLabel[];
}

/** How many names the tooltip lists. */
const MOST = 20;

/** How many more branches and tags are on a commit; its tooltip names them. */
export function GitGraphMoreLabels({ labels }: GitGraphMoreLabelsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						aria-label={intl.formatMessage(gitGraphMessages.moreLabels, { count: labels.length })}
						className={styles['root']}
						role='img'
					/>
				}
			>
				+{labels.length}
			</TooltipTrigger>
			<TooltipContent>
				<ul className={styles['names']}>
					{labels.slice(0, MOST).map(({ reference: { name, short } }) => (
						<li key={name}>{short}</li>
					))}
					{labels.length > MOST ? <li>…</li> : null}
				</ul>
			</TooltipContent>
		</Tooltip>
	);
}
