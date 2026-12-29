import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type {
	LiveConversation,
	LiveConversationActivity,
} from '../../../../../../../../../agent-conversation-live';
import type {
	ConversationFocusRequest,
	ConversationHeading,
} from '../../../../../../../../../agent-conversation-view';
import type {
	WorkbenchConversationHold,
	WorkbenchConversationShown,
} from '../../../../../../../../model/WorkbenchConversationSessions';
import type { WorkbenchConversationAgent } from '../../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../../types/workbench-panel-agent-conversations';
import { subscribeToNothing } from '../../../../../../../../utils/subscribeToNothing';
import { formatWorkbenchAgentProvider } from '../../../../../../../../utils/workbench-agent-names';
import type { TerminalPresentation } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import { ReadOnlyLine } from './components/read-only-line/ReadOnlyLine';
import { ReopenAgent } from './components/reopen-agent/ReopenAgent';
import { useConversationMessagePorts } from '../../hooks/useConversationMessagePorts';
import { useConversationSources } from '../../hooks/useConversationSources';
import { useLongWait } from '../../hooks/useLongWait';
import { useTitledHeading } from '../../hooks/useTitledHeading';
import { conversationElsewhere } from '../../utils/conversationElsewhere';
import { conversationStatusText } from '../../utils/conversationStatusText';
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
	/** Hears that the conversation shows, or why there is none, rather than that it is on its way. */
	readonly reportShown?: (() => void) | undefined;
	/** Shows what names the conversation and the ways from it in the Panel's header. */
	readonly showHeading: (heading: ConversationHeading | null) => void;
}

/** What the conversation shows the Agent doing, by the state the Session observes in its terminal. */
const ACTIVITIES: Readonly<Record<WorkbenchConversationAgent['state'], LiveConversationActivity>> =
	{
		blocked: 'waiting',
		done: 'idle',
		ended: 'ended',
		error: 'idle',
		idle: 'idle',
		opening: 'idle',
		unknown: 'unknown',
		working: 'working',
	};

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

/**
 * The conversation of the Agent in a Panel's main terminal, in the terminal's place: read from the
 * Agent's own record while it shows, and there from the first frame where the window showed it before.
 * Where the Session acts on the Agent's screen, the person does everything from it and never meets that
 * screen, and once the Agent exited by itself it stays, with the way to open the Agent again; otherwise
 * the conversation is only read, and the line below it says so, with the way to the terminal. Where
 * there is none to show it says why, in the Agent's name, and that one is on its way only once that
 * takes long. It takes the keys as the terminal would, and counts as ready for a Tab to show at once,
 * so a Tab switch never waits on the Agent's machine.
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
	reportShown,
	showHeading,
	view,
}: PanelConversationProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { presentationId } = presentation;
	const { sessions, terminalFolder } = conversations;
	const activity = ACTIVITIES[agent.state];
	const opening = useMemoizedFn(() => ({
		activity,
		provider: agent.provider,
		readWorkspace:
			terminalFolder === undefined ? undefined : () => terminalFolder(panelId, presentationId),
		workspace: presentation.currentCwd,
	}));
	const [hold, setHold] = React.useState<WorkbenchConversationHold | null>(null);
	// Held before the first paint, so that a conversation the window kept is in the first frame.
	React.useLayoutEffect(() => {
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
	const { showConversation } = conversations;
	const place = shown.kind === 'shown' ? shown.elsewhere : null;
	const elsewhere = React.useMemo(
		() => (place === null ? null : conversationElsewhere(place, showConversation)),
		[place, showConversation],
	);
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
	// A person comes here to write, as they do to a terminal, so the keys go to the input box, but on a
	// touch screen, where its keyboard would cover what they came to read.
	const takeKeys = useMemoizedFn((): void => {
		if (conversation === null) status.current?.focus({ preventScroll: true });
		else {
			setKeysAsked({
				conversation,
				request: { target: conversations.touch ? 'list' : 'input' },
			});
		}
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
		takeKeys();
	}, [autoFocus, focusRequest, layer.mode, presentationId, starts, takeKeys]);

	const { views } = conversations;
	const showTitled = useTitledHeading(views, presentationId, showHeading);
	// The Session sends the title only while the Agent runs, and the conversation keeps it after that.
	const { conversationTitle } = presentation;
	React.useLayoutEffect(() => {
		if (conversation === null || conversationTitle === undefined) return;
		views.setSentTitle(presentationId, conversationTitle);
	}, [conversation, conversationTitle, presentationId, views]);
	const ports = useConversationMessagePorts(
		conversations,
		panelId,
		presentationId,
		view,
		presentation.currentCwd,
		conversations.recentCommands.of(agent.provider),
		showTitled,
		root,
	);
	const agentStatus = view.presentationAgentStatuses.get(presentationId);
	// The status and the conversation take each other's place, as one conversation does the other's;
	// the keys one held go to what stays. Only what changes once it shows counts here; the keys it
	// takes as it comes are the ones above.
	const settled = React.useRef(false);
	React.useEffect(() => {
		const first = !settled.current;
		settled.current = true;
		if (first || !autoFocus || layer.mode !== 'active') return;
		const document = root.current?.ownerDocument;
		if (document === undefined || document.activeElement !== document.body) return;
		takeKeys();
	}, [autoFocus, conversation, layer.mode, shown.kind, takeKeys]);
	const agentName = formatWorkbenchAgentProvider(intl, agent.provider);
	const comes = shown.kind === 'locating' || shown.kind === 'opening';
	React.useLayoutEffect(() => {
		if (!comes) reportShown?.();
	}, [comes, reportShown]);
	// Where a conversation showed before, that one stayed for as long as the words would wait.
	const waited = viewed.serial > 0;
	const long = useLongWait(comes && !waited);
	// The terminal takes the keys as a press on the Panel header's switch gives them.
	const toTerminal = useMemoizedFn(() => {
		views.set(presentationId, 'terminal');
		view.requestTerminalFocus();
	});
	// The conversation, where one shows, takes this key itself.
	const leaveByKey = useMemoizedFn((event: React.KeyboardEvent): void => {
		if (shown.kind !== 'exited' || shown.opening) return;
		if (!shown.module.isInterrupt(event.nativeEvent, conversations.shortcutPlatform)) return;
		event.preventDefault();
		shown.showTerminal();
	});
	const { earlier, input, openInTab } = useConversationSources(
		conversations,
		view,
		panelId,
		presentationId,
		agent.provider,
		conversations.machineOf(presentationId),
		presentation.currentCwd,
	);
	const line = (
		<ReadOnlyLine
			agent={agentName}
			waiting={agent.state === 'blocked' ? (agentStatus ?? null) : null}
			onLeave={toTerminal}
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
					commands={input.commands}
					conversation={shown.conversation}
					draft={shown.draft}
					earlier={earlier}
					elsewhere={elsewhere}
					feed={shown.feed}
					findFiles={input.findFiles}
					focusRequest={keysAsked?.conversation === conversation ? keysAsked.request : null}
					hoverless={conversations.touch}
					input={line}
					keep={shown.keep}
					openInTab={openInTab}
					ports={ports}
					previous={shown.previous}
					reopening={shown.reopening}
					storeFile={input.storeFile}
					subagents={shown.subagents}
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
			onKeyDown={leaveByKey}
		>
			<div className={styles['status']} ref={status} tabIndex={-1}>
				<p className={styles['statusText']} data-coming={long ? '' : undefined} role='status'>
					{!comes || waited || long ? conversationStatusText(intl, shown, agentName) : null}
				</p>
				{retry === null ? null : (
					<Button size='sm' variant='outline' onClick={() => retry.retry()}>
						{intl.formatMessage(workbenchMessages.panelConversationRetry)}
					</Button>
				)}
				{shown.kind === 'exited' ? <ReopenAgent agent={agentName} shown={shown} /> : null}
			</div>
			{comes || shown.kind === 'exited' ? null : line}
		</div>
	);
}
