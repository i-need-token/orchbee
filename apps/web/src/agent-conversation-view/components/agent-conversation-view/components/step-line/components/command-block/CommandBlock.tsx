import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	type StepRow,
	withoutDirectionControls,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { useAgentName } from '../../../../hooks/useAgentName';
import { formatDuration, sameFolder } from '../../../../utils/conversation-format';
import { CopyButton } from '../../../copy-button/CopyButton';
import { OutputCutNote } from '../../../output-cut-note/OutputCutNote';
import { OutputLines } from '../../../output-lines/OutputLines';
import styles from './CommandBlock.module.css';

interface CommandBlockProps {
	readonly row: StepRow;
}

/**
 * What the Agent typed into a running command, every control character shown by its caret name, as
 * ^C for an interrupt, so that none acts on the page or hides.
 */
function typedText(text: string): string {
	let shown = '';
	for (const character of withoutDirectionControls(text)) {
		const code = character.codePointAt(0) ?? 0;
		const control = (code < 0x20 && character !== '\n' && character !== '\t') || code === 0x7f;
		shown += control ? `^${String.fromCodePoint(code ^ 0x40)}` : character;
	}
	return shown;
}

/**
 * A command the Agent ran, in one box of the process's size: the folder it ran in where that is not
 * the conversation's, all of the command after a quiet prompt, wrapped, with a button that copies it,
 * what the Agent typed into it, then its output, muted. How it exited, where that was not 0, and how
 * long it took close the box quietly, apart from the output.
 */
export function CommandBlock({ row }: CommandBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { workspace } = useConversationView();
	const agent = useAgentName();
	const { step } = row;
	const command = step.command?.commandLine ?? step.subject ?? '';
	const directory = step.command?.workingDirectory ?? null;
	const stdin = step.command?.stdin ?? [];
	const exitCode = step.command?.exitCode ?? null;
	const exitNote = exitCode === null || exitCode === 0 ? null : (step.command?.exitNote ?? null);
	const facts: ReactNode[] = [];
	if (exitCode !== null && exitCode !== 0) {
		facts.push(
			<span key='exit'>
				{exitNote === null
					? intl.formatMessage(agentConversationMessages.statusExitCode, { code: exitCode })
					: intl.formatMessage(agentConversationMessages.detailsExitNote, {
							agent,
							code: exitCode,
							note: withoutDirectionControls(exitNote),
						})}
			</span>,
		);
	}
	if (step.durationMs !== null && row.presentation.outcome.kind !== 'running') {
		facts.push(
			<span key='took'>
				{intl.formatMessage(agentConversationMessages.took, {
					duration: formatDuration(intl, step.durationMs),
				})}
			</span>,
		);
	}
	return (
		<div className={styles['root']}>
			{directory === null || sameFolder(directory, workspace) ? null : (
				<p className={styles['folder']}>
					<ProductIcon name='folder' size='menu-leading' />
					<span className={styles['path']}>{withoutDirectionControls(directory)}</span>
				</p>
			)}
			<div className={styles['command']}>
				<span aria-hidden className={styles['prompt']}>
					$
				</span>
				<pre className={styles['text']}>{withoutDirectionControls(command)}</pre>
				<span className={styles['copy']}>
					<CopyButton
						label={intl.formatMessage(agentConversationMessages.copyCommand)}
						text={() => command}
					/>
				</span>
			</div>
			{stdin.length === 0 ? null : (
				<div className={styles['stdin']}>
					<p className={styles['label']}>
						{intl.formatMessage(agentConversationMessages.detailsStdin)}
					</p>
					{stdin.map((typed, index) => (
						// What the Agent typed keeps its order and has no identity of its own.
						<pre key={index} className={styles['typed']}>
							{typedText(typed)}
						</pre>
					))}
				</div>
			)}
			{step.output === null ? null : (
				<div className={styles['output']}>
					<OutputLines
						copyLabel={intl.formatMessage(agentConversationMessages.copyOutput)}
						part='output'
						quiet
						row={row}
						tail={row.tail}
						terminal
						text={step.output}
					/>
				</div>
			)}
			{step.outputCut === null ? null : (
				<div className={styles['note']}>
					<OutputCutNote cut={step.outputCut} />
				</div>
			)}
			{facts.length === 0 ? null : <p className={styles['facts']}>{facts}</p>}
		</div>
	);
}
