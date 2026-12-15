import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { withoutDirectionControls } from '../../../../../../conversation-display-policy';
import type { StepRow } from '../../../../../../conversation-rows';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { formatDuration, sameFolder } from '../../../../utils/conversation-format';
import { CopyButton } from '../../../copy-button/CopyButton';
import { OutputLines } from '../output-lines/OutputLines';
import styles from './CommandBlock.module.css';

interface CommandBlockProps {
	readonly row: StepRow;
}

/**
 * A command the Agent ran: all of it, wrapped, with a button that copies it; where it ran and how
 * it exited only where that is out of the ordinary, how long it took, and its output.
 */
export function CommandBlock({ row }: CommandBlockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { workspace } = useConversationView();
	const { step } = row;
	const command = step.command?.commandLine ?? step.subject ?? '';
	const directory = step.command?.workingDirectory ?? null;
	const exitCode = step.command?.exitCode ?? null;
	const facts: string[] = [];
	if (directory !== null && !sameFolder(directory, workspace)) {
		facts.push(
			intl.formatMessage(agentConversationMessages.ranIn, {
				directory: withoutDirectionControls(directory),
			}),
		);
	}
	if (exitCode !== null && exitCode !== 0) {
		facts.push(intl.formatMessage(agentConversationMessages.exitCode, { code: exitCode }));
	}
	if (step.status === 'background') {
		facts.push(intl.formatMessage(agentConversationMessages.ranInBackground));
	}
	if (step.durationMs !== null) {
		facts.push(
			intl.formatMessage(agentConversationMessages.took, {
				duration: formatDuration(intl, step.durationMs),
			}),
		);
	}
	return (
		<div className={styles['root']}>
			<div className={styles['command']}>
				<pre className={styles['text']}>{withoutDirectionControls(command)}</pre>
				<CopyButton
					label={intl.formatMessage(agentConversationMessages.copyCommand)}
					text={() => command}
				/>
			</div>
			{facts.length > 0 ? <p className={styles['facts']}>{facts.join(' · ')}</p> : null}
			{step.output === null ? (
				<p className={styles['facts']}>{intl.formatMessage(agentConversationMessages.noOutput)}</p>
			) : (
				<OutputLines part='output' row={row} tail={row.tail} terminal text={step.output} />
			)}
		</div>
	);
}
