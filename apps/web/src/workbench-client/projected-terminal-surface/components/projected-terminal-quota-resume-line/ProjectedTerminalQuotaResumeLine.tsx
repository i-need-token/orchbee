import { projectedTerminalMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { resetTime } from '../../../../resetTime';
import type { WorkbenchTerminalSurfaceProps } from '../../../../workbench';
import { useProjectedTerminalQuotaResume } from './hooks/useProjectedTerminalQuotaResume';
import styles from './ProjectedTerminalQuotaResumeLine.module.css';

interface ProjectedTerminalQuotaResumeLineProps {
	readonly host: Pick<
		WorkbenchTerminalSurfaceProps,
		'actionRuntime' | 'actionScope' | 'notifications' | 'presentation'
	>;
}

const STATES = {
	failed: messages.quotaResumeFailed,
	held: messages.quotaResumeHeld,
	'in-use': messages.quotaResumeInUse,
	offered: messages.quotaResumeOffered,
	waiting: messages.quotaResumeWaiting,
} as const;

/** A pointer press on the line leaves the focus where it is: in the terminal the person types in. */
function keepFocus(event: React.MouseEvent<HTMLElement>): void {
	event.preventDefault();
}

/** The second press of a double click was meant for what stood there before the first. */
function onSinglePress(press: () => void): (event: React.MouseEvent) => void {
	return (event) => {
		if (event.detail < 2) press();
	};
}

/**
 * One line about an Agent that stopped at its usage limit: when it goes on by itself and what is
 * sent then, beside the way to have it otherwise for this limit. While something is going to be sent
 * the line has no other way to close it. The TUI says the same on its status line.
 */
export function ProjectedTerminalQuotaResumeLine({
	host,
}: ProjectedTerminalQuotaResumeLineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const view = useProjectedTerminalQuotaResume(host, host.presentation.presentationId);
	const words = React.useRef<HTMLSpanElement>(null);
	const [wholeShown, setWholeShown] = React.useState(false);
	if (view === null) return null;
	const { resumesAt, sends, state } = view.resume;
	const now = Date.now();
	const due = state === 'waiting' && resumesAt <= now;
	const text = intl.formatMessage(due ? messages.quotaResumeDue : STATES[state], {
		prompt: sends ?? '',
		sends: sends === null ? 'input-box' : 'prompt',
		time: resetTime(intl, resumesAt, now),
	});
	let request = messages.quotaResumeDecline;
	if (view.request === 'resume') {
		request = state === 'offered' ? messages.quotaResumeAccept : messages.quotaResumeNow;
	}
	const dismiss = intl.formatMessage(messages.quotaResumeDismiss);
	return (
		<div
			className={styles['root']}
			data-slot='projected-terminal-quota-resume'
			onMouseDown={keepFocus}
		>
			<Tooltip
				onOpenChange={(next) => {
					const element = words.current;
					setWholeShown(next && element !== null && element.scrollWidth > element.clientWidth);
				}}
				open={wholeShown}
			>
				<TooltipTrigger render={<span className={styles['text']} ref={words} role='status' />}>
					{text}
				</TooltipTrigger>
				<TooltipContent side='top'>{text}</TooltipContent>
			</Tooltip>
			<Button
				data-slot='projected-terminal-quota-resume-ask'
				onClick={onSinglePress(view.ask)}
				size='xs'
				variant='outline'
			>
				{intl.formatMessage(request)}
			</Button>
			{view.request === 'decline' ? null : (
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={dismiss}
								data-slot='projected-terminal-quota-resume-dismiss'
								onClick={onSinglePress(view.hide)}
								size='icon-xs'
								variant='ghost'
							/>
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side='top'>{dismiss}</TooltipContent>
				</Tooltip>
			)}
		</div>
	);
}
