import { terminalSettingsMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Input } from '@orchbee/ui/components';
import * as React from 'react';

import { ColorPickerButton, useColorPickerMessages } from '../../../../../color-picker';
import {
	machineColorValue,
	machineSwatchColor,
	parseMachineCustomColor,
	type MachineColor,
} from '../../../../../machine-color';
import type {
	TerminalSettingsMachine,
	TerminalSettingsMachineUpdates,
	TerminalSettingsMachines,
} from '../../../../types/terminal-settings-surface';
import { answersConfirmation } from '../../../../utils/answersConfirmation';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import { SettingsSelect } from '../../../settings-select/SettingsSelect';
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
}

/**
 * A saved machine's page, as the TUI's: its name and color, updates, address, status with its one
 * action, what it has free while connected, its saved password, then removing it. Nothing changes
 * on a machine that the Session releases for its removal.
 */
export function MachinePage({
	machine,
	machines,
	onUpdateThisComputer,
	passwords,
}: MachinePageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const idle = machine.removing !== true;
	const id = machine.machine;
	const action =
		machine.action?.act === 'update-this-computer' && onUpdateThisComputer === undefined
			? null
			: machine.action;
	return (
		<>
			<SettingsGroup>
				<NameRow machine={machine} machines={machines} />
				<UpdatesRow disabled={!idle} machine={machine} machines={machines} />
				<SettingsRow
					description={intl.formatMessage(messages.pageMachinesAddressDescription)}
					label={intl.formatMessage(messages.pageMachinesAddressLabel)}
					query=''
				>
					<span className={styles['value']}>
						{machine.address ?? intl.formatMessage(messages.pageMachinesUnknown)}
						{machine.options === null || machine.options === undefined ? null : (
							<span className={styles['options']}>{machine.options}</span>
						)}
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
				<RemoveRow machine={machine} machines={machines} />
			</SettingsGroup>
		</>
	);
}

/** Updates: Automatic keeps the machine on this computer's version; Manual asks before installing. */
function UpdatesRow({
	disabled,
	machine,
	machines,
}: {
	readonly disabled: boolean;
	readonly machine: TerminalSettingsMachine;
	readonly machines: TerminalSettingsMachines;
}): React.ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(messages.pageMachinesUpdatesLabel);
	const options: readonly {
		readonly label: string;
		readonly value: TerminalSettingsMachineUpdates;
	}[] = [
		{ label: intl.formatMessage(messages.pageMachinesUpdatesManaged), value: 'managed' },
		{ label: intl.formatMessage(messages.pageMachinesUpdatesManual), value: 'manual' },
	];
	return (
		<SettingsRow
			description={intl.formatMessage(
				machine.updates === 'managed'
					? messages.pageMachinesUpdatesManagedDescription
					: messages.pageMachinesUpdatesManualDescription,
			)}
			label={label}
			query=''
		>
			<SettingsSelect
				disabled={disabled}
				label={label}
				options={options}
				value={machine.updates}
				onValueChange={(updates) =>
					machines.request({ act: 'set-updates', machine: machine.machine, updates })
				}
			/>
		</SettingsRow>
	);
}

/**
 * The name with its color before it, in which the field writes it, as every place that shows the
 * machine does; a color being picked shows there at once. Enter or leaving the field renames the
 * machine; Escape puts the saved name back.
 */
function NameRow({ machine, machines }: Omit<MachinePageProps, 'passwords'>): React.ReactNode {
	const intl = useOrchbeeIntl();
	const colorMessages = useColorPickerMessages();
	// A color being picked shows until the machine's own moves on from the one it was picked over.
	const [picked, setPicked] = React.useState<{
		readonly color: MachineColor;
		readonly over: MachineColor;
	} | null>(null);
	const color = picked !== null && picked.over === machine.color ? picked.color : machine.color;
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
			<ColorPickerButton
				color={machineSwatchColor(machine.color)}
				disabled={machine.removing === true}
				messages={colorMessages}
				onColor={(next) => {
					const shown = parseMachineCustomColor(next);
					if (shown !== null) setPicked({ color: shown, over: machine.color });
				}}
				onSettledColor={(next) => {
					const settled = parseMachineCustomColor(next);
					if (settled === null || settled === machine.color) return;
					machines.request({ act: 'set-color', color: settled, machine: machine.machine });
				}}
			/>
			<Input
				aria-label={label}
				className={styles['name']}
				disabled={machine.removing === true}
				size='sm'
				spellCheck={false}
				style={{ '--ob-comp-machine-color': machineColorValue(color) }}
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
 * Remove: where it stops the Session's terminals on the machine, the first press states how many,
 * and Remove there removes it; otherwise the first press removes it. The row says so while the
 * Session releases the machine.
 */
function RemoveRow({ machine, machines }: Omit<MachinePageProps, 'passwords'>): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [confirming, setConfirming] = React.useState(false);
	const removal = machine.removal ?? null;
	const removing = machine.removing === true;
	const available = !removing;
	const asks = removal !== null && removal.terminals > 0;
	if (confirming && (!available || !asks)) setConfirming(false);
	const confirmation =
		confirming && removal !== null
			? intl.formatMessage(messages.pageMachinesRemoveConfirmation, {
					machine: machine.label,
					reach: removal.reachable ? 'reachable' : 'unreachable',
					terminals: removal.terminals,
				})
			: undefined;
	const remove = intl.formatMessage(messages.pageMachinesRemoveAction);
	const request = (): void => machines.request({ act: 'remove', machine: machine.machine });
	return (
		<SettingsRow
			confirmation={confirmation}
			description={
				removing ? intl.formatMessage(messages.pageMachinesRemoving) : machine.removeDescription
			}
			label={intl.formatMessage(messages.pageMachinesRemoveLabel)}
			query=''
		>
			{confirming ? (
				<span className={styles['confirm']}>
					<Button
						size='sm'
						type='button'
						variant='ghost'
						onClick={(event) => {
							if (answersConfirmation(event)) setConfirming(false);
						}}
					>
						{intl.formatMessage(messages.pageMachinesRemoveNotNow)}
					</Button>
					<Button
						size='sm'
						type='button'
						variant='destructive'
						onClick={(event) => {
							if (!answersConfirmation(event)) return;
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
