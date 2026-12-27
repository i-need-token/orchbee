import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { memo, type MouseEvent, type ReactNode } from 'react';

import { formatAge } from '../../../../../../utils/conversation-format';
import type { EarlierEntry } from '../../utils/earlier-entries';
import styles from './EarlierRow.module.css';

interface EarlierRowProps {
	/** Whether it is the conversation that shows. */
	readonly current: boolean;
	readonly entry: EarlierEntry;
	/** Whether the person cannot go to it now. */
	readonly held: boolean;
	/** Whether the pointer or the keys are on it. */
	readonly highlighted: boolean;
	/** Names the row for the field that holds the keys. */
	readonly id: string;
	/** The keys that open it in a new Tab, as a tooltip shows them; null where none opens it. */
	readonly inTabKeys: string | null;
	/** The time its age is told by. */
	readonly now: number;
	readonly touch: boolean;
	readonly onOpenInTab: (entry: EarlierEntry) => void;
	readonly onPress: (entry: EarlierEntry, event: MouseEvent) => void;
}

const messages = agentConversationNavigationMessages;

/**
 * One of the Agent's conversations: its title with how long ago it was active, and under it what was
 * said there last. The one that shows is raised and says so in the age's place. Where the pointer or
 * the keys are, a button that opens the conversation in a new Tab lies over the age; on a touch screen
 * every row has it.
 */
export const EarlierRow = memo(function EarlierRow({
	current,
	entry,
	held,
	highlighted,
	id,
	inTabKeys,
	now,
	touch,
	onOpenInTab,
	onPress,
}: EarlierRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { conversation, said } = entry;
	const { lastActive, open, title } = conversation;
	const shows = (open?.show ?? null) !== null;
	const inTab = intl.formatMessage(messages.earlierInTab);
	return (
		<div
			className={styles['root']}
			data-conversation={conversation.id}
			data-current={current ? '' : undefined}
			data-highlighted={highlighted ? '' : undefined}
			role='presentation'
			onAuxClick={({ button }) => {
				if (button === 1) onOpenInTab(entry);
			}}
			onClick={(event) => onPress(entry, event)}
		>
			<div
				aria-current={current ? 'true' : undefined}
				aria-disabled={held ? true : undefined}
				aria-selected={highlighted}
				className={styles['option']}
				id={id}
				role='option'
			>
				<span className={styles['head']}>
					<span
						className={styles['title']}
						data-untitled={title === null ? '' : undefined}
						dir='auto'
					>
						{title ?? intl.formatMessage(messages.earlierUntitled)}
					</span>
					{open === null || current ? null : (
						<span className={styles['fact']}>
							{intl.formatMessage(shows ? messages.earlierOpen : messages.earlierOpenOutside)}
						</span>
					)}
					<span className={styles['age']}>
						{current
							? intl.formatMessage(messages.earlierCurrent)
							: formatAge(intl, lastActive, now)}
					</span>
				</span>
				{said === null ? null : (
					<span className={styles['said']} dir='auto'>
						{said.by === 'agent'
							? said.text
							: intl.formatMessage(messages.earlierYou, { text: said.text })}
					</span>
				)}
			</div>
			{inTabKeys === null || !(highlighted || touch) ? null : (
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={inTab}
								className={styles['inTab']}
								size={touch ? 'icon' : 'icon-xs'}
								// The keys stay in the search field, where the same is a shortcut.
								tabIndex={-1}
								variant='ghost'
								onClick={(event) => {
									event.stopPropagation();
									onOpenInTab(entry);
								}}
							/>
						}
					>
						<ProductIcon name='tabs' />
					</TooltipTrigger>
					<TooltipContent side='top'>
						{inTab}
						<Kbd>{inTabKeys}</Kbd>
					</TooltipContent>
				</Tooltip>
			)}
		</div>
	);
});
