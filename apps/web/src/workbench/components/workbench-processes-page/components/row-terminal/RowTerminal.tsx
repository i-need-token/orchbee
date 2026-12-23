import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { PageTerminal } from '../../model/pageTerminals';
import { CutText } from '../cut-text/CutText';
import styles from './RowTerminal.module.css';

interface RowTerminalProps {
	readonly onGo: (terminal: PageTerminal) => void;
	readonly terminal: PageTerminal;
}

/** The terminal a row belongs to, by its Agent's logo and title or its own, which a press goes to. */
export function RowTerminal({ onGo, terminal }: RowTerminalProps): React.ReactNode {
	const gradientPrefix = React.useId();
	return (
		<button
			className={styles['root']}
			tabIndex={-1}
			type='button'
			onClick={() => onGo(terminal)}
			onMouseDown={(event) => event.preventDefault()}
		>
			<span className={styles['icon']}>
				{terminal.agent === null ? (
					<ProductIcon name='terminal' />
				) : (
					<AgentProviderIcon agents={[terminal.agent]} gradientPrefix={gradientPrefix} />
				)}
			</span>
			<span className={styles['name']}>
				<CutText text={terminal.name} />
			</span>
		</button>
	);
}
