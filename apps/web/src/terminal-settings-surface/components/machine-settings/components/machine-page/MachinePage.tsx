import { terminalSettingsMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Input } from '@orchbee/ui/components';
import * as React from 'react';

import type {
	TerminalSettingsMachine,
	TerminalSettingsMachines,
} from '../../../../types/terminal-settings-surface';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import { MachineColorSelect } from '../machine-color-select/MachineColorSelect';
import { MachineStateWord } from '../machine-state-word/MachineStateWord';
import styles from './MachinePage.module.css';

/** A machine's name holds at most this many UTF-8 bytes, as the catalog admits. */
const LABEL_BYTES = 128;

interface MachinePageProps {
	readonly machine: TerminalSettingsMachine;
	readonly machines: TerminalSettingsMachines;
	/** Opens About and checks for an update of this computer; without it that action shows no button. */
	readonly onUpdateThisComputer?: (() => void) | undefined;
	readonly passwords: boolean;
	/** Whether Stop its terminals shows: only while a saved machine joins that computer's own Session. */
	readonly stops: boolean;
}

/**
 * A saved machine's page, as the TUI's: its name, color, address, status with its one action, what
 * it has free while connected, its saved password, then stopping its terminals where that applies,
 * and removing it.
 * Nothing changes on a machine whose terminals are being stopped, or that the Session releases for
 * its removal.
 */
export function MachinePage({
	machine,
	machines,
	onUpdateThisComputer,
	passwords,
	stops,
}: MachinePageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const idle = !machine.stopping && machine.removing !== true;
	const id = machine.machine;
	const action =
		machine.action?.act === 'update-this-computer' && onUpdateThisComputer === undefined
			? null
			: machine.action;
	return (
		<>
			<SettingsGroup>
				<NameRow machine={machine} machines={machines} />
				<SettingsRow
					description={intl.formatMessage(messages.pageMachinesColorDescription)}
					label={intl.formatMessage(messages.pageMachinesColorLabel)}
					query=''
				>
					<MachineColorSelect
						named
						color={machine.color}
						disabled={!idle}
						onChoose={(color) => machines.request({ act: 'set-color', color, machine: id })}
					/>
				</SettingsRow>
				<SettingsRow
					description={intl.formatMessage(messages.pageMachinesAddressDescription)}
					label={intl.formatMessage(messages.pageMachinesAddressLabel)}
					query=''
				>
					<span className={styles['value']}>
						{machine.address ?? intl.formatMessage(messages.pageMachinesUnknown)}
					</span>
				</SettingsRow>
				<SettingsRow
					description={machine.status}
					label={intl.formatMessage(messages.pageMachinesStatusLabel)}
					query=''
				>
					<MachineStateWord machine={machine} />
					{action === null ? null : (
						<Button
							disabled={!idle}
							size='sm'
							type='button'
							variant='outline'
							onClick={() => {
								if (action.act === 'update-this-computer') onUpdateThisComputer?.();
								else machines.request({ act: action.act, machine: id });
							}}
						>
							{action.label}
						</Button>
					)}
				</SettingsRow>
				{machine.state === 'online' ? (
					<SettingsRow
						description={machine.capacity.long}
						label={intl.formatMessage(messages.pageMachinesFreeLabel)}
						query=''
					/>
				) : null}
				{passwords ? (
					<SettingsRow
						description={intl.formatMessage(messages.pageMachinesPasswordDescription)}
						label={intl.formatMessage(messages.pageMachinesPasswordLabel)}
						query=''
					>
						<Button
							disabled={!idle}
							size='sm'
							type='button'
							variant='outline'
							onClick={() => machines.request({ act: 'forget-password', machine: id })}
						>
							{intl.formatMessage(messages.pageMachinesPasswordForget)}
						</Button>
					</SettingsRow>
				) : null}
			</SettingsGroup>
			<SettingsGroup>
				{stops ? <StopRow machine={machine} machines={machines} /> : null}
				<RemoveRow machine={machine} machines={machines} />
			</SettingsGroup>
		</>
	);
}

/** The name field: Enter or leaving it renames the machine; Escape puts the saved name back. */
function NameRow({
	machine,
	machines,
}: Omit<MachinePageProps, 'passwords' | 'stops'>): React.ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(messages.pageMachinesNameLabel);
	const [draft, setDraft] = React.useState(machine.label);
	const [saved, setSaved] = React.useState(machine.label);
	// A rename from anywhere, this page's included, replaces the field once it is reported.
	if (saved !== machine.label) {
		setSaved(machine.label);
		setDraft(machine.label);
	}
	const commit = (): void => {
		const next = draft.trim();
		if (next === '' || next === machine.label) {
			setDraft(machine.label);
			return;
		}
		machines.request({ act: 'rename', label: next, machine: machine.machine });
	};
	return (
		<SettingsRow
			description={intl.formatMessage(messages.pageMachinesNameDescription)}
			label={label}
			query=''
		>
			<Input
				aria-label={label}
				className={styles['name']}
				disabled={machine.stopping || machine.removing === true}
				spellCheck={false}
				value={draft}
				onBlur={commit}
				onChange={(event) => {
					const next = event.currentTarget.value;
					if (new TextEncoder().encode(next).length <= LABEL_BYTES) setDraft(next);
				}}
				onKeyDown={(event) => {
					if (event.nativeEvent.isComposing) return;
					if (event.key === 'Enter') {
						event.preventDefault();
						commit();
					} else if (event.key === 'Escape' && draft !== machine.label) {
						// The first Escape gives the saved name back; the next leaves the page.
						event.stopPropagation();
						setDraft(machine.label);
					}
				}}
			/>
		</SettingsRow>
	);
}

/**
 * Stop its terminals: the first press states what stops, and Stop there stops it. The row says
 * so while the machine is not connected, and while its terminals are being stopped.
 */
function StopRow({
	machine,
	machines,
}: Omit<MachinePageProps, 'passwords' | 'stops'>): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [confirming, setConfirming] = React.useState(false);
	const online = machine.state === 'online';
	const available = online && !machine.stopping;
	if (confirming && !available) setConfirming(false);
	let description = intl.formatMessage(messages.pageMachinesStopDescription);
	let tone: 'neutral' | 'warning' = 'neutral';
	if (confirming) {
		description = machine.stopConfirmation;
		tone = 'warning';
	} else if (machine.stopping) {
		description = intl.formatMessage(messages.pageMachinesStopping);
	} else if (!online) {
		description = machine.notConnected;
	}
	const stop = intl.formatMessage(messages.pageMachinesStopAction);
	return (
		<SettingsRow
			description={description}
			descriptionTone={tone}
			label={intl.formatMessage(messages.pageMachinesStopLabel)}
			query=''
		>
			{confirming ? (
				<span className={styles['confirm']}>
					<Button size='sm' type='button' variant='ghost' onClick={() => setConfirming(false)}>
						{intl.formatMessage(messages.pageMachinesStopCancel)}
					</Button>
					<Button
						size='sm'
						type='button'
						variant='destructive'
						onClick={() => {
							setConfirming(false);
							machines.request({ act: 'stop', machine: machine.machine });
						}}
					>
						{stop}
					</Button>
				</span>
			) : (
				<Button
					disabled={!available}
					size='sm'
					type='button'
					variant='destructive'
					onClick={() => setConfirming(true)}
				>
					{stop}
				</Button>
			)}
		</SettingsRow>
	);
}

/**
 * Remove: where it stops the Session's terminals on the machine, the first press states how many,
 * and Remove there removes it; otherwise the first press removes it. The row says so while the
 * Session releases the machine.
 */
function RemoveRow({
	machine,
	machines,
}: Omit<MachinePageProps, 'passwords' | 'stops'>): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [confirming, setConfirming] = React.useState(false);
	const removal = machine.removal ?? null;
	const removing = machine.removing === true;
	const available = !machine.stopping && !removing;
	const asks = removal !== null && removal.terminals > 0;
	if (confirming && (!available || !asks)) setConfirming(false);
	let description = machine.removeDescription;
	let tone: 'neutral' | 'warning' = 'neutral';
	if (confirming && removal !== null) {
		description = intl.formatMessage(messages.pageMachinesRemoveConfirmation, {
			machine: machine.label,
			reach: removal.reachable ? 'reachable' : 'unreachable',
			terminals: removal.terminals,
		});
		tone = 'warning';
	} else if (removing) {
		description = intl.formatMessage(messages.pageMachinesRemoving);
	}
	const remove = intl.formatMessage(messages.pageMachinesRemoveAction);
	const request = (): void => machines.request({ act: 'remove', machine: machine.machine });
	return (
		<SettingsRow
			description={description}
			descriptionTone={tone}
			label={intl.formatMessage(messages.pageMachinesRemoveLabel)}
			query=''
		>
			{confirming ? (
				<span className={styles['confirm']}>
					<Button size='sm' type='button' variant='ghost' onClick={() => setConfirming(false)}>
						{intl.formatMessage(messages.pageMachinesRemoveNotNow)}
					</Button>
					<Button
						size='sm'
						type='button'
						variant='destructive'
						onClick={() => {
							setConfirming(false);
							request();
						}}
					>
						{remove}
					</Button>
				</span>
			) : (
				<Button
					disabled={!available}
					size='sm'
					type='button'
					variant='destructive'
					onClick={() => (asks ? setConfirming(true) : request())}
				>
					{remove}
				</Button>
			)}
		</SettingsRow>
	);
}
