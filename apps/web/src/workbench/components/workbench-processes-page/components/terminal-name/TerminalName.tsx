import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { PageTerminal } from '../../model/pageTerminals';
import { CutText } from '../cut-text/CutText';
import styles from './TerminalName.module.css';

interface TerminalNameProps {
	readonly terminal: PageTerminal;
}

/** A terminal by its Agent's logo and title, or by its own title behind a terminal's icon. */
export function TerminalName({ terminal }: TerminalNameProps): React.ReactNode {
	const gradientPrefix = React.useId();
	return (
		<>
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
		</>
	);
}
