import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	createHoverCardHandle,
	HoverCard,
	HoverCardTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import {
	ClientUpdateButton,
	describeClientUpdateStep,
	describeClientUpdateStop,
} from '../../../../../client-update-progress';
import type { WorkbenchClientUpdateView } from '../../../../hooks/useWorkbenchClientUpdate';
import { useWorkbenchUpdateStanding } from '../../../../hooks/useWorkbenchUpdateStanding';
import { UpdateNotesCard } from '../../../update-notes-card/UpdateNotesCard';
import { UpdateProgressMark } from '../../../update-progress-mark/UpdateProgressMark';
import styles from './RailUpdateSign.module.css';

interface RailUpdateSignProps {
	readonly onUpdate: () => void;
	readonly source: WorkbenchClientUpdateView['source'];
}

/** How long the pointer rests on the sign before its card shows, in milliseconds. */
const CARD_DELAY = 200;

/**
 * The sign that an update is ready while the Sidebar, whose notice says it in words, is hidden: the
 * rail's one colored thing, a tile whose press updates at once. From the press until the window
 * switched it keeps its place, shows that the update goes on and names the step; one that waits or
 * failed can be pressed again and says why. Where the host has notes of what the update brings, a
 * card shows them, and a tooltip the few words else.
 */
export function RailUpdateSign({ onUpdate, source }: RailUpdateSignProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [card] = React.useState(() => createHoverCardHandle<null>());
	const standing = useWorkbenchUpdateStanding(source);
	if (standing === null) return null;
	const { notes, offer, running, stopped } = standing;
	const { version } = offer;
	const step = running === null ? null : describeClientUpdateStep(intl, running, offer);
	const reason = stopped === null ? null : describeClientUpdateStop(intl, stopped);
	const name = step ?? intl.formatMessage(workbenchMessages.updateName, { version });
	const sign = (
		<button
			aria-description={reason ?? undefined}
			aria-disabled={running !== null}
			aria-label={name}
			className={styles['root']}
			data-running={running === null ? undefined : ''}
			data-slot='workbench-rail-update'
			type='button'
			onClick={running === null ? onUpdate : undefined}
		/>
	);
	const tile = (
		<span className={styles['tile']}>
			{running === null ? (
				<ProductIcon name='arrow-up' size='navigation' />
			) : (
				<UpdateProgressMark percent={running.percent} />
			)}
		</span>
	);
	if (notes.length > 0) {
		return (
			<>
				<HoverCardTrigger delay={CARD_DELAY} handle={card} payload={null} render={sign}>
					{tile}
				</HoverCardTrigger>
				<HoverCard handle={card} kind='sheet' side='right'>
					{() => (
						<UpdateNotesCard
							action={<ClientUpdateButton updating={running !== null} onUpdate={onUpdate} />}
							notes={notes}
							standing={step ?? reason ?? intl.formatMessage(workbenchMessages.updateKeepsRunning)}
							title={intl.formatMessage(workbenchMessages.updateName, { version })}
						/>
					)}
				</HoverCard>
			</>
		);
	}
	return (
		<Tooltip>
			<TooltipTrigger render={sign}>{tile}</TooltipTrigger>
			<TooltipContent side='right'>
				{step !== null || reason !== null
					? name
					: intl.formatMessage(workbenchMessages.updateTooltip, { version })}
				{reason === null ? null : (
					<>
						<br />
						{reason}
					</>
				)}
			</TooltipContent>
		</Tooltip>
	);
}
