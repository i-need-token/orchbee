import { useId, type ReactNode } from 'react';

import type { GraphDialogBlock } from '../../../../../../operations/types/graph-dialog';
import styles from './GraphDialogWays.module.css';

interface GraphDialogWaysProps {
	readonly block: Extract<GraphDialogBlock, { kind: 'ways' }>;
}

/** The two or three ways to do what a dialog is about, each with what it means beside Git's word. */
export function GraphDialogWays({ block: { label, options } }: GraphDialogWaysProps): ReactNode {
	const name = useId();
	return (
		<div aria-label={label} className={styles['root']} role='radiogroup'>
			{options.map(({ choose, chosen, detail, id, label: title, term }) => (
				<label className={styles['way']} key={id}>
					<input
						aria-describedby={`${name}-${id}-detail`}
						aria-labelledby={`${name}-${id}`}
						checked={chosen}
						className={styles['radio']}
						name={name}
						type='radio'
						onChange={choose}
					/>
					<span className={styles['title']} id={`${name}-${id}`}>
						{title}
					</span>
					{term === undefined ? null : <span className={styles['term']}>{term}</span>}
					<span className={styles['detail']} id={`${name}-${id}-detail`}>
						{detail}
					</span>
				</label>
			))}
		</div>
	);
}
