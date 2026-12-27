import {
	agentConversationMessages,
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	awaitingSubject,
	declinedSubject,
	triedSubject,
	type PathParts,
	type StepPresentation,
} from '../../../../../agent-conversation-policy';
import { formatDuration } from '../../utils/conversation-format';
import { RequestSubject } from '../request-subject/RequestSubject';
import styles from './StepTitle.module.css';

interface StepTitleProps {
	readonly presentation: StepPresentation;
}

const messages = agentConversationMessages;

/** What a step acted on, as its title names it: a file, a name or a folder. */
function named(text: string, key = 'subject'): ReactNode {
	return (
		<span key={key} className={styles['subject']}>
			{text}
		</span>
	);
}

/** A file the step acted on, by its shown name, on which the list opens the file's menu. */
function file(text: string, path: string | null, key = 'subject'): ReactNode {
	if (path === null) return named(text, key);
	return (
		<span key={key} className={styles['subject']} data-file-path={path}>
			{text}
		</span>
	);
}

/**
 * A file outside the workspace by its whole path, which gives way in its middle where the line is too
 * narrow, so that where it starts and the file's name stay in sight.
 */
function wholePath({ folder, name, start }: PathParts, path: string | null): ReactNode {
	return (
		<span key='subject' className={styles['path']} data-file-path={path ?? undefined}>
			<span className={styles['pathStart']}>{start}</span>
			<span className={styles['pathEnd']}>
				<span className={styles['pathFolder']}>{folder}</span>
				<span className={styles['pathName']}>{name}</span>
			</span>
		</span>
	);
}

/**
 * A file or a folder a step acted on, by the name it shows by in the turn; on a file named by its
 * `path`, the list opens the file's menu.
 */
function fileNamed(
	{ subjectPath }: StepPresentation,
	subject: string,
	path: string | null,
): ReactNode {
	return subjectPath === null ? file(subject, path) : wholePath(subjectPath, path);
}

/** A command or a pattern, in the code face. */
function code(text: string): ReactNode {
	return (
		<code key='subject' className={styles['code']}>
			{text}
		</code>
	);
}

function quoted(intl: IntlShape, text: string): ReactNode {
	return named(intl.formatMessage(messages.quoted, { text }));
}

function readTitle(intl: IntlShape, presentation: StepPresentation, subject: string): ReactNode {
	const { readRange } = presentation;
	const name = fileNamed(presentation, subject, presentation.fullSubject);
	if (readRange?.kind === 'lines') {
		return intl.formatMessage(messages.stepReadRange, {
			end: readRange.end,
			name,
			start: readRange.start,
		});
	}
	if (readRange?.kind === 'cut') return intl.formatMessage(messages.stepReadCut, { name });
	return intl.formatMessage(messages.stepRead, { name });
}

function searchTitle(
	intl: IntlShape,
	{ matches, scope }: StepPresentation,
	subject: string,
): ReactNode {
	const query = quoted(intl, subject);
	if (scope === null) {
		return matches === null
			? intl.formatMessage(messages.stepSearch, { query })
			: intl.formatMessage(messages.stepSearchFound, { count: matches, query });
	}
	const place = named(scope, 'scope');
	return matches === null
		? intl.formatMessage(messages.stepSearchScoped, { query, scope: place })
		: intl.formatMessage(messages.stepSearchScopedFound, { count: matches, query, scope: place });
}

function findTitle(
	intl: IntlShape,
	{ matches, scope }: StepPresentation,
	subject: string,
): ReactNode {
	const pattern = code(subject);
	if (scope === null) {
		return matches === null
			? intl.formatMessage(messages.stepFind, { pattern })
			: intl.formatMessage(messages.stepFound, { count: matches, pattern });
	}
	const place = named(scope, 'scope');
	return matches === null
		? intl.formatMessage(messages.stepFindScoped, { pattern, scope: place })
		: intl.formatMessage(messages.stepFoundScoped, { count: matches, pattern, scope: place });
}

function commandTitle(intl: IntlShape, presentation: StepPresentation, subject: string): ReactNode {
	const { description } = presentation;
	// What the Agent said the command does names it, with no verb of ours before the Agent's own, and
	// the command shows whole in its box.
	if (description !== null) {
		return presentation.kind === 'run'
			? named(description)
			: intl.formatMessage(messages.stepBackgroundDescribed, { description: named(description) });
	}
	const title = intl.formatMessage(
		presentation.kind === 'run' ? messages.stepRun : messages.stepBackground,
		{ command: code(subject) },
	);
	if (presentation.commandLines <= 1) return title;
	return (
		<>
			{title}
			<span className={styles['fact']}>
				{intl.formatMessage(messages.commandLines, { count: presentation.commandLines })}
			</span>
		</>
	);
}

function changeTitle(intl: IntlShape, presentation: StepPresentation, subject: string): ReactNode {
	const name = fileNamed(presentation, subject, presentation.fullSubject);
	if (presentation.movedTo !== null) {
		return intl.formatMessage(messages.stepMove, {
			name,
			target: file(presentation.movedTo, presentation.movedToPath, 'target'),
		});
	}
	if (presentation.change === 'created') return intl.formatMessage(messages.stepCreate, { name });
	if (presentation.change === 'deleted') return intl.formatMessage(messages.stepDelete, { name });
	return intl.formatMessage(messages.stepEdit, { name });
}

function messageTitle(intl: IntlShape, { followUp, target }: StepPresentation): ReactNode {
	if (target?.kind === 'main') return intl.formatMessage(messages.stepMessageMain);
	const name = target?.name ?? null;
	if (followUp) {
		return name === null
			? intl.formatMessage(messages.stepFollowUpUnnamed)
			: intl.formatMessage(messages.stepFollowUp, { name: named(name) });
	}
	return name === null
		? intl.formatMessage(messages.stepMessageUnnamed)
		: intl.formatMessage(messages.stepMessage, { name: named(name) });
}

/** What a stop step stopped; null where the record does not say, and the tool's name stands for it. */
function stopTitle(intl: IntlShape, { target }: StepPresentation): ReactNode {
	switch (target?.kind) {
		case undefined:
		case 'main':
			return null;
		case 'subagents':
			return intl.formatMessage(messages.stepStopSubagents);
		case 'subagent':
			return target.name === null
				? intl.formatMessage(messages.stepStopSubagentUnnamed)
				: intl.formatMessage(messages.stepStopSubagent, { name: named(target.name) });
		case 'task':
			return target.name === null
				? intl.formatMessage(messages.stepStopTaskUnnamed)
				: intl.formatMessage(messages.stepStopTask, { command: code(target.name) });
	}
}

function scheduleTitle(intl: IntlShape, { schedule }: StepPresentation): ReactNode {
	if (schedule?.change === 'cancelled') return intl.formatMessage(messages.stepScheduleCancelled);
	const description = schedule?.description ?? null;
	if (description !== null && description !== '') {
		return intl.formatMessage(messages.stepSchedule, { schedule: named(description) });
	}
	const afterMs = schedule?.afterMs ?? null;
	return afterMs === null
		? intl.formatMessage(messages.stepScheduleUnnamed)
		: intl.formatMessage(messages.stepScheduleAfter, { duration: formatDuration(intl, afterMs) });
}

/** The title of a step whose kind names what it acted on, which it has. */
function subjectTitle(intl: IntlShape, presentation: StepPresentation, subject: string): ReactNode {
	switch (presentation.kind) {
		case 'read':
			return readTitle(intl, presentation, subject);
		case 'image':
			return intl.formatMessage(messages.stepImage, {
				name: fileNamed(presentation, subject, presentation.fullSubject),
			});
		case 'list':
			return intl.formatMessage(messages.stepList, {
				name: fileNamed(presentation, subject, null),
			});
		case 'search':
			return searchTitle(intl, presentation, subject);
		case 'find':
			return findTitle(intl, presentation, subject);
		case 'run':
		case 'background':
			return commandTitle(intl, presentation, subject);
		case 'change':
			return presentation.files > 1 ? null : changeTitle(intl, presentation, subject);
		case 'web-search':
			return intl.formatMessage(messages.stepWebSearch, { query: quoted(intl, subject) });
		case 'web-open':
			return intl.formatMessage(messages.stepWebOpen, {
				url: named(subject.replace(/^https?:\/\//iu, '')),
			});
		case 'skill':
			return intl.formatMessage(messages.stepSkill, { name: named(subject) });
		case 'monitor':
			return intl.formatMessage(messages.stepMonitor, { subject: named(subject) });
		case 'subagent':
			return intl.formatMessage(messages.stepSubagent, { description: named(subject) });
		case 'ask':
		case 'generate':
		case 'message':
		case 'plan':
		case 'schedule':
		case 'stop':
		case 'tool':
		case 'wait':
			return null;
	}
}

/** The title of a step whose kind words it without what it acted on. */
function kindTitle(intl: IntlShape, presentation: StepPresentation): ReactNode {
	switch (presentation.kind) {
		case 'change':
			return presentation.files > 1
				? intl.formatMessage(messages.stepChangeFiles, { count: presentation.files })
				: null;
		case 'plan':
			return presentation.plan === null
				? null
				: intl.formatMessage(messages.stepPlan, presentation.plan);
		case 'message':
			return messageTitle(intl, presentation);
		case 'wait':
			return presentation.waitedMs === null
				? intl.formatMessage(messages.stepWaitedUnknown)
				: intl.formatMessage(messages.stepWaited, {
						duration: formatDuration(intl, presentation.waitedMs),
					});
		case 'stop':
			return stopTitle(intl, presentation);
		case 'schedule':
			return scheduleTitle(intl, presentation);
		case 'generate':
			return intl.formatMessage(messages.stepGenerate);
		case 'monitor':
			return intl.formatMessage(messages.stepMonitorUnnamed);
		case 'subagent':
			return intl.formatMessage(messages.stepSubagentUntitled);
		case 'ask':
		case 'background':
		case 'find':
		case 'image':
		case 'list':
		case 'read':
		case 'run':
		case 'search':
		case 'skill':
		case 'tool':
		case 'web-open':
		case 'web-search':
			return null;
	}
}

/** The title of a step under way, in the words of its kind; null for a kind that has none. */
function runningTitle(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const subject = presentation.subject === '' ? null : presentation.subject;
	switch (presentation.kind) {
		case 'read':
			return subject === null
				? null
				: intl.formatMessage(messages.stepReading, {
						name: fileNamed(presentation, subject, presentation.fullSubject),
					});
		case 'image':
			return subject === null
				? null
				: intl.formatMessage(messages.stepViewing, {
						name: fileNamed(presentation, subject, presentation.fullSubject),
					});
		case 'list':
			return subject === null
				? null
				: intl.formatMessage(messages.stepListing, {
						name: fileNamed(presentation, subject, null),
					});
		case 'search': {
			if (subject === null) return null;
			const query = quoted(intl, subject);
			return presentation.scope === null
				? intl.formatMessage(messages.stepSearching, { query })
				: intl.formatMessage(messages.stepSearchingScoped, {
						query,
						scope: named(presentation.scope, 'scope'),
					});
		}
		case 'find': {
			if (subject === null) return null;
			const pattern = code(subject);
			return presentation.scope === null
				? intl.formatMessage(messages.stepFinding, { pattern })
				: intl.formatMessage(messages.stepFindingScoped, {
						pattern,
						scope: named(presentation.scope, 'scope'),
					});
		}
		case 'run':
			if (presentation.description !== null) return named(presentation.description);
			return subject === null
				? null
				: intl.formatMessage(messages.stepRunning, { command: code(subject) });
		case 'change':
			if (presentation.files > 1) {
				return intl.formatMessage(messages.stepEditingFiles, { count: presentation.files });
			}
			if (subject === null || presentation.movedTo !== null) return null;
			if (presentation.change === 'deleted') return null;
			return intl.formatMessage(
				presentation.change === 'created' ? messages.stepWriting : messages.stepEditing,
				{ name: fileNamed(presentation, subject, presentation.fullSubject) },
			);
		case 'web-search':
			return subject === null
				? null
				: intl.formatMessage(messages.stepSearchingWeb, { query: quoted(intl, subject) });
		case 'web-open':
			return subject === null
				? null
				: intl.formatMessage(messages.stepOpening, {
						url: named(subject.replace(/^https?:\/\//iu, '')),
					});
		case 'tool':
			return presentation.server === null
				? intl.formatMessage(messages.stepCallingTool, { tool: named(presentation.tool) })
				: intl.formatMessage(messages.stepCalling, {
						server: presentation.server,
						tool: named(presentation.tool),
					});
		case 'wait': {
			const name = presentation.target?.name ?? null;
			return name === null
				? intl.formatMessage(messages.stepWaiting)
				: intl.formatMessage(messages.stepWaitingFor, { name: named(name) });
		}
		case 'generate':
			return intl.formatMessage(messages.stepGenerating);
		case 'ask':
			return intl.formatMessage(messages.stepAsking);
		case 'background':
		case 'message':
		case 'monitor':
		case 'plan':
		case 'schedule':
		case 'skill':
		case 'stop':
		case 'subagent':
			return null;
	}
}

/** The title of a step that was to read, list or change files, or to ask the person, and did not. */
function undoneTitle(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const { files, fullSubject, kind, subject } = presentation;
	if (kind === 'ask') return intl.formatMessage(messages.stepAskFailed);
	if (files > 1 || subject === null) {
		return intl.formatMessage(messages.stepChangeFilesFailed, { count: files });
	}
	if (kind === 'list') {
		const name = fileNamed(presentation, subject, null);
		return intl.formatMessage(messages.stepListFailed, { name });
	}
	const name = fileNamed(presentation, subject, fullSubject);
	if (kind !== 'change') return intl.formatMessage(messages.stepReadFailed, { name });
	if (presentation.movedTo !== null) {
		return intl.formatMessage(messages.stepMoveFailed, {
			name,
			target: file(presentation.movedTo, null, 'target'),
		});
	}
	if (presentation.change === 'created') {
		return intl.formatMessage(messages.stepCreateFailed, { name });
	}
	if (presentation.change === 'deleted') {
		return intl.formatMessage(messages.stepDeleteFailed, { name });
	}
	return intl.formatMessage(messages.stepEditFailed, { name });
}

/** What a step did, or is doing, to what it acted on, in the words of its kind. */
function stepWords(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const { subject } = presentation;
	if (presentation.undone) return undoneTitle(intl, presentation);
	const running = presentation.outcome.kind === 'running' ? runningTitle(intl, presentation) : null;
	if (running !== null) return running;
	const titled =
		subject === null || subject === ''
			? kindTitle(intl, presentation)
			: (subjectTitle(intl, presentation, subject) ?? kindTitle(intl, presentation));
	if (titled !== null) return titled;
	return presentation.server === null
		? intl.formatMessage(messages.stepTool, { tool: named(presentation.tool) })
		: intl.formatMessage(messages.stepMcp, {
				server: presentation.server,
				tool: named(presentation.tool),
			});
}

/**
 * What a step did to what, in the words of its kind, with what it acted on set apart, or what it is
 * doing while it is under way; a step whose kind cannot word it is named by its tool. A title that
 * names a file outside the workspace lays its words beside the path, so that the path gives way in
 * its middle rather than the line at its end.
 */
export function StepTitle({ presentation }: StepTitleProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (presentation.outcome.kind === 'awaiting') {
		return (
			<RequestSubject
				emphasis={false}
				frame={agentConversationRequestsMessages.stepAwaiting}
				subject={awaitingSubject(presentation)}
			/>
		);
	}
	const declined = declinedSubject(presentation);
	if (declined !== null) {
		return (
			<RequestSubject
				emphasis={false}
				frame={agentConversationRequestsMessages.recordDeclined}
				subject={declined}
			/>
		);
	}
	const tried = triedSubject(presentation);
	if (tried !== null) {
		return (
			<RequestSubject
				emphasis
				frame={agentConversationRequestsMessages.stepTried}
				subject={tried}
			/>
		);
	}
	const words = stepWords(intl, presentation);
	return presentation.subjectPath === null ? (
		words
	) : (
		<span className={styles['beside']}>{words}</span>
	);
}
