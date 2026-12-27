import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { Fragment, useState, type ReactNode } from 'react';

import type {
	ConversationApproval,
	ConversationFileChange,
} from '../../../../../../../../../agent-conversation-model';
import {
	markedInvisibles,
	outsideFolder,
} from '../../../../../../../../../agent-conversation-policy';
import { ChangeDiff } from '../../../../../change-diff/ChangeDiff';
import { useConversationView } from '../../../../../../contexts/conversation-view-context';
import { useConversationText } from '../../../../../../hooks/useConversationText';
import { lineCount, sameFolder } from '../../../../../../utils/conversation-format';
import { MarkedCommand } from '../../../marked-command/MarkedCommand';
import { ToolArguments } from '../tool-arguments/ToolArguments';
import styles from './ApprovalDetails.module.css';

interface ApprovalDetailsProps {
	readonly approval: ConversationApproval;
	/** The command as the person changes it, in place of the one the Agent wrote; null to show that. */
	readonly editing: string | null;
	readonly onEdit: (command: string) => void;
}

const NONE_SHOWN: ReadonlySet<number> = new Set();

/** Whether the change gives all that the file is to hold, whatever it holds now, if it is there. */
function writesOver({ change, diff, removed }: ConversationFileChange): boolean {
	return change === 'edited' && diff !== null && removed === null;
}

/**
 * What a person needs to decide on an approval: the Agent's own words beyond its title, the command
 * exactly as it runs and where, a file's path and its changes, a tool's arguments, and what the Agent
 * says about its sandbox; what lies outside the conversation's folder says so.
 */
export function ApprovalDetails({ approval, editing, onEdit }: ApprovalDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { workspace } = useConversationView();
	const input = useConversationText(approval.input);
	const [shown, setShown] = useState(NONE_SHOWN);
	const showAll = useMemoizedFn((index: number, all: boolean) => {
		setShown((current) => {
			const next = new Set(current);
			if (all) next.add(index);
			else next.delete(index);
			return next;
		});
	});
	const { subject } = approval;
	let question: string | null = null;
	if (subject.kind === 'other' && lineCount(subject.question) > 1) question = subject.question;
	const path = 'path' in subject ? subject.path : null;
	const outside =
		path !== null &&
		subject.kind !== 'trust' &&
		(approval.outside === true || outsideFolder(path, workspace));
	let command: ReactNode = null;
	if (subject.kind === 'command') {
		command =
			editing === null ? (
				<MarkedCommand command={subject.command} />
			) : (
				<>
					<textarea
						aria-label={intl.formatMessage(agentConversationRequestsMessages.commandLabel)}
						autoFocus
						className={styles['edit']}
						rows={Math.min(8, Math.max(2, lineCount(editing)))}
						spellCheck={false}
						value={editing}
						onChange={(event) => onEdit(event.currentTarget.value)}
					/>
					{/* A box shows such characters as they act, so the command also shows as it runs. */}
					{markedInvisibles(editing).some((part) => part.kind === 'invisible') ? (
						<MarkedCommand command={editing} />
					) : null}
				</>
			);
	}
	const elsewhere =
		approval.workingDirectory !== null &&
		(workspace === null || !sameFolder(workspace, approval.workingDirectory));
	return (
		<div className={styles['root']}>
			{question === null ? null : <p className={styles['words']}>{question}</p>}
			{approval.explanation === null ? null : (
				<p className={styles['words']}>{approval.explanation}</p>
			)}
			{command}
			{elsewhere && approval.workingDirectory !== null ? (
				<p className={styles['fact']}>
					{intl.formatMessage(agentConversationRequestsMessages.workingDirectory, {
						path: approval.workingDirectory,
					})}
				</p>
			) : null}
			{approval.sandboxNote === null ? null : (
				<p className={styles['warning']}>{approval.sandboxNote}</p>
			)}
			{path === null || outside ? null : <p className={styles['path']}>{path}</p>}
			{outside && path !== null ? (
				<p className={styles['warning']}>
					{intl.formatMessage(agentConversationRequestsMessages.outsideWorkspace, { path })}
				</p>
			) : null}
			{subject.kind === 'move' ? <p className={styles['path']}>→ {subject.destination}</p> : null}
			{approval.changes.map((change, index) => (
				<Fragment key={change.path}>
					{writesOver(change) ? (
						<p className={styles['fact']}>
							{intl.formatMessage(agentConversationRequestsMessages.replacesWhole)}
						</p>
					) : null}
					<ChangeDiff
						all={shown.has(index)}
						change={change}
						onShowAll={(all) => showAll(index, all)}
					/>
				</Fragment>
			))}
			{input?.kind === 'read' ? <ToolArguments input={input.text} /> : null}
		</div>
	);
}
