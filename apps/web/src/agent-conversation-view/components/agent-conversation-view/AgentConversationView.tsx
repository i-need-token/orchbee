import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	useDeferredValue,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from 'react';

import type { AgentConversation } from '../../../agent-conversation-model';
import type { MarkdownMessagePorts } from '../../../markdown-preview';
import type { AgentConversationViewPorts } from '../../agent-conversation-view-ports';
import { cachedHighlight } from '../../cachedHighlight';
import type { ConversationRow } from '../../conversation-rows';
import { ConversationContents } from '../../ConversationContents';
import { ConversationDisclosure } from '../../ConversationDisclosure';
import { ConversationTimeline } from '../../ConversationTimeline';
import { ConversationViewport } from '../../ConversationViewport';
import styles from './AgentConversationView.module.css';
import { ConversationRowView } from './components/conversation-row-view/ConversationRowView';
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
}

/** How many code blocks' highlighting the view keeps, for blocks scrolled back into sight. */
const HIGHLIGHTS_KEPT = 256;

/** What one view keeps while it shows one conversation. */
interface ViewState {
	readonly contents: ConversationContents;
	readonly disclosure: ConversationDisclosure;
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
	showInternalSteps,
}: AgentConversationViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const markdown = useMarkdownMessage();
	const [state] = useState((): ViewState => {
		const disclosure = new ConversationDisclosure();
		return {
			contents: new ConversationContents((reference) => ports.readContent(reference)),
			disclosure,
			timeline: new ConversationTimeline(disclosure),
			viewport: new ConversationViewport(),
		};
	});
	const { contents, disclosure, timeline, viewport } = state;
	const changes = useSyncExternalStore(disclosure.subscribe, disclosure.changes);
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
						markdown: markdown.kind === 'loaded' ? markdown.component : null,
						messagePorts,
						ports,
						reveal,
						toggle,
						togglePart,
						workspace: shown.conversation.workspace,
					},
		[
			contents,
			shown.conversation.workspace,
			foldFromTop,
			hold,
			markdown,
			messagePorts,
			ports,
			reveal,
			toggle,
			togglePart,
		],
	);
	return (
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
}
