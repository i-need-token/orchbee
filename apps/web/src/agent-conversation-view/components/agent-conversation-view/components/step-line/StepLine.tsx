import {
	agentConversationMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type {
	ConversationFailureReason,
	ConversationToolStep,
} from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	declinedSubject,
	type StepPresentation,
	type StepRow,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatElapsed } from '../../utils/conversation-format';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { ImageThumbnails } from '../image-thumbnails/ImageThumbnails';
import { LineCounts } from '../line-counts/LineCounts';
import { ProcessLine } from '../process-line/ProcessLine';
import { StepIcon } from '../step-icon/StepIcon';
import { StepTitle } from '../step-title/StepTitle';
import { ChangeBlock } from './components/change-block/ChangeBlock';
import { CommandBlock } from './components/command-block/CommandBlock';
import { SearchResults } from './components/search-results/SearchResults';
import { SourceList } from './components/source-list/SourceList';
import { ToolDetails } from './components/tool-details/ToolDetails';
import styles from './StepLine.module.css';

interface StepLineProps {
	readonly row: StepRow;
	/** What closes the line of the step the turn is on now, which is how long the turn has gone on. */
	readonly elapsed?: ReactNode;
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

/**
 * A failure's words: why it failed where the view knows, or that it did, which `told` says the title
 * does already; null for nothing more to say.
 */
function failureText(
	intl: IntlShape,
	outcome: Extract<StepPresentation['outcome'], { kind: 'failed' }>,
	told: boolean,
): string | null {
	if (outcome.httpStatus !== null) {
		return intl.formatMessage(agentConversationMessages.statusPageFailed, {
			status: outcome.httpStatus,
		});
	}
	if (outcome.reason !== null) {
		const reason = intl.formatMessage(REASONS[outcome.reason]);
		return told
			? reason
			: intl.formatMessage(agentConversationMessages.statusFailedReason, { reason });
	}
	return told ? null : intl.formatMessage(agentConversationMessages.statusFailed);
}

/** How a step ended where that is out of the ordinary, whose sign is red for a failure. */
function stepStatus(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const { outcome } = presentation;
	let failure: string | null = null;
	let note: string | null = null;
	switch (outcome.kind) {
		case 'exit-code':
			// The code itself shows with the command's output.
			failure = intl.formatMessage(agentConversationMessages.statusFailed);
			break;
		case 'failed':
			failure = failureText(intl, outcome, presentation.undone);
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
			// Its title says so where it has words for what the step was to do.
			if (declinedSubject(presentation) === null) {
				note = intl.formatMessage(agentConversationMessages.statusDeclined);
			}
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
			<span key='status' className={styles['status']} data-failure=''>
				<span className={styles['reason']}>{failure}</span>
			</span>
		);
	}
	return note === null ? null : (
		<span key='status' className={styles['status']}>
			{note}
		</span>
	);
}

/**
 * The facts after a step's words: the lines it added and removed, how it ended where that was out of
 * the ordinary, and how long it took where that was long, which a command's box says instead.
 */
function stepFacts(intl: IntlShape, presentation: StepPresentation): ReactNode[] {
	const facts: ReactNode[] = [
		<LineCounts key='lines' added={presentation.added} removed={presentation.removed} />,
		stepStatus(intl, presentation),
	];
	const command = presentation.kind === 'run' || presentation.kind === 'background';
	if (presentation.durationMs !== null && !command) {
		facts.push(
			<span key='duration' className={styles['fact']}>
				{formatElapsed(presentation.durationMs)}
			</span>,
		);
	}
	return facts;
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
			// A change opens in a popup instead.
			return false;
		case 'plan':
			return step.plan !== null && step.plan.length > 0;
		case 'ask':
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

function StepDetails({ row }: Pick<StepLineProps, 'row'>): ReactNode {
	const { presentation, step } = row;
	switch (presentation.kind) {
		case 'run':
		case 'background':
			return <CommandBlock row={row} />;
		case 'change':
			// A change opens in a popup instead.
			return null;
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
					{step.images.length > 0 ? <ImageThumbnails images={step.images} namedBy='agent' /> : null}
					{words === null ? null : <p className={styles['failure']}>{words}</p>}
				</>
			);
		}
		case 'ask':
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

/** What the popup of a change step is titled by: the file it changed, or how many files. */
function changeTitle(intl: IntlShape, presentation: StepPresentation): string {
	if (presentation.files > 1) {
		return intl.formatMessage(agentConversationMessages.stepChangeFiles, {
			count: presentation.files,
		});
	}
	return presentation.fullSubject ?? presentation.subject ?? presentation.tool;
}

/**
 * One step the Agent took, in a line of the process: the icon of its kind, what it did to what, the
 * lines it changed, how it ended where that was out of the ordinary, and how long it took where that
 * was long. It opens in place to the details its kind has, under its words: the command, the matches,
 * the pages, the message it sent, or what the tool was given and gave back; a change opens in a
 * popup, so that a diff never moves the conversation. A step under way says what it is doing now,
 * under the working hexagon.
 */
export function StepLine({ elapsed = null, row }: StepLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { presentation, step } = row;
	const icon = <StepIcon presentation={presentation} />;
	const words = <StepTitle presentation={presentation} />;
	const facts = (
		<>
			{stepFacts(intl, presentation)}
			{elapsed}
		</>
	);
	if (presentation.kind === 'change' && step.changes.length > 0) {
		return (
			<div className={styles['root']}>
				<ProcessLine
					facts={facts}
					icon={icon}
					open={null}
					popup={{ content: <ChangeBlock row={row} />, title: changeTitle(intl, presentation) }}
					words={words}
				/>
			</div>
		);
	}
	const expandable = hasDetails(step, presentation);
	return (
		<div className={styles['root']}>
			<ProcessLine
				facts={facts}
				icon={icon}
				open={expandable ? row.open : null}
				words={words}
				onOpenChange={(open) => toggle(row, open)}
			/>
			{expandable && row.open ? (
				<div className={styles['details']}>
					<StepDetails row={row} />
				</div>
			) : null}
		</div>
	);
}
