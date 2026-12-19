import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages, type MessageDescriptor } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type {
	LiveAskedIn,
	LiveConversation,
	LiveConversationActivity,
	LiveConversationPorts,
	LiveInterfaceRefusal,
	LiveUnreadScreen,
} from '../../../../../../../../../agent-conversation-live';
import {
	IslandCard,
	type ConversationIsland,
	type ConversationIslandWay,
} from '../../../../../../../../../agent-conversation-island';
import type {
	ConversationFocusRequest,
	ConversationHeading,
} from '../../../../../../../../../agent-conversation-view';
import type {
	WorkbenchConversationHold,
	WorkbenchConversationShown,
} from '../../../../../../../../model/WorkbenchConversationSessions';
import type { WorkbenchConversationAgent } from '../../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchAgentState } from '../../../../../../../../types/workbench-agent-observation';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../../types/workbench-panel-agent-conversations';
import { subscribeToNothing } from '../../../../../../../../utils/subscribeToNothing';
import { formatWorkbenchAgentProvider } from '../../../../../../../../utils/workbench-agent-names';
import type { TerminalPresentation } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import { ReadOnlyLine } from './components/read-only-line/ReadOnlyLine';
import { useConversationFiles } from './hooks/useConversationFiles';
import { useConversationLookups } from './hooks/useConversationLookups';
import { useConversationMessagePorts } from '../../hooks/useConversationMessagePorts';
import { conversationStatusText } from '../../utils/conversationStatusText';
import { unreadIsland } from '../../utils/unreadIsland';
import { waitingIsland } from '../../utils/waitingIsland';
import styles from './PanelConversation.module.css';

interface PanelConversationProps {
	readonly agent: WorkbenchConversationAgent;
	/** Whether the conversation takes the keys by itself, as the terminal in its place would. */
	readonly autoFocus: boolean;
	readonly conversations: WorkbenchPanelAgentConversations;
	/** Each number larger than the last gives the conversation the keys, as it would the terminal. */
	readonly focusRequest: number;
	readonly layer: TerminalTabPresentationLayer;
	/** Whether the Panel layout has its sizes, before which an incoming Tab is not ready to show. */
	readonly layoutSettled: boolean;
	readonly panelId: string;
	/** The main terminal, whose Agent's conversation shows in its place. */
	readonly presentation: TerminalPresentation;
	readonly view: WorkbenchPanelWorkspaceView;
	/**
	 * What the main terminal's Agent draws itself, shown inside the conversation, which `inputRequest`
	 * asks to take the keys; absent where it cannot show there.
	 */
	readonly renderIsland: ((inputRequest: number) => React.ReactNode) | undefined;
	/** Shows what names the conversation and the ways from it in the Panel's header. */
	readonly showHeading: (heading: ConversationHeading | null) => void;
}

/** What the conversation shows the Agent doing, by the state the Session observes in its terminal. */
const ACTIVITIES: Readonly<Record<WorkbenchAgentState, LiveConversationActivity>> = {
	blocked: 'waiting',
	done: 'idle',
	error: 'idle',
	idle: 'idle',
	opening: 'idle',
	unknown: 'unknown',
	working: 'working',
};

/**
 * What the person opened of what the Agent draws itself in the conversation: its input box, to type
 * to it directly; its list of models, to choose one the menu does not show; its screen, to see why
 * Orchbee could not act on it for them; the screen it waits at, to answer it there; or a screen it
 * shows that the conversation cannot, to go on with it there.
 */
type InPlace = 'answer' | 'input' | 'models' | 'screen' | 'unread';

/** What the person opened that shows under a heading of its own, until they put it away. */
type Area = Exclude<InPlace, 'answer' | 'unread'>;

/** Where what the person opened comes from, as the heading of the place that shows it. */
const AREA_TITLES = {
	input: workbenchMessages.panelConversationAreaInput,
	models: workbenchMessages.panelConversationAreaModels,
	screen: workbenchMessages.panelConversationAreaScreen,
} as const satisfies Readonly<Record<Area, MessageDescriptor>>;

/** How much of what the Agent draws the place shows for what the person opened. */
const AREA_KINDS = {
	input: 'typing',
	models: 'picking',
	screen: 'typing',
} as const satisfies Readonly<Record<Area, ConversationIsland['kind']>>;

const NO_WAYS: readonly ConversationIslandWay[] = [];

/** Which of the conversations that show is which: another one is another view. */
interface ShownConversation {
	readonly conversation: LiveConversation | null;
	readonly serial: number;
}

/** A request for a conversation to take the keys, which the one that shows after it never hears. */
interface KeysAsked {
	readonly conversation: LiveConversation;
	readonly request: ConversationFocusRequest;
}

const LOCATING: WorkbenchConversationShown = { kind: 'locating' };
const noReading = (): LiveAskedIn => null;
const noScreen = (): LiveUnreadScreen | null => null;

/**
 * The conversation of the Agent in a Panel's main terminal, in the terminal's place: read from the
 * Agent's own record while it shows. Where the Session acts on the Agent's screen, the input box below
 * sends through its terminal; otherwise the conversation is only read, and the line below it says so,
 * with the way to type to the Agent directly where the conversation shows what the Agent draws. Until
 * there is a conversation to show it says why, in the Agent's name. It takes the keys as the terminal
 * would, and counts as ready for a Tab to show at once, so a Tab switch never waits on the Agent's
 * machine.
 */
export function PanelConversation({
	agent,
	autoFocus,
	conversations,
	focusRequest,
	layer,
	layoutSettled,
	panelId,
	presentation,
	renderIsland,
	showHeading,
	view,
}: PanelConversationProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { presentationId } = presentation;
	const { sessions } = conversations;
	const activity = ACTIVITIES[agent.state];
	const opening = useMemoizedFn(() => ({
		activity,
		provider: agent.provider,
		workspace: presentation.currentCwd,
	}));
	const [hold, setHold] = React.useState<WorkbenchConversationHold | null>(null);
	React.useEffect(() => {
		const held = sessions.hold(presentationId, opening());
		setHold(held);
		return () => held.release();
	}, [opening, presentationId, sessions]);
	React.useEffect(() => hold?.setActivity(activity), [activity, hold]);
	React.useEffect(() => hold?.setProvider(agent.provider), [agent.provider, hold]);
	// Until its own hold, it shows what the view it takes over from held, as the page its Agent
	// started on, from its first frame.
	const peek = React.useMemo(
		() => (): WorkbenchConversationShown => sessions.peek(presentationId) ?? LOCATING,
		[presentationId, sessions],
	);
	const shownNow = hold?.getSnapshot ?? peek;
	const shown = React.useSyncExternalStore(
		hold?.subscribe ?? subscribeToNothing,
		shownNow,
		shownNow,
	);
	const conversation = shown.kind === 'shown' ? shown.conversation : null;
	const [viewed, setViewed] = React.useState<ShownConversation>({ conversation, serial: 0 });
	if (viewed.conversation !== conversation) {
		setViewed({ conversation, serial: viewed.serial + 1 });
	}

	const reportReady = useMemoizedFn(() =>
		layer.reportPresentationReady(presentationId, 'activation-ready'),
	);
	React.useEffect(() => {
		if (layer.mode === 'retained' || (layer.mode === 'incoming' && !layoutSettled)) return;
		reportReady();
	}, [layer.epoch, layer.mode, layoutSettled, reportReady]);

	const root = React.useRef<HTMLDivElement>(null);
	const status = React.useRef<HTMLDivElement>(null);
	const [keysAsked, setKeysAsked] = React.useState<KeysAsked | null>(null);
	const takeKeys = useMemoizedFn((target: ConversationFocusRequest['target']): void => {
		if (conversation === null) status.current?.focus({ preventScroll: true });
		else setKeysAsked({ conversation, request: { target } });
	});
	const appliedFocusRequest = React.useRef(0);
	const starts = conversations.starts?.starts;
	React.useEffect(() => {
		if (layer.mode !== 'active') return;
		// The person who had the keys on the page the Agent started from goes on typing here.
		const typing = starts?.takeKeys(presentationId) === true;
		const requested = focusRequest > appliedFocusRequest.current;
		if (requested) appliedFocusRequest.current = focusRequest;
		else if (!autoFocus && !typing) return;
		const element = root.current;
		const held = element?.contains(element.ownerDocument.activeElement) === true;
		if (!requested && !typing && held) return;
		takeKeys(typing && !conversations.touch ? 'input' : 'list');
	}, [autoFocus, conversations.touch, focusRequest, layer.mode, presentationId, starts, takeKeys]);

	const messagePorts = useConversationMessagePorts(
		conversations,
		panelId,
		presentationId,
		view,
		conversations.recentCommands.of(agent.provider),
		showHeading,
	);
	// The files the next message names by their paths are picked on the computer the Agent runs on,
	// starting in its terminal's folder.
	const { filePicker } = conversations;
	const folder = presentation.currentCwd;
	const ports = React.useMemo(
		(): LiveConversationPorts =>
			filePicker?.picksFor(presentationId) === true
				? { ...messagePorts, pickFiles: () => filePicker.pick(presentationId, folder) }
				: messagePorts,
		[filePicker, folder, messagePorts, presentationId],
	);
	const agentStatus = view.presentationAgentStatuses.get(presentationId);
	const feed = shown.kind === 'shown' ? shown.feed : null;
	const arrived = shown.kind === 'shown' && shown.arrived;
	const askedIn = React.useSyncExternalStore(
		feed?.subscribe ?? subscribeToNothing,
		feed?.askedIn ?? noReading,
		feed?.askedIn ?? noReading,
	);
	const unread = React.useSyncExternalStore(
		feed?.subscribe ?? subscribeToNothing,
		feed?.unreadScreen ?? noScreen,
		feed?.unreadScreen ?? noScreen,
	);
	// What the Agent draws itself shows in the conversation only once the person asks for it: what
	// they opened there, until they put it away; a screen the Agent waits at that the conversation
	// cannot show as a card; and one it shows that the conversation cannot show at all, as one a
	// command opens. Until then each shows only as a line that says so, with the ways to see it here
	// or in the terminal, and leaves by itself once the Agent no longer waits or shows it.
	// What it waits on is what its screen reads as asking, else what its state says.
	const blocked = agent.state === 'blocked';
	const waiting = askedIn === 'terminal' || (blocked && askedIn === null);
	const [inPlace, setInPlace] = React.useState<InPlace | null>(null);
	const [waited, setWaited] = React.useState(waiting);
	if (waited !== waiting) {
		setWaited(waiting);
		if (!waiting && inPlace === 'answer') setInPlace(null);
	}
	const [shownUnread, setShownUnread] = React.useState(unread);
	if (shownUnread !== unread) {
		setShownUnread(unread);
		if (unread === null && inPlace === 'unread') setInPlace(null);
	}
	const hasIsland = renderIsland !== undefined;
	const showsIsland = hasIsland && (waiting || unread !== null || inPlace !== null);
	// The status and the conversation take each other's place, as one conversation does the other's,
	// and the terminal leaves the dock; the keys one held go to what stays. They go to the input box
	// where the person went to another conversation, but on a touch screen, where its keyboard would
	// cover what they came to read.
	// Only what changes once it shows counts here; the keys it takes as it comes are the ones above.
	const before = React.useRef<{ conversation: LiveConversation | null } | null>(null);
	React.useEffect(() => {
		const last = before.current;
		before.current = { conversation };
		if (last === null || !autoFocus || layer.mode !== 'active') return;
		const document = root.current?.ownerDocument;
		if (document === undefined || document.activeElement !== document.body) return;
		const came = arrived && last.conversation !== conversation;
		takeKeys(came && !conversations.touch ? 'input' : 'list');
	}, [
		arrived,
		autoFocus,
		conversation,
		conversations.touch,
		layer.mode,
		showsIsland,
		shown.kind,
		takeKeys,
	]);
	const agentName = formatWorkbenchAgentProvider(intl, agent.provider);
	const answer = useMemoizedFn(() => setInPlace('answer'));
	const openUnread = useMemoizedFn(() => setInPlace('unread'));
	const closeUnread = useMemoizedFn(() => feed?.closeUnreadScreen());
	const liveModule = shown.kind === 'shown' ? shown.module : null;
	const refusal = useMemoizedFn(
		(reason: LiveInterfaceRefusal): string =>
			liveModule?.refusalText(intl, reason, agentName) ?? '',
	);
	const putAway = useMemoizedFn(() => setInPlace(null));
	// The terminal takes the keys as a press on the Panel header's switch gives them.
	const toTerminal = useMemoizedFn(() => {
		conversations.views.set(presentationId, 'terminal');
		view.requestTerminalFocus();
	});
	const island = React.useMemo<ConversationIsland | null>(() => {
		if (!showsIsland || renderIsland === undefined) return null;
		if (waiting) {
			return waitingIsland(intl, {
				agent: agentName,
				answer,
				answering: inPlace !== null,
				putAway,
				screen: renderIsland,
				toTerminal,
			});
		}
		// What the person opened themselves stays in its place.
		if (unread !== null && (inPlace === null || inPlace === 'unread')) {
			return unreadIsland(intl, {
				agent: agentName,
				close: unread.close,
				closePage: closeUnread,
				command: unread.command,
				open: openUnread,
				opened: inPlace === 'unread',
				putAway,
				refusal,
				screen: renderIsland,
				toTerminal,
			});
		}
		if (inPlace === null || inPlace === 'answer' || inPlace === 'unread') return null;
		return {
			collapseLabel: intl.formatMessage(workbenchMessages.panelConversationIslandCollapse),
			kind: AREA_KINDS[inPlace],
			onCollapse: putAway,
			screen: renderIsland,
			title: intl.formatMessage(AREA_TITLES[inPlace], { agent: agentName }),
			ways: NO_WAYS,
		};
	}, [
		agentName,
		answer,
		closeUnread,
		inPlace,
		intl,
		openUnread,
		putAway,
		refusal,
		renderIsland,
		showsIsland,
		toTerminal,
		unread,
		waiting,
	]);
	// What the Agent waited on in its terminal and no longer does was dealt with there, which the
	// conversation then says where it stands; one that a card took over from the terminal was not.
	const wasWaiting = React.useRef(false);
	const asksNothing = askedIn === 'nowhere' || (askedIn === null && !blocked);
	React.useEffect(() => {
		if (wasWaiting.current && !waiting && asksNothing && hasIsland) hold?.noteHandledInTerminal();
		wasWaiting.current = waiting;
	}, [asksNothing, hasIsland, hold, waiting]);
	const typeInPlace = useMemoizedFn(() => setInPlace('input'));
	const showModels = useMemoizedFn(() => setInPlace('models'));
	const showScreen = useMemoizedFn(() => setInPlace('screen'));
	const findFiles = useConversationFiles(view, panelId, presentationId);
	const { terminalFolder } = conversations;
	const readFolder = React.useMemo(
		() =>
			terminalFolder === undefined ? undefined : () => terminalFolder(panelId, presentationId),
		[panelId, presentationId, terminalFolder],
	);
	const { commands, earlier } = useConversationLookups(
		conversations.lookups,
		agent.provider,
		presentation.currentCwd,
		readFolder,
	);
	const line = (
		<ReadOnlyLine
			agent={agentName}
			dealtWithAbove={waiting && hasIsland}
			waiting={waiting && agentStatus !== undefined ? agentStatus : null}
			onTypeDirectly={hasIsland && !showsIsland ? typeInPlace : null}
		/>
	);
	if (shown.kind === 'shown') {
		const { AgentConversationLive } = shown.module;
		return (
			<div
				className={styles['root']}
				data-conversation-presentation-id={presentationId}
				data-conversation-shown='true'
				data-slot='workbench-panel-conversation'
				ref={root}
			>
				<AgentConversationLive
					key={viewed.serial}
					commands={commands}
					conversation={shown.conversation}
					draft={shown.draft}
					earlier={earlier}
					feed={shown.feed}
					findFiles={findFiles}
					focusRequest={keysAsked?.conversation === conversation ? keysAsked.request : null}
					hoverless={conversations.touch}
					input={line}
					island={island}
					keep={shown.keep}
					ports={ports}
					previous={shown.previous}
					showModels={hasIsland ? showModels : null}
					showScreen={hasIsland ? showScreen : null}
					subagents={shown.subagents}
					typeInPlace={hasIsland ? typeInPlace : null}
				/>
			</div>
		);
	}
	const retry = shown.kind === 'load-failed' || shown.kind === 'read-failed' ? hold : null;
	return (
		<div
			className={styles['root']}
			data-conversation-presentation-id={presentationId}
			data-slot='workbench-panel-conversation'
			data-status=''
			ref={root}
		>
			<div className={styles['status']} ref={status} tabIndex={-1}>
				<p className={styles['statusText']} role='status'>
					{conversationStatusText(intl, shown, agentName)}
				</p>
				{retry === null ? null : (
					<Button size='sm' variant='outline' onClick={() => retry.retry()}>
						{intl.formatMessage(workbenchMessages.panelConversationRetry)}
					</Button>
				)}
			</div>
			{island === null ? null : <IslandCard island={island} />}
			{line}
		</div>
	);
}
