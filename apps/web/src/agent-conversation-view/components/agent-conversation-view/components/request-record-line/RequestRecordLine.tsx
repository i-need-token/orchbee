import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	ApprovalOption,
	ConversationApprovalSubject,
	ConversationQuestion,
	ConversationQuestionAnswer,
	ConversationRequestOrigin,
	ConversationRequestOutcome,
	ConversationRequestRecord,
	RecordedRequest,
} from '../../../../../agent-conversation-model';
import {
	recordOpens,
	withoutDirectionControls,
	type RequestRow,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useAgentName } from '../../hooks/useAgentName';
import { firstMarkdownLine } from '../../utils/conversation-format';
import { approvalOptionWording, declines } from '../../utils/option-wording';
import { ProcessLine } from '../process-line/ProcessLine';
import { RequestSubject } from '../request-subject/RequestSubject';
import styles from './RequestRecordLine.module.css';

interface RequestRecordLineProps {
	readonly row: RequestRow;
}

const messages = agentConversationRequestsMessages;

const SUBJECT_ICONS: Readonly<Record<ConversationApprovalSubject['kind'], ProductIconName>> = {
	access: 'file',
	command: 'terminal',
	create: 'edit',
	delete: 'edit',
	edit: 'edit',
	move: 'edit',
	other: 'question',
	tool: 'tools',
	trust: 'folder',
};

/** Whether an answer counts for more than what was asked, as for the rest of the conversation. */
function lasts({ kind }: ApprovalOption): boolean {
	return kind.endsWith('-always') || kind.endsWith('-session');
}

/** The frame of an approval's record, by how it ended and what the person chose. */
function approvalFrame(
	outcome: ConversationRequestOutcome,
	option: ApprovalOption | null,
): MessageDescriptor {
	switch (outcome) {
		case 'answered':
			if (option === null) return messages.recordAllowed;
			if (option.kind === 'other') return messages.recordChose;
			return declines(option) ? messages.recordDeclined : messages.recordAllowed;
		case 'orchbee':
			return messages.recordAuto;
		case 'elsewhere':
			return messages.recordElsewhere;
		case 'timed-out':
			return messages.recordTimedOut;
		case 'dismissed':
		case 'void':
			return messages.recordVoid;
	}
}

/** What became of a plan the Agent, named `agent`, asked the person to review. */
function planText(
	intl: IntlShape,
	outcome: ConversationRequestOutcome,
	{ name, option }: Extract<RecordedRequest, { readonly kind: 'plan-review' }>,
	agent: string,
): string {
	switch (outcome) {
		case 'answered':
			if (name !== null) {
				return intl.formatMessage(
					option !== null && declines(option)
						? messages.recordPlanRejectedNamed
						: messages.recordPlanApprovedNamed,
					{ name: withoutDirectionControls(name) },
				);
			}
			if (option?.kind === 'other') {
				return intl.formatMessage(messages.recordChose, {
					option: option.original,
					subject: intl.formatMessage(messages.planTitle),
				});
			}
			return option !== null && declines(option)
				? intl.formatMessage(messages.recordPlanRejected)
				: intl.formatMessage(messages.recordPlanApproved);
		case 'orchbee':
			return intl.formatMessage(messages.recordPlanAuto);
		case 'elsewhere':
			return intl.formatMessage(messages.recordPlanElsewhere);
		case 'timed-out':
			return intl.formatMessage(messages.recordPlanTimedOut, { agent });
		case 'dismissed':
		case 'void':
			return intl.formatMessage(messages.recordPlanVoid);
	}
}

/**
 * What became of questions, after the line, where the person did not answer them here or `passed`
 * over them all, naming the Agent `agent` where it decided.
 */
function questionsOutcome(
	intl: IntlShape,
	record: ConversationRequestRecord,
	passed: boolean,
	agent: string,
): string | null {
	switch (record.outcome) {
		case 'answered':
			return passed ? intl.formatMessage(messages.outcomeUnanswered) : null;
		case 'dismissed':
			return intl.formatMessage(
				record.blocking ? messages.outcomeReplied : messages.outcomeUnanswered,
			);
		case 'elsewhere':
		case 'orchbee':
			return intl.formatMessage(messages.outcomeElsewhere);
		case 'timed-out':
			return intl.formatMessage(messages.outcomeTimedOut, { agent });
		case 'void':
			return intl.formatMessage(messages.outcomeVoid);
	}
}

function originText(intl: IntlShape, origin: ConversationRequestOrigin): string | null {
	if (origin.kind === 'main') return null;
	return origin.name === null
		? intl.formatMessage(messages.originSubagentUnnamed)
		: intl.formatMessage(messages.originSubagent, {
				name: withoutDirectionControls(origin.name),
			});
}

/** The words of the options a person chose and of their own answer, as a list reads. */
function answerText(
	intl: IntlShape,
	question: ConversationQuestion,
	answer: ConversationQuestionAnswer | undefined,
): string | null {
	if (answer === undefined) return null;
	const words: string[] = [];
	for (const id of answer.optionIds) {
		const option = question.options.find((candidate) => candidate.id === id);
		if (option !== undefined) words.push(option.label);
	}
	if (answer.other !== null && answer.other.trim() !== '') words.push(answer.other.trim());
	return words.length === 0 ? null : intl.formatList(words, { type: 'conjunction' });
}

interface QuestionAnswersProps {
	readonly questions: readonly ConversationQuestion[];
	readonly answers: readonly ConversationQuestionAnswer[];
	/** What the person said instead of answering, where they said something. */
	readonly said: string | null;
}

/**
 * Each question in a line, with what the person answered and the note they added, then what they
 * said instead of answering.
 */
function QuestionAnswers({ answers, questions, said }: QuestionAnswersProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<>
			<ul className={styles['answers']}>
				{questions.map((question) => {
					const answer = answers.find((candidate) => candidate.questionId === question.id);
					const text = answerText(intl, question, answer);
					const note = answer?.note ?? null;
					return (
						<li key={question.id} className={styles['answer']}>
							<span className={styles['question']}>
								{withoutDirectionControls(firstMarkdownLine(question.title))}
							</span>
							<span className={styles['said']}>
								{text === null
									? intl.formatMessage(messages.recordNoAnswer)
									: intl.formatMessage(messages.recordAnswer, { answer: text })}
							</span>
							{note === null || note.trim() === '' ? null : (
								<span className={styles['said']}>
									{intl.formatMessage(messages.recordNote, { note: note.trim() })}
								</span>
							)}
						</li>
					);
				})}
			</ul>
			{said === null ? null : (
				<p className={styles['said']}>{intl.formatMessage(messages.recordSaid, { note: said })}</p>
			)}
		</>
	);
}

interface RecordTextProps {
	readonly record: ConversationRequestRecord;
}

/** What became of the request, in words. */
function RecordText({ record }: RecordTextProps): ReactNode {
	const intl = useOrchbeeIntl();
	const agent = useAgentName();
	const { request } = record;
	switch (request.kind) {
		case 'approval': {
			const { option, subject } = request;
			// An answer for longer than once says for how long.
			const wording =
				record.outcome === 'answered' && option !== null && lasts(option)
					? approvalOptionWording(option)
					: null;
			return (
				<>
					<RequestSubject
						emphasis
						frame={approvalFrame(record.outcome, option)}
						subject={subject}
						values={option === null ? { agent } : { agent, option: option.original }}
					/>
					{wording === null ? null : (
						<span className={styles['fact']}>
							{intl.formatMessage(wording.message, wording.values)}
						</span>
					)}
				</>
			);
		}
		case 'plan-review':
			return planText(intl, record.outcome, request, agent);
		case 'questions': {
			const [question] = request.questions;
			if (
				record.outcome === 'answered' &&
				request.questions.length === 1 &&
				question !== undefined
			) {
				const answer = answerText(
					intl,
					question,
					request.answers.find(({ questionId }) => questionId === question.id),
				);
				if (answer !== null) {
					return intl.formatMessage(messages.recordAnswer, {
						answer: withoutDirectionControls(answer),
					});
				}
			}
			const passed = request.answers.length === 0 && request.note === null;
			const outcome = questionsOutcome(intl, record, passed, agent);
			return (
				<>
					{intl.formatMessage(messages.recordQuestions, { count: request.questions.length })}
					{outcome === null ? null : <span className={styles['fact']}>{outcome}</span>}
				</>
			);
		}
	}
}

function recordIcon(record: ConversationRequestRecord): ProductIconName {
	switch (record.request.kind) {
		case 'approval':
			return SUBJECT_ICONS[record.request.subject.kind];
		case 'plan-review':
			return 'checklist';
		case 'questions':
			return 'question';
	}
}

/**
 * What became of something the Agent asked of the person, in a line of the process: what was
 * allowed or declined, a plan approved or not, the answer to a question, or how many questions were
 * asked, with how it ended where the person did not settle it here, and the subagent it came from.
 * Questions open to each question and its answer, and a line with the person's own words opens to
 * them.
 */
export function RequestRecordLine({ row }: RequestRecordLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { revealItem, toggle } = useConversationView();
	const { record } = row;
	const expandable = recordOpens(record);
	const origin = originText(intl, record.origin);
	const originStep = record.origin.kind === 'subagent' ? record.origin.stepId : null;
	let source: ReactNode = null;
	if (origin !== null && originStep !== null) {
		source = (
			<button className={styles['source']} type='button' onClick={() => revealItem(originStep)}>
				{origin}
			</button>
		);
	} else if (origin !== null) source = <span className={styles['origin']}>{origin}</span>;
	const note = record.request.kind === 'questions' ? null : record.request.note;
	let details: ReactNode = null;
	if (expandable && row.open) {
		details = (
			<div className={styles['details']}>
				{record.request.kind === 'questions' ? (
					<QuestionAnswers
						answers={record.request.answers}
						questions={record.request.questions}
						said={record.request.note}
					/>
				) : (
					<p className={styles['said']}>
						{intl.formatMessage(messages.recordSaid, { note: note ?? '' })}
					</p>
				)}
			</div>
		);
	}
	return (
		<div className={styles['root']}>
			<div className={styles['head']}>
				<ProcessLine
					icon={<ProductIcon name={recordIcon(record)} />}
					open={expandable ? row.open : null}
					words={<RecordText record={record} />}
					onOpenChange={(open) => toggle(row, open)}
				/>
				{source}
			</div>
			{details}
		</div>
	);
}
