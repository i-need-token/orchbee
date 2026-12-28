import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	memo,
	useContext,
	useEffect,
	useImperativeHandle,
	useRef,
	type ReactNode,
	type Ref,
} from 'react';

import type {
	AgentConversationSource,
	AgentPage,
} from '../../../../../../../agent-conversation-model';
import { onlyTells, type RewindPoint } from '../../../../../../../agent-conversation-policy';
import type {
	ConversationActions,
	UnreadAgentScreen,
} from '../../../../../../agent-conversation-view-ports';
import { ConversationViewContext } from '../../../../contexts/conversation-view-context';
import { agentName } from '../../../../utils/agentName';
import { useFocusKept } from '../../hooks/useFocusKept';
import type { DockCardHandle } from '../../types/dock-parts';
import { OpenPage } from './components/open-page/OpenPage';
import { UnreadPage } from './components/unread-page/UnreadPage';
import type { RewindLossOf } from './hooks/usePageRewind';

interface AgentPageCardProps {
	readonly ref?: Ref<DockCardHandle> | undefined;
	/** The page the Agent shows in its input box's place; null for none. */
	readonly page: AgentPage | null;
	/** What its choices stand for in the conversation, in order, where it lists the person's messages. */
	readonly points: readonly (RewindPoint | null)[];
	/** What the Agent shows there that nothing here can read; null for nothing. */
	readonly unread: UnreadAgentScreen | null;
	readonly source: AgentConversationSource;
	/** Does on the page what the person does in the card. */
	readonly act: ConversationActions['actOnPage'];
	/** Stops the Agent's turn; null while none is under way. */
	readonly stop: ConversationActions['stop'] | null;
	/** What going back to a message of the person's takes with it besides the conversation. */
	readonly rewindLoss: RewindLossOf;
	/** Whether focus is free to move into a page as it opens: in an input box that holds nothing. */
	readonly takesFocus: () => boolean;
	/** Whether the person works with a finger, whose tap alone puts the keys in a page's box. */
	readonly touch: boolean;
	/** Whose keys the person types with. */
	readonly platform: KeyboardShortcutPlatform;
	/** Hands focus back to the input box. */
	readonly onLeave: () => void;
}

/** The box of a page, which a finger's tap alone gives the keys. */
const FIELD = '[data-page-field]:not(:disabled)';
/** The text of a page, which the arrow keys scroll. */
const TEXT = '[data-page-body]';
/**
 * Where focus lands in a page: the answer to its question that changes nothing; the text of one that
 * ends in buttons, to be read before anything in it is agreed to; its box, the row its mark stands
 * on, its first row, or else its text, which the arrow keys then scroll.
 */
const LANDINGS = [
	'[data-page-ask]',
	'[data-page-reads]',
	FIELD,
	'[data-page-marked] [data-page-row]',
	'[data-page-row]',
	TEXT,
	'button:not(:disabled)',
];

/**
 * What the Agent shows in its input box's place, in the conversation's own: a page of its own to work
 * in, or a screen it has no such page for, as text. Focus moves into a page that opens from
 * an empty input box, stays in the card while it shows, and then goes back to the box. A page that
 * only says what the Agent is busy with takes no key, so the box keeps focus, or has it back.
 */
export const AgentPageCard = memo(function AgentPageCard({
	act,
	onLeave,
	page,
	platform,
	points,
	ref,
	rewindLoss,
	source,
	stop,
	takesFocus,
	touch,
	unread,
}: AgentPageCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const capabilities = useContext(ConversationViewContext);
	const root = useRef<HTMLDivElement>(null);
	/** Whether there is something in the card for the person to do. */
	const takesKeys = page === null ? unread !== null : !onlyTells(page);
	const focus = useMemoizedFn((): boolean => {
		if (!takesKeys) return false;
		for (const landing of LANDINGS) {
			if (touch && landing === FIELD) continue;
			const target = root.current?.querySelector<HTMLElement>(landing);
			if (target === null || target === undefined) continue;
			// Nobody went to the text by the keys, so no ring frames it.
			target.focus(target.matches(TEXT) ? { focusVisible: false } : undefined);
			return true;
		}
		return false;
	});
	useImperativeHandle(ref, () => ({ focus }), [focus]);
	useFocusKept(root, page ?? unread !== null, focus, onLeave);
	const opens = capabilities !== null && takesKeys;
	useEffect(() => {
		if (!opens) {
			if (root.current?.contains(document.activeElement) === true) onLeave();
		} else if (takesFocus()) focus();
	}, [focus, onLeave, opens, takesFocus]);
	const agent = agentName(intl, source);
	let card: ReactNode = null;
	if (capabilities !== null && page !== null) {
		card = (
			<OpenPage
				act={act}
				agent={agent}
				page={page}
				platform={platform}
				points={points}
				rewindLoss={rewindLoss}
				onLeave={onLeave}
			/>
		);
	} else if (capabilities !== null && unread !== null) {
		const { reportScreen, showTerminal } = capabilities.ports;
		card = (
			<UnreadPage
				act={act}
				agent={agent}
				report={reportScreen}
				showTerminal={showTerminal}
				shown={unread}
				stop={stop}
			/>
		);
	}
	return <div ref={root}>{card}</div>;
});
