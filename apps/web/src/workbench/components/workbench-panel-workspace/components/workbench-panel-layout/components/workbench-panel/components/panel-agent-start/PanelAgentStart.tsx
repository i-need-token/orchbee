import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type IntlShape,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import {
	workbenchAgentTakesMessage,
	type WorkbenchAgentDraft,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type {
	AgentConversationLiveModule,
	LiveAnswerResult,
} from '../../../../../../../../../agent-conversation-live';
import type { AgentConversationSource } from '../../../../../../../../../agent-conversation-model';
import type {
	AgentConversationViewPorts,
	ConversationActionResult,
	ConversationActions,
	ConversationFocusRequest,
	ConversationHeading,
} from '../../../../../../../../../agent-conversation-view';
import type {
	WorkbenchAgentNextEnd,
	WorkbenchAgentStartEnd,
} from '../../../../../../../../model/WorkbenchAgentStarts';
import type { WorkbenchConversationShown } from '../../../../../../../../model/WorkbenchConversationSessions';
import type { WorkbenchAgentDraftUpdate } from '../../../../../../../../types/workbench-agent-start';
import type {
	WorkbenchPanelAgentConversations,
	WorkbenchPanelAgentStarts,
} from '../../../../../../../../types/workbench-panel-agent-conversations';
import { subscribeToNothing } from '../../../../../../../../utils/subscribeToNothing';
import { formatWorkbenchAgentProvider } from '../../../../../../../../utils/workbench-agent-names';
import type { TerminalPresentation } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../../../types/terminal-tab-presentation-layer';
import { useConversationMessagePorts } from '../../hooks/useConversationMessagePorts';
import { useConversationSources } from '../../hooks/useConversationSources';
import { useTitledHeading } from '../../hooks/useTitledHeading';
import { conversationStatusText } from '../../utils/conversationStatusText';
import { StartConversation } from './components/start-conversation/StartConversation';
import { useLiveModule } from './hooks/useLiveModule';
import { useStartHandOver } from './hooks/useStartHandOver';
import { useStartOptions } from './hooks/useStartOptions';
import styles from './PanelAgentStart.module.css';
import { chosenStart, startControls } from './utils/start-controls';
import { startFailureText } from './utils/startFailureText';
import { startSnapshot } from './utils/startSnapshot';

interface PanelAgentStartProps {
	/** Whether the page takes the keys by itself, as the terminal in its place would. */
	readonly autoFocus: boolean;
	readonly conversations: WorkbenchPanelAgentConversations;
	/**
	 * The draft the main Presentation holds, which names an earlier conversation where its Tab was
	 * opened for that; null while its Agent starts.
	 */
	readonly draft: WorkbenchAgentDraft | null;
	/** Each number larger than the last gives the page the keys, as it would the terminal. */
	readonly focusRequest: number;
	readonly layer: TerminalTabPresentationLayer;
	/** Whether the Panel layout has its sizes, before which an incoming Tab is not ready to show. */
	readonly layoutSettled: boolean;
	readonly panelId: string;
	/** The main Presentation, which holds the draft until its Agent starts. */
	readonly presentation: TerminalPresentation;
	/** Shows what names the conversation and the ways from it in the Panel's header. */
	readonly showHeading: (heading: ConversationHeading | null) => void;
	readonly starts: WorkbenchPanelAgentStarts;
	/** Each number larger than the last starts the Agent with the draft left in its terminal's input box. */
	readonly terminalRequest: number;
	readonly view: WorkbenchPanelWorkspaceView;
}

type Actions = ConversationActions;

const DONE: ConversationActionResult = { kind: 'done' };
const NOT_DONE: ConversationActionResult = { kind: 'failed', reason: null };

/** The draft as its page changes and starts it, which never goes on with an earlier conversation. */
function ofNewConversation(draft: WorkbenchAgentDraft | null): WorkbenchAgentDraft | null {
	const choices = draft?.choices ?? null;
	return draft === null || choices === null || choices.conversationId === null
		? draft
		: { ...draft, choices: { ...choices, conversationId: null } };
}

/** The Agent of a draft as the conversation names it; null for one whose conversations do not show. */
function sourceOf(provider: WorkbenchAgentStartProvider): AgentConversationSource | null {
	switch (provider) {
		case 'antigravity':
		case 'claude-code':
		case 'codex':
			return provider;
		default:
			return null;
	}
}

/**
 * Why the conversation of an Agent that took the first message does not show it after the time that
 * usually takes: what keeps it from showing where something does, else that Orchbee has not found it.
 */
function lateText(
	intl: IntlShape,
	shown: WorkbenchConversationShown | null,
	agent: string,
): string {
	switch (shown?.kind) {
		case 'absent':
			if (shown.reason === 'no-agent' || shown.reason === 'not-started') break;
			return conversationStatusText(intl, shown, agent);
		case 'load-failed':
		case 'read-failed':
		case 'unavailable':
		case 'unreadable':
			return conversationStatusText(intl, shown, agent);
		case 'exited':
		case 'locating':
		case 'opening':
		case 'shown':
		case undefined:
			break;
	}
	return intl.formatMessage(workbenchMessages.panelConversationStartLate, { agent });
}

/** What became of an answer to what the starting Agent, named `agent`, asks, as the view takes it. */
function answered(
	intl: IntlShape,
	module: AgentConversationLiveModule | null,
	result: LiveAnswerResult,
	agent: string,
): Awaited<ReturnType<Actions['answer']>> {
	if (result.kind !== 'refused') return result.kind === 'done' ? DONE : result;
	return {
		kind: 'failed',
		reason: module === null ? null : module.refusalText(intl, result.reason, agent),
	};
}

/**
 * The page of a new conversation before its Agent starts, in the terminal's place: the Agent, its
 * folder and its choices by an empty input box, each change going to the Session's draft. The box
 * takes the files, the names and the commands it takes once the Agent runs, and one of the Agent's
 * earlier conversations in the folder can open instead. The first message starts the Agent with it
 * and shows at once, the line under it saying how the start goes; what the Agent asks and shows
 * meanwhile shows as cards, what the terminal shows before it in words, with the way there, and what
 * the person sends meanwhile waits in the queue until the Agent took the first message. A start that
 * goes back puts all of it back in the box with why and what to do, and the words the Agent left
 * where it stopped; sending again tries again. One the person stops goes back too. Once the Agent
 * runs, its conversation takes over, for a message the Agent took once the conversation holds it, and
 * the line says so where that takes longer than it usually does. The text in the box stays in this
 * window. In a Tab opened for an earlier conversation the Agent starts there by itself, and the page
 * shows only where that conversation did not open, which it says.
 */
export function PanelAgentStart({
	autoFocus,
	conversations,
	draft: held,
	focusRequest,
	layer,
	layoutSettled,
	panelId,
	presentation,
	showHeading,
	starts,
	terminalRequest,
	view,
}: PanelAgentStartProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { presentationId } = presentation;
	const { catalog, folderOf, starts: store } = starts;
	const version = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
	const progress = store.view(presentationId);
	const keep = React.useMemo(() => store.keep(presentationId), [presentationId, store]);
	const opens = store.opens(presentationId, held);
	const draft = React.useMemo(() => ofNewConversation(held), [held]);
	// While its Agent starts, the Presentation holds no draft, and the page shows the one that started.
	const shownDraft = draft ?? store.draftOf(presentationId);
	React.useEffect(() => {
		if (held !== null) store.sawDraft(presentationId);
	}, [held, presentationId, store, version]);

	const reportReady = useMemoizedFn(() =>
		layer.reportPresentationReady(presentationId, 'activation-ready'),
	);
	React.useEffect(() => {
		if (layer.mode === 'retained' || (layer.mode === 'incoming' && !layoutSettled)) return;
		reportReady();
	}, [layer.epoch, layer.mode, layoutSettled, reportReady]);

	const root = React.useRef<HTMLDivElement>(null);
	const status = React.useRef<HTMLDivElement>(null);
	const [keys, setKeys] = React.useState<ConversationFocusRequest | null>(null);
	const appliedFocusRequest = React.useRef(0);
	React.useEffect(() => {
		if (layer.mode !== 'active') return;
		const requested = focusRequest > appliedFocusRequest.current;
		if (requested) appliedFocusRequest.current = focusRequest;
		else if (!autoFocus) return;
		const element = root.current;
		if (!requested && element?.contains(element.ownerDocument.activeElement) === true) return;
		// On a touch screen the keyboard would cover the page the person came to read.
		setKeys({ target: conversations.touch ? 'list' : 'input' });
		// What stands in the page's place keeps them for the conversation that takes over.
		status.current?.focus({ preventScroll: true });
	}, [autoFocus, conversations.touch, focusRequest, layer.mode]);

	const provider = shownDraft?.providerId ?? null;
	const source = provider === null ? null : sourceOf(provider);
	const agentName = provider === null ? '' : formatWorkbenchAgentProvider(intl, provider);
	const workspaceFolder = shownDraft?.directory ?? folderOf(presentationId);
	const options = useStartOptions(conversations.lookups, shownDraft, workspaceFolder);
	const { retry, state: chunk } = useLiveModule();
	const module = chunk.kind === 'ready' ? chunk.module : null;
	const following = useStartHandOver(
		conversations.sessions,
		store,
		presentationId,
		source,
		presentation.currentCwd ?? workspaceFolder,
		progress.starting,
	);
	const late = lateText(intl, following, agentName);

	// The Agents a new conversation can start: those found here that take a first message.
	const readCatalog = () => catalog?.getSnapshot() ?? null;
	const listed = React.useSyncExternalStore(
		catalog?.subscribe ?? subscribeToNothing,
		readCatalog,
		readCatalog,
	);
	const agents = React.useMemo(() => {
		const found: AgentConversationSource[] = [];
		for (const entry of listed?.agents ?? []) {
			const agent = sourceOf(entry.providerId);
			if (agent === null || entry.state !== 'found') continue;
			if (workbenchAgentTakesMessage(entry.providerId)) found.push(agent);
		}
		return source === null || found.includes(source) ? found : [source, ...found];
	}, [listed, source]);

	const { earlier, input, openInTab } = useConversationSources(
		conversations,
		view,
		panelId,
		presentationId,
		source ?? 'antigravity',
		workspaceFolder,
	);
	const runsCommands = input.commands !== null;
	const snapshot = React.useMemo(() => {
		if (module === null || source === null || shownDraft === null) return null;
		return startSnapshot({
			agents,
			capabilities: module.inputCapabilities(runsCommands),
			controls: startControls(
				module.agentOwnSetting,
				shownDraft.providerId,
				options,
				shownDraft.choices,
				progress.starting,
			),
			id: presentationId,
			late,
			source,
			start: progress,
			workspaceFolder: workspaceFolder ?? '',
		});
	}, [
		agents,
		late,
		module,
		options,
		presentationId,
		progress,
		runsCommands,
		shownDraft,
		source,
		workspaceFolder,
	]);

	const updated = (result: WorkbenchAgentDraftUpdate): ConversationActionResult => {
		if (result.kind === 'updated') return DONE;
		if (result.kind === 'not-updated') return NOT_DONE;
		return {
			kind: 'failed',
			reason: intl.formatMessage(workbenchMessages.panelConversationStartGone),
		};
	};
	// The person who types on the page goes on in the conversation that takes over from it.
	const typing = useMemoizedFn(
		() => root.current?.contains(root.current.ownerDocument.activeElement) === true,
	);
	/**
	 * What became of a start; its conversation shows once the Agent runs, whatever this device shows
	 * first. `earlierId` is the ID of the earlier conversation it goes to; null for a new one.
	 */
	const startedAs = async (
		started: Promise<WorkbenchAgentStartEnd> | null,
		earlierId: string | null,
	): Promise<ConversationActionResult> => {
		if (started === null) return NOT_DONE;
		if (source !== null) conversations.views.starts(presentationId, source, earlierId);
		const end = await started;
		// The message of a start the person stopped is back in the box as they asked.
		if (end.kind !== 'back') return DONE;
		const conversation = earlierId === null ? 'new' : 'earlier';
		return {
			kind: 'failed',
			reason: startFailureText(intl, end.reason, agentName, conversation),
		};
	};
	const openConversation = useMemoizedFn(() => {
		if (held === null) return;
		void startedAs(store.open(presentationId, held, typing), held.choices?.conversationId ?? null);
	});
	React.useEffect(() => {
		if (opens) openConversation();
	}, [openConversation, opens]);
	/** What became of a message sent while the Agent starts. */
	const wentAs = async (
		sent: Promise<WorkbenchAgentNextEnd>,
	): Promise<ConversationActionResult> => {
		const end = await sent;
		switch (end.kind) {
			case 'over':
				return DONE;
			case 'back':
				return { kind: 'failed', reason: startFailureText(intl, end.reason, agentName, 'new') };
			case 'refused':
				return {
					kind: 'failed',
					reason: module?.refusalText(intl, end.refusal, agentName) ?? null,
				};
		}
	};
	// The first message starts a draft that stands now, and any sent since goes to the Agent after it.
	const send = useMemoizedFn(async ({ localId, text }: Parameters<Actions['send']>[0]) => {
		const next = store.sendNext(presentationId, localId, text);
		if (next !== null) return wentAs(next);
		if (draft === null) return NOT_DONE;
		return startedAs(store.send(presentationId, draft, { sentAt: Date.now(), text }, typing), null);
	});
	const takeNext = (messageId: string, edit: boolean): Promise<ConversationActionResult> =>
		Promise.resolve(store.takeNext(presentationId, messageId, edit) ? DONE : NOT_DONE);
	const editQueued = useMemoizedFn((messageId: string) => takeNext(messageId, true));
	const removeQueued = useMemoizedFn((messageId: string) => takeNext(messageId, false));
	const takeHandedBack = useMemoizedFn((id: string) => store.takeBack(presentationId, id));
	const stop = useMemoizedFn(async (): Promise<ConversationActionResult> => {
		const result = await store.stop(presentationId);
		if (result.kind !== 'refused') return DONE;
		return {
			kind: 'failed',
			reason: module?.refusalText(intl, result.reason, agentName) ?? null,
		};
	});
	// Only what a first message starts goes back with it; the rest takes over from the page at once.
	const stoppable = progress.first !== null;
	const resumeConversation = useMemoizedFn(async (conversationId: string) =>
		draft === null
			? NOT_DONE
			: startedAs(store.resume(presentationId, draft, conversationId, typing), conversationId),
	);
	const chooseStart = useMemoizedFn(async (choice: Parameters<Actions['chooseStart']>[0]) => {
		if (draft === null) return NOT_DONE;
		// The workspace's folder is the one it starts in.
		if (choice.kind === 'folder') return choice.folder === 'workspace' ? DONE : NOT_DONE;
		if (choice.agent === draft.providerId) return DONE;
		return updated(
			await store.update(presentationId, { ...draft, choices: null, providerId: choice.agent }),
		);
	});
	const setControl = useMemoizedFn(async (controlId: string, optionId: string) => {
		if (draft === null || module === null) return NOT_DONE;
		const chosen = chosenStart(module.agentOwnSetting, options, draft.choices, controlId, optionId);
		if (chosen === null) return { kind: 'not-offered' as const };
		return updated(await store.update(presentationId, { ...draft, choices: chosen.choices }));
	});
	const answer = useMemoizedFn(async (given: Parameters<Actions['answer']>[0]) =>
		answered(intl, module, await store.answer(presentationId, given), agentName),
	);
	const dismiss = useMemoizedFn(async (requestId: string) =>
		answered(intl, module, await store.dismiss(presentationId, requestId), agentName),
	);
	const actOnPage = useMemoizedFn(async (step: Parameters<Actions['actOnPage']>[0]) =>
		answered(intl, module, await store.actOnPage(presentationId, step), agentName),
	);
	// No Agent runs yet whose own input box could hold anything.
	const readDraft = useMemoizedFn(() =>
		Promise.resolve({ over: null, text: store.readText(presentationId) }),
	);
	const writeDraft = useMemoizedFn(({ text }: Parameters<Actions['writeDraft']>[0]) => {
		store.writeText(presentationId, text);
		return Promise.resolve(DONE);
	});
	const takeReturned = useMemoizedFn(() => {
		const reason = store.takeReturned(presentationId);
		if (reason === null) return null;
		const unopened = store.cameBackFromConversation(presentationId);
		return {
			reason: startFailureText(intl, reason, agentName, unopened ? 'earlier' : 'new'),
			text: '',
			unopened,
			unsure: false,
		};
	});
	const actions = React.useMemo(
		(): Partial<Actions> => ({
			actOnPage,
			answer,
			chooseStart,
			dismiss,
			...(earlier === null || !runsCommands
				? {}
				: {
						earlierConversations: earlier,
						...(openInTab === null ? {} : { openConversationInTab: openInTab }),
						resumeConversation,
					}),
			editQueued,
			readDraft,
			removeQueued,
			send,
			setControl,
			...(stoppable ? { stop } : {}),
			takeHandedBack,
			takeReturned,
			writeDraft,
		}),
		[
			actOnPage,
			answer,
			chooseStart,
			dismiss,
			earlier,
			editQueued,
			openInTab,
			readDraft,
			removeQueued,
			resumeConversation,
			runsCommands,
			send,
			setControl,
			stop,
			stoppable,
			takeHandedBack,
			takeReturned,
			writeDraft,
		],
	);

	// Starting the Agent in its terminal waits for the input box to go, which writes what it holds.
	const [switching, setSwitching] = React.useState(false);
	const [seenTerminalRequest, setSeenTerminalRequest] = React.useState(terminalRequest);
	if (terminalRequest !== seenTerminalRequest) {
		setSeenTerminalRequest(terminalRequest);
		if (terminalRequest > seenTerminalRequest && draft !== null && !progress.starting) {
			setSwitching(true);
		}
	}
	const startInTerminal = useMemoizedFn(() => {
		const started = draft === null ? null : store.startInTerminal(presentationId, draft);
		if (started === null) {
			setSwitching(false);
			return;
		}
		conversations.views.set(presentationId, 'terminal');
		void started.then(() => setSwitching(false));
	});
	React.useEffect(() => {
		if (switching) startInTerminal();
	}, [startInTerminal, switching]);

	// The terminal takes the keys as a press on the Panel header's switch gives them.
	const showTerminal = useMemoizedFn(() => {
		conversations.views.set(presentationId, 'terminal');
		view.requestTerminalFocus();
	});
	const messagePorts = useConversationMessagePorts(
		conversations,
		panelId,
		presentationId,
		view,
		workspaceFolder,
		conversations.recentCommands.of(source ?? 'antigravity'),
		useTitledHeading(conversations.views, presentationId, showHeading),
		root,
	);
	const ports = React.useMemo(
		(): AgentConversationViewPorts => ({
			...messagePorts,
			canOpenConversation: () => false,
			followConversation: (_link, read) => {
				read(null);
				return () => undefined;
			},
			openConversation: () => undefined,
			readContent: () => Promise.reject(new Error('A new conversation names no content.')),
			showTerminal,
		}),
		[messagePorts, showTerminal],
	);

	let said: string | null = null;
	/** Whether that only says that the page or the conversation is on its way. */
	let coming = false;
	/** Whether the page did not load, which the person can have tried again. */
	let failed = false;
	if (switching) {
		said = intl.formatMessage(agentConversationComposerMessages.startStarting, {
			agent: agentName,
		});
	} else if (opens) {
		said = intl.formatMessage(workbenchMessages.panelConversationOpening);
		coming = true;
	} else if (chunk.kind === 'failed') {
		said = intl.formatMessage(workbenchMessages.panelConversationLoadFailed);
		failed = true;
	} else if (provider !== null && source === null) {
		said = intl.formatMessage(workbenchMessages.panelConversationUnsupportedAgent, {
			agent: agentName,
		});
	} else if (snapshot === null) {
		said = intl.formatMessage(workbenchMessages.panelConversationOpening);
		coming = true;
	}
	if (said === null && snapshot !== null && module !== null) {
		return (
			<div
				className={styles['root']}
				data-conversation-presentation-id={presentationId}
				data-slot='workbench-panel-agent-start'
				ref={root}
			>
				<StartConversation
					actions={actions}
					focusRequest={keys}
					hoverless={conversations.touch}
					input={input}
					keep={keep}
					module={module}
					ports={ports}
					snapshot={snapshot}
				/>
			</div>
		);
	}
	return (
		<div
			className={styles['root']}
			data-conversation-presentation-id={presentationId}
			data-slot='workbench-panel-agent-start'
			data-status=''
			ref={root}
		>
			<div className={styles['status']} ref={status} tabIndex={-1}>
				<p className={styles['statusText']} data-coming={coming ? '' : undefined} role='status'>
					{said}
				</p>
				{failed ? (
					<Button size='sm' variant='outline' onClick={retry}>
						{intl.formatMessage(workbenchMessages.panelConversationRetry)}
					</Button>
				) : null}
			</div>
		</div>
	);
}
