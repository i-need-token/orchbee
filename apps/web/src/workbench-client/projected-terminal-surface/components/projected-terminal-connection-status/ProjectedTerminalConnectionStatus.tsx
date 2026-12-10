import { desktopTrayMessages, projectedTerminalMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ProjectedTerminalMachineState } from '../../contexts/projected-terminal-surface-capability';
import styles from './ProjectedTerminalConnectionStatus.module.css';

/**
 * Why a terminal shows no live attachment: its own attachment is `recovering` or `disconnected`, or
 * the Session's Server is `reconnecting` while it replaces a lost Worker, or `given-up` on it, or the
 * remote node of the `machine` it runs on serves none of its terminals, with the update the row
 * offers while that machine or this computer needs one, null where the window offers none, or that
 * machine `stopped` it for good, named as it is saved, or null where no name is known, or a person
 * `removed` that machine from the Session.
 */
export type ProjectedTerminalConnectionState =
	| { readonly kind: 'disconnected'; readonly onRetry: () => void }
	| { readonly kind: 'given-up'; readonly onQuitAll: (() => void) | null }
	| {
			readonly kind: 'machine';
			readonly onUpdate: (() => void) | null;
			readonly onUpdateThisComputer: (() => void) | null;
			readonly state: ProjectedTerminalMachineState;
	  }
	| { readonly kind: 'reconnecting' }
	| { readonly kind: 'recovering' }
	| { readonly kind: 'removed' }
	| { readonly kind: 'stopped'; readonly machine: string | null };

interface ProjectedTerminalConnectionStatusProps {
	readonly state: ProjectedTerminalConnectionState;
}

/**
 * The row across the top of a terminal that has no live attachment, with the action that answers it:
 * Retry for its own lost attachment, Quit All once the Server gave up, Update while its machine needs
 * an update, and Update this computer while the machine's Orchbee is newer. A Server or machine state
 * also says what happens to the programs and to what the person types, a disconnected machine how to
 * connect it, and one that needs an update, or whose Orchbee is newer, how to update. A terminal its
 * machine stopped names that machine and says that its program ended, and one whose machine was
 * removed says so.
 */
export function ProjectedTerminalConnectionStatus({
	state,
}: ProjectedTerminalConnectionStatusProps): ReactNode {
	const intl = useOrchbeeIntl();
	let label: string = intl.formatMessage(projectedTerminalMessages.connectionRecovering);
	let description: string | null = null;
	let action: ReactNode = null;
	switch (state.kind) {
		case 'disconnected':
			label = intl.formatMessage(projectedTerminalMessages.disconnected);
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
			label = intl.formatMessage(projectedTerminalMessages.runtimeGivenUp);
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
					label = intl.formatMessage(projectedTerminalMessages.machineDisconnected);
					description = intl.formatMessage(
						projectedTerminalMessages.machineDisconnectedDescription,
					);
					break;
				case 'given-up':
					label = intl.formatMessage(projectedTerminalMessages.runtimeGivenUp);
					description = intl.formatMessage(projectedTerminalMessages.machineGivenUpDescription);
					break;
				case 'reconnecting':
					description = intl.formatMessage(
						projectedTerminalMessages.machineReconnectingDescription,
					);
					break;
				case 'updating':
					label = intl.formatMessage(projectedTerminalMessages.machineUpdating);
					description = intl.formatMessage(projectedTerminalMessages.machineUpdatingDescription);
					break;
				case 'needs-update':
					label = intl.formatMessage(projectedTerminalMessages.machineNeedsUpdate);
					description = intl.formatMessage(projectedTerminalMessages.machineNeedsUpdateDescription);
					action =
						state.onUpdate === null ? null : (
							<Button
								data-slot='projected-terminal-update-machine'
								onClick={state.onUpdate}
								variant='outline'
							>
								{intl.formatMessage(projectedTerminalMessages.machineUpdate)}
							</Button>
						);
					break;
				case 'local-needs-update':
					label = intl.formatMessage(projectedTerminalMessages.machineLocalNeedsUpdate);
					description = intl.formatMessage(
						projectedTerminalMessages.machineLocalNeedsUpdateDescription,
					);
					action =
						state.onUpdateThisComputer === null ? null : (
							<Button
								data-slot='projected-terminal-update-this-computer'
								onClick={state.onUpdateThisComputer}
								variant='outline'
							>
								{intl.formatMessage(projectedTerminalMessages.machineUpdateThisComputer)}
							</Button>
						);
					break;
			}
			break;
		case 'reconnecting':
			description = intl.formatMessage(projectedTerminalMessages.runtimeReconnectingDescription);
			break;
		case 'recovering':
			break;
		case 'removed':
			label = intl.formatMessage(projectedTerminalMessages.machineRemoved);
			break;
		case 'stopped':
			if (state.machine === null) {
				label = intl.formatMessage(projectedTerminalMessages.machineStoppedUnnamed);
				description = intl.formatMessage(
					projectedTerminalMessages.machineStoppedUnnamedDescription,
				);
			} else {
				label = intl.formatMessage(projectedTerminalMessages.machineStopped, {
					machine: state.machine,
				});
				description = intl.formatMessage(projectedTerminalMessages.machineStoppedDescription, {
					machine: state.machine,
				});
			}
			break;
	}
	return (
		<div data-projected-terminal-status='true' role='alert'>
			{description === null ? (
				<span>{label}</span>
			) : (
				<span className={styles['text']}>
					<span>{label}</span>
					<span className={styles['description']}>{description}</span>
				</span>
			)}
			{action}
		</div>
	);
}
