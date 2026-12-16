import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	GroupRow,
	StepGroupKind,
	StepGroupSummary,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useSteadyValue } from '../../hooks/useSteadyValue';
import { formatDuration } from '../../utils/conversation-format';
import { BusyIcon } from '../busy-icon/BusyIcon';
import styles from './GroupLine.module.css';

interface GroupLineProps {
	readonly row: GroupRow;
}

const ICONS: Readonly<Record<StepGroupKind, ProductIconName>> = {
	change: 'edit',
	message: 'output',
	read: 'eye',
	run: 'terminal',
	search: 'search',
	tool: 'tools',
	wait: 'history',
	web: 'globe',
};

const TITLES = {
	change: agentConversationMessages.groupChange,
	message: agentConversationMessages.groupMessage,
	read: agentConversationMessages.groupRead,
	run: agentConversationMessages.groupRun,
	search: agentConversationMessages.groupSearch,
	tool: agentConversationMessages.groupTool,
	wait: agentConversationMessages.groupWait,
	web: agentConversationMessages.groupWeb,
} as const satisfies Readonly<Record<StepGroupKind, unknown>>;

/** What the group did: how many steps of its kind, or for waits, how long they lasted together. */
function groupTitle(intl: IntlShape, group: StepGroupSummary): string {
	if (group.kind === 'wait' && group.durationMs !== null) {
		return intl.formatMessage(agentConversationMessages.stepWaited, {
			duration: formatDuration(intl, group.durationMs),
		});
	}
	return intl.formatMessage(TITLES[group.kind], { count: group.count });
}

/**
 * Steps of one kind that followed one another, in one line that opens to each of them. While a step
 * of it is under way it spins, and its title, which counts on as steps come, changes no faster than
 * it can be read.
 */
export function GroupLine({ row }: GroupLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const { group } = row;
	const title =
		group.failed > 0
			? intl.formatMessage(agentConversationMessages.failedCount, {
					count: group.failed,
					text: groupTitle(intl, group),
				})
			: groupTitle(intl, group);
	const shownTitle = useSteadyValue(title, title);
	return (
		<button
			aria-expanded={row.open}
			className={styles['root']}
			type='button'
			onClick={() => toggle(row, !row.open)}
		>
			{group.running ? <BusyIcon /> : <ProductIcon name={ICONS[group.kind]} size='menu-leading' />}
			<span className={styles['title']}>{shownTitle}</span>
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
