import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useOrchbeeIntl,
	workbenchMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type {
	LiveAskedIn,
	LiveConversation,
	LiveConversationActivity,
} from '../../../../../../../../../agent-conversation-live';
import {
	IslandCard,
	type ConversationIsland,
} from '../../../../../../../../../agent-conversation-island';
import type { ConversationFocusRequest } from '../../../../../../../../../agent-conversation-view';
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
 * to it directly; its list of models, to choose one the menu does not show; or its screen, which
 * Orchbee could not read when it acted for them.
 */
type InPlace = 'input' | 'models' | 'screen';

/** Where what shows in the conversation's place for what the Agent draws comes from, by why it shows. */
const AREA_TITLES = {
	input: workbenchMessages.panelConversationAreaInput,
	models: workbenchMessages.panelConversationAreaModels,
	picking: workbenchMessages.panelConversationAreaPicking,
	screen: workbenchMessages.panelConversationAreaScreen,
	waiting: workbenchMessages.panelConversationAreaWaiting,
} as const satisfies Readonly<Record<InPlace | 'picking' | 'waiting', MessageDescriptor>>;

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
const locating = (): WorkbenchConversationShown => LOCATING;
const noReading = (): LiveAskedIn => null;

/** What the Panel says in the conversation's place while it has none to show, and why. */
function statusText(
	intl: IntlShape,
	shown: Exclude<WorkbenchConversationShown, { kind: 'shown' }>,
	agent: string,
): string {
	switch (shown.kind) {
		case 'locating':
			return intl.formatMessage(workbenchMessages.panelConversationLocating);
		case 'opening':
			return intl.formatMessage(workbenchMessages.panelConversationOpening);
		case 'unavailable':
			return intl.formatMessage(workbenchMessages.panelConversationUnavailable);
		case 'unreadable':
			return intl.formatMessage(workbenchMessages.panelConversationUnreadable);
		case 'load-failed':
			return intl.formatMessage(workbenchMessages.panelConversationLoadFailed);
		case 'read-failed':
			return intl.formatMessage(workbenchMessages.panelConversationShowFailed);
		case 'absent':
			switch (shown.reason) {
				case 'no-agent':
					return intl.formatMessage(workbenchMessages.panelConversationNoAgent);
				case 'not-found':
					return intl.formatMessage(workbenchMessages.panelConversationNotFound, { agent });
				case 'not-started':
					return intl.formatMessage(workbenchMessages.panelConversationNotStarted);
				case 'other-machine':
					return intl.formatMessage(workbenchMessages.panelConversationOtherMachine);
				case 'shared-directory':
					return intl.formatMessage(workbenchMessages.panelConversationSharedDirectory, {
						agent,
					});
				case 'unsupported-agent':
					return intl.formatMessage(workbenchMessages.panelConversationUnsupportedAgent, {
						agent,
					});
			}
	}
}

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
	const shownNow = hold?.getSnapshot ?? locating;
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
	React.useEffect(() => {
		if (layer.mode !== 'active') return;
		const requested = focusRequest > appliedFocusRequest.current;
		if (requested) appliedFocusRequest.current = focusRequest;
		else if (!autoFocus) return;
		const element = root.current;
		if (!requested && element?.contains(element.ownerDocument.activeElement) === true) return;
		takeKeys('list');
	}, [autoFocus, focusRequest, layer.mode, takeKeys]);

	const ports = useConversationMessagePorts(
		conversations,
		panelId,
		presentationId,
		view,
		conversations.recentCommands.of(agent.provider),
	);
	const agentStatus = view.presentationAgentStatuses.get(presentationId);
	const feed = shown.kind === 'shown' ? shown.feed : null;
	const arrived = shown.kind === 'shown' && shown.arrived;
	const askedIn = React.useSyncExternalStore(
		feed?.subscribe ?? subscribeToNothing,
		feed?.askedIn ?? noReading,
		feed?.askedIn ?? noReading,
	);
	// What the Agent draws itself shows in the conversation for a screen it waits on, which the
	// conversation cannot show as a card, for the Agent's list of conversations the person opened to
	// pick one from, and for what the person opened there; the first two leave by themselves.
	// What it waits on is what its screen reads as asking, else what its state says.
	// A screen Orchbee could not read when it acted for the person shows as the first does, until they
	// put it away or the Agent no longer waits.
	const blocked = agent.state === 'blocked';
	const waiting = askedIn === 'terminal' || (blocked && askedIn === null);
	const [inPlace, setInPlace] = React.useState<InPlace | null>(null);
	const [waited, setWaited] = React.useState(waiting);
	if (waited !== waiting) {
		setWaited(waiting);
		if (!waiting && inPlace === 'screen') setInPlace(null);
	}
	const picking = askedIn === 'list';
	const hasIsland = renderIsland !== undefined;
	const showsIsland = hasIsland && (waiting || picking || inPlace !== null);
	let shownArea: InPlace | 'picking' | 'waiting' = inPlace ?? 'input';
	if (picking) shownArea = 'picking';
	else if (waiting) shownArea = 'waiting';
	let islandKind: ConversationIsland['kind'] = 'typing';
	if (shownArea === 'picking' || shownArea === 'models') islandKind = 'picking';
	else if (shownArea === 'waiting' || shownArea === 'screen') islandKind = 'waiting';
	// The status and the conversation take each other's place, as one conversation does the other's,
	// and the terminal leaves the dock; the keys one held go to what stays. They go to the input box
	// where the person went to another conversation, or left the Agent's list of them, but on a touch
	// screen, where its keyboard would cover what they came to read.
	const before = React.useRef({ conversation, picking });
	React.useEffect(() => {
		const last = before.current;
		before.current = { conversation, picking };
		if (!autoFocus || layer.mode !== 'active') return;
		const document = root.current?.ownerDocument;
		if (document === undefined || document.activeElement !== document.body) return;
		const came = arrived && last.conversation !== conversation;
		const left = last.picking && !picking;
		takeKeys((came || left) && !conversations.touch ? 'input' : 'list');
	}, [
		arrived,
		autoFocus,
		conversation,
		conversations.touch,
		layer.mode,
		picking,
		showsIsland,
		shown.kind,
		takeKeys,
	]);
	const agentName = formatWorkbenchAgentProvider(intl, agent.provider);
	const islandTitle = intl.formatMessage(AREA_TITLES[shownArea], { agent: agentName });
	const islandHint =
		islandKind === 'waiting'
			? intl.formatMessage(workbenchMessages.panelConversationAreaKeys)
			: null;
	const collapseLabel = intl.formatMessage(workbenchMessages.panelConversationIslandCollapse);
	const island = React.useMemo<ConversationIsland | null>(
		() =>
			!showsIsland || renderIsland === undefined
				? null
				: {
						collapseLabel,
						hint: islandHint,
						kind: islandKind,
						onCollapse: waiting || picking ? null : () => setInPlace(null),
						screen: renderIsland,
						title: islandTitle,
					},
		[
			collapseLabel,
			islandHint,
			islandKind,
			islandTitle,
			picking,
			renderIsland,
			showsIsland,
			waiting,
		],
	);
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
	const { commands, earlier } = useConversationLookups(
		conversations.lookups,
		agent.provider,
		presentation.currentCwd,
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
					{statusText(intl, shown, agentName)}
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
