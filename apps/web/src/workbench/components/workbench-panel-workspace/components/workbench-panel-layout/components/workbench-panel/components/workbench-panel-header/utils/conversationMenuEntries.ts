import { agentConversationNavigationMessages, type IntlShape } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import type * as React from 'react';

import type {
	ConversationHeading,
	ConversationMove,
	ConversationWay,
} from '../../../../../../../../../../agent-conversation-view';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../../../../../../types/workbench-action-menu';

interface ConversationMenuOptions {
	/** The spinner that stands in a way's icon while the Agent takes it. */
	readonly busyMark: React.ReactNode;
	readonly heading: ConversationHeading;
	/** Whether the ways to another conversation are rows here, where the header has no room for them. */
	readonly foldsWays: boolean;
	readonly intl: IntlShape;
	/**
	 * Hears where a chosen row leaves the keys once the menu closes: in the conversation, or where
	 * the row put them itself, as find in its box.
	 */
	readonly leavesKeys: (where: 'conversation' | 'kept') => void;
}

const messages = agentConversationNavigationMessages;

/** A group of rows and the separator that ends it, or nothing for no rows. */
function group(
	id: string,
	commands: readonly WorkbenchActionMenuCommand[],
): readonly WorkbenchActionMenuEntry[] {
	return commands.length === 0 ? [] : [...commands, { id, kind: 'separator' }];
}

/**
 * The rows the conversation that shows puts first in its Panel's menu: the ways to another
 * conversation where the header folds them, each greyed with why where it cannot be taken now; the
 * person's messages before and after and find, with their keys; and the pull request the Agent opened.
 * Each group ends in a separator before the Panel's own rows. A row that leads into the conversation
 * leaves it the keys, and find leaves them in its box.
 */
export function conversationMenuEntries({
	busyMark,
	foldsWays,
	heading,
	intl,
	leavesKeys,
}: ConversationMenuOptions): readonly WorkbenchActionMenuEntry[] {
	const intoConversation =
		(run: () => void, where: 'conversation' | 'kept' = 'conversation') =>
		(): void => {
			leavesKeys(where);
			run();
		};
	const way = (
		id: string,
		icon: ProductIconName,
		label: string,
		taken: ConversationWay | null,
	): readonly WorkbenchActionMenuCommand[] =>
		taken === null
			? []
			: [
					{
						detail: taken.held ?? undefined,
						disabled: taken.held !== null,
						icon,
						id,
						kind: 'command',
						label,
						leadingMark: taken.underWay ? busyMark : undefined,
						onSelect: intoConversation(() => taken.take()),
					},
				];
	const move = (
		id: string,
		icon: ProductIconName,
		label: string,
		{ keys, run }: ConversationMove,
		where: 'conversation' | 'kept' = 'conversation',
	): WorkbenchActionMenuCommand => ({
		icon,
		id,
		kind: 'command',
		label,
		onSelect: intoConversation(run, where),
		shortcut: keys ?? undefined,
	});
	const ways = foldsWays
		? [
				...way(
					'conversation-new',
					'add',
					intl.formatMessage(messages.newConversation),
					heading.fresh,
				),
				...way(
					'conversation-earlier',
					'history',
					intl.formatMessage(messages.earlierConversation),
					heading.earlier,
				),
			]
		: [];
	const { pullRequest } = heading;
	return [
		...group('conversation-ways-end', ways),
		...group('conversation-moves-end', [
			move(
				'conversation-previous-message',
				'arrow-up',
				intl.formatMessage(messages.previousMessage),
				heading.previousMessage,
			),
			move(
				'conversation-next-message',
				'arrow-down',
				intl.formatMessage(messages.nextMessage),
				heading.nextMessage,
			),
			move('conversation-find', 'search', intl.formatMessage(messages.find), heading.find, 'kept'),
		]),
		...group(
			'conversation-pull-request-end',
			pullRequest === null
				? []
				: [
						{
							icon: 'link-external',
							id: 'conversation-pull-request',
							kind: 'command',
							label:
								pullRequest.number === null
									? intl.formatMessage(messages.pullRequestUnnumbered)
									: intl.formatMessage(messages.pullRequest, { number: pullRequest.number }),
							onSelect: () => pullRequest.open(),
						},
					],
		),
	];
}
