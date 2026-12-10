import { sessionConnectionMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import styles from './StopCommand.module.css';

interface StopCommandProps {
	/** The command a person runs in a terminal, as written. */
	readonly command: string;
}

/**
 * The command that stops a Session too old to join, where no terminal window opened for it: shown
 * as written, selectable, and copied whole by its button.
 */
export function StopCommand({ command }: StopCommandProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [copied, setCopied] = useState(false);
	const copy = (): void => {
		// A refused clipboard leaves the button as it was, and the command there to select.
		void navigator.clipboard.writeText(command).then(
			() => setCopied(true),
			() => setCopied(false),
		);
	};
	return (
		<div className={styles['root']}>
			<pre className={styles['command']} data-slot='session-stop-command'>
				{command}
			</pre>
			<Button onBlur={() => setCopied(false)} onClick={copy} size='sm' variant='outline'>
				{intl.formatMessage(
					copied
						? sessionConnectionMessages.unavailableOlderSessionCopied
						: sessionConnectionMessages.unavailableOlderSessionCopy,
				)}
			</Button>
		</div>
	);
}
