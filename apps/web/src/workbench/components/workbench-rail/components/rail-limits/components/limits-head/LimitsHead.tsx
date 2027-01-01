import type * as React from 'react';

import { CutName } from '../../../../../cut-name/CutName';
import styles from './LimitsHead.module.css';

interface LimitsHeadProps {
	/** What stands beside the title. */
	readonly children?: React.ReactNode;
	readonly mark: React.ReactNode;
	readonly title: string;
	/** What a person can do with what the title names. */
	readonly tools: React.ReactNode;
}

/** The first line of what the rail's cards and the list of all accounts say of a ring. */
export function LimitsHead({ children, mark, title, tools }: LimitsHeadProps): React.ReactNode {
	return (
		<div className={styles['root']}>
			<span className={styles['mark']}>{mark}</span>
			<span className={styles['title']}>
				<CutName text={title} />
			</span>
			{children}
			<span className={styles['tools']}>{tools}</span>
		</div>
	);
}
