import { terminalSettingsMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type {
	TerminalSettingsLent,
	TerminalSettingsMachines,
} from '../../../../types/terminal-settings-surface';
import { answersConfirmation } from '../../../../utils/answersConfirmation';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import styles from './LentRow.module.css';

interface LentRowProps {
	readonly lent: TerminalSettingsLent;
	readonly machines: TerminalSettingsMachines;
	readonly query: string;
}

/**
 * One Session of another computer that runs terminals here, with how many run and what they use.
 * Reclaim's first press says in place of the numbers what stops, and Reclaim there stops it; the
 * row says so while its terminals are being stopped, and goes once they are.
 */
export function LentRow({ lent, machines, query }: LentRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [confirming, setConfirming] = React.useState(false);
	if (confirming && lent.reclaiming) setConfirming(false);
	let description = lent.summary;
	let tone: 'neutral' | 'warning' = 'neutral';
	if (confirming) {
		description = lent.confirmation;
		tone = 'warning';
	} else if (lent.reclaiming) {
		description = intl.formatMessage(messages.pageMachinesLentReclaiming);
	}
	const reclaim = intl.formatMessage(messages.pageMachinesLentReclaim);
	return (
		<SettingsRow
			description={description}
			descriptionTone={tone}
			label={lent.name}
			query={query}
			settingId={`machines.lent.${lent.node}`}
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
						{intl.formatMessage(messages.pageMachinesLentNotNow)}
					</Button>
					<Button
						aria-label={`${reclaim}: ${lent.name}`}
						size='sm'
						type='button'
						variant='destructive'
						onClick={(event) => {
							if (!answersConfirmation(event)) return;
							setConfirming(false);
							machines.request({ act: 'reclaim', node: lent.node });
						}}
					>
						{reclaim}
					</Button>
				</span>
			) : (
				<Button
					aria-label={`${reclaim}: ${lent.name}`}
					disabled={lent.reclaiming}
					size='sm'
					type='button'
					variant='destructive'
					onClick={() => setConfirming(true)}
				>
					{reclaim}
				</Button>
			)}
		</SettingsRow>
	);
}
