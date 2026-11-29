import { sessionSwitcherMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { WorkbenchSessions } from '../../workbench';
import { StandaloneSessionSwitcher } from '../standalone-session-switcher';

import styles from './SessionStopped.module.css';

export interface SessionStoppedProps {
	/** Loads the window again, which starts its Session, then connects. */
	readonly onStart: () => void;
	readonly sessions: WorkbenchSessions;
	readonly windowControls: 'leading' | 'trailing';
}

/**
 * Covers the Workbench once the window's Session has stopped, as a TUI stays on its stopped Session:
 * Start opens its Workspaces and terminals as they were, and the Session switcher stays where the
 * Workbench showed it. The page keeps every key from the Workbench beneath it, and a press on its
 * empty space keeps focus on it.
 */
export function SessionStopped({
	onStart,
	sessions,
	windowControls,
}: SessionStoppedProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<main
			className={styles['root']}
			data-slot='session-stopped'
			data-workbench-keyboard-capture='true'
			tabIndex={-1}
		>
			<div aria-hidden='true' className={styles['dragRegion']} />
			<StandaloneSessionSwitcher sessions={sessions} windowControls={windowControls} />
			<div className={styles['content']}>
				<h1 className={styles['title']}>
					{intl.formatMessage(sessionSwitcherMessages.stoppedTitle)}
				</h1>
				<p className={styles['description']}>
					{intl.formatMessage(sessionSwitcherMessages.stoppedBody)}
				</p>
				<Button autoFocus className={styles['action']} data-slot='session-start' onClick={onStart}>
					{intl.formatMessage(sessionSwitcherMessages.stoppedStart)}
				</Button>
			</div>
		</main>
	);
}
