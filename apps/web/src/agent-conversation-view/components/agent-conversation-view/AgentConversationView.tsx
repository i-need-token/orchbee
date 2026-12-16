import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	useDeferredValue,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import type { AgentConversation, ConversationEntry } from '../../../agent-conversation-model';
import type { MarkdownMessagePorts } from '../../../markdown-preview';
import type {
	AgentConversationViewPorts,
	ConversationFeed,
	ConversationRevealRequest,
	ConversationTrail,
} from '../../agent-conversation-view-ports';
import { cachedHighlight } from '../../cachedHighlight';
import {
	conversationWaits,
	type ConversationPlace,
	type ConversationRow,
} from '../../../agent-conversation-policy';
import { conversationShortcutAction } from '../../agent-conversation-shortcuts';
import { ConversationClock } from '../../ConversationClock';
import { ConversationContents } from '../../ConversationContents';
import { ConversationDisclosure } from '../../ConversationDisclosure';
import { ConversationLinks } from '../../ConversationLinks';
import { ConversationOutbox } from '../../ConversationOutbox';
import { ConversationTimeline } from '../../ConversationTimeline';
import { ConversationViewport } from '../../ConversationViewport';
import { ShownFeed } from '../../ShownFeed';
import { withoutWithdrawn } from '../../withoutWithdrawn';
import styles from './AgentConversationView.module.css';
import { ConversationRowView } from './components/conversation-row-view/ConversationRowView';
import { ConversationDock } from './components/conversation-dock/ConversationDock';
import type {
	ComposerHost,
	ConversationDockHandle,
} from './components/conversation-dock/types/dock-parts';
import { LatestButton } from './components/latest-button/LatestButton';
import { TrailBar } from './components/trail-bar/TrailBar';
import {
	ConversationViewContext,
	type ConversationViewCapabilities,
} from './contexts/conversation-view-context';
import { ConversationWaitsContext } from './contexts/conversation-waits-context';
import { useAutoOpenHolds } from './hooks/useAutoOpenHolds';
import { useConversationRows } from './hooks/useConversationRows';
import { useConversationViewport } from './hooks/useConversationViewport';
import { useMarkdownMessage } from './hooks/useMarkdownMessage';
import { useStickyLineOffset } from './hooks/useStickyLineOffset';

export interface AgentConversationViewProps {
	/**
	 * Where the conversation comes from, the same object while it shows: a record, an Agent at work,
	 * or a replay of a record.
	 */
	readonly feed: ConversationFeed;
	/** The same object while the conversation shows. */
	readonly ports: AgentConversationViewPorts;
	/** Shows the steps an Agent takes to find its own tools, which only debugging wants. */
	readonly showInternalSteps: boolean;
	/** For a subagent's conversation opened from its card, the way back; null for none. */
	readonly trail: ConversationTrail | null;
	/**
	 * What to bring into sight, once it shows: each new serial asks again. An item still being read
	 * comes into sight once it is read.
	 */
	readonly revealRequest: ConversationRevealRequest | null;
}

/** How many code blocks' highlighting the view keeps, for blocks scrolled back into sight. */
const HIGHLIGHTS_KEPT = 256;
/** Where the disclosure keeps whether the conversation's thinking shows, which is the conversation's own. */
const THINKING = 'thinking';

/** The last entry of a conversation as it stood when the list stopped following the end. */
interface LeftAt {
	readonly last: ConversationEntry | undefined;
}

/**
 * Whether something came since the list stopped following the end: a turn that started since, or
 * the turn under way that went on. Reading more of a record changes no turn that ended.
 */
function freshSince(left: LeftAt | null, conversation: AgentConversation): boolean {
	const last = conversation.entries.at(-1);
	if (left === null || last === left.last) return false;
	return last?.id !== left.last?.id || (last?.kind === 'turn' && last.ending === null);
}

/** What one view keeps while it shows one conversation. */
interface ViewState {
	readonly clock: ConversationClock;
	readonly contents: ConversationContents;
	readonly disclosure: ConversationDisclosure;
	readonly feed: ShownFeed;
	readonly links: ConversationLinks;
	readonly outbox: ConversationOutbox;
	readonly timeline: ConversationTimeline;
	readonly viewport: ConversationViewport;
}

/**
 * One Agent conversation as a chat shows it, filling its container: the person's messages on the
 * right, the Agent's answers across the column, and what the Agent did folded into a line per part
 * of each turn that opens step by step. Only the rows in sight and a screen either side of them are
 * drawn; text the conversation does not hold is read from its source when it shows.
 *
 * A turn under way shows as it happens, and the list follows its end until the person scrolls away;
 * what they then read stays as it is. A view off screen takes nothing from its feed and counts no
 * time, and takes the feed as it stands once back.
 *
 * Another conversation is another view: its parent keys it by the feed.
 */
export function AgentConversationView({
	feed,
	ports,
	revealRequest,
	showInternalSteps,
	trail,
}: AgentConversationViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const markdown = useMarkdownMessage();
	const [state] = useState((): ViewState => {
		const disclosure = new ConversationDisclosure();
		return {
			clock: new ConversationClock(feed.now),
			contents: new ConversationContents((reference) => ports.readContent(reference)),
			disclosure,
			feed: new ShownFeed(feed),
			links: new ConversationLinks((link) => ports.readConversation(link)),
			outbox: new ConversationOutbox(),
			timeline: new ConversationTimeline(disclosure),
			viewport: new ConversationViewport(),
		};
	});
	const { clock, contents, disclosure, links, outbox, timeline, viewport } = state;
	const { onScreen, snapshot } = useSyncExternalStore(state.feed.subscribe, state.feed.state);
	const changes = useSyncExternalStore(disclosure.subscribe, disclosure.changes);
	const withdrawn = useSyncExternalStore(outbox.subscribe, outbox.withdrawn);
	const showThinking = disclosure.isOpen(THINKING, false);
	// Another reading of the conversation, as when the rest of the record is read, draws in the
	// background, so that drawing it never holds up scrolling.
	const shown = useDeferredValue(snapshot);
	// A message the person took back into the input box leaves the list.
	const conversation = useMemo(
		() => withoutWithdrawn(shown.conversation, withdrawn),
		[shown.conversation, withdrawn],
	);
	const rows = useConversationRows(timeline, {
		activity: shown.activity,
		changes,
		conversation,
		placeholderHeight: shown.placeholderHeight,
		showInternalSteps,
		showThinking,
	});
	const listReference = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		const list = listReference.current;
		return list === null ? undefined : state.feed.attach(list);
	}, [state.feed]);
	useLayoutEffect(() => clock.show(onScreen), [clock, onScreen]);
	const view = useConversationViewport(listReference, viewport, rows);
	useAutoOpenHolds(disclosure, viewport);
	const [leftAt, setLeftAt] = useState<LeftAt | null>(null);
	if (view.followsEnd && leftAt !== null) setLeftAt(null);
	else if (!view.followsEnd && leftAt === null) {
		setLeftAt({ last: conversation.entries.at(-1) });
	}
	const fresh = freshSince(leftAt, conversation);
	const windowReference = useRef<HTMLDivElement>(null);
	const stickyReference = useRef<HTMLDivElement>(null);
	useStickyLineOffset(windowReference, stickyReference, view.sticky !== null);
	const hold = useMemoizedFn((key: string) => viewport.hold(key));
	const toggle = useMemoizedFn((row: ConversationRow, open: boolean) => {
		viewport.hold(row.key);
		disclosure.set(row.turn ?? row.key, row.key, open);
	});
	const togglePart = useMemoizedFn((row: ConversationRow, part: string, open: boolean) => {
		viewport.hold(row.key);
		disclosure.setPart(row.turn ?? row.key, row.key, part, open);
	});
	const foldFromTop = useMemoizedFn((row: ConversationRow) => {
		disclosure.set(row.turn ?? row.key, row.key, false);
		viewport.reveal(row.key, 0);
	});
	const reveal = useMemoizedFn((scope: string, opens: readonly string[], key: string) => {
		for (const open of opens) disclosure.set(scope, open, true);
		viewport.reveal(key);
	});
	const revealPlace = useMemoizedFn((place: ConversationPlace) => {
		if (place.thinking) disclosure.set(THINKING, THINKING, true);
		reveal(place.scope, place.opens, place.key);
	});
	const placeOfItem = useMemoizedFn((itemId: string) =>
		timeline.placeOfItem({ activity: shown.activity, conversation, showInternalSteps }, itemId),
	);
	const revealItem = useMemoizedFn((itemId: string) => {
		const place = placeOfItem(itemId);
		if (place !== null) revealPlace(place);
	});
	const setThinking = useMemoizedFn((row: ConversationRow, on: boolean) => {
		viewport.hold(row.key);
		disclosure.set(THINKING, THINKING, on);
	});
	// A request to bring something into sight waits until what it names is read, then is done once.
	const revealed = useRef<number | null>(null);
	useEffect(() => {
		if (revealRequest === null || revealRequest.serial === revealed.current) return;
		const { target } = revealRequest;
		const place = target.kind === 'place' ? target.place : placeOfItem(target.itemId);
		if (place === null) return;
		revealed.current = revealRequest.serial;
		revealPlace(place);
	}, [conversation, placeOfItem, revealPlace, revealRequest]);
	const waits = useMemo(() => conversationWaits(shown.pending), [shown.pending]);
	const messagePorts = useMemo(
		(): MarkdownMessagePorts => ({
			highlight: cachedHighlight(ports.highlight, HIGHLIGHTS_KEPT),
			openLink: ports.openLink,
		}),
		[ports.highlight, ports.openLink],
	);
	const capabilities = useMemo(
		(): ConversationViewCapabilities | null =>
			markdown.kind === 'loading'
				? null
				: {
						actions: feed.actions,
						clock,
						contents,
						foldFromTop,
						hold,
						links,
						markdown: markdown.kind === 'loaded' ? markdown.component : null,
						messagePorts,
						outbox,
						ports,
						reveal,
						revealItem,
						setThinking,
						source: conversation.source,
						toggle,
						togglePart,
						workspace: conversation.workspace,
					},
		[
			clock,
			contents,
			conversation.source,
			conversation.workspace,
			feed.actions,
			foldFromTop,
			hold,
			links,
			markdown,
			messagePorts,
			outbox,
			ports,
			reveal,
			revealItem,
			setThinking,
			toggle,
			togglePart,
		],
	);
	const followEnd = useMemoizedFn(() => viewport.followEnd());
	// The messages the input box recalls are the conversation's as it stands, not as last drawn.
	const latestConversation = useMemoizedFn(() => snapshot.conversation);
	const host = useMemo(
		(): ComposerHost => ({
			clock,
			conversation: latestConversation,
			followEnd,
			now: feed.now,
			outbox,
			ports,
		}),
		[clock, feed.now, followEnd, latestConversation, outbox, ports],
	);
	const dock = useRef<ConversationDockHandle>(null);
	// The view's shortcuts act wherever focus is inside it; a key the dock has nothing to do for is
	// left to the element that has focus, as Alt+Backspace to a text box while the Agent is idle.
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		const action = conversationShortcutAction(event.nativeEvent, ports.shortcutPlatform);
		if (action !== null && dock.current?.run(action) === true) event.preventDefault();
	});
	const list = (
		<section
			ref={listReference}
			aria-label={
				shown.conversation.title === null
					? intl.formatMessage(agentConversationMessages.untitledLabel)
					: intl.formatMessage(agentConversationMessages.label, {
							title: shown.conversation.title,
						})
			}
			className={styles['root']}
			tabIndex={0}
		>
			{capabilities === null ? null : (
				<ConversationViewContext value={capabilities}>
					<ConversationWaitsContext value={waits}>
						{view.sticky === null ? null : (
							<div ref={stickyReference} className={styles['sticky']}>
								<ConversationRowView row={view.sticky} rowRef={null} sticky />
							</div>
						)}
						<div className={styles['content']}>
							<div
								className={styles['extent']}
								style={{
									'--ob-comp-agent-conversation-content-height': `${String(view.height)}px`,
								}}
							/>
							<div ref={windowReference} className={styles['window']}>
								<div
									className={styles['lead']}
									style={{
										'--ob-comp-agent-conversation-content-offset': `${String(view.offset)}px`,
									}}
								/>
								{view.rows.map((row) => (
									<ConversationRowView
										key={row.key}
										row={row}
										rowRef={viewport.rowRef}
										sticky={false}
									/>
								))}
							</div>
						</div>
					</ConversationWaitsContext>
				</ConversationViewContext>
			)}
		</section>
	);
	return (
		<div className={styles['frame']} onKeyDown={keyDown}>
			{trail === null ? null : <TrailBar trail={trail} />}
			<div className={styles['body']}>
				{list}
				{view.followsEnd ? null : <LatestButton fresh={fresh} onClick={followEnd} />}
			</div>
			<ConversationViewContext value={capabilities}>
				<ConversationDock
					ref={dock}
					actions={feed.actions}
					host={host}
					revealItem={revealItem}
					snapshot={snapshot}
				/>
			</ConversationViewContext>
		</div>
	);
}
