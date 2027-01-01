import { projectedTerminalMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { resetTime } from '../../../../agent-conversation-view';
import type { ProjectedTerminalQuotaStop } from '../../contexts/projected-terminal-surface-capability';
import type { ProjectedTerminalQuotaResumeView } from '../../hooks/useProjectedTerminalQuotaResume';
import styles from './ProjectedTerminalQuotaResume.module.css';

interface ProjectedTerminalQuotaResumeProps {
	/** One of the line's controls left with the focus, so nothing has it. */
	readonly onFocusLeft: () => void;
	readonly view: ProjectedTerminalQuotaResumeView;
}

const STOP_MESSAGES = {
	'clock-change': messages.quotaResumeStopClockChange,
	'host-too-old': messages.quotaResumeStopHostTooOld,
	'may-be-old': messages.quotaResumeStopMayBeOld,
	'no-time': messages.quotaResumeStopNoTime,
	'no-time-zone': messages.quotaResumeStopNoTimeZone,
	'not-ready': messages.quotaResumeStopNotReady,
	'not-sent': messages.quotaResumeStopNotSent,
	'person-busy': messages.quotaResumeStopPersonBusy,
	'person-input': messages.quotaResumeStopPersonInput,
	'prompt-removed': messages.quotaResumeStopPromptRemoved,
	'scrolled-away': messages.quotaResumeStopScrolledAway,
	'too-far': messages.quotaResumeStopTooFar,
	unconfirmed: messages.quotaResumeStopUnconfirmed,
	unknown: messages.quotaResumeStopNotReady,
} as const satisfies Record<ProjectedTerminalQuotaStop, unknown>;

/** A pointer press on the line leaves the focus where it is: in the terminal the person types in. */
function keepFocus(event: React.MouseEvent<HTMLElement>): void {
	event.preventDefault();
}

/** A key that is held down would press the control again once it has turned into its opposite. */
function pressOnce(event: React.KeyboardEvent<HTMLElement>): void {
	if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}

/** The line is narrower than its words, so its tooltip may show them whole. */
function isCutShort(text: HTMLElement | null): boolean {
	return [...(text?.children ?? [])].some((part) => part.scrollWidth > part.clientWidth);
}

/**
 * One line about an Agent that stopped at its usage limit: when it goes on by itself and what is sent
 * then, or why it does not, beside the one control that changes that for this limit, and a control
 * that closes the line and changes nothing else. It says what the TUI says on its status line.
 */
export function ProjectedTerminalQuotaResume({
	onFocusLeft,
	view,
}: ProjectedTerminalQuotaResumeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const text = React.useRef<HTMLSpanElement>(null);
	const [wholeShown, setWholeShown] = React.useState(false);
	const { choice, failed, resume } = view;
	// Only a notice that nothing can answer has no time, and its words name none.
	const when = resetTime(intl, resume.at ?? 0, Date.now());
	// A control that leaves with the focus would drop it on the page.
	const givesFocusBack = useMemoizedFn((element: HTMLElement | null) => {
		if (element === null) return undefined;
		const { ownerDocument } = element;
		return () => {
			if (ownerDocument.activeElement !== element) return;
			queueMicrotask(() => {
				const nothingFocused = ownerDocument.activeElement === ownerDocument.body;
				if (!element.isConnected && nothingFocused) onFocusLeft();
			});
		};
	});
	const resumes = resume.phase === 'waiting' || resume.phase === 'held';
	let state: string;
	let more: string | null = null;
	switch (resume.phase) {
		case 'called-off':
			state = intl.formatMessage(messages.quotaResumeCalledOff);
			break;
		case 'held':
			state = intl.formatMessage(messages.quotaResumeHeld);
			break;
		case 'offered':
			state = resume.due
				? intl.formatMessage(messages.quotaResumeOfferedDue)
				: intl.formatMessage(messages.quotaResumeOffered, when);
			if (resume.stop === 'may-be-old') more = intl.formatMessage(messages.quotaResumeMayBeOld);
			break;
		case 'stopped':
			state = intl.formatMessage(STOP_MESSAGES[resume.stop ?? 'unknown']);
			break;
		case 'waiting':
			state = resume.due
				? intl.formatMessage(messages.quotaResumeDue)
				: intl.formatMessage(messages.quotaResumeWaiting, when);
			if (!resume.due) {
				more = resume.draft
					? intl.formatMessage(messages.quotaResumeSendsDraft)
					: intl.formatMessage(messages.quotaResumeSendsPrompt, { prompt: resume.prompt });
			}
			break;
	}
	const failure = failed ? intl.formatMessage(messages.quotaResumeNotChanged) : null;
	const line = more === null ? state : `${state} · ${more}`;
	let press = intl.formatMessage(messages.quotaResumeCallOff);
	if (choice === 'ask') {
		if (resume.due) press = intl.formatMessage(messages.quotaResumeResumeNow);
		else if (resume.phase === 'offered') press = intl.formatMessage(messages.quotaResumeAccept);
		else press = intl.formatMessage(messages.quotaResumeResumeAt, when);
	}
	const hide = intl.formatMessage(
		resumes ? messages.quotaResumeHideStillResumes : messages.quotaResumeHide,
	);
	return (
		<div
			className={styles['root']}
			data-slot='projected-terminal-quota-resume'
			onMouseDown={keepFocus}
		>
			<Tooltip
				onOpenChange={(next) => setWholeShown(next && isCutShort(text.current))}
				open={wholeShown}
			>
				<TooltipTrigger
					render={<span className={styles['text']} ref={text} role={failed ? 'alert' : 'status'} />}
				>
					{failure === null ? null : <span className={styles['failure']}>{failure}</span>}
					<span className={styles['state']}>{state}</span>
					{more === null ? null : <span className={styles['more']}>{more}</span>}
				</TooltipTrigger>
				<TooltipContent side='top'>{failure === null ? line : `${failure} ${line}`}</TooltipContent>
			</Tooltip>
			<span className={styles['controls']}>
				{choice === null ? null : (
					<Button
						data-slot='projected-terminal-quota-resume-choose'
						onClick={(event) => {
							if (event.detail < 2) view.choose();
						}}
						onKeyDown={pressOnce}
						ref={givesFocusBack}
						size='xs'
						variant='outline'
					>
						{press}
					</Button>
				)}
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={hide}
								data-slot='projected-terminal-quota-resume-hide'
								onClick={view.hide}
								ref={givesFocusBack}
								size='icon-xs'
								variant='ghost'
							/>
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side='top'>{hide}</TooltipContent>
				</Tooltip>
			</span>
		</div>
	);
}
