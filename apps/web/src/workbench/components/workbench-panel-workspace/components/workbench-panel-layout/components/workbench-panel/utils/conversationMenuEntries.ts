import { agentConversationNavigationMessages, type IntlShape } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import type * as React from 'react';

import type {
	ConversationHeading,
	ConversationWay,
} from '../../../../../../../../agent-conversation-view';
import type {
	WorkbenchActionMenuCheck,
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../../../../types/workbench-action-menu';

/** The ways to another conversation as rows of the menu, where the header has no room for them. */
interface FoldedConversationWays {
	/** The spinner that stands in a way's icon while the Agent takes it. */
	readonly busyMark: React.ReactNode;
	/** Opens the list of the Agent's earlier conversations once the menu has gone. */
	readonly openEarlier: () => void;
}

interface ConversationMenuOptions {
	/** Null where the header itself shows the ways. */
	readonly foldedWays: FoldedConversationWays | null;
	readonly heading: ConversationHeading;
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
	rows: readonly (WorkbenchActionMenuCheck | WorkbenchActionMenuCommand)[],
): readonly WorkbenchActionMenuEntry[] {
	return rows.length === 0 ? [] : [...rows, { id, kind: 'separator' }];
}

/**
 * The rows the conversation that shows puts first in the menu of its header, a Panel's or a child
 * terminal's: the ways to another conversation where the header folds them, each greyed with why where
 * it cannot be taken now; find, with its keys, and whether the Agent's status line shows, where it
 * draws one; and the pull request the Agent opened. Each group ends in a separator before the header's
 * own rows. A row that leads into the conversation
 * leaves it the keys, and find and the list of earlier conversations take them for their own.
 */
export function conversationMenuEntries({
	foldedWays,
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
		taken: Pick<ConversationWay, 'held' | 'underWay'> | null,
		onSelect: () => void,
	): readonly WorkbenchActionMenuCommand[] =>
		foldedWays === null || taken === null
			? []
			: [
					{
						disabled: taken.held !== null,
						icon,
						id,
						kind: 'command',
						label,
						leadingMark: taken.underWay ? foldedWays.busyMark : undefined,
						note: taken.held ?? undefined,
						onSelect,
					},
				];
	const ways = [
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
			intoConversation(() => foldedWays?.openEarlier(), 'kept'),
		),
	];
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
