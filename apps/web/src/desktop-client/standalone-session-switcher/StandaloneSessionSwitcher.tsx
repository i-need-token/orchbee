import { useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import {
	useWorkbenchSessionSwitcher,
	WorkbenchSessionDialogs,
	WorkbenchSessionSwitcher,
	type WorkbenchSessions,
	type WorkbenchSessionSwitcherNotice,
} from '../../workbench';

import styles from './StandaloneSessionSwitcher.module.css';

export interface StandaloneSessionSwitcherProps {
	readonly sessions: WorkbenchSessions;
	/** Where the window's own buttons sit: the traffic lights lead on macOS. */
	readonly windowControls: 'leading' | 'trailing';
}

/**
 * The Session switcher of a window page that holds no Workbench, such as a stopped Session's: where
 * a Workbench shows it, so it stays put as the window changes pages, with its dialogs and a status
 * line at the bottom end that says a change that did not finish until the next key or press.
 */
export function StandaloneSessionSwitcher({
	sessions,
	windowControls,
}: StandaloneSessionSwitcherProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [notice, setNotice] = useState<WorkbenchSessionSwitcherNotice | null>(null);
	const switcher = useWorkbenchSessionSwitcher({ report: setNotice, sessions, shown: true });
	useEffect(() => {
		if (notice === null) return undefined;
		const dismiss = (): void => setNotice(null);
		window.addEventListener('keydown', dismiss, true);
		window.addEventListener('pointerdown', dismiss, true);
		return () => {
			window.removeEventListener('keydown', dismiss, true);
			window.removeEventListener('pointerdown', dismiss, true);
		};
	}, [notice]);
	if (switcher === null) return null;
	return (
		<>
			<div
				className={styles['position']}
				data-slot='standalone-session-switcher'
				data-window-controls={windowControls}
			>
				<WorkbenchSessionSwitcher switcher={switcher} />
			</div>
			<WorkbenchSessionDialogs switcher={switcher} />
			<div className={styles['notice']} role='status'>
				{notice === null ? null : (
					<span className={styles['noticeText']}>
						{intl.formatMessage(notice.descriptor, notice.values)}
					</span>
				)}
			</div>
		</>
	);
}
