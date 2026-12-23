import type * as React from 'react';

import type { PageTerminal } from '../../model/pageTerminals';
import { TerminalName } from '../terminal-name/TerminalName';
import styles from './RowTerminal.module.css';

interface RowTerminalProps {
	readonly onGo: (terminal: PageTerminal) => void;
	readonly terminal: PageTerminal;
}

/** The terminal a row belongs to, which a press goes to. */
export function RowTerminal({ onGo, terminal }: RowTerminalProps): React.ReactNode {
	return (
		<button
			className={styles['root']}
			tabIndex={-1}
			type='button'
			onClick={() => onGo(terminal)}
			onMouseDown={(event) => event.preventDefault()}
		>
			<TerminalName terminal={terminal} />
		</button>
	);
}
