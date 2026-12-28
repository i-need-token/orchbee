import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { OpenPopups, OpenPopupsProvider } from '@orchbee/ui/components';
import {
	useDeferredValue,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent as ReactKeyboardEvent,
	type ReactNode,
} from 'react';

import type {
	AgentConversation,
	ConversationEntry,
	ConversationSideQuestion,
} from '../../../agent-conversation-model';
import type { MarkdownMessagePorts } from '../../../markdown-preview';
import type {
	AgentConversationViewPorts,
	ConversationActions,
	ConversationElsewhere,
	ConversationFeed,
	ConversationFocusRequest,
	ConversationHindrance,
	ConversationRecentCommands,
	ConversationRevealRequest,
	ConversationStartChoice,
	ConversationStatusLineLook,
	ConversationTrail,
} from '../../agent-conversation-view-ports';
import { cachedHighlight } from '../../cachedHighlight';
import {
	agentAway,
	changedSince,
	conversationWaits,
	type ConversationPlace,
	type ConversationRow,
	type RewindLoss,
} from '../../../agent-conversation-policy';
import { conversationShortcutAction } from '../../agent-conversation-shortcuts';
import { ConversationClock } from '../../ConversationClock';
import { ConversationContents } from '../../ConversationContents';
import { ConversationDisclosure } from '../../ConversationDisclosure';
import { ConversationFiles } from '../../ConversationFiles';
import { ConversationLinks } from '../../ConversationLinks';
import { ConversationOutbox } from '../../ConversationOutbox';
import { ConversationSearch } from '../../ConversationSearch';
import { ConversationTimeline } from '../../ConversationTimeline';
import {
	ConversationViewMemory,
	type ConversationSight,
	type ConversationViewKeep,
} from '../../ConversationViewMemory';
import { ConversationViewport } from '../../ConversationViewport';
import { HeldRow } from '../../HeldRow';
import { RecentCommands } from '../../RecentCommands';
import { ShownChanges } from '../../ShownChanges';
import { ShownFeed } from '../../ShownFeed';
import { StatusLineLook } from '../../StatusLineLook';
import { withoutWithdrawn } from '../../withoutWithdrawn';
import { giveListKeys } from './utils/giveListKeys';
import { readPicture } from './utils/picture-reference';
import { startingActivity } from './utils/starting-activity';
import styles from './AgentConversationView.module.css';
import { BackButton } from './components/back-button/BackButton';
import { ChangesWindow } from './components/changes-window/ChangesWindow';
import { ConversationRowView } from './components/conversation-row-view/ConversationRowView';
import { ConversationDock } from './components/conversation-dock/ConversationDock';
import type {
	ComposerHost,
	ConversationDockHandle,
	MessageQuotes,
} from './components/conversation-dock/types/dock-parts';
import { EmptyConversation } from './components/empty-conversation/EmptyConversation';
import { FileMenu } from './components/file-menu/FileMenu';
import { FindBar } from './components/find-bar/FindBar';
import { LatestButton } from './components/latest-button/LatestButton';
import { SelectionBar } from './components/selection-bar/SelectionBar';
import { TitleTooltip } from './components/title-tooltip/TitleTooltip';
import { TrailBar } from './components/trail-bar/TrailBar';
import {
	ConversationViewContext,
	type ConversationViewCapabilities,
} from './contexts/conversation-view-context';
import { ConversationWaitsContext } from './contexts/conversation-waits-context';
import { useAutoOpenHolds } from './hooks/useAutoOpenHolds';
import { useControlC } from './hooks/useControlC';
import { useConversationAnnouncement } from './hooks/useConversationAnnouncement';
import { useConversationFind } from './hooks/useConversationFind';
import { useConversationHeading } from './hooks/useConversationHeading';
import { useConversationJumps } from './hooks/useConversationJumps';
import { useConversationRows } from './hooks/useConversationRows';
import { useConversationSwitches } from './hooks/useConversationSwitches';
import { useConversationViewport } from './hooks/useConversationViewport';
import { useFileHover } from './hooks/useFileHover';
import { useFileMenu } from './hooks/useFileMenu';
import { useHoverless } from './hooks/useHoverless';
import { useKeysAcrossExit } from './hooks/useKeysAcrossExit';
import { useKeysToInput } from './hooks/useKeysToInput';
import { useLinkBar } from './hooks/useLinkBar';
import { useMarkdownMessage } from './hooks/useMarkdownMessage';
import { useMouseLeavesKeys } from './hooks/useMouseLeavesKeys';
import { useRowKeyboard } from './hooks/useRowKeyboard';
import { useSelectionBar } from './hooks/useSelectionBar';
import { useShownChanges } from './hooks/useShownChanges';
import { useStickyLineOffset } from './hooks/useStickyLineOffset';
import { useTabbedMark } from './hooks/useTabbedMark';
import { useTitleTooltip } from './hooks/useTitleTooltip';
import { useToday } from './hooks/useToday';

/** What going back changes where the conversation does not tell. */
const NOTHING_LOST: RewindLoss = { files: [], pastFork: false, ranCommands: false };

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
	/** Where another run of the Agent has the conversation open too; absent, or null, for none. */
	readonly elsewhere?: ConversationElsewhere | null | undefined;
	/**
	 * What to bring into sight, once it shows: each new serial asks again. An item still being read
	 * comes into sight once it is read.
	 */
	readonly revealRequest: ConversationRevealRequest | null;
	/**
	 * Shows the view as on a screen without hover, as a touch screen, whatever the device: what shows
	 * on hover always shows, and a long press is the system's.
	 */
	readonly hoverless: boolean;
	/**
	 * Takes the input box's place below the conversation, as where the conversation is only read;
	 * absent for the input box itself.
	 */
	readonly input?: ReactNode | undefined;
	/**
	 * Gives the conversation the keys, without scrolling: each new object asks again. Absent, or null
	 * until one does, where only the person's own presses move focus into it.
	 */
	readonly focusRequest?: ConversationFocusRequest | null | undefined;
	/**
	 * Where the conversation's views keep what they remember of where the person reads it, for a view
	 * that shows it after this one, as once its Panel is maximized or moved, or shows again; absent
	 * where each view starts afresh.
	 */
	readonly keep?: ConversationViewKeep | undefined;
}

/** Of how many characters of code the view keeps the highlighting, for blocks scrolled back into sight. */
const HIGHLIGHTS_KEPT = 200_000;
const NO_FILES: ReadonlyMap<string, boolean> = new Map();
/** Shared, so that a feed that asks no side questions changes nothing between snapshots. */
const NO_SIDE_QUESTIONS: readonly ConversationSideQuestion[] = [];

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
	/** What the view before had in sight; null for none. */
	readonly before: ConversationSight | null;
	readonly changes: ShownChanges;
	readonly clock: ConversationClock;
	readonly contents: ConversationContents;
	readonly pictures: ConversationContents;
	readonly disclosure: ConversationDisclosure;
	readonly feed: ShownFeed;
	readonly links: ConversationLinks;
	/** Where the person reads, as the conversation's views remember it; null where none keep it. */
	readonly memory: ConversationViewMemory | null;
	readonly outbox: ConversationOutbox;
	readonly recentCommands: ConversationRecentCommands;
	readonly search: ConversationSearch;
	readonly statusLineLook: ConversationStatusLineLook;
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
 * what they then read stays where it is until they move it, as the list is resized or content above
 * it changes, and a view that comes after another starts as that one showed, in its first frame. A
 * view off screen takes nothing from its feed and counts no time, and takes the feed as it stands
 * once back.
 *
 * What a turn changed shows in a card over the conversation, right by the file or the step it is asked
 * for at, while the rows stay where they are and the input box stays in reach; all of it together
 * shows on request in a large window over the page, for one look. Nothing takes a side of the view.
 *
 * What names the conversation and the ways to another one, to the person's messages and find go to
 * the application, which shows them where it names the view, as a Panel's header does; jumps leave a
 * way back to where the person read before.
 *
 * Another conversation is another view: its parent keys it by the feed.
 */
export function AgentConversationView({
	elsewhere = null,
	feed,
	focusRequest = null,
	hoverless,
	input,
	keep,
	ports,
	revealRequest,
	showInternalSteps,
	trail,
}: AgentConversationViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const markdown = useMarkdownMessage();
	const touch = useHoverless() || hoverless;
	const today = useToday(feed.now);
	const [popups] = useState(() => new OpenPopups());
	const [state] = useState((): ViewState => {
		const memory = keep?.remembered(() => new ConversationViewMemory()) ?? null;
		const disclosure = memory?.disclosure() ?? new ConversationDisclosure();
		const before = memory?.sight() ?? keep?.sight?.left() ?? null;
		return {
			before,
			changes: new ShownChanges(memory?.changes() ?? null),
			clock: new ConversationClock(feed.now),
			contents: new ConversationContents(
				(reference) => ports.readContent(reference),
				before?.contents,
			),
			disclosure,
			feed: new ShownFeed(feed),
			links: new ConversationLinks(
				(link, read) => ports.followConversation(link, read),
				before?.links,
			),
			memory,
			outbox: memory?.outbox ?? new ConversationOutbox(),
			pictures: new ConversationContents(
				(reference) => readPicture(ports.readImage, reference),
				before?.pictures,
			),
			recentCommands: ports.recentCommands ?? new RecentCommands(),
			search: new ConversationSearch(),
			statusLineLook: ports.statusLineLook ?? new StatusLineLook(),
			timeline: new ConversationTimeline(disclosure),
			viewport: new ConversationViewport(memory?.place() ?? null),
		};
	});
	const {
		before,
		changes: shownChanges,
		clock,
		contents,
		disclosure,
		links,
		memory,
		outbox,
		pictures,
		recentCommands,
		statusLineLook,
		timeline,
		viewport,
	} = state;
	const { probeFile } = ports;
	const files = useMemo(
		() => (probeFile === undefined ? null : new ConversationFiles(probeFile, before?.files)),
		[before, probeFile],
	);
	const sight = useMemoizedFn(
		(): ConversationSight => ({
			contents: contents.inSight(),
			files: files?.all() ?? NO_FILES,
			links: links.inSight(),
			pictures: pictures.inSight(),
		}),
	);
	// The views after this one start as it shows, even while it still does.
	useLayoutEffect(() => {
		if (memory === null) return undefined;
		const end = memory.show({
			changes: () => shownChanges.place(),
			disclosure,
			place: () => viewport.place(),
			sight,
		});
		return () => {
			end();
			keep?.sight?.leave(sight());
		};
	}, [disclosure, keep, memory, shownChanges, sight, viewport]);
	const { onScreen, snapshot } = useSyncExternalStore(state.feed.subscribe, state.feed.state);
	const changes = useSyncExternalStore(disclosure.subscribe, disclosure.changes);
	const withdrawn = useSyncExternalStore(outbox.subscribe, outbox.withdrawn);
	// Another reading of the conversation, as when the rest of the record is read, draws in the
	// background, so that drawing it never holds up scrolling.
	const shown = useDeferredValue(snapshot);
	// A message the person took back into the input box leaves the list.
	const conversation = useMemo(
		() => withoutWithdrawn(shown.conversation, withdrawn),
		[shown.conversation, withdrawn],
	);
	// While the Agent starts with a message, the line under that says so in place of the Agent's work.
	const { activity, agentPage, awaited, start } = shown;
	const rowActivity = useMemo(
		() => startingActivity(intl, activity, { agentPage, awaited, start }, conversation.source),
		[activity, agentPage, awaited, conversation.source, intl, start],
	);
	const sideQuestions = shown.sideQuestions ?? NO_SIDE_QUESTIONS;
	const rows = useConversationRows(timeline, {
		activity: rowActivity,
		changes,
		conversation,
		placeholderHeight: shown.placeholderHeight,
		showInternalSteps,
		sideQuestions,
	});
	const listReference = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		const list = listReference.current;
		return list === null ? undefined : state.feed.attach(list);
	}, [state.feed]);
	const dock = useRef<ConversationDockHandle>(null);
	const focusList = useMemoizedFn(() => giveListKeys(listReference.current));
	useEffect(() => {
		if (focusRequest === null) return;
		if (focusRequest.target === 'input' && dock.current?.focusInput() === true) return;
		focusList();
	}, [focusList, focusRequest]);
	useEffect(() => {
		if (revealRequest !== null) focusList();
	}, [focusList, revealRequest]);
	useLayoutEffect(() => clock.show(onScreen), [clock, onScreen]);
	const view = useConversationViewport(listReference, viewport, rows);
	const lastKey = rows.at(-1)?.key;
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
	const jumps = useConversationJumps(viewport, rows);
	const frame = useRef<HTMLDivElement>(null);
	const changed = useShownChanges({
		changes: shownChanges,
		conversation,
		focusList,
		frame,
		list: listReference,
		rows,
		viewport,
	});
	// A jump to a place opens what holds it, and the place stands out a moment once there. One in
	// sight already stands out where it is, as the subagent whose conversation the person comes back
	// from, since what they read there has not moved.
	const revealPlace = useMemoizedFn((place: ConversationPlace) => {
		changed.uncover();
		if (viewport.shows(place.key)) jumps.mark(place.key);
		else jumps.jump(place.key, () => reveal(place.scope, place.opens, place.key));
	});
	const placeOfItem = useMemoizedFn((itemId: string, offset: number | null = null) =>
		timeline.placeOfItem(
			{ activity: rowActivity, conversation, showInternalSteps },
			itemId,
			offset,
		),
	);
	const revealItem = useMemoizedFn((itemId: string) => {
		const place = placeOfItem(itemId);
		if (place !== null) revealPlace(place);
	});
	const find = useConversationFind({
		conversation,
		disclosure,
		keepBack: jumps.keepBack,
		list: listReference,
		placeOfItem,
		rows,
		search: state.search,
		view,
		viewport,
	});
	const rowKeyDown = useRowKeyboard(listReference, rows, viewport);
	const fileMenu = useFileMenu(touch, ports.copyPath);
	const [heldRow] = useState(() => new HeldRow(viewport));
	const { followFile, followLink } = useLinkBar({ focusList, frame, heldRow, ports, touch });
	useFileHover(frame, ports);
	const quotes = useMemo(
		(): MessageQuotes => ({
			addQuote: (text) => dock.current?.addQuote(text),
			takesQuotes: () => dock.current?.takesQuotes() === true,
		}),
		[],
	);
	const keepAt = useMemoizedFn((place: Element) => heldRow.keepAt(place));
	const selectionBar = useSelectionBar({ frame, keepAt, quotes });
	const titleTooltip = useTitleTooltip();
	const agentState = snapshot.activity?.state ?? null;
	const away = agentAway(agentState);
	const announcement = useConversationAnnouncement(snapshot.conversation, agentState);
	const focusInput = useMemoizedFn(() => dock.current?.focusInput() ?? false);
	const controlC = useControlC({
		interrupt: useMemoizedFn(() => dock.current?.run('interrupt') === true),
		noteGoingOn: feed.actions.noteGoingOn,
		platform: ports.shortcutPlatform,
	});
	useKeysAcrossExit({
		byKey: controlC.pressedLast,
		focusInput,
		frame,
		list: listReference,
		state: agentState,
		touch,
	});
	// A request to bring something into sight waits until what it names is read and the list shows
	// where the person left it, then is done once.
	const revealed = useRef<number | null>(null);
	useEffect(() => {
		if (revealRequest === null || revealRequest.serial === revealed.current) return;
		if (markdown.kind === 'loading' || !viewport.settled) return;
		const { target } = revealRequest;
		const place = target.kind === 'place' ? target.place : placeOfItem(target.itemId);
		if (place === null) return;
		revealed.current = revealRequest.serial;
		revealPlace(place);
	}, [conversation, markdown, placeOfItem, revealPlace, revealRequest, view, viewport]);
	const waits = useMemo(() => conversationWaits(shown.pending), [shown.pending]);
	const messagePorts = useMemo(
		(): MarkdownMessagePorts => ({
			followLink,
			highlight: cachedHighlight(ports.highlight, HIGHLIGHTS_KEPT),
			knownFile: files?.known,
			probeFile: files?.probe,
		}),
		[files, followLink, ports.highlight],
	);
	const mouse = useMouseLeavesKeys(frame);
	const tabbed = useTabbedMark();
	const latestConversation = useMemoizedFn(() => snapshot.conversation);
	const lostBackTo = useMemoizedFn(
		(messageId: string) => changedSince(latestConversation(), messageId) ?? NOTHING_LOST,
	);
	const followEnd = useMemoizedFn(() => viewport.followEnd());
	// A message the person sends ends the way back, as does one they had the Agent go back to: what they
	// read before matters no more.
	const followEndAfterSending = useMemoizedFn(() => {
		changed.uncover();
		jumps.forgetBack();
		followEnd();
	});
	const wentBack = useMemoizedFn(() => {
		followEndAfterSending();
		if (!touch) dock.current?.focusInput();
	});
	const noteFailure = useMemoizedFn(
		(said: string, reason: string | null, cause?: ConversationHindrance) =>
			dock.current?.noteFailure(said, reason, cause),
	);
	const switches = useConversationSwitches(feed.actions, snapshot, noteFailure);
	const goToConversation = useMemoizedFn((id: string) => switches.goTo(id));
	const chooseStart = useMemoizedFn((choice: ConversationStartChoice) => {
		void feed.actions.chooseStart?.(choice).then((result) => {
			if (result.kind === 'done') return;
			const said = intl.formatMessage(agentConversationComposerMessages.startNotChanged);
			noteFailure(said, result.reason, result.cause);
		});
	});
	// While nothing is in the conversation, the input box is what there is to see, with what it asks
	// over it but while the Agent asks something itself or shows a page the person has to deal with.
	const blank =
		input === undefined &&
		agentState !== 'ended' &&
		conversation.entries.length === 0 &&
		shown.placeholderHeight === null &&
		sideQuestions.length === 0 &&
		(start?.progress ?? null) === null;
	const invites =
		blank &&
		agentPage?.closable !== false &&
		(shown.agentScreenUnread ?? null) === null &&
		shown.pending.length === 0;
	// The rows leave out what only an Agent that runs does.
	const rowActions = useMemo((): Partial<ConversationActions> => {
		if (!away) return feed.actions;
		const {
			cancelSideQuestion: _cancelSideQuestion,
			compact: _compact,
			goBackTo: _goBackTo,
			send: _send,
			...kept
		} = feed.actions;
		return kept;
	}, [away, feed.actions]);
	const capabilities = useMemo(
		(): ConversationViewCapabilities | null =>
			markdown.kind === 'loading'
				? null
				: {
						actions: rowActions,
						changes: shownChanges,
						clock,
						closeChanges: changed.close,
						contents,
						enlargeChanges: changed.enlarge,
						foldFromTop,
						followFile,
						followLink,
						goToConversation,
						hold,
						links,
						lostBackTo,
						markdown: markdown.kind === 'loaded' ? markdown.component : null,
						messagePorts,
						outbox,
						pictures,
						ports,
						reveal,
						revealItem,
						showChanges: changed.show,
						source: conversation.source,
						today,
						toggle,
						togglePart,
						touch,
						wentBack,
						workspace: conversation.workspace,
					},
		[
			changed.close,
			changed.enlarge,
			changed.show,
			clock,
			contents,
			conversation.source,
			conversation.workspace,
			foldFromTop,
			followFile,
			followLink,
			goToConversation,
			hold,
			links,
			lostBackTo,
			markdown,
			messagePorts,
			outbox,
			pictures,
			ports,
			reveal,
			revealItem,
			rowActions,
			shownChanges,
			today,
			toggle,
			togglePart,
			touch,
			wentBack,
		],
	);
	// The messages the input box recalls are the conversation's as it stands, not as last drawn.
	const host = useMemo(
		(): ComposerHost => ({
			clock,
			conversation: latestConversation,
			dropArea: frame,
			followEnd: followEndAfterSending,
			now: feed.now,
			outbox,
			ports,
			recentCommands,
			statusLineLook,
		}),
		[
			clock,
			feed.now,
			followEndAfterSending,
			latestConversation,
			outbox,
			ports,
			recentCommands,
			statusLineLook,
		],
	);
	// The view's shortcuts act wherever focus is inside it; a key the view has nothing to do for is
	// left to the element that has focus, as Alt+Backspace to a text box while the Agent is idle, or
	// the arrows a text box moves its caret with.
	const showFind = useMemoizedFn(() => {
		changed.uncover();
		find.show();
	});
	const goStep = useMemoizedFn((direction: 'next' | 'previous') => {
		if (changed.toFile(direction)) return;
		changed.uncover();
		jumps.toMessage(direction);
	});
	const runShortcut = useMemoizedFn((event: KeyboardEvent, inText: boolean): boolean => {
		const action = conversationShortcutAction(event, ports.shortcutPlatform, inText);
		if (action === null) return false;
		if (action === 'find') showFind();
		else if (action === 'previous-message') goStep('previous');
		else if (action === 'next-message') goStep('next');
		else return dock.current?.run(action) === true;
		return true;
	});
	const keysToInput = useKeysToInput({
		focusInput,
		frame,
		platform: ports.shortcutPlatform,
		runShortcut,
		takeFirst: controlC.takeKey,
	});
	const keyDown = useMemoizedFn((event: ReactKeyboardEvent<HTMLElement>) => {
		keysToInput.onKeyDown(event);
		changed.closeByKey(event);
	});
	// A button in the list's corner goes as it is pressed: the list takes the keys it had, from where
	// they scroll on.
	const pressCorner = useMemoizedFn((act: () => void) => {
		act();
		if (document.activeElement instanceof HTMLButtonElement) focusList();
	});
	const trailBar = useMemo(() => (trail === null ? null : <TrailBar trail={trail} />), [trail]);
	const statusLine = useSyncExternalStore(statusLineLook.subscribe, statusLineLook.current);
	const toggleStatusLine = useMemoizedFn(() =>
		statusLineLook.show({ ...statusLine, hidden: !statusLine.hidden }),
	);
	const drawsStatusLine = input === undefined && (snapshot.agentStatusLine ?? null) !== null;
	useConversationHeading({
		conversation,
		find: showFind,
		list: listReference,
		ports,
		statusLineShown: drawsStatusLine ? !statusLine.hidden : null,
		switches,
		toggleStatusLine,
		touch,
		trail: trailBar,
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
			data-finding={find.open ? '' : undefined}
			// The list's edges fade where rows go on past them, but not under a fold line stuck at its top.
			data-more-above={view.moreAbove && view.sticky === null ? '' : undefined}
			data-more-below={view.moreBelow ? '' : undefined}
			tabIndex={0}
			onBlur={titleTooltip.close}
			onClick={changed.closeByClick}
			onContextMenu={fileMenu.ask}
			onFocus={titleTooltip.focus}
			onKeyDown={rowKeyDown}
			onPointerLeave={titleTooltip.close}
			onPointerOver={titleTooltip.pointerOver}
			onScroll={titleTooltip.close}
		>
			{capabilities === null ? null : (
				<ConversationViewContext value={capabilities}>
					<ConversationWaitsContext value={waits}>
						{view.sticky === null ? null : (
							<div ref={stickyReference} className={styles['sticky']}>
								<ConversationRowView
									flashed={false}
									last={false}
									row={view.sticky}
									rowRef={null}
									sticky
								/>
							</div>
						)}
						<div className={styles['content']}>
							<div
								className={styles['extent']}
								style={{
									'--ob-comp-agent-conversation-content-height': `${String(view.height)}px`,
								}}
							/>
							<div ref={windowReference} className={styles['window']} role='list'>
								<div
									aria-hidden
									className={styles['lead']}
									style={{
										'--ob-comp-agent-conversation-content-offset': `${String(view.offset)}px`,
									}}
								/>
								{view.rows.map((row) => (
									<ConversationRowView
										key={row.key}
										flashed={row.key === jumps.flashed}
										last={row.key === lastKey}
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
		<OpenPopupsProvider popups={popups}>
			<div
				ref={frame}
				className={styles['frame']}
				data-blank={blank ? '' : undefined}
				data-touch={touch ? '' : undefined}
				// A press beside everything in the view keeps the keys in it.
				tabIndex={-1}
				onBlur={tabbed.onBlur}
				onClickCapture={mouse.onClickCapture}
				onFocus={tabbed.onFocus}
				// Not in the capture phase, after which React puts a text box back before `onChange` reads it.
				onInput={controlC.takePress}
				onKeyDown={keyDown}
				onKeyDownCapture={keysToInput.onKeyDownCapture}
				onMouseDown={mouse.onMouseDown}
				onPaste={controlC.takePress}
				onPointerDown={mouse.onPointerDown}
				onPointerDownCapture={controlC.takePress}
			>
				<div className={styles['body']}>
					{list}
					{invites ? (
						<EmptyConversation
							folder={conversation.workspace}
							source={conversation.source}
							start={start ?? null}
							onChoose={feed.actions.chooseStart === undefined ? null : chooseStart}
							onChosen={() => {
								if (!touch) focusInput();
							}}
						/>
					) : null}
					{find.open ? <FindBar find={find} /> : null}
					{jumps.canGoBack ? (
						<div className={styles['corner']}>
							<BackButton onClick={() => pressCorner(jumps.goBack)} />
						</div>
					) : null}
					{view.moreBelow ? (
						<div className={styles['latest']}>
							<LatestButton fresh={fresh} onClick={() => pressCorner(followEnd)} />
						</div>
					) : null}
				</div>
				{/* What a screen reader announces as the conversation goes on, and only that. */}
				<div aria-live='polite' className={styles['announcer']}>
					<span key={announcement.serial}>{announcement.text}</span>
				</div>
				<FileMenu ports={ports} request={fileMenu.request} onClose={fileMenu.close} />
				<TitleTooltip shown={titleTooltip.shown} onClose={titleTooltip.close} />
				{selectionBar.stands ? (
					<SelectionBar
						add={selectionBar.add}
						frame={frame}
						workspace={conversation.workspace}
						onEnd={selectionBar.end}
					/>
				) : null}
				<ConversationViewContext value={capabilities}>
					<ConversationDock
						ref={dock}
						actions={feed.actions}
						backToMain={trail?.ancestors[0]?.back ?? null}
						blank={blank}
						elsewhere={elsewhere}
						focusList={focusList}
						host={host}
						input={input}
						keepClear={ports.keepClear}
						popups={popups}
						revealAsked={trail === null ? revealItem : trail.reveal}
						revealItem={revealItem}
						snapshot={snapshot}
						switches={switches}
						touch={touch}
					/>
				</ConversationViewContext>
			</div>
			{/* Not in the view's root, whose keys and shortcuts are the conversation's. */}
			{capabilities === null ? null : (
				<ConversationViewContext value={capabilities}>
					<ChangesWindow
						disclosure={disclosure}
						keysBack={changed.keysBack}
						quotes={quotes}
						shown={changed.window}
						onClose={changed.closeWindow}
					/>
				</ConversationViewContext>
			)}
		</OpenPopupsProvider>
	);
}
