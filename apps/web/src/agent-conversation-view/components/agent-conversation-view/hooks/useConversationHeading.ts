import { useLayoutEffect, useMemo, type ReactElement, type RefObject } from 'react';

import type { AgentConversation } from '../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationHeading,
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
	/** Whether the Agent's status line shows under the input box; null where it draws none. */
	readonly statusLineShown: boolean | null;
	readonly switches: ConversationSwitches;
	/** Shows or hides that status line. */
	readonly toggleStatusLine: () => void;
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
	statusLineShown,
	switches: { earlier, fresh },
	toggleStatusLine,
	touch,
	trail,
}: ConversationHeadingOptions): void {
	const title = conversationTitle(conversation);
	const pullRequestUrl = conversation.pullRequest?.url ?? null;
	const pullRequestNumber = conversation.pullRequest?.number ?? null;
	const heading = useMemo(
		(): ConversationHeading => ({
			earlier,
			find: { keys: conversationShortcutKeys('find', shortcutPlatform), run: find },
			fresh:
				fresh === null
					? null
					: {
							...fresh,
							take: (refused) => {
								giveListKeys(list.current);
								fresh.take(refused);
							},
						},
			keysHolder: () => list.current,
			pullRequest:
				pullRequestUrl === null
					? null
					: { number: pullRequestNumber, open: () => openLink(pullRequestUrl) },
			statusLine:
				statusLineShown === null ? null : { shown: statusLineShown, toggle: toggleStatusLine },
			title,
			touch,
			trail,
		}),
		[
			earlier,
			find,
			fresh,
			list,
			openLink,
			pullRequestNumber,
			pullRequestUrl,
			shortcutPlatform,
			statusLineShown,
			title,
			toggleStatusLine,
			touch,
			trail,
		],
	);
	useLayoutEffect(() => {
		showHeading?.(heading);
	}, [heading, showHeading]);
	useLayoutEffect(
		() => (showHeading === undefined ? undefined : () => showHeading(null)),
		[showHeading],
	);
}
