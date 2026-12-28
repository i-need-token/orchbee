import { agentConversationNavigationMessages, type IntlShape } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import type * as React from 'react';

import type {
	ConversationHeading,
	ConversationWay,
} from '../../../../../../../../../../agent-conversation-view';
import type {
	WorkbenchActionMenuCheck,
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
	/** Opens the list of the Agent's earlier conversations once the menu has gone. */
	readonly openEarlier: () => void;
}

const messages = agentConversationNavigationMessages;

/** A group of rows and the separator that ends it, or nothing for no rows. */
function group(
	id: string,
	rows: readonly (WorkbenchActionMenuCheck | WorkbenchActionMenuCommand)[],
): readonly WorkbenchActionMenuEntry[] {
	return rows.length === 0 ? [] : [...rows, { id, kind: 'separator' }];
}

/**
 * The rows the conversation that shows puts first in its Panel's menu: the ways to another
 * conversation where the header folds them, each greyed with why where it cannot be taken now; find,
 * with its keys, and whether the Agent's status line shows, where it draws one; and the pull request
 * the Agent opened.
 * Each group ends in a separator before the Panel's own rows. A row that leads into the conversation
 * leaves it the keys, and find and the list of earlier conversations take them for their own.
 */
export function conversationMenuEntries({
	busyMark,
	foldsWays,
	heading,
	intl,
	leavesKeys,
	openEarlier,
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
		taken: Pick<ConversationWay, 'held' | 'underWay'> | null,
		onSelect: () => void,
	): readonly WorkbenchActionMenuCommand[] =>
		taken === null
			? []
			: [
					{
						disabled: taken.held !== null,
						icon,
						id,
						kind: 'command',
						label,
						leadingMark: taken.underWay ? busyMark : undefined,
						onSelect,
						reason: taken.held ?? undefined,
					},
				];
	const ways = foldsWays
		? [
				...way(
					'conversation-new',
					'add',
					intl.formatMessage(messages.newConversation),
					heading.fresh,
					intoConversation(() => heading.fresh?.take()),
				),
				...way(
					'conversation-earlier',
					'history',
					intl.formatMessage(messages.earlierMenu),
					heading.earlier,
					intoConversation(openEarlier, 'kept'),
				),
			]
		: [];
	const { find, pullRequest, statusLine } = heading;
	return [
		...group('conversation-ways-end', ways),
		...group('conversation-find-end', [
			{
				icon: 'search',
				id: 'conversation-find',
				kind: 'command',
				label: intl.formatMessage(messages.find),
				onSelect: intoConversation(find.run, 'kept'),
				shortcut: find.keys ?? undefined,
			},
			...(statusLine === null
				? []
				: [
						{
							checked: statusLine.shown,
							icon: 'output',
							id: 'conversation-status-line',
							kind: 'check',
							label: intl.formatMessage(messages.statusLine),
							onToggle: intoConversation(statusLine.toggle),
						} as const,
					]),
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
