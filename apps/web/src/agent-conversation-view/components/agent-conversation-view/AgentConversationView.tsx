import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	useDeferredValue,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from 'react';

import type { AgentConversation } from '../../../agent-conversation-model';
import type { MarkdownMessagePorts } from '../../../markdown-preview';
import type {
	AgentConversationViewPorts,
	ConversationRevealRequest,
	ConversationTrail,
} from '../../agent-conversation-view-ports';
import { cachedHighlight } from '../../cachedHighlight';
import type { ConversationPlace, ConversationRow } from '../../../agent-conversation-policy';
import { ConversationContents } from '../../ConversationContents';
import { ConversationDisclosure } from '../../ConversationDisclosure';
import { ConversationLinks } from '../../ConversationLinks';
import { ConversationTimeline } from '../../ConversationTimeline';
import { ConversationViewport } from '../../ConversationViewport';
import styles from './AgentConversationView.module.css';
import { ConversationRowView } from './components/conversation-row-view/ConversationRowView';
import { TrailBar } from './components/trail-bar/TrailBar';
import {
	ConversationViewContext,
	type ConversationViewCapabilities,
} from './contexts/conversation-view-context';
import { useConversationRows } from './hooks/useConversationRows';
import { useConversationViewport } from './hooks/useConversationViewport';
import { useMarkdownMessage } from './hooks/useMarkdownMessage';
import { useStickyLineOffset } from './hooks/useStickyLineOffset';

export interface AgentConversationViewProps {
	readonly conversation: AgentConversation;
	/**
	 * How tall the start of the conversation still being read is guessed to be, which a placeholder
	 * stands for; null once the whole record is read.
	 */
	readonly placeholderHeight: number | null;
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

/** What one view keeps while it shows one conversation. */
interface ViewState {
	readonly contents: ConversationContents;
	readonly disclosure: ConversationDisclosure;
	readonly links: ConversationLinks;
	readonly timeline: ConversationTimeline;
	readonly viewport: ConversationViewport;
}

/**
 * One Agent conversation as a chat shows it, filling its container: the person's messages on the
 * right, the Agent's answers across the column, and what the Agent did folded into a line per part
 * of each turn that opens step by step. Only the rows in sight and a screen either side of them are
 * drawn; text the conversation does not hold is read from its source when it shows.
 *
 * Another conversation is another view: its parent keys it by the conversation.
 */
export function AgentConversationView({
	conversation,
	placeholderHeight,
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
			contents: new ConversationContents((reference) => ports.readContent(reference)),
			disclosure,
			links: new ConversationLinks((link) => ports.readConversation(link)),
			timeline: new ConversationTimeline(disclosure),
			viewport: new ConversationViewport(),
		};
	});
	const { contents, disclosure, links, timeline, viewport } = state;
	const changes = useSyncExternalStore(disclosure.subscribe, disclosure.changes);
	const showThinking = disclosure.isOpen(THINKING, false);
	// Another reading of the conversation, as when the rest of the record is read, draws in the
	// background, so that drawing it never holds up scrolling.
	const reading = useMemo(
		() => ({ conversation, placeholderHeight }),
		[conversation, placeholderHeight],
	);
	const shown = useDeferredValue(reading);
	const rows = useConversationRows(timeline, {
		changes,
		conversation: shown.conversation,
		placeholderHeight: shown.placeholderHeight,
		showInternalSteps,
		showThinking,
	});
	const listReference = useRef<HTMLElement>(null);
	const view = useConversationViewport(listReference, viewport, rows);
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
		timeline.placeOfItem({ conversation: shown.conversation, showInternalSteps }, itemId),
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
	}, [placeOfItem, revealPlace, revealRequest, shown.conversation]);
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
						contents,
						foldFromTop,
						hold,
						links,
						markdown: markdown.kind === 'loaded' ? markdown.component : null,
						messagePorts,
						ports,
						reveal,
						revealItem,
						setThinking,
						toggle,
						togglePart,
						workspace: shown.conversation.workspace,
					},
		[
			contents,
			shown.conversation.workspace,
			foldFromTop,
			hold,
			links,
			markdown,
			messagePorts,
			ports,
			reveal,
			revealItem,
			setThinking,
			toggle,
			togglePart,
		],
	);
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
					{view.sticky === null ? null : (
						<div ref={stickyReference} className={styles['sticky']}>
							<ConversationRowView row={view.sticky} rowRef={null} sticky />
						</div>
					)}
					<div className={styles['content']}>
						<div
							className={styles['extent']}
							style={{ '--ob-comp-agent-conversation-content-height': `${String(view.height)}px` }}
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
				</ConversationViewContext>
			)}
		</section>
	);
	if (trail === null) return list;
	return (
		<div className={styles['frame']}>
			<TrailBar trail={trail} />
			{list}
		</div>
	);
}
