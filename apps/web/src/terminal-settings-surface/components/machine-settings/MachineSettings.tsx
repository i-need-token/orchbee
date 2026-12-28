import { terminalSettingsMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { useTerminalSettingsMachines } from '../../hooks/useTerminalSettingsMachines';
import type {
	TerminalSettingsMachine,
	TerminalSettingsMachines,
} from '../../types/terminal-settings-surface';
import { MachineAddProgress } from '../machine-add-progress/MachineAddProgress';
import { SettingFailure } from '../setting-failure/SettingFailure';
import { SettingsChildPage } from '../settings-child-page/SettingsChildPage';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';
import { LentRow } from './components/lent-row/LentRow';
import { MachinePage } from './components/machine-page/MachinePage';
import { MachineStateWord } from './components/machine-state-word/MachineStateWord';
import styles from './MachineSettings.module.css';

interface MachineSettingsProps {
	readonly machines: TerminalSettingsMachines;
	/** Opens About and checks for an update of this computer; absent where Settings has no About. */
	readonly onUpdateThisComputer?: (() => void) | undefined;
	readonly query: string;
}

/**
 * Settings › Machines, as the TUI's: this computer, then each saved machine with its address and
 * either what it has free or its state word; Manage opens the machine's page. Below them, while
 * another computer runs terminals here, the Lent group lists each of its Sessions with how many
 * terminals run and what they use, and Reclaim stops them. Every sentence about a machine comes
 * worded from the machines process, so both Clients say the same thing.
 */
export function MachineSettings({
	machines,
	onUpdateThisComputer,
	query,
}: MachineSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const view = useTerminalSettingsMachines(machines);
	const [shown, setShown] = React.useState<string | null>(null);
	// The machines' free capacity is read only while the list or a machine's page shows it.
	React.useEffect(() => machines.showCapacity(), [machines]);
	if (view === null) return null;
	const searching = query.trim() !== '';
	// The page follows its machine, so a removed machine closes it.
	const machine = searching ? undefined : view.machines.find((entry) => entry.machine === shown);
	const unknown = intl.formatMessage(messages.pageMachinesUnknown);
	const manage = intl.formatMessage(messages.pageMachinesManage);
	// An add whose form is away stands as a row of its own until it is saved or given up.
	const form = view.add.form;
	const adding = form !== null && !form.shown && form.address !== '' ? form : null;
	return (
		<>
			<SettingsGroup
				description={intl.formatMessage(messages.pageMachinesDescription)}
				note={view.hub === null ? undefined : <span className={styles['note']}>{view.hub}</span>}
			>
				{searching ? null : <SettingFailure message={view.notice?.text ?? null} />}
				<SettingsRow
					description={intl.formatMessage(
						view.machines.length === 0
							? messages.pageMachinesNone
							: messages.pageMachinesColumnNote,
					)}
					label={intl.formatMessage(messages.pageMachinesThisComputer)}
					query={query}
					settingId='machines.local'
				>
					<span className={styles['value']}>{view.local.summary}</span>
				</SettingsRow>
				{view.machines.map((entry) => (
					<SettingsRow
						key={entry.machine}
						description={entry.address ?? unknown}
						label={entry.label}
						machineColor={entry.color}
						query={query}
						settingId={`machines.${entry.machine}`}
					>
						<ListValue machine={entry} />
						<Button
							aria-label={`${manage}: ${entry.label}`}
							size='sm'
							type='button'
							variant='outline'
							onClick={() => setShown(entry.machine)}
						>
							{manage}
						</Button>
					</SettingsRow>
				))}
				{adding === null || searching ? null : (
					<SettingsRow
						description={[adding.status?.text, ...adding.lines].filter(Boolean).join(' ')}
						label={adding.address}
						machineColor={adding.color}
						query={query}
						settingId='machines.adding'
					>
						{adding.progress === null || !adding.running ? null : (
							<span className={styles['progress']}>
								<MachineAddProgress label={adding.address} progress={adding.progress} />
							</span>
						)}
						<Button
							size='sm'
							type='button'
							variant='outline'
							onClick={() => machines.request({ act: 'add-open' })}
						>
							{view.add.labels.show}
						</Button>
					</SettingsRow>
				)}
				{searching ? null : (
					// The card's last line, as Add profile is on Profiles.
					<button
						className={styles['addRow']}
						data-settings-row
						type='button'
						onClick={() => machines.request({ act: 'add-open' })}
					>
						<ProductIcon name='add' />
						{view.add.labels.addMachine}
					</button>
				)}
			</SettingsGroup>
			{view.lent.length === 0 ? null : (
				<SettingsGroup
					description={intl.formatMessage(messages.pageMachinesLentDescription)}
					label={intl.formatMessage(messages.pageMachinesLentLabel)}
				>
					{view.lent.map((entry) => (
						<LentRow key={entry.node} lent={entry} machines={machines} query={query} />
					))}
				</SettingsGroup>
			)}
			{machine === undefined ? null : (
				<SettingsChildPage
					machineColor={machine.color}
					title={machine.label}
					onBack={() => setShown(null)}
				>
					<MachinePage
						machine={machine}
						machines={machines}
						passwords={view.passwords}
						onUpdateThisComputer={onUpdateThisComputer}
					/>
				</SettingsChildPage>
			)}
		</>
	);
}

/** What a connected machine has free, or else its state word in its tone. */
function ListValue({ machine }: { readonly machine: TerminalSettingsMachine }): React.ReactNode {
	if (machine.state === 'online') {
		return <span className={styles['value']}>{machine.capacity.summary}</span>;
	}
	return <MachineStateWord machine={machine} />;
}
