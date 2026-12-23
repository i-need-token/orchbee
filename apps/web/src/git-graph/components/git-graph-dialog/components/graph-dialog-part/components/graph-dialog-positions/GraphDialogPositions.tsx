import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, type ReactNode } from 'react';

import type { GraphDialogBlock } from '../../../../../../operations/types/graph-dialog';
import styles from './GraphDialogPositions.module.css';

interface GraphDialogPositionsProps {
	readonly block: Extract<GraphDialogBlock, { kind: 'positions' }>;
}

/** From this many rows on the list scrolls within a dialog, instead of the dialog as a whole. */
const LONG = 4;

/** The places a branch was at, the latest first, of which one is chosen to go back to. */
export function GraphDialogPositions({
	block: { chosen, id: block, label, onChoose, rows },
}: GraphDialogPositionsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const name = useId();
	return (
		<div
			aria-label={label}
			className={styles['root']}
			data-long={rows.length >= LONG}
			role='radiogroup'
		>
			{rows.map(({ cause, gone, id, now, subject, time }) => (
				<label className={styles['row']} data-gone={gone || now} key={id}>
					<input
						checked={id === chosen}
						className={styles['radio']}
						data-dialog-field={id === chosen ? block : undefined}
						disabled={gone || now}
						name={name}
						type='radio'
						onChange={() => onChoose(id)}
					/>
					<span className={styles['subject']}>{subject}</span>
					<span className={styles['time']}>
						{now ? intl.formatMessage(gitGraphOperationsMessages.positionNow) : time}
					</span>
					<span className={styles['cause']}>{cause}</span>
				</label>
			))}
		</div>
	);
}
