import { useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { VirtualTreeRowAction } from '../../../virtual-tree';
import type { TimelineItemRow as TimelineItemRowData } from '../../model/timeline-rows';
import type { TimelineInlineCommand } from '../../types/timeline';
import { formatTimelineTime } from '../../utils/formatTimelineTime';
import { TimelineNameInput } from '../timeline-name-input/TimelineNameInput';
import styles from './TimelineItemRow.module.css';

interface TimelineItemRowProps {
	/** Whether the row holds the tree's focus, which shows its buttons as a hover does. */
	readonly focused: boolean;
	/** The row's buttons; none while it is one of several selected. */
	readonly inline: readonly TimelineInlineCommand[];
	/** Ends the naming of the item in its row; null while it is not being named. */
	readonly onRename: ((name: string | null) => void) | null;
	readonly onRun: (command: TimelineInlineCommand) => void;
	readonly row: TimelineItemRowData;
	readonly selected: boolean;
}

/**
 * One item of the timeline as VS Code draws it: its icon, its label, its quieter description, when
 * it happened, and its buttons while the row is hovered or focused. A time that reads as the row
 * above's shows as a line until the row stands out.
 */
export function TimelineItemRow({
	focused,
	inline,
	onRename,
	onRun,
	row: { hideTime, item, time },
	selected,
}: TimelineItemRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (onRename !== null) {
		return (
			<span className={styles['root']}>
				<ProductIcon name={item.icon} />
				<TimelineNameInput initial={item.rename?.value ?? item.label} onFinish={onRename} />
			</span>
		);
	}
	return (
		<span
			className={styles['root']}
			data-focused={focused ? '' : undefined}
			data-selected={selected ? '' : undefined}
		>
			<ProductIcon name={item.icon} />
			<span className={styles['label']}>{item.label}</span>
			{item.description === null ? null : (
				<span className={styles['description']}>{item.description}</span>
			)}
			<span className={styles['end']}>
				<span
					aria-label={formatTimelineTime(intl, time, 'full')}
					className={styles['time']}
					data-same={hideTime ? '' : undefined}
					role='img'
				>
					<span className={styles['timeText']}>{formatTimelineTime(intl, time, 'short')}</span>
				</span>
				<span className={styles['actions']}>
					{inline.map((command) => (
						<VirtualTreeRowAction
							icon={command.icon}
							key={command.actionId}
							label={command.label}
							onRun={() => onRun(command)}
						/>
					))}
				</span>
			</span>
		</span>
	);
}
