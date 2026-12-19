import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import {
	memo,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ClipboardEvent,
	type DragEvent,
	type KeyboardEvent,
	type ReactNode,
	type Ref,
} from 'react';

import type {
	AgentConversationSource,
	BackgroundTask,
	ConversationActivity,
	ConversationAutoAllow,
	ConversationCapabilities,
	ConversationControl,
	ConversationSendMode,
	ConversationSuggestion,
	ConversationUsage,
	QueuedMessage,
} from '../../../../../../../agent-conversation-model';
import { sideQuestionIn } from '../../../../../../../agent-conversation-policy';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationControlResult,
	ConversationHindrance,
	ConversationOutgoingMessage,
	ConversationReturnedMessage,
	ConversationStart,
	ConversationStartChoice,
	ConversationWay,
} from '../../../../../../agent-conversation-view-ports';
import { conversationShortcutKeys } from '../../../../../../agent-conversation-shortcuts';
import type { OutboxReturn } from '../../../../../../ConversationOutbox';
import type { ConversationSwitches } from '../../../../types/conversation-switches';
import { controlValueName } from '../../../../utils/control-names';
import type { ComposerHandle, ComposerHost, ComposerWait } from '../../types/dock-parts';
import { BackgroundList } from '../background-list/BackgroundList';
import styles from './Composer.module.css';
import { AddMenu } from './components/add-menu/AddMenu';
import { AttachmentStrip } from './components/attachment-strip/AttachmentStrip';
import { ComposerInput } from './components/composer-input/ComposerInput';
import { ComposerNotes } from './components/composer-notes/ComposerNotes';
import { ControlBar, type ControlBarHandle } from './components/control-bar/ControlBar';
import { EarlierConversations } from './components/earlier-conversations/EarlierConversations';
import type { ControlListActions } from './components/control-bar/types/shown-control';
import { QueueList, type QueueWork } from './components/queue-list/QueueList';
import { SendControls } from './components/send-controls/SendControls';
import { StartChoices } from './components/start-choices/StartChoices';
import { SuggestionMenu } from './components/suggestion-menu/SuggestionMenu';
import { UsageDetails } from './components/usage-details/UsageDetails';
import { useComposerAttachments } from './hooks/useComposerAttachments';
import { useComposerDraft } from './hooks/useComposerDraft';
import { useComposerPicks } from './hooks/useComposerPicks';
import { useComposerSuggestions } from './hooks/useComposerSuggestions';
import { useStopRequest } from './hooks/useStopRequest';
import type {
	ComposerNote,
	ComposerNoteCause,
	ComposerPasted,
	ComposerPicked,
} from './types/composer-parts';
import { agentName } from '../../../../utils/agentName';
import {
	joinBefore,
	lineCount,
	mentionAt,
	mentionMarks,
	mentionShown,
	mentionsSent,
	pathReference,
	putBack,
	suggestionTrigger,
	type ComposerMention,
	type SuggestionTrigger,
} from './utils/composer-text';
import { notesStillTrue } from './utils/notesStillTrue';
import { otherSendWay } from './utils/otherSendWay';
import { sentHistory } from './utils/sentHistory';
import { bareCommand, commandOf, viewCommands, type ViewCommand } from './utils/view-commands';

interface ComposerProps {
	readonly ref?: Ref<ComposerHandle> | undefined;
	readonly actions: Partial<ConversationActions>;
	/** Brings an item of the conversation into sight, as the step that started a background task. */
	readonly revealItem: (itemId: string) => void;
	readonly host: ComposerHost;
	readonly source: AgentConversationSource;
	/** Whether the conversation is a subagent's, which takes its messages from the main Agent. */
	readonly subagent: boolean;
	/** What the Agent is doing now; null for a conversation read from a record. */
	readonly agentState: ConversationActivity['state'] | null;
	/** Whether the Agent says it is stopping. */
	readonly stopping: boolean;
	/** What the Agent waits on that the person deals with before a message can go; null for nothing. */
	readonly waitsOn: ComposerWait | null;
	/** What stands in the way of what the person does now, which a note that names it leaves with. */
	readonly hindrances: ReadonlySet<ConversationHindrance>;
	readonly queue: readonly QueuedMessage[];
	readonly background: readonly BackgroundTask[];
	readonly controls: readonly ConversationControl[];
	readonly usage: ConversationUsage | null;
	readonly capabilities: ConversationCapabilities;
	readonly autoAllow: ConversationAutoAllow | null;
	/** The ways to another conversation, which the Agent's commands for them take too. */
	readonly switches: ConversationSwitches;
	/** What the Agent starts with, for a conversation whose Agent has not started; null for any other. */
	readonly start: ConversationStart | null;
}

/** A message the box recalled with ↑: which, counting back from the last, and its text. */
interface Recall {
	readonly index: number;
	readonly text: string;
}

/** What a command the box put in takes after its name, shown faint while nothing follows it. */
interface CommandHint {
	readonly name: string;
	readonly hint: string;
}

/** Whether the person stopped the Agent with messages queued: just now, and since it went idle. */
type StoppedQueue = 'confirmed' | 'none' | 'shown';

const messages = agentConversationComposerMessages;
/** The files and folders the text names, by what the box shows of each. */
type Mentions = ReadonlyMap<string, ComposerMention>;

const NO_MENTIONS: Mentions = new Map();
const NO_PASTED: readonly ComposerPasted[] = [];
const NO_SWITCHING: ReadonlyMap<string, string> = new Map();
const NO_WORK: ReadonlyMap<string, QueueWork> = new Map();
/**
 * A paste longer than the box shows, which would push what the person wrote out of sight, keeps to a
 * piece of its own: past this many lines, or this many characters.
 */
const PASTE_PIECE_LINES = 10;
const PASTE_PIECE_CHARACTERS = 1_000;

const PLACEHOLDERS: Readonly<Record<ConversationSendMode, MessageDescriptor>> = {
	'after-turn': messages.placeholderAfterTurn,
	'into-turn': messages.placeholderIntoTurn,
	'stop-and-send': messages.placeholderStopAndSend,
};

/** An action that did not happen, as the Agent's answer says. */
type Refused = Extract<ConversationActionResult, { readonly kind: 'failed' }>;

/** Clears the text the Agent's own input box holds that kept a message from going. */
type ClearDraft = NonNullable<Refused['clearDraft']>;

/** An action that did not happen for no reason the Agent gave. */
const UNANSWERED: Refused = { kind: 'failed', reason: null };

/** What did not happen, with the Agent's reason where it gave one. */
function failure(intl: IntlShape, text: string, reason: string | null): string {
	return reason === null ? text : intl.formatMessage(messages.withReason, { reason, text });
}

function without<Key, Value>(
	map: ReadonlyMap<Key, Value>,
	key: Key,
	value: Value,
): ReadonlyMap<Key, Value> {
	if (map.get(key) !== value) return map;
	const next = new Map(map);
	next.delete(key);
	return next;
}

/**
 * The whole message: what was typed, each file or folder it names written whole, then each text
 * pasted as a piece of its own, as it was pasted, then each file picked, by its path.
 */
function composed(
	text: string,
	pasted: readonly ComposerPasted[],
	mentions: Mentions,
	picked: readonly ComposerPicked[],
): string {
	const written = pasted.reduce(
		(message, piece) => joinBefore(message, piece.text),
		mentionsSent(text, mentions).trim(),
	);
	return joinBefore(written, picked.map(({ path }) => pathReference(path)).join(' '));
}

/** Which files the Agent takes with a message, as the "＋" offers them. */
function attachable(capabilities: ConversationCapabilities): 'both' | 'files' | 'images' | null {
	if (capabilities.attachesFiles && capabilities.attachesImages) return 'both';
	if (capabilities.attachesImages) return 'images';
	if (capabilities.attachesFiles) return 'files';
	return null;
}

/** A command the conversation does itself, as the "/" menu lists it. */
function viewSuggestion(
	intl: IntlShape,
	source: AgentConversationSource,
	command: ViewCommand,
): ConversationSuggestion {
	return {
		description: intl.formatMessage(command.description, { agent: agentName(intl, source) }),
		group: command.group,
		hint: null,
		id: `view:${command.name}`,
		insert: `/${command.name}`,
		kind: 'command',
		name: command.name,
	};
}

/**
 * The input box with the Agent's background tasks, queued messages and what did not work above it,
 * and below its text, inside it, the "＋", the Agent's modes and model, how much context and usage is
 * left, and sending. Enter sends as the Agent's own box would, which its placeholder says, and
 * Shift+Enter starts a line; a busy Agent takes the other common way to send with Ctrl+Enter, or
 * ⌘+Enter. A long paste keeps to a piece of its own; a file named after `@` is one piece; the "/" menu
 * lists the Agent's commands by what they are for, and those the conversation has parts of its own
 * for open them here. A message sent shows at once, and comes back into the box if it does not reach
 * the Agent.
 */
export const Composer = memo(function Composer({
	actions,
	agentState,
	autoAllow,
	background,
	capabilities,
	controls,
	hindrances,
	host,
	queue,
	ref,
	revealItem,
	source,
	start,
	stopping,
	subagent,
	switches,
	usage,
	waitsOn,
}: ComposerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const agent = agentName(intl, source);
	const input = useRef<HTMLTextAreaElement>(null);
	const controlBar = useRef<ControlBarHandle>(null);
	const menuId = useId();
	const reasonId = useId();
	const usageId = useId();
	const [text, setText] = useState('');
	const [caret, setCaret] = useState(0);
	const [mentions, setMentions] = useState<Mentions>(NO_MENTIONS);
	const [pasted, setPasted] = useState<readonly ComposerPasted[]>(NO_PASTED);
	const [openPasted, setOpenPasted] = useState<number | null>(null);
	const [commandHint, setCommandHint] = useState<CommandHint | null>(null);
	const [recall, setRecall] = useState<Recall | null>(null);
	const [notes, setNotes] = useState<readonly ComposerNote[]>([]);
	const [queueOpen, setQueueOpen] = useState(false);
	const [usageOpen, setUsageOpen] = useState(false);
	const [stoppedQueue, setStoppedQueue] = useState<StoppedQueue>('none');
	const [switching, setSwitching] = useState<ReadonlyMap<string, string>>(NO_SWITCHING);
	const [autoAllowPending, setAutoAllowPending] = useState<ConversationAutoAllow | null>(null);
	const [queueWork, setQueueWork] = useState<ReadonlyMap<string, QueueWork>>(NO_WORK);
	const [dragging, setDragging] = useState(false);
	const noteSerial = useRef(0);
	const pasteSerial = useRef(0);
	const withdrawn = useSyncExternalStore(host.outbox.subscribe, host.outbox.withdrawn);
	const recent = useSyncExternalStore(
		host.recentCommands.subscribe,
		host.recentCommands.names,
		host.recentCommands.names,
	);

	const busy = agentState === 'working' || agentState === 'waiting';
	const ended = agentState === 'ended';
	const disconnected = agentState === 'disconnected';
	const canType =
		!ended && !disconnected && (actions.send !== undefined || actions.writeDraft !== undefined);
	const modes = busy ? capabilities.busySendModes : [];
	const canCompact = canType && actions.compact !== undefined && waitsOn === null && !busy;
	const hasModel = controls.some(({ category }) => category === 'model');
	// The Agent's commands the conversation has parts of its own for, which it does here.
	const ownCommands = useMemo(
		() =>
			viewCommands(source, (work) => {
				switch (work) {
					case 'compact':
						return actions.compact !== undefined;
					case 'earlier':
						return switches.earlier !== null;
					case 'fresh':
						return switches.fresh !== null;
					case 'model':
						return hasModel;
					case 'usage':
						return usage !== null;
				}
			}),
		[actions.compact, hasModel, source, switches.earlier, switches.fresh, usage],
	);
	const ownSuggestions = useMemo(
		() =>
			capabilities.commands
				? ownCommands.map((command) => viewSuggestion(intl, source, command))
				: [],
		[capabilities.commands, intl, ownCommands, source],
	);
	// The Agent's own list of its earlier conversations never opens from here: only the conversation's
	// own list shows them, and the command that would open the Agent's never goes to it.
	const withheld = useMemo(
		() => new Set(viewCommands(source, (work) => work === 'earlier').map(({ name }) => name)),
		[source],
	);
	const command = commandOf(text);
	const bare = bareCommand(text);
	// A question asked on the side goes at once, while the Agent works too, and starts no turn.
	const aside = capabilities.sideQuestions && sideQuestionIn(text) !== null;
	const own = bare === null ? undefined : ownCommands.find(({ name }) => name === bare);
	const keptBack = own === undefined && command !== null && withheld.has(command.slice(1));
	// The Agent takes its other commands only where the person types them to it directly.
	const unsendable =
		keptBack || (own === undefined && command !== null && !capabilities.sendsCommands);
	// One of them that cannot go without what follows it stays in the box until that follows.
	const needed =
		own === undefined && bare !== null ? (actions.neededArgument?.(bare) ?? null) : null;
	// A command that goes to the Agent waits for the turn under way to end, as its result in the
	// middle of a turn is hard to tell.
	const sentCommand = !unsendable && own === undefined && command !== null && !aside;
	let way: ConversationWay | null = null;
	if (own?.work === 'fresh') way = switches.fresh;
	else if (own?.work === 'earlier') way = switches.earlier;
	let goes = !unsendable && (!busy || modes.length > 0 || aside);
	if (sentCommand && busy) goes = modes.includes('after-turn');
	if (own?.work === 'compact') goes = canCompact;
	else if (way !== null) goes = way.held === null;
	else if (own !== undefined) goes = true;
	if (needed !== null) goes = false;
	// Whether anything can go now, whatever the box holds.
	const sendable = canType && actions.send !== undefined && waitsOn === null && !switches.underWay;
	const canSend = sendable && goes;
	// A step that the view cannot show is dealt with where it shows, stopping included, and so is a
	// pick from the Agent's own list of its earlier conversations.
	const canStop =
		busy && actions.stop !== undefined && (waitsOn === null || waitsOn === 'question');

	const note = useMemoizedFn(
		(
			said: string,
			tone: ComposerNote['tone'] = 'error',
			action: ComposerNote['action'] = null,
			cause: ComposerNoteCause | null = null,
		) => {
			noteSerial.current += 1;
			const id = noteSerial.current;
			const added: ComposerNote = { action, cause, id, seen: false, text: said, tone };
			setNotes((current) => [...current, added]);
		},
	);
	const noteFailure = useMemoizedFn(
		(said: string, why: string | null, cause?: ConversationHindrance) =>
			note(failure(intl, said, why), 'error', null, cause ?? null),
	);
	/** The way to see the Agent's screen on a note, where it shows why; null where it does not. */
	const screenWay = (showScreen: (() => void) | undefined): ComposerNote['action'] =>
		showScreen === undefined
			? null
			: {
					label: intl.formatMessage(messages.seeScreen, { agent }),
					run: showScreen,
				};
	/**
	 * The way to clear the text the Agent's own input box holds, which kept a message sent `mode` from
	 * going, and then send the box again; the note that offers it goes once it is taken.
	 */
	const clearWay = (
		clear: ClearDraft,
		mode: ConversationSendMode | null,
	): ComposerNote['action'] => {
		const action: NonNullable<ComposerNote['action']> = {
			label: intl.formatMessage(messages.clearAndSend),
			run: () => {
				setNotes((current) => current.filter((one) => one.action !== action));
				clearThenSend(clear, mode);
			},
		};
		return action;
	};
	const dismissNote = useMemoizedFn((id: number) =>
		setNotes((current) => current.filter((one) => one.id !== id)),
	);

	/** Where the caret stands in the box now, where the person left it. */
	const caretNow = (): number => input.current?.selectionStart ?? caret;
	/**
	 * Puts what comes back into the box before what the person typed there, with the caret where they
	 * left it, and keeps it as the draft.
	 */
	const restoreText = useMemoizedFn((back: string) => {
		const next = putBack(back, text, caretNow());
		place(next.text, next.caret);
	});
	const draft = useComposerDraft(actions, restoreText, (back) => tookBack(back));
	// Files the Agent reads by their paths come from the system's dialog where it runs on this
	// computer.
	const pickFiles = capabilities.readsPaths ? host.ports.pickFiles : undefined;
	const picks = useComposerPicks(
		pickFiles,
		(next) => draft.change(composed(text, pasted, mentions, next)),
		() => focus(),
	);
	const change = useMemoizedFn((next: string, at: number, named: Mentions = mentions) => {
		setText(next);
		setCaret(at);
		draft.change(composed(next, pasted, named, picks.items));
	});
	/** Changes the text and puts the caret at `at` at once, as for what the person chose. */
	const place = useMemoizedFn((next: string, at: number, named: Mentions = mentions) => {
		change(next, at, named);
		const element = input.current;
		if (element === null) return;
		element.value = next;
		element.setSelectionRange(at, at);
	});
	const changePasted = useMemoizedFn((next: readonly ComposerPasted[]) => {
		setPasted(next);
		if (openPasted !== null && !next.some(({ key }) => key === openPasted)) setOpenPasted(null);
		draft.change(composed(text, next, mentions, picks.items));
	});

	const attachments = useComposerAttachments(actions.attach, capabilities, note, agent);
	const filled =
		text.trim() !== '' ||
		attachments.items.length > 0 ||
		pasted.length > 0 ||
		picks.items.length > 0;

	const trigger = useMemo(
		() => (canType ? suggestionTrigger(text, caret, capabilities) : null),
		[canType, capabilities, caret, text],
	);

	/** Takes a command that runs out of the box, and out of the draft with it. */
	const takeCommand = useMemoizedFn(() => {
		change('', 0);
		setRecall(null);
		setNotes([]);
	});
	/** Puts a command that did not run back in the box, unless the person has typed on. */
	const restoreCommand = useMemoizedFn((typed: string) => {
		if (text === '') change(typed, typed.length);
	});
	const compact = useMemoizedFn((typed: string | null) => {
		const ask = actions.compact;
		if (ask === undefined || !canCompact) return;
		if (typed !== null) takeCommand();
		setNotes([]);
		setUsageOpen(false);
		host.followEnd();
		const failed = ({ cause, reason, showScreen }: Refused): void => {
			if (typed !== null) restoreCommand(typed);
			note(
				failure(intl, intl.formatMessage(messages.compactFailed), reason),
				'error',
				screenWay(showScreen),
				cause ?? null,
			);
		};
		ask()
			.then((result) => {
				if (result.kind === 'failed') failed(result);
			})
			.catch(() => failed(UNANSWERED));
	});
	/**
	 * Does what one of the Agent's commands the conversation has a part of its own for does, as the
	 * person typed it, which comes back into the box where it does not run; null where they chose it
	 * from the menu.
	 */
	const runOwn = useMemoizedFn((chosen: ViewCommand, typed: string | null) => {
		host.recentCommands.used(chosen.name);
		switch (chosen.work) {
			case 'compact':
				if (busy) note(intl.formatMessage(messages.compactWhenIdle), 'info', null, 'turn');
				else compact(typed);
				return;
			case 'fresh':
			case 'earlier': {
				const taken = chosen.work === 'fresh' ? switches.fresh : switches.earlier;
				if (taken === null) return;
				if (taken.held !== null) {
					note(taken.held, 'info', null, chosen.work === 'fresh' ? 'fresh-held' : 'earlier-held');
					return;
				}
				takeCommand();
				taken.take(() => {
					if (typed !== null) restoreCommand(typed);
				});
				return;
			}
			case 'model':
				takeCommand();
				controlBar.current?.openModel();
				return;
			case 'usage':
				takeCommand();
				setUsageOpen(true);
		}
	});

	/** Sends `message`, which empties the box, and puts it back in the box where it does not go. */
	const dispatch = useMemoizedFn((message: ConversationOutgoingMessage): void => {
		const deliver = actions.send;
		if (deliver === undefined) return;
		host.outbox.sent(message);
		draft.drop();
		setText('');
		setCaret(0);
		setMentions(NO_MENTIONS);
		setPasted(NO_PASTED);
		setOpenPasted(null);
		setCommandHint(null);
		setRecall(null);
		setNotes([]);
		setStoppedQueue('none');
		attachments.clear();
		picks.clear();
		if (message.mode === 'after-turn') setQueueOpen(true);
		else host.followEnd();
		// The box that shows when the answer comes takes the message back, though the person may have
		// switched away and back since; once the box has gone, the draft it shows again takes it.
		// Where the Agent's screen shows why it did not go, the way to see it; else one of the Agent's
		// commands that did not run from here can still be typed to it directly.
		const typeInPlace = commandOf(message.text) === null ? undefined : actions.typeInPlace;
		const failed = ({ cause, clearDraft, reason, showScreen }: Refused): void => {
			if (!host.outbox.putBack(message.localId, message.text)) draft.keep(message.text);
			let onward =
				clearDraft === undefined ? screenWay(showScreen) : clearWay(clearDraft, message.mode);
			if (onward === null && typeInPlace !== undefined) {
				onward = {
					label: intl.formatMessage(messages.typeDirectly, { agent }),
					run: typeInPlace,
				};
			}
			note(
				failure(intl, intl.formatMessage(messages.notSent), reason),
				'error',
				onward,
				cause ?? null,
			);
		};
		deliver(message)
			.then((result) => {
				if (result.kind === 'failed') failed(result);
				else if (result.kind === 'queued') {
					setQueueOpen(true);
					note(failure(intl, intl.formatMessage(messages.queuedInstead), result.reason), 'info');
				}
			})
			.catch(() => failed(UNANSWERED));
	});
	const send = useMemoizedFn((chosen: ConversationSendMode | null): void => {
		const deliver = actions.send;
		if (deliver === undefined || !canSend || !filled) return;
		if (own !== undefined && bare !== null) {
			runOwn(own, `/${bare}`);
			return;
		}
		const taken = attachments.taken();
		if (taken.kind === 'failed') {
			note(intl.formatMessage(messages.attachmentBlocks), 'error', null, 'file');
			return;
		}
		if (taken.kind === 'reading') {
			attachments.whenRead(() => send(chosen));
			return;
		}
		let mode: ConversationSendMode | null = null;
		if (busy && !aside) {
			mode = chosen !== null && modes.includes(chosen) ? chosen : (modes[0] ?? null);
		}
		if (busy && sentCommand) mode = 'after-turn';
		if (command !== null) host.recentCommands.used(command.slice(1));
		dispatch({
			attachments: taken.attachments,
			localId: globalThis.crypto.randomUUID(),
			mode,
			text: composed(text, pasted, mentions, picks.items),
		});
	});
	/**
	 * Clears the text the Agent's own input box holds, then sends the box as `mode` would; where that
	 * did not clear, or may not have, the message stays in the box and a note says so.
	 */
	const clearThenSend = useMemoizedFn((clear: ClearDraft, mode: ConversationSendMode | null) => {
		const settle = (result: Awaited<ReturnType<ClearDraft>>): void => {
			switch (result.kind) {
				case 'done':
					send(mode);
					return;
				case 'unconfirmed':
					note(intl.formatMessage(messages.clearUnsure), 'info');
					return;
				case 'failed': {
					const onward =
						result.clearDraft === undefined
							? screenWay(result.showScreen)
							: clearWay(result.clearDraft, mode);
					note(
						failure(intl, intl.formatMessage(messages.notCleared), result.reason),
						'error',
						onward,
						result.cause ?? null,
					);
				}
			}
		};
		clear()
			.then(settle)
			.catch(() => settle({ kind: 'failed', reason: null }));
	});
	/** Sends the other common way than Enter while the Agent is busy, and as Enter does while it is not. */
	const sendOtherWay = useMemoizedFn((): boolean => {
		if (!canSend || !filled) return false;
		if (!busy || aside) {
			send(null);
			return true;
		}
		const other = otherSendWay(modes);
		if (other === null) return false;
		send(other);
		return true;
	});

	const take = useMemoizedFn((at: SuggestionTrigger, suggestion: ConversationSuggestion) => {
		const end = at.start + 1 + at.query.length;
		const kept = text.slice(0, at.start) + text.slice(end);
		const chosenOwn =
			suggestion.kind === 'command' && suggestion.id.startsWith('view:')
				? ownCommands.find(({ name }) => name === suggestion.name)
				: undefined;
		if (chosenOwn !== undefined) {
			place(kept, at.start);
			runOwn(chosenOwn, null);
			return;
		}
		// A command of the Agent's that takes nothing after its name goes as it is chosen, at the end
		// of the turn under way where the Agent is busy, unless the box holds more.
		const alone =
			kept.trim() === '' &&
			pasted.length === 0 &&
			attachments.items.length === 0 &&
			picks.items.length === 0;
		const goesNow = !busy || modes.includes('after-turn');
		if (
			suggestion.kind === 'command' &&
			suggestion.hint === null &&
			!withheld.has(suggestion.name) &&
			capabilities.sendsCommands &&
			alone &&
			sendable &&
			goesNow
		) {
			host.recentCommands.used(suggestion.name);
			setRecall(null);
			dispatch({
				attachments: [],
				localId: globalThis.crypto.randomUUID(),
				mode: busy ? 'after-turn' : null,
				text: suggestion.insert,
			});
			return;
		}
		if (suggestion.kind !== 'command') {
			// The box shows a file or folder by its name, and the message sends it whole.
			const { insert: sent, kind } = suggestion;
			const path = sent.startsWith('@') ? sent.slice(1) : sent;
			const shown = mentionShown(path, sent, mentions);
			const named = new Map(mentions).set(shown, { kind, path, sent });
			const insert = `${shown} `;
			setMentions(named);
			place(text.slice(0, at.start) + insert + text.slice(end), at.start + insert.length, named);
			return;
		}
		const insert = `${suggestion.insert} `;
		place(text.slice(0, at.start) + insert + text.slice(end), at.start + insert.length);
		setCommandHint(
			suggestion.hint === null ? null : { hint: suggestion.hint, name: suggestion.name },
		);
	});
	const suggestions = useComposerSuggestions(
		actions.suggest,
		trigger,
		take,
		ownSuggestions,
		recent,
	);
	const elementIds = useMemo(
		() =>
			new Map(
				suggestions.suggestions.map((suggestion, index) => [
					suggestion.id,
					`${menuId}-${String(index)}`,
				]),
			),
		[menuId, suggestions.suggestions],
	);
	const elementId = useMemoizedFn((id: string) => elementIds.get(id) ?? menuId);
	const marks = useMemo(() => mentionMarks(text, mentions), [mentions, text]);
	const hint = commandHint !== null && text === `/${commandHint.name} ` ? commandHint.hint : null;

	const restore = useMemoizedFn((message: OutboxReturn) => {
		restoreText(message.text);
		attachments.restore(message.attachments);
	});
	useEffect(() => host.outbox.connect({ restore }), [host.outbox, restore]);
	// What came back before the box showed says so as one sent from it would: why, in the box, or that
	// it may have gone all the same, with the way to put it back, once, for the person to go on with
	// in the box.
	const tookBack = useMemoizedFn((back: ConversationReturnedMessage) => {
		if (!back.unsure) {
			note(
				failure(intl, intl.formatMessage(messages.notSent), back.reason),
				'error',
				screenWay(back.showScreen),
				back.cause ?? null,
			);
			return;
		}
		const action: NonNullable<ComposerNote['action']> = {
			label: intl.formatMessage(messages.putBack),
			run: () => {
				setNotes((current) => current.filter((one) => one.action !== action));
				restoreText(back.text);
				focus();
			},
		};
		note(intl.formatMessage(messages.unsure), 'info', action);
	});

	const stopRequest = useStopRequest(actions.stop, host.now, (result) => {
		if (result.kind === 'done') setStoppedQueue('confirmed');
		else {
			const said = failure(intl, intl.formatMessage(messages.stopFailed, { agent }), result.reason);
			note(said, 'error', screenWay(result.showScreen), result.cause ?? null);
		}
	});
	// The queued messages a stop kept from going say so once the Agent is idle, until its next turn.
	if (stoppedQueue === 'confirmed' && !busy) setStoppedQueue('shown');
	else if (stoppedQueue === 'shown' && busy) setStoppedQueue('none');
	/** Whether what a note says stands in the way still does. */
	const stands = ({ cause, text: said }: ComposerNote): boolean => {
		switch (cause) {
			case null:
				return true;
			case 'file':
				return attachments.items.some(({ state }) => state === 'failed');
			case 'earlier-held':
				return switches.earlier?.held === said;
			case 'fresh-held':
				return switches.fresh?.held === said;
			default:
				return hindrances.has(cause);
		}
	};
	// A note about what stands in the way leaves once that is over, as a page closed or the text in
	// the Agent's own input box cleared.
	const standing = notesStillTrue(notes, stands);
	if (standing !== notes) setNotes(standing);
	const requestStop = useMemoizedFn((): boolean => {
		if (!canStop) return false;
		return stopRequest.since !== null || stopRequest.request();
	});
	const stopAgain = useMemoizedFn(() => {
		stopRequest.request();
	});

	/** Recalls the message sent before the one recalled, or the last; false where ↑ only moves the caret. */
	const recallOlder = (at: number): boolean => {
		const continuing = recall !== null && text !== '' && text === recall.text;
		if (text !== '' && (!continuing || text.slice(0, at).includes('\n'))) return false;
		if (!continuing && (pasted.length > 0 || picks.items.length > 0)) return false;
		const index = continuing ? recall.index + 1 : 0;
		const older = sentHistory(host.conversation())[index];
		if (older === undefined) return false;
		setRecall({ index, text: older });
		place(older, older.length);
		return true;
	};
	/** Recalls the message sent after the one recalled, or empties the box past the last. */
	const recallNewer = (at: number): boolean => {
		if (recall === null || text !== recall.text || text.slice(at).includes('\n')) return false;
		const newer = recall.index === 0 ? '' : sentHistory(host.conversation())[recall.index - 1];
		if (newer === undefined) return false;
		setRecall(newer === '' ? null : { index: recall.index - 1, text: newer });
		place(newer, newer.length);
		return true;
	};

	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLTextAreaElement>) => {
		// A key that finishes composing text in an input method belongs to the input method.
		if (event.nativeEvent.isComposing || event.keyCode === 229) return;
		const element = event.currentTarget;
		const at = element.selectionStart;
		const collapsed = at === element.selectionEnd;
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (suggestions.trigger !== null) {
			const listed = suggestions.suggestions.length > 0;
			if (plain && listed && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
				event.preventDefault();
				suggestions.move(event.key === 'ArrowDown' ? 1 : -1);
				return;
			}
			if (plain && (listed || suggestions.more) && (event.key === 'Enter' || event.key === 'Tab')) {
				event.preventDefault();
				suggestions.accept();
				return;
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				suggestions.dismiss();
				return;
			}
		}
		if (plain && collapsed && (event.key === 'Backspace' || event.key === 'Delete')) {
			const direction = event.key === 'Backspace' ? 'backward' : 'forward';
			const mention = mentionAt(text, at, mentions.keys(), direction);
			if (mention !== null) {
				event.preventDefault();
				place(text.slice(0, mention.start) + text.slice(mention.end), mention.start);
				return;
			}
		}
		if (plain && collapsed && event.key === 'ArrowUp' && recallOlder(at)) {
			event.preventDefault();
			return;
		}
		if (plain && collapsed && event.key === 'ArrowDown' && recallNewer(at)) {
			event.preventDefault();
			return;
		}
		if (plain && event.key === 'Enter') {
			event.preventDefault();
			send(null);
		}
	});

	const paste = useMemoizedFn((event: ClipboardEvent<HTMLTextAreaElement>) => {
		const files = [...event.clipboardData.files];
		const typed = event.clipboardData.getData('text/plain');
		if (files.length > 0) {
			if (typed === '') event.preventDefault();
			attachments.add(files);
			return;
		}
		if (lineCount(typed) <= PASTE_PIECE_LINES && typed.length <= PASTE_PIECE_CHARACTERS) return;
		event.preventDefault();
		pasteSerial.current += 1;
		changePasted([...pasted, { key: pasteSerial.current, text: typed }]);
	});
	const dragOver = useMemoizedFn((event: DragEvent<HTMLDivElement>) => {
		if (!canType || !event.dataTransfer.types.includes('Files')) return;
		event.preventDefault();
		if (!dragging) setDragging(true);
	});
	const dragLeave = useMemoizedFn((event: DragEvent<HTMLDivElement>) => {
		const into = event.relatedTarget;
		if (into instanceof Node && event.currentTarget.contains(into)) return;
		setDragging(false);
	});
	const drop = useMemoizedFn((event: DragEvent<HTMLDivElement>) => {
		setDragging(false);
		const files = [...event.dataTransfer.files];
		if (!canType || files.length === 0) return;
		event.preventDefault();
		attachments.add(files);
	});
	/** Starts naming a file where the caret is, as typing `@` there does. */
	const startMention = useMemoizedFn(() => {
		const element = input.current;
		const at = element?.selectionStart ?? text.length;
		const before = text.slice(0, at);
		const insert = before === '' || /\s$/u.test(before) ? '@' : ' @';
		place(before + insert + text.slice(at), at + insert.length);
		element?.focus();
	});

	const chooseStart = useMemoizedFn((choice: ConversationStartChoice) => {
		const { chooseStart: choosing } = actions;
		if (choosing === undefined) return;
		void choosing(choice).then((result) => {
			if (result.kind === 'done') return;
			const said = failure(intl, intl.formatMessage(messages.startNotChanged), result.reason);
			note(said, 'error', null, result.cause ?? null);
		});
	});
	const choose = useMemoizedFn((control: ConversationControl, optionId: string) => {
		const { setControl } = actions;
		if (setControl === undefined) return;
		setSwitching((current) => new Map(current).set(control.id, optionId));
		const list = typeof control.list === 'string' ? null : control.list;
		const efforts = { category: 'effort', groupLabel: null } as const;
		const nameOf = (chosen: string): string => {
			const value = [...(control.options ?? []), ...(list?.options ?? [])].find(
				({ id }) => id === chosen,
			);
			if (value !== undefined) {
				return controlValueName(intl, source, control, value.original).name;
			}
			const effort = list?.efforts?.options.find(({ id }) => id === chosen);
			return effort === undefined
				? chosen
				: controlValueName(intl, source, efforts, effort.original).name;
		};
		const settle = (result: ConversationControlResult): void => {
			setSwitching((current) => without(current, control.id, optionId));
			if (result.kind === 'done') return;
			const value = nameOf(optionId);
			let said = intl.formatMessage(messages.controlFailed, { value });
			let reason: string | null;
			if (result.kind === 'not-offered') {
				reason = intl.formatMessage(messages.modeNotOffered, { agent });
			} else {
				reason = result.reason;
			}
			if (result.kind === 'stopped') {
				said = intl.formatMessage(
					result.freer ? messages.controlStoppedFreer : messages.controlStopped,
					{ stopped: nameOf(result.optionId), value },
				);
			}
			note(
				failure(intl, said, reason),
				'error',
				null,
				result.kind === 'failed' ? result.cause : null,
			);
		};
		setControl(control.id, optionId)
			.then(settle)
			.catch(() => settle({ kind: 'failed', reason: null }));
	});
	const closeList = useMemoizedFn((control: ConversationControl) => {
		const { closeControl } = actions;
		if (closeControl === undefined) return;
		const failed = ({ cause, reason }: Refused): void =>
			note(
				failure(intl, intl.formatMessage(messages.modelListCloseFailed), reason),
				'error',
				null,
				cause ?? null,
			);
		closeControl(control.id)
			.then((result) => {
				if (result.kind === 'failed') failed(result);
			})
			.catch(() => failed(UNANSWERED));
	});
	const controlList = useMemo((): ControlListActions | null => {
		const { closeControl, openControl } = actions;
		if (closeControl === undefined || openControl === undefined) return null;
		return { close: closeList, open: (control) => openControl(control.id) };
	}, [actions, closeList]);
	// The Agent's list takes the keys of whatever opened it, so one opened elsewhere is worth a word.
	const strayList = controls.find(
		({ list }) => list !== null && list !== 'closed' && list.openedElsewhere,
	);
	const chooseAutoAllow = useMemoizedFn((choice: ConversationAutoAllow) => {
		const { setAutoAllow } = actions;
		if (setAutoAllow === undefined) return;
		setAutoAllowPending(choice);
		const settle = (result: ConversationActionResult): void => {
			setAutoAllowPending((current) => (current === choice ? null : current));
			if (result.kind === 'done') return;
			const said = failure(intl, intl.formatMessage(messages.autoAllowFailed), result.reason);
			note(said, 'error', null, result.cause ?? null);
		};
		setAutoAllow(choice)
			.then(settle)
			.catch(() => settle(UNANSWERED));
	});
	const toggleUsage = useMemoizedFn(() => setUsageOpen((open) => !open));
	const toggleQueue = useMemoizedFn(() => setQueueOpen((open) => !open));
	const togglePasted = useMemoizedFn((key: number) =>
		setOpenPasted((open) => (open === key ? null : key)),
	);
	const removePasted = useMemoizedFn((key: number) => {
		changePasted(pasted.filter((piece) => piece.key !== key));
		input.current?.focus();
	});

	/** Does what the person asked of a queued message, which waits until the Agent answers. */
	const actOnQueued = useMemoizedFn(
		(
			message: QueuedMessage,
			work: QueueWork,
			act: (messageId: string) => Promise<ConversationActionResult>,
			failed: MessageDescriptor,
			done: () => void,
		) => {
			setQueueWork((current) => new Map(current).set(message.id, work));
			const settle = (result: ConversationActionResult): void => {
				setQueueWork((current) => without(current, message.id, work));
				if (result.kind === 'done') done();
				else
					note(
						failure(intl, intl.formatMessage(failed), result.reason),
						'error',
						null,
						result.cause ?? null,
					);
			};
			act(message.id)
				.then(settle)
				.catch(() => settle({ kind: 'failed', reason: null }));
		},
	);
	const editQueued = useMemoizedFn((message: QueuedMessage) => {
		const { editQueued: edit } = actions;
		if (edit === undefined) return;
		actOnQueued(message, 'taking', edit, messages.queueEditFailed, () => {
			restore(message);
			input.current?.focus();
		});
	});
	const removeQueued = useMemoizedFn((message: QueuedMessage) => {
		const { removeQueued: remove } = actions;
		if (remove !== undefined) {
			actOnQueued(message, 'removing', remove, messages.queueRemoveFailed, () => undefined);
		}
	});
	const sendQueuedNow = useMemoizedFn((message: QueuedMessage) => {
		const { sendQueuedNow: sendNow } = actions;
		if (sendNow !== undefined) {
			actOnQueued(message, 'sending', sendNow, messages.queueSendNowFailed, host.followEnd);
		}
	});
	const putBackQueued = useMemoizedFn((message: QueuedMessage) => {
		if (message.sending !== null) host.outbox.putBack(message.sending.localId, message.text);
	});
	const queueActions = useMemo(
		() => ({
			edit: actions.editQueued === undefined ? null : editQueued,
			putBack: putBackQueued,
			remove: actions.removeQueued === undefined ? null : removeQueued,
			sendNow: actions.sendQueuedNow === undefined ? null : sendQueuedNow,
		}),
		[actions, editQueued, putBackQueued, removeQueued, sendQueuedNow],
	);
	const shownQueue = useMemo(
		() => queue.filter(({ sending }) => sending === null || !withdrawn.has(sending.localId)),
		[queue, withdrawn],
	);

	const stopTaskFailed = useMemoizedFn(({ title }: BackgroundTask, why: string | null) => {
		note(failure(intl, intl.formatMessage(messages.backgroundStopFailed, { title }), why));
	});

	const focus = useMemoizedFn((): boolean => {
		if (!canType) return false;
		input.current?.focus();
		return true;
	});
	const appendToDraft = useMemoizedFn((appended: string) => {
		const next = joinBefore(text, appended);
		change(next, next.length);
	});
	useImperativeHandle(
		ref,
		() => ({ appendToDraft, focus, noteFailure, sendOtherWay, stop: requestStop }),
		[appendToDraft, focus, noteFailure, requestStop, sendOtherWay],
	);

	let reason: string | null = null;
	// Where the Agent takes the message only where the person types to it directly, the way there.
	let typeDirectly = false;
	// Where the Agent's own list of its earlier conversations is open, the view's own list in its place.
	let pickWay: ConversationWay | null = null;
	// What stands in the way that the reason says, which a note that says the same leaves to it.
	let says: ComposerNoteCause | null = null;
	if (ended) {
		reason = intl.formatMessage(messages.disabledEnded, { agent });
		says = 'agent-gone';
	} else if (disconnected) reason = intl.formatMessage(messages.disabledDisconnected, { agent });
	else if (actions.send === undefined && subagent) {
		reason = intl.formatMessage(messages.disabledSubagent);
	} else if (actions.send === undefined) reason = intl.formatMessage(messages.disabledReplay);
	else if (waitsOn === 'question') reason = intl.formatMessage(messages.answerFirst);
	else if (waitsOn === 'step-above') reason = intl.formatMessage(messages.dealWithAbove);
	else if (waitsOn === 'unshown') reason = intl.formatMessage(messages.waitingUnshown, { agent });
	else if (switches.underWay) {
		reason = intl.formatMessage(agentConversationNavigationMessages.switching);
	} else if (waitsOn === 'agent-list') {
		reason = intl.formatMessage(messages.agentListOpen, { agent });
		says = 'agent-list';
		if (switches.picker === null) pickWay = switches.earlier;
	} else if (waitsOn === 'agent-page') {
		reason = intl.formatMessage(messages.agentPageOpen, { agent });
		says = 'agent-page';
	} else if (own?.work === 'compact') {
		if (busy) {
			reason = intl.formatMessage(messages.compactWhenIdle);
			says = 'turn';
		}
	} else if (way !== null) {
		reason = way.held;
		if (reason !== null) says = own?.work === 'fresh' ? 'fresh-held' : 'earlier-held';
	} else if (unsendable) {
		reason = intl.formatMessage(messages.commandNotHere, { command });
		typeDirectly = !keptBack && actions.typeInPlace !== undefined;
	} else if (needed !== null) {
		// What follows a command the person chose from the menu shows faint after it in the box.
		if (hint === null)
			reason = intl.formatMessage(messages.commandNeeds, { argument: needed, command });
	} else if (busy && filled && !aside && (modes.length === 0 || (sentCommand && !goes))) {
		reason = intl.formatMessage(messages.waitForTurn);
		says = 'turn';
	}
	// A note shows only where the box does not say the same.
	const shownNotes = says === null ? standing : standing.filter(({ cause }) => cause !== says);
	// The placeholder says what Enter does; where nothing can go, the reason above says why.
	let placeholder = '';
	const defaultMode = modes[0];
	if (!canType || actions.send === undefined || waitsOn !== null) placeholder = '';
	else if (!busy) placeholder = intl.formatMessage(messages.placeholderIdle, { agent });
	else if (defaultMode === undefined) placeholder = intl.formatMessage(messages.waitForTurn);
	else placeholder = intl.formatMessage(PLACEHOLDERS[defaultMode]);
	const highlight = suggestions.highlight;
	return (
		<div className={styles['root']}>
			<div className={styles['column']}>
				<BackgroundList
					host={host}
					revealItem={revealItem}
					stopTask={actions.stopBackground ?? null}
					tasks={background}
					onStopFailed={stopTaskFailed}
				/>
				{shownQueue.length === 0 ? null : (
					<QueueList
						actions={queueActions}
						clock={host.clock}
						editBlocked={text !== ''}
						messages={shownQueue}
						open={queueOpen}
						work={queueWork}
						onToggle={toggleQueue}
					/>
				)}
				<ComposerNotes
					agent={agent}
					clock={host.clock}
					notes={shownNotes}
					openList={
						strayList === undefined
							? null
							: {
									close: controlList === null ? null : () => closeList(strayList),
									text: intl.formatMessage(messages.modelListOpenElsewhere, { agent }),
								}
					}
					stoppedQueue={stoppedQueue === 'shown' ? shownQueue.length : 0}
					stoppingSince={busy ? stopRequest.since : null}
					waitingFiles={attachments.waiting}
					onDismiss={dismissNote}
					onStopAgain={stopAgain}
				/>
				<div
					className={styles['box']}
					data-disabled={canType ? undefined : ''}
					data-dragging={dragging ? '' : undefined}
					onDragLeave={dragLeave}
					onDragOver={dragOver}
					onDrop={drop}
				>
					{switches.picker === null ? null : (
						<EarlierConversations
							now={host.now}
							picker={switches.picker}
							onClosed={() => input.current?.focus()}
						/>
					)}
					{suggestions.trigger === null ? null : (
						<SuggestionMenu
							highlight={highlight?.id ?? null}
							id={menuId}
							more={suggestions.more}
							optionId={elementId}
							query={suggestions.trigger.query}
							recent={recent}
							source={source}
							suggestions={suggestions.suggestions}
							trigger={suggestions.trigger.trigger}
							onPoint={suggestions.point}
							onTake={(suggestion) => {
								if (suggestions.trigger !== null) take(suggestions.trigger, suggestion);
							}}
						/>
					)}
					{reason === null ? null : (
						<p className={styles['reason']}>
							<span id={reasonId}>{reason}</span>
							{typeDirectly && actions.typeInPlace !== undefined ? (
								<Button size='xs' variant='ghost' onClick={actions.typeInPlace}>
									{intl.formatMessage(messages.typeDirectly, { agent })}
								</Button>
							) : null}
							{pickWay === null ? null : (
								<Button size='xs' variant='ghost' onClick={() => pickWay.take()}>
									{intl.formatMessage(messages.pickHere)}
								</Button>
							)}
						</p>
					)}
					{attachments.items.length === 0 &&
					pasted.length === 0 &&
					picks.items.length === 0 ? null : (
						<AttachmentStrip
							items={attachments.items}
							openPasted={openPasted}
							pasted={pasted}
							picked={picks.items}
							onRemove={attachments.remove}
							onRemovePasted={removePasted}
							onRemovePicked={picks.remove}
							onRetry={attachments.retry}
							onTogglePasted={togglePasted}
						/>
					)}
					<ComposerInput
						describedBy={reason === null ? undefined : reasonId}
						disabled={!canType}
						hint={hint}
						inputRef={input}
						label={intl.formatMessage(messages.inputLabel, { agent })}
						mentions={marks}
						menu={
							suggestions.trigger === null
								? null
								: { active: highlight === null ? null : elementId(highlight.id), id: menuId }
						}
						placeholder={placeholder}
						value={text}
						onCaret={setCaret}
						onChange={change}
						onKeyDown={keyDown}
						onPaste={paste}
					/>
					<div className={styles['footer']}>
						<AddMenu
							disabled={!canType}
							files={
								pickFiles !== undefined || actions.attach === undefined
									? null
									: attachable(capabilities)
							}
							focusAfter={input}
							onFiles={attachments.add}
							onMention={
								pickFiles === undefined && capabilities.mentions && actions.suggest !== undefined
									? startMention
									: null
							}
							onPick={pickFiles === undefined ? null : picks.pick}
						/>
						{start === null ? null : (
							<StartChoices
								start={start}
								onChoose={actions.chooseStart === undefined ? null : chooseStart}
							/>
						)}
						<ControlBar
							ref={controlBar}
							autoAllow={autoAllow}
							autoAllowPending={autoAllowPending}
							controls={controls}
							list={controlList}
							now={host.now}
							source={source}
							switching={switching}
							usage={usage}
							usageId={usageId}
							usageOpen={usageOpen}
							onChoose={actions.setControl === undefined ? null : choose}
							onChooseAutoAllow={actions.setAutoAllow === undefined ? null : chooseAutoAllow}
							onInPlace={actions.openControlInPlace ?? null}
							onToggleUsage={toggleUsage}
						/>
						<SendControls
							busy={busy}
							canSend={canSend}
							canStop={canStop}
							filled={filled}
							modes={aside ? [] : modes}
							otherWayKeys={conversationShortcutKeys('send-other-way', host.ports.shortcutPlatform)}
							stopKeys={conversationShortcutKeys('stop', host.ports.shortcutPlatform)}
							stopping={stopping || stopRequest.since !== null}
							onSend={send}
							onStop={requestStop}
						/>
					</div>
				</div>
				{usageOpen && usage !== null ? (
					<UsageDetails
						agent={agent}
						canCompact={canCompact}
						id={usageId}
						now={host.now}
						usage={usage}
						onCompact={actions.compact === undefined ? null : () => compact(null)}
					/>
				) : null}
			</div>
		</div>
	);
});
