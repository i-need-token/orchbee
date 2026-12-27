import {
	agentConversationMessages,
	agentConversationRequestsMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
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
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import type { LinkedConversationState } from '../../../../ConversationLinks';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationWaits } from '../../contexts/conversation-waits-context';
import { useLinkedConversation } from '../../hooks/useLinkedConversation';
import { firstMarkdownLine, formatElapsed } from '../../utils/conversation-format';
import { SUBAGENT_LOOKS } from '../../utils/subagent-look';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { ProcessLine } from '../process-line/ProcessLine';
import { RequestSubject } from '../request-subject/RequestSubject';
import { RunningTime } from '../running-time/RunningTime';
import { StepIcon } from '../step-icon/StepIcon';
import { StepTitle } from '../step-title/StepTitle';
import { SubagentState } from '../subagent-state/SubagentState';
import styles from './SubagentLine.module.css';

/** The states in which a subagent goes on with what it was set to. */
const GOES_ON: ReadonlySet<ConversationSubagentState> = new Set(['running', 'starting', 'waiting']);

interface SubagentLineProps {
	readonly row: SubagentRow;
}

/** What is out of the ordinary of a subagent: that it is in the background, its model, its type. */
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
	return tags.length === 0 ? null : (
		<p className={styles['tags']}>
			{tags.map((tag) => (
				<span key={tag}>{withoutDirectionControls(tag)}</span>
			))}
		</p>
	);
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

/** What a subagent waits on the person for, in the words of its line. */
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

/** What an opened line shows of the subagent's own conversation: its last steps, and its own subagents. */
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
				{linked.summary.latest.map((latest, index) => {
					const presentation = works ? latest : leftStep(latest);
					return (
						// The steps keep their order and are only shown, never opened from here.
						<li key={index}>
							<ProcessLine
								icon={<StepIcon presentation={presentation} />}
								open={null}
								words={<StepTitle presentation={presentation} />}
							/>
						</li>
					);
				})}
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
 * A subagent where the Agent started it, in a line of the process as an Agent has a row in the
 * Sidebar: the hexagon of its state, its name, then what it waits on the person for or how it ended,
 * and how long it has worked. Opened, it shows the task it was given, its last steps, what it sent
 * back, and a way into its own conversation.
 */
export function SubagentLine({ row }: SubagentLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports, toggle, togglePart } = useConversationView();
	const { subagents } = useConversationWaits();
	const { presentation, step, subagent } = row;
	// A request of the subagent's that waits for the person says what the line waits for.
	const request = subagents.get(step.id);
	const state = request === undefined ? presentation.state : 'waiting';
	const now: ReactNode =
		request === undefined ? presentation.now : <SubagentRequest request={request} />;
	const link = subagent.conversation;
	const openable = link !== null && ports.canOpenConversation(link);
	const linked = useLinkedConversation(row.open && openable ? link : null);
	const taskOpen = row.parts.has('task');
	return (
		<div className={styles['root']}>
			<ProcessLine
				facts={
					<>
						<SubagentState state={state} />
						{presentation.since === null || request !== undefined ? null : (
							<RunningTime since={presentation.since} />
						)}
						{presentation.durationMs === null ? null : (
							<span className={styles['fact']}>{formatElapsed(presentation.durationMs)}</span>
						)}
					</>
				}
				icon={<AgentStateGlyph status={SUBAGENT_LOOKS[state]} />}
				open={row.open}
				words={
					<>
						<span className={styles['name']}>
							{presentation.name ?? intl.formatMessage(agentConversationMessages.subagentUntitled)}
						</span>
						{now === null ? null : <span className={styles['now']}>{now}</span>}
					</>
				}
				onOpenChange={(open) => toggle(row, open)}
			/>
			{row.open ? (
				<div className={styles['body']}>
					<SubagentTags agentType={presentation.agentType} subagent={subagent} />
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
									small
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
								small
								lines={CONVERSATION_LIMITS.messageLines}
								part='result'
								row={row}
								text={subagent.result}
							/>
						</section>
					)}
					{openable && linked.kind !== 'unreadable' ? (
						<Button
							className={styles['open']}
							size='xs'
							type='button'
							variant='secondary'
							onClick={() =>
								ports.openConversation(link, {
									itemId: step.id,
									name: presentation.name,
									siblings: presentation.siblings,
								})
							}
						>
							{intl.formatMessage(agentConversationMessages.subagentOpen)}
						</Button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
