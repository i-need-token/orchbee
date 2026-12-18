import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationHeading } from '../../../../../../../agent-conversation-view';
import styles from './HeadingStrip.module.css';

interface HeadingStripProps {
	/** What the view tells of the conversation; null while none shows. */
	readonly heading: ConversationHeading | null;
}

/** One of the strip's buttons: what it says, why it cannot be used now, and what it does. */
interface StripAction {
	readonly busy: boolean;
	readonly held: string | null;
	readonly icon: ProductIconName;
	readonly id: string;
	readonly name: string;
	readonly run: () => void;
}

/**
 * Where a Panel's header would name the conversation, what the view tells it: a subagent's way back
 * or the conversation's title, then the ways to another conversation, to the person's messages and
 * to find, and the pull request the Agent opened.
 */
export function HeadingStrip({ heading }: HeadingStripProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (heading === null) return null;
	const messages = agentConversationNavigationMessages;
	const { earlier, find, fresh, nextMessage, previousMessage, pullRequest } = heading;
	const withKeys = (name: string, keys: string | null): string =>
		keys === null ? name : `${name} (${keys})`;
	const actions: StripAction[] = [];
	if (fresh !== null) {
		actions.push({
			busy: fresh.underWay,
			held: fresh.held,
			icon: 'add',
			id: 'new',
			name: intl.formatMessage(messages.newConversation),
			run: () => fresh.take(),
		});
	}
	if (earlier !== null) {
		actions.push({
			busy: earlier.underWay,
			held: earlier.held,
			icon: 'history',
			id: 'earlier',
			name: intl.formatMessage(messages.earlierConversation),
			run: () => earlier.take(),
		});
	}
	actions.push(
		{
			busy: false,
			held: null,
			icon: 'arrow-up',
			id: 'previous',
			name: withKeys(intl.formatMessage(messages.previousMessage), previousMessage.keys),
			run: previousMessage.run,
		},
		{
			busy: false,
			held: null,
			icon: 'arrow-down',
			id: 'next',
			name: withKeys(intl.formatMessage(messages.nextMessage), nextMessage.keys),
			run: nextMessage.run,
		},
		{
			busy: false,
			held: null,
			icon: 'search',
			id: 'find',
			name: withKeys(intl.formatMessage(messages.find), find.keys),
			run: find.run,
		},
	);
	if (pullRequest !== null) {
		actions.push({
			busy: false,
			held: null,
			icon: 'link-external',
			id: 'pull-request',
			name:
				pullRequest.number === null
					? intl.formatMessage(messages.pullRequestUnnumbered)
					: intl.formatMessage(messages.pullRequest, { number: pullRequest.number }),
			run: pullRequest.open,
		});
	}
	return (
		<div className={styles['root']}>
			<div className={styles['title']} dir={heading.trail === null ? 'auto' : undefined}>
				{heading.trail ?? heading.title}
			</div>
			<div className={styles['actions']}>
				{actions.map((action) => {
					const label =
						action.held === null
							? action.name
							: intl.formatMessage(messages.actionHeld, {
									action: action.name,
									reason: action.held,
								});
					return (
						<Tooltip key={action.id}>
							<TooltipTrigger
								render={
									<Button
										aria-disabled={action.held === null ? undefined : true}
										aria-label={label}
										className={styles['action']}
										size='icon-xs'
										variant='ghost'
										onClick={action.held === null ? action.run : undefined}
									/>
								}
							>
								<ProductIcon name={action.busy ? 'loading' : action.icon} />
							</TooltipTrigger>
							<TooltipContent side='bottom'>{label}</TooltipContent>
						</Tooltip>
					);
				})}
			</div>
		</div>
	);
}
