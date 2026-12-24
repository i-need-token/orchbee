import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS, type DividerRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { agentName } from '../../utils/agentName';
import { settingChangesLabel } from '../../utils/control-names';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import styles from './DividerLine.module.css';

interface DividerLineProps {
	readonly row: DividerRow;
}

const CURRENT_YEAR = new Date().getFullYear();

/** A compaction's summary, read and drawn only once someone opens it, folded past its first lines. */
function CompactionSummary({ row }: DividerLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const summary = row.divider.kind === 'compaction' ? row.divider.summary : null;
	return (
		<div className={styles['summary']}>
			{summary === null ? (
				<p className={styles['status']}>
					{intl.formatMessage(agentConversationMessages.noSummary)}
				</p>
			) : (
				<FoldedMarkdown
					lines={CONVERSATION_LIMITS.summaryLines}
					part='all'
					row={row}
					text={summary}
				/>
			)}
		</div>
	);
}

/**
 * A line across the conversation with a word in its middle: a new day, a compaction, a rewind, where
 * a fork left the conversation it came from, with the way back there, a change of the Agent's
 * settings, or in a subagent's conversation, where what it sent back begins.
 */
export function DividerLine({ row }: DividerLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, goToConversation, source, toggle } = useConversationView();
	const { divider } = row;
	let label: ReactNode;
	switch (divider.kind) {
		case 'date':
			label = intl.formatDate(divider.time, {
				day: 'numeric',
				month: 'short',
				weekday: 'short',
				...(new Date(divider.time).getFullYear() === CURRENT_YEAR ? {} : { year: 'numeric' }),
			});
			break;
		case 'rewind':
			label = intl.formatMessage(agentConversationMessages.rewind, { count: divider.turns });
			break;
		case 'fork': {
			const { origin } = divider;
			label = (
				<span className={styles['fork']}>
					{intl.formatMessage(agentConversationMessages.dividerFork)}
					{origin === null || actions.returnToConversation === undefined ? null : (
						<Button size='xs' variant='secondary' onClick={() => goToConversation(origin)}>
							{intl.formatMessage(agentConversationMessages.dividerForkBack)}
						</Button>
					)}
				</span>
			);
			break;
		}
		case 'handoff':
			label = intl.formatMessage(agentConversationMessages.dividerHandoff);
			break;
		case 'settings':
			label = settingChangesLabel(intl, source, divider.changes);
			break;
		case 'compaction':
			label = (
				<button
					aria-expanded={row.open}
					className={styles['toggle']}
					type='button'
					onClick={() => toggle(row, !row.open)}
				>
					{intl.formatMessage(agentConversationMessages.compaction, {
						agent: agentName(intl, source),
					})}
					<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				</button>
			);
			break;
	}
	return (
		<div className={styles['root']}>
			<div className={styles['line']}>
				<span className={styles['rule']} />
				<span className={styles['label']}>{label}</span>
				<span className={styles['rule']} />
			</div>
			{divider.kind === 'compaction' && row.open ? <CompactionSummary row={row} /> : null}
		</div>
	);
}
