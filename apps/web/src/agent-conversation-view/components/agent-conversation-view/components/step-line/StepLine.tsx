import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationToolStep } from '../../../../../agent-conversation-model';
import type { StepKind, StepPresentation, StepRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import { formatDuration } from '../../utils/conversation-format';
import { ChangeBlock } from './components/change-block/ChangeBlock';
import { CommandBlock } from './components/command-block/CommandBlock';
import { ToolDetails } from './components/tool-details/ToolDetails';
import styles from './StepLine.module.css';

interface StepLineProps {
	readonly row: StepRow;
}

const ICONS: Readonly<Record<StepKind, ProductIconName>> = {
	background: 'play',
	change: 'edit',
	find: 'search',
	image: 'preview',
	list: 'folder',
	plan: 'checklist',
	read: 'eye',
	run: 'terminal',
	search: 'search',
	subagent: 'agent',
	tool: 'tools',
	'web-open': 'globe',
	'web-search': 'globe',
};

function stepIcon(presentation: StepPresentation): ProductIconName {
	return presentation.kind === 'tool' && presentation.server !== null
		? 'plug'
		: ICONS[presentation.kind];
}

/** What the row says the step did, with what it acted on set apart. */
function stepTitle(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const messages = agentConversationMessages;
	const named = (text: string): ReactNode => (
		<span key='subject' className={styles['subject']}>
			{text}
		</span>
	);
	const code = (text: string): ReactNode => (
		<code key='subject' className={styles['code']}>
			{text}
		</code>
	);
	const quoted = (text: string): ReactNode => named(intl.formatMessage(messages.quoted, { text }));
	const { kind, subject } = presentation;
	if (subject !== null && subject !== '') {
		switch (kind) {
			case 'read':
				return intl.formatMessage(messages.stepRead, { name: named(subject) });
			case 'image':
				return intl.formatMessage(messages.stepImage, { name: named(subject) });
			case 'list':
				return intl.formatMessage(messages.stepList, { name: named(subject) });
			case 'search':
				return presentation.matches === null
					? intl.formatMessage(messages.stepSearch, { query: quoted(subject) })
					: intl.formatMessage(messages.stepSearchFound, {
							count: presentation.matches,
							query: quoted(subject),
						});
			case 'find':
				return presentation.matches === null
					? intl.formatMessage(messages.stepFind, { pattern: code(subject) })
					: intl.formatMessage(messages.stepFound, {
							count: presentation.matches,
							pattern: code(subject),
						});
			case 'run':
			case 'background': {
				const title = intl.formatMessage(
					kind === 'run' ? messages.stepRun : messages.stepBackground,
					{
						command: code(subject),
					},
				);
				return presentation.commandLines > 1 ? (
					<>
						{title}
						<span className={styles['fact']}>
							{intl.formatMessage(messages.commandLines, { count: presentation.commandLines })}
						</span>
					</>
				) : (
					title
				);
			}
			case 'change':
				if (presentation.files > 1) break;
				if (presentation.movedTo !== null) {
					return intl.formatMessage(messages.stepMove, {
						name: named(subject),
						target: (
							<span key='target' className={styles['subject']}>
								{presentation.movedTo}
							</span>
						),
					});
				}
				if (presentation.change === 'created') {
					return intl.formatMessage(messages.stepCreate, { name: named(subject) });
				}
				if (presentation.change === 'deleted') {
					return intl.formatMessage(messages.stepDelete, { name: named(subject) });
				}
				return intl.formatMessage(messages.stepEdit, { name: named(subject) });
			case 'web-search':
				return intl.formatMessage(messages.stepWebSearch, { query: quoted(subject) });
			case 'web-open':
				return intl.formatMessage(messages.stepWebOpen, {
					url: named(subject.replace(/^https?:\/\//iu, '')),
				});
			case 'subagent':
				return intl.formatMessage(messages.stepSubagent, { description: named(subject) });
			case 'plan':
			case 'tool':
				break;
		}
	}
	if (kind === 'change' && presentation.files > 1) {
		return intl.formatMessage(messages.stepChangeFiles, { count: presentation.files });
	}
	if (kind === 'plan' && presentation.plan !== null) {
		return intl.formatMessage(messages.stepPlan, presentation.plan);
	}
	if (kind === 'subagent') return intl.formatMessage(messages.stepSubagentUntitled);
	return presentation.server === null
		? intl.formatMessage(messages.stepTool, { tool: named(presentation.tool) })
		: intl.formatMessage(messages.stepMcp, {
				server: presentation.server,
				tool: named(presentation.tool),
			});
}

/** How the step ended where that is out of the ordinary: a red dot for a failure, gray otherwise. */
function stepStatus(intl: IntlShape, presentation: StepPresentation): ReactNode {
	const { outcome } = presentation;
	switch (outcome.kind) {
		case 'exit-code':
		case 'failed':
			return (
				<span className={styles['status']}>
					<span className={styles['dot']} />
					{outcome.kind === 'exit-code'
						? intl.formatMessage(agentConversationMessages.statusExitCode, { code: outcome.code })
						: intl.formatMessage(agentConversationMessages.statusFailed)}
				</span>
			);
		case 'declined':
			return (
				<span className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.statusDeclined)}
				</span>
			);
		case 'interrupted':
			return (
				<span className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.statusInterrupted)}
				</span>
			);
		case 'unknown':
			return (
				<span className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.statusUnknown)}
				</span>
			);
		case 'background':
			return presentation.kind === 'background' ? null : (
				<span className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.statusBackground)}
				</span>
			);
		case 'done':
			return null;
	}
}

/** Whether a step has anything to show below its row. */
function hasDetails(step: ConversationToolStep, kind: StepKind): boolean {
	if (kind === 'run' || kind === 'background') return true;
	if (kind === 'change') return step.changes.length > 0;
	if (step.plan !== null) return step.plan.length > 0;
	return step.input !== null || step.output !== null;
}

/**
 * One step the Agent took, in a line: what it did to what, the lines it changed, how it ended where
 * that was out of the ordinary, and how long it took where that was long. It opens to the command,
 * the change, or what the tool was given and gave back.
 */
export function StepLine({ row }: StepLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { presentation, step } = row;
	const expandable = hasDetails(step, presentation.kind);
	const header = (
		<>
			<ProductIcon name={stepIcon(presentation)} size='menu-leading' />
			<span className={styles['title']}>{stepTitle(intl, presentation)}</span>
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
			{expandable ? (
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			) : null}
		</>
	);
	let details: ReactNode = null;
	if (expandable && row.open) {
		if (presentation.kind === 'run' || presentation.kind === 'background') {
			details = <CommandBlock row={row} />;
		} else if (presentation.kind === 'change') {
			details = <ChangeBlock row={row} />;
		} else {
			details = <ToolDetails row={row} />;
		}
	}
	return (
		<div className={styles['root']}>
			{expandable ? (
				<button
					aria-expanded={row.open}
					className={styles['header']}
					type='button'
					onClick={() => toggle(row, !row.open)}
				>
					{header}
				</button>
			) : (
				<div className={styles['header']}>{header}</div>
			)}
			{details === null ? null : <div className={styles['details']}>{details}</div>}
		</div>
	);
}
