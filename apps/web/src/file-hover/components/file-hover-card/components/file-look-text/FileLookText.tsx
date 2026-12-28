import type { ReactNode } from 'react';

import { CodeRuns } from '../../../../../code-editor';
import type { FileLookContent } from '../../../../file-look';
import styles from './FileLookText.module.css';

interface FileLookTextProps {
	readonly content: Extract<FileLookContent, { readonly kind: 'text' }>;
}

/** Some lines of a file with their numbers, those the link names on a quiet ground. */
export function FileLookText({ content: { first, lines, named } }: FileLookTextProps): ReactNode {
	return (
		<span className={styles['lines']}>
			{lines.map((runs, index) => {
				const number = first + index;
				const isNamed = named !== null && number >= named.from && number <= named.to;
				return (
					<span key={number} className={styles['line']} data-named={isNamed ? '' : undefined}>
						<span className={styles['number']}>{number}</span>
						<span className={styles['code']}>
							<CodeRuns runs={runs} />
						</span>
					</span>
				);
			})}
		</span>
	);
}
