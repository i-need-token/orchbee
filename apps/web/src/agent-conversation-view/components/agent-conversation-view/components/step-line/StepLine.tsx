import {
	agentConversationMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

import type {
	ConversationFailureReason,
	ConversationToolStep,
} from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	type StepPresentation,
	type StepRow,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatDuration } from '../../utils/conversation-format';
import { stepIcon } from '../../utils/stepIcon';
import { BusyIcon } from '../busy-icon/BusyIcon';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { ImageThumbnails } from '../image-thumbnails/ImageThumbnails';
import { RunningTime } from '../running-time/RunningTime';
import { StepTitle } from '../step-title/StepTitle';
import { ChangeBlock } from './components/change-block/ChangeBlock';
import { CommandBlock } from './components/command-block/CommandBlock';
import { SearchResults } from './components/search-results/SearchResults';
import { SourceList } from './components/source-list/SourceList';
import { ToolDetails } from './components/tool-details/ToolDetails';
import styles from './StepLine.module.css';

interface StepLineProps {
	readonly row: StepRow;
}

const REASONS: Readonly<Record<ConversationFailureReason, MessageDescriptor>> = {
	'changed-since-read': agentConversationMessages.reasonChangedSinceRead,
	'file-not-found': agentConversationMessages.reasonFileNotFound,
	'file-too-large': agentConversationMessages.reasonFileTooLarge,
	'no-change': agentConversationMessages.reasonNoChange,
	'not-read': agentConversationMessages.reasonNotRead,
	'text-ambiguous': agentConversationMessages.reasonTextAmbiguous,
	'text-not-found': agentConversationMessages.reasonTextNotFound,
};

/** A failure's words after its red dot: why it failed where the view knows, or that it did. */
function failureText(
	intl: IntlShape,
	outcome: Extract<StepPresentation['outcome'], { kind: 'failed' }>,
): string {
	if (outcome.httpStatus !== null) {
		return intl.formatMessage(agentConversationMessages.statusPageFailed, {
			status: outcome.httpStatus,
		});
	}
	if (outcome.reason !== null) {
		return intl.formatMessage(agentConversationMessages.statusFailedReason, {
			reason: intl.formatMessage(REASONS[outcome.reason]),
		});
	}
	return intl.formatMessage(agentConversationMessages.statusFailed);
}

/** How a step ended where that is out of the ordinary: a red dot for a failure, gray otherwise. */
function stepStatus(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const { outcome } = presentation;
	let failure: string | null = null;
	let note: string | null = null;
	switch (outcome.kind) {
		case 'exit-code':
			failure = intl.formatMessage(agentConversationMessages.statusExitCode, {
				code: outcome.code,
			});
			break;
		case 'failed':
			failure = failureText(intl, outcome);
			break;
		case 'timed-out':
			failure = intl.formatMessage(agentConversationMessages.statusTimedOut);
			break;
		case 'blocked':
			failure =
				outcome.reason === null
					? intl.formatMessage(agentConversationMessages.statusBlocked)
					: intl.formatMessage(agentConversationMessages.statusBlockedReason, {
							reason: outcome.reason,
						});
			break;
		case 'declined':
			note = intl.formatMessage(agentConversationMessages.statusDeclined);
			break;
		case 'interrupted':
			note = intl.formatMessage(agentConversationMessages.statusInterrupted);
			break;
		case 'unknown':
			note = intl.formatMessage(agentConversationMessages.statusUnknown);
			break;
		case 'background':
			// A step started in the background says so in its title already.
			if (presentation.kind !== 'background') {
				note = intl.formatMessage(agentConversationMessages.statusBackground);
			}
			break;
		case 'awaiting':
		case 'done':
		case 'running':
			break;
	}
	if (failure !== null) {
		return (
			<span className={styles['status']} data-failure=''>
				<span className={styles['dot']} />
				<span className={styles['reason']}>{failure}</span>
			</span>
		);
	}
	return note === null ? null : <span className={styles['status']}>{note}</span>;
}

/** What the Agent said of why a step failed, where its row does not say it already. */
function failureWords(step: ConversationToolStep, presentation: StepPresentation): string | null {
	if (presentation.outcome.kind === 'blocked') return null;
	const text = step.failure?.text ?? null;
	return text === null || text.trim() === '' ? null : text;
}

/** Whether a step has anything to show below its row, as each kind's details are. */
function hasDetails(step: ConversationToolStep, presentation: StepPresentation): boolean {
	switch (presentation.kind) {
		case 'run':
		case 'background':
			return true;
		case 'change':
			return step.changes.length > 0;
		case 'plan':
			return step.plan !== null && step.plan.length > 0;
		case 'read':
		case 'stop':
		case 'wait':
		case 'subagent':
			return failureWords(step, presentation) !== null;
		case 'image':
		case 'generate':
			return step.images.length > 0 || failureWords(step, presentation) !== null;
		case 'search':
		case 'find':
			return step.output !== null || step.matches !== null;
		case 'web-open':
		case 'web-search':
			return step.sources.length > 0 || step.output !== null;
		case 'message':
			return step.message !== null;
		case 'list':
		case 'monitor':
		case 'schedule':
		case 'skill':
		case 'tool':
			return step.input !== null || step.output !== null || step.images.length > 0;
	}
}

function StepDetails({ row }: StepLineProps): ReactNode {
	const { presentation, step } = row;
	switch (presentation.kind) {
		case 'run':
		case 'background':
			return <CommandBlock row={row} />;
		case 'change':
			return <ChangeBlock row={row} />;
		case 'search':
		case 'find':
			return <SearchResults row={row} />;
		case 'web-open':
		case 'web-search':
			return <SourceList row={row} />;
		case 'message':
			return step.message === null ? null : (
				<FoldedMarkdown
					lines={CONVERSATION_LIMITS.messageLines}
					part='message'
					row={row}
					text={step.message.text}
				/>
			);
		case 'image':
		case 'generate': {
			const words = failureWords(step, presentation);
			return (
				<>
					{step.images.length > 0 ? <ImageThumbnails align='start' images={step.images} /> : null}
					{words === null ? null : <p className={styles['failure']}>{words}</p>}
				</>
			);
		}
		case 'read':
		case 'stop':
		case 'wait':
		case 'subagent':
			return <p className={styles['failure']}>{failureWords(step, presentation)}</p>;
		case 'list':
		case 'monitor':
		case 'plan':
		case 'schedule':
		case 'skill':
		case 'tool':
			return <ToolDetails row={row} />;
	}
}

/** Whether the person selected text in an element, as a drag over it does, rather than clicked it. */
function selectedIn(element: Element): boolean {
	const selection = element.ownerDocument.getSelection();
	return selection !== null && !selection.isCollapsed && selection.containsNode(element, true);
}

/**
 * One step the Agent took, in a line: what it did to what, the lines it changed, how it ended where
 * that was out of the ordinary, and how long it took where that was long. It opens to the details
 * its kind has: the command, the change, the matches, the pages, the message it sent, or what the
 * tool was given and gave back. A step under way spins in place of its icon and counts its time.
 *
 * A line that opens does so on a click, while a drag over it selects its text as in any line. The
 * list's tooltip names the title whole while the line cuts it short.
 */
export function StepLine({ row }: StepLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { presentation, step } = row;
	const { outcome } = presentation;
	const expandable = hasDetails(step, presentation);
	const header = (
		<>
			{outcome.kind === 'running' ? (
				<>
					<BusyIcon />
					<span className={styles['hidden']}>
						{intl.formatMessage(agentConversationNavigationMessages.stepRunning)}
					</span>
				</>
			) : (
				<ProductIcon name={stepIcon(presentation)} size='menu-leading' />
			)}
			<span className={styles['title']} data-line-title=''>
				<StepTitle presentation={presentation} />
			</span>
			{presentation.added === null ? null : (
				<span className={styles['added']}>
					{intl.formatMessage(agentConversationMessages.linesAdded, { count: presentation.added })}
				</span>
			)}
			{presentation.removed === null ? null : (
				<span className={styles['fact']}>
					{intl.formatMessage(agentConversationMessages.linesRemoved, {
						count: presentation.removed,
					})}
				</span>
			)}
			{stepStatus(intl, presentation)}
			{presentation.durationMs === null ? null : (
				<span className={styles['fact']}>{formatDuration(intl, presentation.durationMs)}</span>
			)}
			{outcome.kind === 'running' && outcome.since !== null ? (
				<RunningTime since={outcome.since} />
			) : null}
			{expandable ? (
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			) : null}
		</>
	);
	const click = (event: MouseEvent<HTMLDivElement>): void => {
		if (!selectedIn(event.currentTarget)) toggle(row, !row.open);
	};
	const keyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) {
			return;
		}
		event.preventDefault();
		toggle(row, !row.open);
	};
	return (
		<div className={styles['root']}>
			{expandable ? (
				<div
					aria-expanded={row.open}
					className={styles['header']}
					data-awaiting={outcome.kind === 'awaiting' ? '' : undefined}
					role='button'
					tabIndex={0}
					onClick={click}
					onKeyDown={keyDown}
				>
					{header}
				</div>
			) : (
				<div
					className={styles['header']}
					data-awaiting={outcome.kind === 'awaiting' ? '' : undefined}
				>
					{header}
				</div>
			)}
			{expandable && row.open ? (
				<div className={styles['details']}>
					<StepDetails row={row} />
				</div>
			) : null}
		</div>
	);
}
