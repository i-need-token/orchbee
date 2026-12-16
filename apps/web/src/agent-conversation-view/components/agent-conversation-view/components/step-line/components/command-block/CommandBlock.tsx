import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	withoutDirectionControls,
} from '../../../../../../conversation-display-policy';
import type { StepRow } from '../../../../../../conversation-rows';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { formatDuration, sameFolder } from '../../../../utils/conversation-format';
import { CopyButton } from '../../../copy-button/CopyButton';
import { OutputLines } from '../../../output-lines/OutputLines';
import styles from './CommandBlock.module.css';

interface CommandBlockProps {
	readonly row: StepRow;
}

/**
 * A command the Agent ran, in one box like a terminal's: the folder it ran in where that is not the
 * conversation's, all of the command, wrapped, with a button that copies it, then its output. How it
 * exited and how long it took show on the step's line; a quick command's time, which that line
 * leaves out, closes the box.
 */
export function CommandBlock({ row }: CommandBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { workspace } = useConversationView();
	const { step } = row;
	const command = step.command?.commandLine ?? step.subject ?? '';
	const directory = step.command?.workingDirectory ?? null;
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
