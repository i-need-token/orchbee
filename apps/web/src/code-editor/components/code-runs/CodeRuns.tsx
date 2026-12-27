import type { ReactNode } from 'react';

import type { CodeEditorCodeLines } from '../../tokenizeCode';
import styles from './CodeRuns.module.css';

interface CodeRunsProps {
	/** The runs of a line, or of a part of one. */
	readonly runs: CodeEditorCodeLines[number];
}

/** Code outside an editor in the colors an editor gives its language; it sets no type of its own. */
export function CodeRuns({ runs }: CodeRunsProps): ReactNode {
	return runs.map(({ role, text }, index) =>
		role === null ? (
			text
		) : (
			// The runs of a line have no identity of their own, and never reorder.
			<span key={index} className={styles[role]}>
				{text}
			</span>
		),
	);
}
