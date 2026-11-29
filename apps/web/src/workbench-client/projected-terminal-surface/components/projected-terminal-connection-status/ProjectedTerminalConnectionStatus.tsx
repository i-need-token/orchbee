import { desktopTrayMessages, projectedTerminalMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ProjectedTerminalMachineState } from '../../contexts/projected-terminal-surface-capability';
import styles from './ProjectedTerminalConnectionStatus.module.css';

/**
 * Why a terminal shows no live attachment: its own attachment is `recovering` or `disconnected`, or
 * the Session's Server is `reconnecting` while it replaces a lost Worker, or `given-up` on it, or the
 * remote node of the `machine` it runs on serves none of its terminals.
 */
export type ProjectedTerminalConnectionState =
	| { readonly kind: 'disconnected'; readonly onRetry: () => void }
	| { readonly kind: 'given-up'; readonly onQuitAll: (() => void) | null }
	| { readonly kind: 'machine'; readonly state: ProjectedTerminalMachineState }
	| { readonly kind: 'reconnecting' }
	| { readonly kind: 'recovering' };

interface ProjectedTerminalConnectionStatusProps {
	readonly state: ProjectedTerminalConnectionState;
}

/**
 * The row across the top of a terminal that has no live attachment, with the action that answers it:
 * Retry for its own lost attachment, Quit All once the Server gave up. A Server or machine state also
 * says what happens to the programs and to what the person types, and a disconnected machine how to
 * connect it.
 */
export function ProjectedTerminalConnectionStatus({
	state,
}: ProjectedTerminalConnectionStatusProps): ReactNode {
	const intl = useOrchbeeIntl();
	let label = projectedTerminalMessages.connectionRecovering;
	let description: string | null = null;
	let action: ReactNode = null;
	switch (state.kind) {
		case 'disconnected':
			label = projectedTerminalMessages.disconnected;
			action = (
				<Button
					data-slot='projected-terminal-retry-connection'
					onClick={state.onRetry}
					variant='outline'
				>
					{intl.formatMessage(projectedTerminalMessages.retryConnection)}
				</Button>
			);
			break;
		case 'given-up':
			label = projectedTerminalMessages.runtimeGivenUp;
			description = intl.formatMessage(projectedTerminalMessages.runtimeGivenUpDescription);
			action =
				state.onQuitAll === null ? null : (
					<Button
						data-slot='projected-terminal-quit-all'
						onClick={state.onQuitAll}
						variant='outline'
					>
						{intl.formatMessage(desktopTrayMessages.quitAll)}
					</Button>
				);
			break;
		case 'machine':
			switch (state.state) {
				case 'disconnected':
					label = projectedTerminalMessages.machineDisconnected;
					description = intl.formatMessage(
						projectedTerminalMessages.machineDisconnectedDescription,
					);
					break;
				case 'given-up':
					label = projectedTerminalMessages.runtimeGivenUp;
					description = intl.formatMessage(projectedTerminalMessages.machineGivenUpDescription);
					break;
				case 'reconnecting':
					description = intl.formatMessage(
						projectedTerminalMessages.machineReconnectingDescription,
					);
					break;
			}
			break;
		case 'reconnecting':
			description = intl.formatMessage(projectedTerminalMessages.runtimeReconnectingDescription);
			break;
		case 'recovering':
			break;
	}
	return (
		<div data-projected-terminal-status='true' role='alert'>
			{description === null ? (
				<span>{intl.formatMessage(label)}</span>
			) : (
				<span className={styles['text']}>
					<span>{intl.formatMessage(label)}</span>
					<span className={styles['description']}>{description}</span>
				</span>
			)}
			{action}
		</div>
	);
}
