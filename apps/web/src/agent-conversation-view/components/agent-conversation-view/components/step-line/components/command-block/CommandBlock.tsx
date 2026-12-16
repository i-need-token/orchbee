import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	type StepRow,
	withoutDirectionControls,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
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
 * A command the Agent ran, in one box like a terminal's: the folder it ran in where that is not the
 * conversation's, all of the command, wrapped, with a button that copies it, what the Agent typed
 * into it, then its output. How it exited and how long it took show on the step's line; an exit code
 * the Agent explained, and a quick command's time, which that line leaves out, close the box.
 */
export function CommandBlock({ row }: CommandBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { workspace } = useConversationView();
	const { step } = row;
	const command = step.command?.commandLine ?? step.subject ?? '';
	const directory = step.command?.workingDirectory ?? null;
	const stdin = step.command?.stdin ?? [];
	const exitCode = step.command?.exitCode ?? null;
	const exitNote = exitCode === null || exitCode === 0 ? null : (step.command?.exitNote ?? null);
	const quick =
		step.durationMs !== null && step.durationMs <= CONVERSATION_LIMITS.stepDurationMs
			? step.durationMs
			: null;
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
					›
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
			<div className={styles['output']}>
				{step.output === null ? (
					<p className={styles['status']}>
						{intl.formatMessage(agentConversationMessages.noOutput)}
					</p>
				) : (
					<OutputLines
						copyLabel={intl.formatMessage(agentConversationMessages.copyOutput)}
						part='output'
						row={row}
						tail={row.tail}
						terminal
						text={step.output}
					/>
				)}
			</div>
			{step.outputCut === null ? null : (
				<div className={styles['note']}>
					<OutputCutNote cut={step.outputCut} />
				</div>
			)}
			{exitNote === null || exitCode === null ? null : (
				<p className={styles['took']}>
					{intl.formatMessage(agentConversationMessages.detailsExitNote, {
						code: exitCode,
						note: withoutDirectionControls(exitNote),
					})}
				</p>
			)}
			{quick === null ? null : (
				<p className={styles['took']}>
					{intl.formatMessage(agentConversationMessages.took, {
						duration: formatDuration(intl, quick),
					})}
				</p>
			)}
		</div>
	);
}
