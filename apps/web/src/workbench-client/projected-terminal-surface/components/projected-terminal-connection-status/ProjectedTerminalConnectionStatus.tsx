import {
	desktopTrayMessages,
	projectedTerminalMessages,
	sessionSwitcherMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ProjectedTerminalMachineState } from '../../contexts/projected-terminal-surface-capability';
import styles from './ProjectedTerminalConnectionStatus.module.css';

/**
 * Why a terminal shows no live attachment: its own attachment is `recovering` or `disconnected`, or
 * the Session's Server is `reconnecting` while it replaces a lost Worker, or `given-up` once its
 * attempts failed, until a later one succeeds, or the remote node of the `machine` it runs on
 * serves none of its terminals, with the update the row offers while that machine or this computer
 * needs one, null where the window offers none, and, while an older Session keeps the machine
 * connections, that Session and the switch to it, null where the switcher does not list it, or that
 * machine `stopped` it for good, named as it is saved, or null where no name is known, or a person
 * `removed` that machine from the Session.
 */
export type ProjectedTerminalConnectionState =
	| { readonly kind: 'disconnected'; readonly onRetry: () => void }
	| { readonly kind: 'given-up'; readonly onQuitAll: (() => void) | null }
	| {
			readonly holder: ProjectedTerminalShownHolder | null;
			readonly kind: 'machine';
			readonly onSwitchSession: (() => void) | null;
			readonly onUpdate: (() => void) | null;
			readonly onUpdateThisComputer: (() => void) | null;
			readonly state: ProjectedTerminalMachineState;
	  }
	| { readonly kind: 'reconnecting' }
	| { readonly kind: 'recovering' }
	| { readonly kind: 'removed' }
	| { readonly kind: 'stopped'; readonly machine: string | null };

/**
 * The Session that keeps the machine connections, as the row names it: the version it runs, its name
 * where the hub could name it, and the display name the switcher lists it with, or null without one.
 */
interface ProjectedTerminalShownHolder {
	readonly label: string | null;
	readonly session: string | null;
	readonly version: string;
}

interface ProjectedTerminalConnectionStatusProps {
	readonly state: ProjectedTerminalConnectionState;
}

/**
 * The row across the top of a terminal that has no live attachment, with the action that answers it:
 * Retry for its own lost attachment, Quit All while the Server's attempts keep failing, Update
 * while its machine needs an update, Update this computer while the machine's Orchbee is newer, and
 * Switch to the Session that keeps the machine connections, which moves it onto this window's
 * version. A Server or machine state also says what happens to the programs and to what the person
 * types, a disconnected machine how to connect it, one that needs an update, or whose Orchbee is
 * newer, how to update, one an older Session holds which Session that is and that machines connect
 * by themselves once it updates, and one an Orchbee running as administrator blocks that closing it
 * reconnects the machine. A terminal its machine stopped names that machine and says that its
 * program ended, and one whose machine was removed says so.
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
				case 'held-by-session': {
					label = intl.formatMessage(projectedTerminalMessages.machineHeldBySession);
					const holder = state.holder;
					if (holder === null) break;
					// The switcher's name for it: its display name, else Default for `default`.
					let shown: string | null = holder.label ?? holder.session;
					if (holder.label === null && holder.session?.toLowerCase() === 'default') {
						shown = intl.formatMessage(sessionSwitcherMessages.defaultLabel);
					}
					description =
						shown === null
							? intl.formatMessage(
									projectedTerminalMessages.machineHeldBySessionUnnamedDescription,
									{
										version: holder.version,
									},
								)
							: intl.formatMessage(projectedTerminalMessages.machineHeldBySessionDescription, {
									session: shown,
									version: holder.version,
								});
					action =
						state.onSwitchSession === null || shown === null ? null : (
							<Button
								data-slot='projected-terminal-switch-session'
								onClick={state.onSwitchSession}
								variant='outline'
							>
								{intl.formatMessage(projectedTerminalMessages.machineSwitchToSession, {
									session: shown,
								})}
							</Button>
						);
					break;
				}
				case 'hub-elevated':
					label = intl.formatMessage(projectedTerminalMessages.machineHubElevated);
					description = intl.formatMessage(projectedTerminalMessages.machineHubElevatedDescription);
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
