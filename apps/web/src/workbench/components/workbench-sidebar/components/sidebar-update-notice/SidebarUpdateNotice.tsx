import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, createHoverCardHandle, HoverCard, HoverCardTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import {
	ClientUpdateButton,
	describeClientUpdateStep,
	describeClientUpdateStop,
} from '../../../../../client-update-progress';
import { chooseReleaseHeadline } from '../../../../../release-notes';
import type { WorkbenchClientUpdateView } from '../../../../hooks/useWorkbenchClientUpdate';
import { useWorkbenchUpdateStanding } from '../../../../hooks/useWorkbenchUpdateStanding';
import { UpdateNotesCard } from '../../../update-notes-card/UpdateNotesCard';
import { UpdateProgressMark } from '../../../update-progress-mark/UpdateProgressMark';
import styles from './SidebarUpdateNotice.module.css';

interface SidebarUpdateNoticeProps {
	/** Opens the page of what the update brings; absent where the host has none. */
	readonly onShowReleaseNotes: (() => void) | undefined;
	readonly onUpdate: () => void;
	readonly source: WorkbenchClientUpdateView['source'];
}

/** How long the pointer rests on the notice before its card shows, in milliseconds. */
const CARD_DELAY = 200;

/** A pointer press on the notice leaves the focus where it is: in the terminal the person types in. */
function keepFocus(event: React.MouseEvent<HTMLElement>): void {
	event.preventDefault();
}

/**
 * That an update is ready, in words at the Sidebar's foot, with the button that carries it out: a
 * part of the Sidebar, which covers nothing and stays until the window has switched. The first new
 * thing it brings stands under the title, all of it in the card the pointer opens and on the page a
 * press on the words does. From the press on Update until the end the button shows that the update
 * goes on and the words name the step; one that waits or failed says why, and can be pressed again.
 */
export function SidebarUpdateNotice({
	onShowReleaseNotes,
	onUpdate,
	source,
}: SidebarUpdateNoticeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [card] = React.useState(() => createHoverCardHandle<null>());
	const standing = useWorkbenchUpdateStanding(source);
	if (standing === null) return null;
	const { notes, offer, running, stopped } = standing;
	const { version } = offer;
	const step = running === null ? null : describeClientUpdateStep(intl, running, offer);
	const reason = stopped === null ? null : describeClientUpdateStop(intl, stopped);
	const headline = chooseReleaseHeadline(notes);
	let about = <span className={styles['about']}>{version}</span>;
	if (reason !== null) about = <span className={styles['reason']}>{reason}</span>;
	else if (headline !== null) {
		about = (
			<span className={styles['about']} lang={headline.language}>
				{headline.text}
			</span>
		);
	}
	const words =
		step === null ? (
			<>
				<span className={styles['title']}>
					{intl.formatMessage(
						offer.kind === 'session'
							? workbenchMessages.updateNoticeSession
							: workbenchMessages.updateNoticeTitle,
					)}
				</span>
				{about}
			</>
		) : (
			<span className={styles['title']}>{step}</span>
		);
	return (
		<>
			<HoverCardTrigger
				delay={CARD_DELAY}
				handle={card}
				payload={null}
				render={
					<div
						className={styles['root']}
						data-slot='workbench-sidebar-update'
						onMouseDown={keepFocus}
					/>
				}
			>
				{notes.length === 0 || onShowReleaseNotes === undefined ? (
					<div aria-live='polite' className={styles['words']}>
						{words}
					</div>
				) : (
					<button
						aria-live='polite'
						className={styles['words']}
						type='button'
						onClick={onShowReleaseNotes}
					>
						{words}
					</button>
				)}
				<Button
					aria-label={step ?? undefined}
					className={styles['action']}
					disabled={step !== null}
					focusableWhenDisabled
					size='xs'
					type='button'
					onClick={onUpdate}
				>
					<span className={styles['name']}>{intl.formatMessage(workbenchMessages.update)}</span>
					{running === null ? null : (
						<span className={styles['mark']}>
							<UpdateProgressMark percent={running.percent} />
						</span>
					)}
				</Button>
			</HoverCardTrigger>
			{notes.length === 0 ? null : (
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
			)}
		</>
	);
}
