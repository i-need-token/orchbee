import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type {
	LiveConversation,
	LiveConversationActivity,
	LiveConversationPorts,
	LiveFileStore,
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
 * Agent's own record while it shows. Where the Session acts on the Agent's screen, the person does
 * everything from it and never meets that screen; otherwise the conversation is only read, and the
 * line below it says so, with the way to the terminal. Until there is a conversation to show it says
 * why, in the Agent's name. It takes the keys as the terminal would, and counts as ready for a Tab to
 * show at once, so a Tab switch never waits on the Agent's machine.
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

	const messagePorts = useConversationMessagePorts(
		conversations,
		panelId,
		presentationId,
		view,
		conversations.recentCommands.of(agent.provider),
		showHeading,
	);
	// Files on the computer the Agent runs on already, which it reads where they are, are picked there
	// from its terminal's folder on; any other is stored there first.
	const { filePicker, storeFile: storeTerminalFile } = conversations;
	const folder = presentation.currentCwd;
	const ports = React.useMemo(
		(): LiveConversationPorts =>
			filePicker?.picksFor(presentationId) === true
				? {
						...messagePorts,
						pickFiles: () => filePicker.pick(presentationId, folder),
						placesOf: filePicker.arriving,
					}
				: messagePorts,
		[filePicker, folder, messagePorts, presentationId],
	);
	const storeFile = React.useMemo(
		(): LiveFileStore | null =>
			storeTerminalFile === undefined
				? null
				: (file, progress) => storeTerminalFile(presentationId, file, progress),
		[presentationId, storeTerminalFile],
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
	// The terminal takes the keys as a press on the Panel header's switch gives them.
	const toTerminal = useMemoizedFn(() => {
		conversations.views.set(presentationId, 'terminal');
		view.requestTerminalFocus();
	});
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
					commands={commands}
					conversation={shown.conversation}
					draft={shown.draft}
					earlier={earlier}
					feed={shown.feed}
					findFiles={findFiles}
					focusRequest={keysAsked?.conversation === conversation ? keysAsked.request : null}
					hoverless={conversations.touch}
					input={line}
					keep={shown.keep}
					ports={ports}
					previous={shown.previous}
					storeFile={storeFile}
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
			{shown.kind === 'locating' || shown.kind === 'opening' ? null : line}
		</div>
	);
}
