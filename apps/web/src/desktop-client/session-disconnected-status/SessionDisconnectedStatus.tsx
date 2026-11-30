import { DESKTOP_SESSION_REJOIN_MILLISECONDS } from '@orchbee/desktop-client-protocol';
import {
	projectedTerminalMessages,
	sessionConnectionMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import styles from './SessionDisconnectedStatus.module.css';

/** Something about the window's Session that holds or does not. Both functions keep their identity. */
export interface SessionStatusSource {
	readonly getSnapshot: () => boolean;
	readonly subscribe: (listener: () => void) => () => void;
}

export interface SessionDisconnectedStatusProps {
	/** Whether this window's Session connection has ended. */
	readonly ended: SessionStatusSource;
	/** Whether a Server serves the Session again but unsaved edits hold back the reload. */
	readonly heldBack: SessionStatusSource;
	readonly onReconnect: () => void;
}

/**
 * Stays once the window's Session connection ends, as the TUI keeps its last state beside its
 * connection status. While Main waits for a Server to serve the Session again, which reloads the
 * window when one does, it says Reconnecting; once that wait is over, Disconnected. Unsaved edits too
 * large to keep over that reload hold it back, which it says too. Reconnect is the person's own start
 * at any time. It sits at the bottom center because Workbench notices and a terminal's control status
 * hold the bottom end.
 */
export function SessionDisconnectedStatus({
	ended,
	heldBack,
	onReconnect,
}: SessionDisconnectedStatusProps): ReactNode {
	const intl = useOrchbeeIntl();
	const disconnected = useSyncExternalStore(ended.subscribe, ended.getSnapshot);
	const held = useSyncExternalStore(heldBack.subscribe, heldBack.getSnapshot);
	const [waitOver, setWaitOver] = useState(false);
	useEffect(() => {
		if (!disconnected) return undefined;
		const timer = setTimeout(() => setWaitOver(true), DESKTOP_SESSION_REJOIN_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [disconnected]);
	if (!disconnected) return null;
	let label: MessageDescriptor = projectedTerminalMessages.connectionRecovering;
	if (held) label = sessionConnectionMessages.editsHeldBack;
	else if (waitOver) label = sessionConnectionMessages.disconnected;
	return (
		<div
			className={styles['root']}
			data-held-back={held || undefined}
			data-slot='session-disconnected-status'
			role='status'
		>
			<span className={styles['label']}>{intl.formatMessage(label)}</span>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							data-slot='session-reconnect'
							onClick={onReconnect}
							size='xs'
							variant='outline'
						/>
					}
				>
					{intl.formatMessage(sessionConnectionMessages.reconnect)}
				</TooltipTrigger>
				<TooltipContent side='top'>
					{intl.formatMessage(sessionConnectionMessages.reconnectDescription)}
				</TooltipContent>
			</Tooltip>
		</div>
	);
}
