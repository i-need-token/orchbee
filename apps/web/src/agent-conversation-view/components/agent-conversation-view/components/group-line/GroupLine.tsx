import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GroupRow, StepGroupKind } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './GroupLine.module.css';

interface GroupLineProps {
	readonly row: GroupRow;
}

const ICONS: Readonly<Record<StepGroupKind, ProductIconName>> = {
	change: 'edit',
	read: 'eye',
	run: 'terminal',
	search: 'search',
	tool: 'tools',
	web: 'globe',
};

const TITLES = {
	change: agentConversationMessages.groupChange,
	read: agentConversationMessages.groupRead,
	run: agentConversationMessages.groupRun,
	search: agentConversationMessages.groupSearch,
	tool: agentConversationMessages.groupTool,
	web: agentConversationMessages.groupWeb,
} as const;

/** Steps of one kind that followed one another, in one line that opens to each of them. */
export function GroupLine({ row }: GroupLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { group } = row;
	return (
		<button
			aria-expanded={row.open}
			className={styles['root']}
			type='button'
			onClick={() => toggle(row, !row.open)}
		>
			<ProductIcon name={ICONS[group.kind]} size='menu-leading' />
			<span className={styles['title']}>
				{group.failed > 0
					? intl.formatMessage(agentConversationMessages.failedCount, {
							count: group.failed,
							text: intl.formatMessage(TITLES[group.kind], { count: group.count }),
						})
					: intl.formatMessage(TITLES[group.kind], { count: group.count })}
			</span>
			{group.added === null ? null : (
				<span className={styles['added']}>
					{intl.formatMessage(agentConversationMessages.linesAdded, { count: group.added })}
				</span>
			)}
			{group.removed === null ? null : (
				<span className={styles['fact']}>
					{intl.formatMessage(agentConversationMessages.linesRemoved, { count: group.removed })}
				</span>
			)}
			<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
		</button>
	);
}
