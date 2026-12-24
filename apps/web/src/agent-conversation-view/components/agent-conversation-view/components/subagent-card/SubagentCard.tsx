import {
	agentConversationMessages,
	agentConversationRequestsMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	ConversationSubagent,
	ConversationSubagentState,
	PendingRequest,
} from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	leftStep,
	type SubagentRow,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import type { LinkedConversationState } from '../../../../ConversationLinks';
import { useConversationWaits } from '../../contexts/conversation-waits-context';
import { useLinkedConversation } from '../../hooks/useLinkedConversation';
import { firstMarkdownLine, formatDuration } from '../../utils/conversation-format';
import { stepIcon } from '../../utils/stepIcon';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { RequestSubject } from '../request-subject/RequestSubject';
import { RunningTime } from '../running-time/RunningTime';
import { StepTitle } from '../step-title/StepTitle';
import { SubagentState } from '../subagent-state/SubagentState';
import styles from './SubagentCard.module.css';

/** The states in which a subagent goes on with what it was set to. */
const GOES_ON: ReadonlySet<ConversationSubagentState> = new Set(['running', 'starting', 'waiting']);

interface SubagentCardProps {
	readonly row: SubagentRow;
}

/** The tags a subagent has only where it is out of the ordinary: in the background, its model, its type. */
function SubagentTags({
	agentType,
	subagent,
}: {
	readonly agentType: string | null;
	readonly subagent: ConversationSubagent;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const tags: string[] = [];
	if (subagent.background)
		tags.push(intl.formatMessage(agentConversationMessages.subagentBackground));
	if (subagent.model !== null) {
		tags.push(
			intl.formatMessage(agentConversationMessages.subagentModel, { model: subagent.model }),
		);
	}
	if (subagent.effort !== null) {
		tags.push(
			intl.formatMessage(agentConversationMessages.subagentEffort, { effort: subagent.effort }),
		);
	}
	if (agentType !== null) tags.push(agentType);
	return tags.map((tag) => (
		<span key={tag} className={styles['tag']}>
			{withoutDirectionControls(tag)}
		</span>
	));
}

interface SubagentLatestProps {
	/** What is read of the subagent's own conversation. */
	readonly linked: LinkedConversationState;
	/** How many subagents it is known to have started itself, until its conversation says. */
	readonly spawned: number;
	/** Whether it goes on, so that a step without its result is on its way. */
	readonly works: boolean;
}

interface SubagentRequestProps {
	readonly request: PendingRequest;
}

/** What a subagent waits on the person for, in the words of its card's second line. */
function SubagentRequest({ request }: SubagentRequestProps): ReactNode {
	const intl = useOrchbeeIntl();
	switch (request.kind) {
		case 'approval':
			return (
				<RequestSubject
					emphasis={false}
					frame={agentConversationRequestsMessages.stepAwaiting}
					subject={request.approval.subject}
				/>
			);
		case 'question': {
			const question = request.questions.questions[0]?.title ?? '';
			return intl.formatMessage(agentConversationRequestsMessages.subagentQuestion, {
				question: withoutDirectionControls(firstMarkdownLine(question)),
			});
		}
		case 'plan-review':
			return intl.formatMessage(agentConversationRequestsMessages.subagentPlanReview);
	}
}

/** What an opened card shows of the subagent's own conversation: its last steps, and its own subagents. */
function SubagentLatest({ linked, spawned, works }: SubagentLatestProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { source } = useConversationView();
	let body: ReactNode;
	let started = spawned;
	if (linked.kind === 'read') {
		// One that only answered has no steps to show.
		if (linked.summary.latest.length === 0) return null;
		started = linked.summary.started;
		body = (
			<ul className={styles['steps']}>
				{linked.summary.latest.map((presentation, index) => (
					// The steps keep their order and are only shown, never opened from here.
					<li key={index} className={styles['step']}>
						<ProductIcon name={stepIcon(presentation)} size='menu-leading' />
						<span className={styles['stepTitle']}>
							<StepTitle presentation={works ? presentation : leftStep(presentation)} />
						</span>
					</li>
				))}
			</ul>
		);
	} else {
		let status = agentConversationMessages.subagentReading;
		if (linked.kind === 'unreadable') {
			// Codex keeps old records in compressed files, which nothing here reads.
			status =
				source === 'codex'
					? agentConversationMessages.subagentStepsUnreadableCodex
					: agentConversationMessages.subagentStepsUnreadable;
		}
		body = <p className={styles['status']}>{intl.formatMessage(status)}</p>;
	}
	return (
		<section className={styles['section']}>
			<h4 className={styles['heading']}>
				{intl.formatMessage(agentConversationMessages.subagentLatest)}
			</h4>
			{body}
			{started > 0 ? (
				<p className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.subagentNested, { count: started })}
				</p>
			) : null}
		</section>
	);
}

/**
 * A subagent where the Agent started it, in a card of two lines: its name, how it stands and how long
 * it has worked, then what it waits on the person for or how it ended. Opened, it shows
 * the task it was given, its last steps, what it sent back, and a way into its own conversation. One
 * of several started together shows in a single line until it is opened.
 */
export function SubagentCard({ row }: SubagentCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports, toggle, togglePart } = useConversationView();
	const { subagents } = useConversationWaits();
	const { presentation, step, subagent } = row;
	// A request of the subagent's that waits for the person says what the card waits for.
	const request = subagents.get(step.id);
	const state = request === undefined ? presentation.state : 'waiting';
	const now: ReactNode =
		request === undefined ? presentation.now : <SubagentRequest request={request} />;
	const link = subagent.conversation;
	const openable = link !== null && ports.canOpenConversation(link);
	const linked = useLinkedConversation(row.open && openable ? link : null);
	const name = presentation.name ?? intl.formatMessage(agentConversationMessages.subagentUntitled);
	if (row.member && !row.open) {
		return (
			<button
				aria-expanded={false}
				className={styles['member']}
				type='button'
				onClick={() => toggle(row, true)}
			>
				<ProductIcon name='agent' size='menu-leading' />
				<span className={styles['name']}>{name}</span>
				{now === null ? null : <span className={styles['inline']}>{now}</span>}
				<SubagentState state={state} />
				<ProductIcon name='chevron-right' size='disclosure' />
			</button>
		);
	}
	const taskOpen = row.parts.has('task');
	return (
		<div className={styles['card']}>
			<button
				aria-expanded={row.open}
				className={styles['header']}
				type='button'
				onClick={() => toggle(row, !row.open)}
			>
				<ProductIcon name='agent' size='menu-leading' />
				<span className={styles['name']}>{name}</span>
				<SubagentState state={state} />
				{presentation.since === null || request !== undefined ? null : (
					<RunningTime since={presentation.since} />
				)}
				{presentation.durationMs === null ? null : (
					<span className={styles['fact']}>{formatDuration(intl, presentation.durationMs)}</span>
				)}
				<SubagentTags agentType={presentation.agentType} subagent={subagent} />
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			</button>
			{now === null ? null : <p className={styles['now']}>{now}</p>}
			{row.open ? (
				<div className={styles['body']}>
					{subagent.task === null ? null : (
						<section className={styles['section']}>
							<button
								aria-expanded={taskOpen}
								className={styles['toggle']}
								type='button'
								onClick={() => togglePart(row, 'task', !taskOpen)}
							>
								{intl.formatMessage(agentConversationMessages.subagentTask)}
								<ProductIcon name={taskOpen ? 'chevron-down' : 'chevron-right'} size='disclosure' />
							</button>
							{taskOpen ? (
								<FoldedMarkdown
									lines={CONVERSATION_LIMITS.messageLines}
									part='task-text'
									row={row}
									text={subagent.task}
								/>
							) : null}
						</section>
					)}
					{openable ? (
						<SubagentLatest
							linked={linked}
							spawned={subagent.spawned ?? 0}
							works={GOES_ON.has(state)}
						/>
					) : null}
					{subagent.result === null ? null : (
						<section className={styles['section']}>
							<h4 className={styles['heading']}>
								{intl.formatMessage(agentConversationMessages.subagentResult)}
							</h4>
							<FoldedMarkdown
								lines={CONVERSATION_LIMITS.messageLines}
								part='result'
								row={row}
								text={subagent.result}
							/>
						</section>
					)}
					{openable && linked.kind !== 'unreadable' ? (
						<button
							className={styles['open']}
							type='button'
							onClick={() =>
								ports.openConversation(link, {
									itemId: step.id,
									name: presentation.name,
									siblings: presentation.siblings,
								})
							}
						>
							{intl.formatMessage(agentConversationMessages.subagentOpen)}
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
