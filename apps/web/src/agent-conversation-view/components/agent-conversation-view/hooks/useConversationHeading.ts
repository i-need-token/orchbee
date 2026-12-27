import { useLayoutEffect, useMemo, type ReactElement, type RefObject } from 'react';

import type { AgentConversation } from '../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationHeading,
	ConversationWay,
} from '../../../agent-conversation-view-ports';
import { conversationShortcutKeys } from '../../../agent-conversation-shortcuts';
import type { ConversationSwitches } from '../types/conversation-switches';
import { conversationTitle } from '../utils/conversationTitle';
import { giveListKeys } from '../utils/giveListKeys';

interface ConversationHeadingOptions {
	readonly conversation: AgentConversation;
	/** Opens find, which takes the keys. */
	readonly find: () => void;
	/** The list, which takes the keys for a way taken from the heading. */
	readonly list: RefObject<HTMLElement | null>;
	readonly ports: Pick<AgentConversationViewPorts, 'openLink' | 'shortcutPlatform' | 'showHeading'>;
	readonly switches: ConversationSwitches;
	readonly toMessage: (direction: 'next' | 'previous') => void;
	readonly touch: boolean;
	/** For a subagent's conversation, the way back as the view draws it; null for the main one. */
	readonly trail: ReactElement | null;
}

/**
 * Tells the application what names the conversation and the ways from it while the view shows, as
 * it changes, and that the view left once it does.
 */
export function useConversationHeading({
	conversation,
	find,
	list,
	ports: { openLink, shortcutPlatform, showHeading },
	switches: { earlier, fresh },
	toMessage,
	touch,
	trail,
}: ConversationHeadingOptions): void {
	const title = conversationTitle(conversation);
	const pullRequestUrl = conversation.pullRequest?.url ?? null;
	const pullRequestNumber = conversation.pullRequest?.number ?? null;
	const heading = useMemo((): ConversationHeading => {
		const giveKeys = (): void => giveListKeys(list.current);
		const keyed = (way: ConversationWay | null): ConversationWay | null =>
			way === null
				? null
				: {
						...way,
						take: (refused) => {
							giveKeys();
							way.take(refused);
						},
					};
		const jump = (direction: 'next' | 'previous') => () => {
			giveKeys();
			toMessage(direction);
		};
		return {
			earlier: keyed(earlier),
			find: { keys: conversationShortcutKeys('find', shortcutPlatform), run: find },
			fresh: keyed(fresh),
			keysHolder: () => list.current,
			nextMessage: {
				keys: conversationShortcutKeys('next-message', shortcutPlatform),
				run: jump('next'),
			},
			previousMessage: {
				keys: conversationShortcutKeys('previous-message', shortcutPlatform),
				run: jump('previous'),
			},
			pullRequest:
				pullRequestUrl === null
					? null
					: { number: pullRequestNumber, open: () => openLink(pullRequestUrl) },
			title,
			touch,
			trail,
		};
	}, [
		earlier,
		find,
		fresh,
		list,
		openLink,
		pullRequestNumber,
		pullRequestUrl,
		shortcutPlatform,
		title,
		toMessage,
		touch,
		trail,
	]);
	useLayoutEffect(() => {
		showHeading?.(heading);
	}, [heading, showHeading]);
	useLayoutEffect(
		() => (showHeading === undefined ? undefined : () => showHeading(null)),
		[showHeading],
	);
}
