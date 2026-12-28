import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import {
	memo,
	useEffect,
	useId,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ClipboardEvent,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type Ref,
} from 'react';

import {
	asMessage,
	commandWith,
	joinedTexts,
	quotesApart,
	shellCommandIn,
	takesShellCommand,
	withQuotes,
	type AgentConversationSource,
	type BackgroundTask,
	type ConversationActivity,
	type ConversationAutoAllow,
	type ConversationCapabilities,
	type ConversationControl,
	type ConversationSendMode,
	type ConversationSuggestion,
	type ConversationUsage,
	type QueuedMessage,
	type QuotedMessage,
} from '../../../../../../../agent-conversation-model';
import { agentAway } from '../../../../../../../agent-conversation-policy';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationCommandTime,
	ConversationControlResult,
	ConversationHandedBack,
	ConversationHindrance,
	ConversationOutgoingMessage,
	ConversationReturnedMessage,
	ConversationSnapshot,
	ConversationStart,
} from '../../../../../../agent-conversation-view-ports';
import { conversationShortcutKeys } from '../../../../../../agent-conversation-shortcuts';
import type { OutboxReturn } from '../../../../../../ConversationOutbox';
import type { ConversationSwitches } from '../../../../types/conversation-switches';
import { controlValueName } from '../../../../utils/control-names';
import { backgroundName } from '../../../../utils/backgroundName';
import { BusyIcon } from '../../../busy-icon/BusyIcon';
import type { ComposerHandle, ComposerHost, ComposerWait } from '../../types/dock-parts';
import { BackgroundList } from '../background-list/BackgroundList';
import { DockBox } from '../dock-box/DockBox';
import { DockLine } from '../dock-line/DockLine';
import styles from './Composer.module.css';
import { AddMenu } from './components/add-menu/AddMenu';
import { AttachmentStrip } from './components/attachment-strip/AttachmentStrip';
import { ComposerInput } from './components/composer-input/ComposerInput';
import { ComposerNotes } from './components/composer-notes/ComposerNotes';
import { ControlBar, type ControlBarHandle } from './components/control-bar/ControlBar';
import type { ControlListActions } from './components/control-bar/types/shown-control';
import { LastShown } from './components/last-shown/LastShown';
import { QueueList, type QueueWork } from './components/queue-list/QueueList';
import { QuoteList } from './components/quote-list/QuoteList';
import { SendControls } from './components/send-controls/SendControls';
import { SuggestionMenu } from './components/suggestion-menu/SuggestionMenu';
import { UsageDetails } from './components/usage-details/UsageDetails';
import { useAgentDraft } from './hooks/useAgentDraft';
import { useComposerAttachments } from './hooks/useComposerAttachments';
import { useComposerDraft } from './hooks/useComposerDraft';
import { useComposerQuotes } from './hooks/useComposerQuotes';
import { useComposerSuggestions } from './hooks/useComposerSuggestions';
import { useCopyAnswer } from './hooks/useCopyAnswer';
import { useInputOffer } from './hooks/useInputOffer';
import { useStopRequest } from './hooks/useStopRequest';
import type {
	ComposerNote,
	ComposerNoteCause,
	ComposerPasted,
	ComposerQuote,
} from './types/composer-parts';
import { agentName } from '../../../../utils/agentName';
import { fileName, firstLine } from '../../../../utils/conversation-format';
import { comesBack } from '../../../../utils/message-files';
import { plainText } from '../../../../utils/plainText';
import {
	joinBefore,
	lineCount,
	mentionAt,
	mentionMarks,
	mentionShown,
	mentionsSent,
	namesOnly,
	pathReference,
	putBack,
	suggestionTrigger,
	type ComposerMention,
	type SuggestionTrigger,
} from './utils/composer-text';
import { listedEffort } from './utils/listedEffort';
import { notesStillTrue } from './utils/notesStillTrue';
import { otherSendWay } from './utils/otherSendWay';
import { sentHistory } from './utils/sentHistory';
import {
	contextPageCommand,
	leaving,
	typedCommand,
	viewCommandOf,
	viewCommands,
	type ViewCommand,
} from './utils/view-commands';

interface ComposerProps {
	readonly ref?: Ref<ComposerHandle> | undefined;
	readonly actions: Partial<ConversationActions>;
	/** Brings an item of the conversation into sight, as the step that started a background task. */
	readonly revealItem: (itemId: string) => void;
	/** Shows what a background task has printed so far, on a page of the Agent's; null where none can. */
	readonly showOutput: ConversationActions['showBackground'] | null;
	readonly host: ComposerHost;
	readonly source: AgentConversationSource;
	/** Whether the conversation is a subagent's, which takes its messages from the main Agent. */
	readonly subagent: boolean;
	/** Goes back from a subagent's conversation to the main one; null for any other. */
	readonly backToMain: (() => void) | null;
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
	/** What the Agent's own input box holds, which the box takes over while it is empty. */
	readonly agentDraft: ConversationSnapshot['agentDraft'];
	/** The texts that came out of the Agent's own box and queue, for the box to take. */
	readonly handedBack: readonly ConversationHandedBack[];
	readonly controls: readonly ConversationControl[];
	/** The keys of which the Agent says that they end it the next time; null while it does not. */
	readonly exitKeys: string | null;
	readonly usage: ConversationUsage | null;
	readonly capabilities: ConversationCapabilities;
	readonly autoAllow: ConversationAutoAllow | null;
	/** The ways to another conversation, which the Agent's commands for them take too. */
	readonly switches: ConversationSwitches;
	/** What the Agent starts with, for a conversation whose Agent has not started; null for any other. */
	readonly start: ConversationStart | null;
	/** Whether the person works with a finger, whose tap alone puts the keys in the box. */
	readonly touch: boolean;
	/** What the Agent asks, or a page of its own, which stand in the box above its text. */
	readonly cards: ReactNode;
	/** Whether those stand in the text's place, as nothing can be sent before they are dealt with. */
	readonly held: boolean;
	/** They took the text's place while it had the keys, which they take over. */
	readonly onHeld: () => void;
	/** Lines on the conversation above the box, before the box's own. */
	readonly lines: ReactNode;
	/** What stands under the box, as the Agent's status line; null for nothing. */
	readonly under: ReactNode;
}

/** A message the box recalled with ↑: which, counting back from the last, its words and its quotes. */
interface Recall {
	readonly index: number;
	readonly quotes: readonly ComposerQuote[];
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
const NO_MODES: readonly ConversationSendMode[] = [];
/**
 * A paste longer than the box shows, which would push what the person wrote out of sight, keeps to a
 * piece of its own: past this many lines, or this many characters.
 */
const PASTE_PIECE_LINES = 10;
const PASTE_PIECE_CHARACTERS = 1_000;
/** How long the box says that something worked which shows nowhere else, as a copy. */
const DONE_NOTE_MS = 3_000;
/** What beside the box's text a press is for. */
const PRESSED_IN_BOX = 'button, input, textarea, p, section, ul, [role]';

const PLACEHOLDERS: Readonly<Record<ConversationSendMode, MessageDescriptor>> = {
	'after-turn': messages.placeholderAfterTurn,
	'into-turn': messages.placeholderIntoTurn,
	'stop-and-send': messages.placeholderStopAndSend,
};

/** An action that did not happen, as the Agent's answer says. */
type Refused = Extract<ConversationActionResult, { readonly kind: 'failed' }>;

/** Discards the text the Agent's own input box holds that kept a message from going. */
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

/** What the box holds for the next message besides its text. */
interface BoxPieces {
	readonly mentions: Mentions;
	readonly pasted: readonly ComposerPasted[];
	/** The files on the Agent's computer, by their paths. */
	readonly paths: readonly string[];
	readonly quotes: readonly string[];
}

/** Whether a message is one of the Agent's commands, which its quotes come after. */
function isCommand(text: string): boolean {
	return typedCommand(text) !== null;
}

/**
 * The whole message: what it quotes, then what was typed, each file or folder it names written whole,
 * then each text pasted as a piece of its own, as it was pasted, then each file on the Agent's
 * computer, by its path. A command of the Agent's has the quotes after it. One for the person's own
 * shell has the pieces as its next lines; a message that starts as one does, as after a space or in a
 * piece, goes as a message.
 */
function composed(text: string, { mentions, pasted, paths, quotes }: BoxPieces): string {
	const typed = mentionsSent(text, mentions).trim();
	const pieces = pasted.map((piece) => piece.text);
	const words = takesShellCommand(text)
		? pieces.reduce(commandWith, typed)
		: asMessage(pieces.reduce(joinBefore, typed));
	const written = withQuotes({ quotes, words }, isCommand(words));
	return joinBefore(written, paths.map(pathReference).join(' '));
}

/** Which files the Agent takes with a message, as the "＋" offers them. */
function attachable(capabilities: ConversationCapabilities): 'both' | 'files' | 'images' | null {
	if (capabilities.attachesFiles && capabilities.attachesImages) return 'both';
	if (capabilities.attachesImages) return 'images';
	if (capabilities.attachesFiles) return 'files';
	return null;
}

/**
 * The commands the conversation does itself, as the "/" menu lists them, with their other names.
 * Where the Agent has not started, as `starts` says, the menu leaves out those that need something
 * said before: copying an answer, compacting, and starting a new conversation.
 */
function viewSuggestions(
	intl: IntlShape,
	source: AgentConversationSource,
	commands: readonly ViewCommand[],
	starts: boolean,
): readonly ConversationSuggestion[] {
	const agent = agentName(intl, source);
	return commands.flatMap(({ aliases, argument, description, group, name, typedOnly, work }) => {
		const needsMore = work === 'compact' || work === 'copy' || work === 'fresh';
		return [name, ...aliases].map(
			(called): ConversationSuggestion => ({
				description: intl.formatMessage(description, { agent }),
				group,
				hint: argument === null ? null : intl.formatMessage(argument),
				id: `view:${called}`,
				insert: `/${called}`,
				kind: 'command',
				name: called,
				typedOnly: typedOnly || called !== name || (starts && needsMore),
			}),
		);
	});
}

/** The path a command names after it, however it is written: a mention, quoted, or as it is. */
function namedPath(rest: string): string {
	const named = rest.startsWith('@') ? rest.slice(1) : rest;
	const quoted = /^"([^"]*)"$/u.exec(named);
	return quoted?.[1] ?? named;
}

/**
 * The input box with the Agent's background tasks, queued messages and what did not work above it,
 * and below its text, inside it, the "＋", the Agent's modes, how much context and usage is left, its
 * model, and sending. What the Agent asks of the person stands in the box too, above the text, or in
 * its place while nothing can be sent before it is answered, unless the person was writing just then.
 * Enter sends as the Agent's own box would, which its placeholder says, and
 * Shift+Enter starts a line; a busy Agent takes the other common way to send with Ctrl+Enter, or
 * ⌘+Enter. A long paste keeps to a piece of its own, and so does each text of the conversation the
 * message quotes, which alone is nothing to send; a file named after `@` is one piece; the "/" menu
 * lists the Agent's commands by what they are for, and those the conversation has parts of its own
 * for open them here. A text that starts with `!` is a command for the person's own shell where the
 * Agent runs those, which the box says as it is typed. A message sent shows at once, and comes back
 * into the box if it does not reach the Agent, as does all that lies unsent in the Agent's own box.
 */
export const Composer = memo(function Composer({
	actions,
	agentDraft,
	agentState,
	autoAllow,
	background,
	backToMain,
	capabilities,
	cards,
	controls,
	exitKeys,
	handedBack,
	held,
	hindrances,
	host,
	lines,
	onHeld,
	queue,
	ref,
	revealItem,
	showOutput,
	source,
	start,
	stopping,
	subagent,
	switches,
	touch,
	under,
	usage,
	waitsOn,
}: ComposerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const agent = agentName(intl, source);
	const input = useRef<HTMLTextAreaElement>(null);
	const textPart = useRef<HTMLDivElement>(null);
	const controlBar = useRef<ControlBarHandle>(null);
	const menuId = useId();
	const reasonId = useId();
	const [text, setText] = useState('');
	const [caret, setCaret] = useState(0);
	const [mentions, setMentions] = useState<Mentions>(NO_MENTIONS);
	const [pasted, setPasted] = useState<readonly ComposerPasted[]>(NO_PASTED);
	const [openPasted, setOpenPasted] = useState<number | null>(null);
	const [commandHint, setCommandHint] = useState<CommandHint | null>(null);
	const [recall, setRecall] = useState<Recall | null>(null);
	/** The text as it came back into the box, where no menu covers the note on why it did. */
	const [returned, setReturned] = useState<string | null>(null);
	const [notes, setNotes] = useState<readonly ComposerNote[]>([]);
	const [queueOpen, setQueueOpen] = useState(false);
	const [usageOpen, setUsageOpen] = useState(false);
	const [stoppedQueue, setStoppedQueue] = useState<StoppedQueue>('none');
	const [switching, setSwitching] = useState<ReadonlyMap<string, string>>(NO_SWITCHING);
	const [autoAllowPending, setAutoAllowPending] = useState<ConversationAutoAllow | null>(null);
	const [queueWork, setQueueWork] = useState<ReadonlyMap<string, QueueWork>>(NO_WORK);
	const noteSerial = useRef(0);
	const pasteSerial = useRef(0);
	/** The text as it was last changed, before which each of several that come back at once goes in turn. */
	const newest = useRef('');
	useLayoutEffect(() => {
		newest.current = text;
	}, [text]);
	const withdrawn = useSyncExternalStore(host.outbox.subscribe, host.outbox.withdrawn);
	const recent = useSyncExternalStore(
		host.recentCommands.subscribe,
		host.recentCommands.names,
		host.recentCommands.names,
	);

	/** The Agent waits for a command the person ran in their own shell, as at work, but in no turn. */
	const awaitsCommand = agentState === 'awaiting-command';
	const busy = agentState === 'working' || agentState === 'waiting' || awaitsCommand;
	const away = agentAway(agentState);
	/** What the person sends while the Agent starts again waits for it in the conversation. */
	const opens = agentState === 'opening';
	const disconnected = agentState === 'disconnected';
	const canType =
		agentState !== 'ended' &&
		!disconnected &&
		(actions.send !== undefined || actions.writeDraft !== undefined);
	/** Whether the box holds a command for the person's own shell, which never goes into a turn. */
	const shell = capabilities.shellCommands && takesShellCommand(text);
	const offered = busy ? capabilities.busySendModes : NO_MODES;
	const modes = shell ? offered.filter((mode) => mode === 'after-turn') : offered;
	const canCompact = canType && !opens && actions.compact !== undefined && waitsOn === null;
	const hasModel = controls.some(({ category }) => category === 'model');
	const starts = start !== null;
	/** The Agent has not started and nothing was sent yet: the conversation is new, with nothing in it. */
	const blank = start?.progress === null;
	// The Agent's commands the conversation has parts of its own for, which it does here.
	const ownCommands = useMemo(
		() =>
			viewCommands(source, (work) => {
				switch (work) {
					case 'compact':
						return blank || actions.compact !== undefined;
					case 'earlier':
						return switches.earlier !== null;
					case 'fork':
						return switches.copy !== null;
					case 'fresh':
						return blank || switches.fresh !== null;
					case 'model':
						return hasModel || opens;
					case 'context':
						return usage !== null && usage.context !== null;
					case 'usage':
						return usage !== null && usage.quota !== null;
					case 'copy':
					case 'help':
					case 'open':
						return true;
				}
			}),
		[
			actions.compact,
			blank,
			hasModel,
			opens,
			source,
			switches.copy,
			switches.earlier,
			switches.fresh,
			usage,
		],
	);
	/** Whether the conversation can do it now, which for some takes the Agent there. */
	const ready = ({ work }: ViewCommand): boolean =>
		work === 'compact' ? blank || canCompact : work !== 'model' || hasModel;
	const ownSuggestions = useMemo(
		() => (capabilities.commands ? viewSuggestions(intl, source, ownCommands, starts) : []),
		[capabilities.commands, intl, ownCommands, source, starts],
	);
	const typed = typedCommand(text);
	const command = typed === null ? null : `/${typed.name}`;
	const own = typed === null ? null : viewCommandOf(ownCommands, typed);
	// The Agent takes its other commands at any time, but for one that goes back in the conversation,
	// which waits for the turn under way, and one that works only on a screen or in a program of its own.
	let time: ConversationCommandTime | null = null;
	if (typed !== null && own === null) {
		time = capabilities.sendsCommands ? (actions.commandTime?.(typed.name) ?? 'any-time') : 'never';
	}
	const afterTurn = time === 'between-turns' && busy;
	// One that cannot go without what follows it stays in the box until that follows.
	let needed: string | null = null;
	if (typed?.rest === '') {
		if (own === null) needed = actions.neededArgument?.(typed.name) ?? null;
		else if (own.argument !== null) needed = intl.formatMessage(own.argument);
	}
	const leaves = own === null ? null : leaving(own.work);
	const way = leaves === null ? null : switches[leaves.way];
	let goes = !busy || modes.length > 0 || typed !== null;
	if (time === 'never' || afterTurn || needed !== null) goes = false;
	else if (own !== null && !ready(own)) goes = false;
	else if (way !== null) goes = way.held === null;
	// Whether anything can go now, whatever the box holds.
	const sendable =
		canType && actions.send !== undefined && waitsOn === null && switches.underWay === null;
	const canStop = busy && actions.stop !== undefined && waitsOn !== 'unread-request';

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
			// Said once, also where several messages come back for one reason.
			setNotes((current) => [...current.filter((one) => one.text !== said), added]);
			return id;
		},
	);
	const noteFailure = useMemoizedFn(
		(said: string, why: string | null, cause?: ConversationHindrance) => {
			note(failure(intl, said, why), 'error', null, cause ?? null);
		},
	);
	/**
	 * The way to discard the text the Agent's own input box holds, which kept a message sent `mode`
	 * from going, and then send the box again; the note that offers it goes once it is taken. Null
	 * where no such text did.
	 */
	const discardWay = (
		discard: ClearDraft | undefined,
		mode: ConversationSendMode | null,
	): ComposerNote['action'] => {
		if (discard === undefined) return null;
		const action: NonNullable<ComposerNote['action']> = {
			label: intl.formatMessage(messages.discardAndSend),
			run: () => {
				setNotes((current) => current.filter((one) => one.action !== action));
				discardThenSend(discard, mode);
			},
		};
		return action;
	};
	const dismissNote = useMemoizedFn((id: number) =>
		setNotes((current) => current.filter((one) => one.id !== id)),
	);

	/** Where the caret stands in the box now, where the person left it. */
	const caretNow = (): number => input.current?.selectionStart ?? caret;
	/** A message as the box shows it: its words, what it quotes, and the files named at its end. */
	const apart = (back: string): QuotedMessage & { readonly files: readonly string[] } => {
		const { body, files } = capabilities.readsPaths ? comesBack(back) : { body: back, files: [] };
		return { files, ...quotesApart(body, isCommand(body)) };
	};
	/**
	 * Puts what comes back into the box before what the person typed there, with the caret where they
	 * left it, and what it quotes and the files it names at its end above the box again, and keeps it
	 * as the draft.
	 */
	const restoreText = useMemoizedFn((back: string) => {
		const { files, quotes: quoted, words } = apart(back);
		attachments.restorePaths(files);
		quotes.putBefore(quoted);
		const next = putBack(words, newest.current, caretNow());
		place(next.text, next.caret);
		setReturned(next.text);
	});
	const draft = useComposerDraft(actions, {
		over: () => over,
		restore: restoreText,
		returned: (back) => tookBack(back),
		send: useMemoizedFn(() => send(null)),
		sendable,
	});
	// Files the Agent reads by their paths come from the system's dialog where it runs on this
	// computer.
	const pickFiles = capabilities.readsPaths ? host.ports.pickFiles : undefined;
	const placesOf = capabilities.readsPaths ? host.ports.placesOf : undefined;
	/** The message the box holds as it goes, with `next` as its text. */
	const whole = (next: string, pieces: Partial<BoxPieces> = {}): string =>
		composed(next, {
			mentions,
			pasted,
			paths: attachments.paths(),
			quotes: quotes.texts(),
			...pieces,
		});
	const quotes = useComposerQuotes(() => draft.change(whole(text)));
	const attachments = useComposerAttachments({
		agent,
		attach: actions.attach,
		capabilities,
		changed: () => draft.change(whole(text)),
		note,
	});
	const pick = useMemoizedFn(() => {
		pickFiles?.()
			.then((files) => {
				if (files === null || files.length === 0) return;
				attachments.addPicked(files);
				goOn();
			})
			// A dialog that did not show picked nothing, as one the person cancelled did.
			.catch(() => undefined);
	});
	const change = useMemoizedFn((next: string, at: number, named: Mentions = mentions) => {
		newest.current = next;
		setText(next);
		setCaret(at);
		setReturned(null);
		draft.change(whole(next, { mentions: named }));
	});
	/** Changes the text and puts the caret at `at` at once, as for what the person chose. */
	const place = useMemoizedFn((next: string, at: number, named: Mentions = mentions) => {
		change(next, at, named);
		const element = input.current;
		if (element === null) return;
		element.value = next;
		element.setSelectionRange(at, at);
	});
	/** Takes the box's text as the person sees it, whatever a paste put into it. */
	const enterText = useMemoizedFn((next: string, at: number) => {
		const seen = plainText(next);
		if (seen === next) change(next, at);
		else place(seen, plainText(next.slice(0, at)).length);
	});
	const changePasted = useMemoizedFn((next: readonly ComposerPasted[]) => {
		setPasted(next);
		if (openPasted !== null && !next.some(({ key }) => key === openPasted)) setOpenPasted(null);
		draft.change(whole(text, { pasted: next }));
	});

	const withPieces = attachments.items.length > 0 || pasted.length > 0;
	const withQuoted = quotes.items.length > 0;
	const written = shell ? shellCommandIn(text) !== null : text.trim() !== '';
	// What is quoted says nothing alone, so it waits for the words that go with it.
	const filled = written || withPieces;
	const holds = filled || withQuoted;
	// A command has no way to take a file or a quote.
	const filesKeep = shell && attachments.items.length > 0;
	const quotesKeep = shell && withQuoted;
	const canSend = sendable && goes && !filesKeep && !quotesKeep;
	// The text goes along to the conversation that is opening, whose box sends it.
	const sendsNext = canType && filled && switches.underWay !== null;
	// What takes the text's place never takes what the person is writing out of sight.
	const [writing, setWriting] = useState(false);
	const [wasHeld, setWasHeld] = useState(held);
	const [keeps, setKeeps] = useState(false);
	if (wasHeld !== held) {
		setWasHeld(held);
		setKeeps(held && writing && holds);
	}
	const hides = held && !keeps;
	useLayoutEffect(() => {
		if (hides && writing) onHeld();
	}, [hides, onHeld, writing]);
	const { copied, over } = useAgentDraft({
		agentDraft,
		attaches: (words) => {
			const { files, quotes: quoted } = apart(words);
			return files.length > 0 || quoted.length > 0;
		},
		cameBack: (asked) => {
			if (asked) goOn();
			else note(intl.formatMessage(messages.handedBack), 'info');
		},
		empty: text === '' && !withPieces && !withQuoted,
		gone: away,
		handedBack,
		kept: canType || away ? draft.kept : null,
		own: () => change(text, caretNow()),
		restore: restoreText,
		show: (words) => {
			setText(words);
			setCaret(words.length);
		},
		taken: (id) => actions.takeHandedBack?.(id),
		text,
		whole: () => whole(text),
	});

	// A menu opens for what the person types, not for a text that shows as the Agent has it, nor for a
	// command, where `@` and `/` are the shell's; and none covers that the next keys end the Agent.
	const trigger = useMemo(
		() =>
			canType && !copied && !shell && text !== returned && exitKeys === null
				? suggestionTrigger(text, caret, capabilities)
				: null,
		[canType, capabilities, caret, copied, exitKeys, returned, shell, text],
	);

	/**
	 * Takes `back`, a command that runs, out of the box, and out of the draft with it; null where it is
	 * out already, and what else the box holds stays.
	 */
	const takeCommand = useMemoizedFn((back: string | null) => {
		if (back !== null) change('', 0);
		setRecall(null);
		setNotes([]);
	});
	/** Puts a command that did not run back in the box, unless the person has typed on. */
	const restoreCommand = useMemoizedFn((back: string) => {
		if (newest.current !== '') return;
		place(back, back.length);
		setReturned(back);
	});
	const compact = useMemoizedFn((back: string | null) => {
		const ask = actions.compact;
		if (ask === undefined || !canCompact) return;
		takeCommand(back);
		setUsageOpen(false);
		// A busy Agent compacts once its turn ends, until which the command waits with the messages.
		if (busy) setQueueOpen(true);
		else host.followEnd();
		// The command stays out of the box: the note says it all, and nothing of the person's is in it.
		const failed = ({ cause, reason }: Refused): void => {
			note(
				failure(intl, intl.formatMessage(messages.compactFailed), reason),
				'error',
				null,
				cause ?? null,
			);
		};
		ask()
			.then((result) => {
				if (result.kind === 'failed') failed(result);
			})
			.catch(() => failed(UNANSWERED));
	});
	const contextPage = contextPageCommand(source);
	const showsContextPage = contextPage !== null && capabilities.sendsCommands && sendable;
	/** Has the Agent show what fills its context, on a page of its own. */
	const showContextPage = useMemoizedFn(() => {
		if (contextPage === null) return;
		setUsageOpen(false);
		hand({
			attachments: [],
			localId: globalThis.crypto.randomUUID(),
			mode: null,
			text: contextPage,
		});
	});
	const compactNow = useMemoizedFn(() => compact(null));
	const takesCompact = actions.compact !== undefined;
	// The same element from letter to letter, so that typing draws nothing of the bar that holds it.
	const usageDetails = useMemo(
		() =>
			usage === null ? null : (
				<UsageDetails
					agent={agent}
					canCompact={canCompact}
					now={host.now}
					usage={usage}
					onCompact={takesCompact ? compactNow : null}
					onDetails={showsContextPage ? showContextPage : null}
				/>
			),
		[
			agent,
			canCompact,
			compactNow,
			host.now,
			showContextPage,
			showsContextPage,
			takesCompact,
			usage,
		],
	);
	const copyAnswer = useCopyAnswer(host);
	/** Says for a moment what became of a command that is done. */
	const tell = useMemoizedFn((said: MessageDescriptor) => {
		const id = note(intl.formatMessage(said), 'info');
		window.setTimeout(() => dismissNote(id), DONE_NOTE_MS);
	});
	/**
	 * Does what one of the Agent's commands the conversation has a part of its own for does. `back` is
	 * the command as it comes back into the box where it does not run, typed or chosen from the menu;
	 * null where the person chose it with more in the box, which stays. `rest` is what followed it.
	 */
	const runOwn = useMemoizedFn((chosen: ViewCommand, back: string | null, rest: string) => {
		if (!chosen.typedOnly) host.recentCommands.used(chosen.name);
		switch (chosen.work) {
			case 'compact':
				if (!blank) {
					compact(back);
					return;
				}
				takeCommand(back);
				tell(messages.commandNothingToCompact);
				return;
			case 'copy':
				takeCommand(back);
				void copyAnswer().then((result) => {
					if (result === 'failed') {
						note(intl.formatMessage(messages.commandCopyFailed));
						return;
					}
					tell(result === 'copied' ? messages.commandCopied : messages.commandNothingToCopy);
				});
				return;
			case 'help':
				// The menu of commands is the help the conversation has.
				setNotes([]);
				place(`/${back === null ? newest.current : ''}`, 1);
				return;
			case 'open':
				takeCommand(back);
				host.ports.openFile(namedPath(mentionsSent(rest, mentions)));
				return;
			case 'earlier': {
				const { earlier } = switches;
				if (earlier === null || textPart.current === null) return;
				if (earlier.held !== null) {
					note(earlier.held, 'info', null, 'earlier-held');
					if (back !== null) restoreCommand(back);
					return;
				}
				takeCommand(back);
				earlier.openAbove(textPart.current);
				return;
			}
			case 'fork':
			case 'fresh': {
				if (chosen.work === 'fresh' && blank) {
					// This is the new conversation already.
					takeCommand(back);
					return;
				}
				const to = leaving(chosen.work);
				if (to === null || to.way === 'earlier') return;
				const taken = switches[to.way];
				if (taken === null) return;
				if (taken.held !== null) {
					note(taken.held, 'info', null, to.cause);
					if (back !== null) restoreCommand(back);
					return;
				}
				takeCommand(back);
				taken.take(() => {
					if (back !== null) restoreCommand(back);
				});
				return;
			}
			case 'model':
				takeCommand(back);
				controlBar.current?.openModel();
				return;
			case 'context':
			case 'usage':
				takeCommand(back);
				controlBar.current?.openUsage();
		}
	});

	/** Gives the Agent `message`, and puts it into the box where it does not go. */
	const hand = useMemoizedFn((message: ConversationOutgoingMessage): void => {
		const deliver = actions.send;
		if (deliver === undefined) return;
		host.outbox.sent(message);
		setNotes([]);
		setStoppedQueue('none');
		if (message.mode === 'after-turn') setQueueOpen(true);
		else host.followEnd();
		// The box that shows when the answer comes, or next, takes the message back and says why, though
		// the person may have switched away and back since.
		const failed = (result: Refused): void =>
			host.outbox.putBack(message.localId, message.text, { mode: message.mode, result });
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
	/** Sends `message`, which the box holds, and empties the box. */
	const dispatch = useMemoizedFn((message: ConversationOutgoingMessage): void => {
		if (actions.send === undefined) return;
		draft.drop();
		newest.current = '';
		setText('');
		setCaret(0);
		setMentions(NO_MENTIONS);
		setPasted(NO_PASTED);
		setOpenPasted(null);
		setCommandHint(null);
		setRecall(null);
		quotes.replace([]);
		attachments.clear();
		hand(message);
	});
	const send = useMemoizedFn((chosen: ConversationSendMode | null): void => {
		const deliver = actions.send;
		if (sendsNext) {
			draft.sendNext(whole(text));
			return;
		}
		if (deliver === undefined || !canSend || !filled) return;
		if (own !== null && typed !== null) {
			runOwn(own, text.trim(), typed.rest);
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
		// The Agent takes a command at once, whatever it does.
		if (busy && typed === null) {
			mode = chosen !== null && modes.includes(chosen) ? chosen : (modes[0] ?? null);
		}
		if (typed !== null) host.recentCommands.used(typed.name);
		dispatch({
			attachments: taken.attachments,
			localId: globalThis.crypto.randomUUID(),
			mode,
			text: whole(text),
		});
	});
	/**
	 * Discards the text the Agent's own input box holds, then sends the box as `mode` would; where that
	 * was not discarded, or may not have been, the message stays in the box and a note says so.
	 */
	const discardThenSend = useMemoizedFn(
		(discard: ClearDraft, mode: ConversationSendMode | null) => {
			const settle = (result: Awaited<ReturnType<ClearDraft>>): void => {
				switch (result.kind) {
					case 'done':
						send(mode);
						return;
					case 'unconfirmed':
						note(intl.formatMessage(messages.discardUnsure), 'info');
						return;
					case 'failed':
						note(
							failure(intl, intl.formatMessage(messages.notDiscarded), result.reason),
							'error',
							discardWay(result.clearDraft, mode),
							result.cause ?? null,
						);
				}
			};
			discard()
				.then(settle)
				.catch(() => settle(UNANSWERED));
		},
	);
	/** Sends the other common way than Enter while the Agent is busy, and as Enter does while it is not. */
	const sendOtherWay = useMemoizedFn((): boolean => {
		if (!canSend || !filled) return false;
		if (!busy || typed !== null) {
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
				? viewCommandOf(ownCommands, { name: suggestion.name, rest: '' })
				: null;
		if (chosenOwn !== null && chosenOwn.argument === null && ready(chosenOwn)) {
			place(kept, at.start);
			runOwn(chosenOwn, kept.trim() === '' ? suggestion.insert : null, '');
			return;
		}
		// A command of the Agent's that takes nothing after its name goes as it is chosen, unless the
		// box holds more, or it has to wait for the turn under way, which the box then says, as it does
		// for one the conversation cannot do yet.
		const takenAt = actions.commandTime?.(suggestion.name) ?? 'any-time';
		if (
			chosenOwn === null &&
			suggestion.kind === 'command' &&
			suggestion.hint === null &&
			capabilities.sendsCommands &&
			kept.trim() === '' &&
			!withPieces &&
			!withQuoted &&
			sendable &&
			(takenAt === 'any-time' || (takenAt === 'between-turns' && !busy))
		) {
			host.recentCommands.used(suggestion.name);
			setRecall(null);
			dispatch({
				attachments: [],
				localId: globalThis.crypto.randomUUID(),
				mode: null,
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
		if (message.refusal === null) return;
		const { mode, result } = message.refusal;
		note(
			failure(intl, intl.formatMessage(messages.notSent), result.reason),
			'error',
			discardWay(result.clearDraft, mode),
			result.cause ?? null,
		);
	});
	// What the conversation offers to send goes at once; while nothing can, it waits in the box.
	const sendText = useMemoizedFn((said: string) => {
		const message = asMessage(said);
		if (sendable && !busy) {
			hand({ attachments: [], localId: globalThis.crypto.randomUUID(), mode: null, text: message });
			return;
		}
		restoreText(message);
		goOn();
	});
	// What comes back goes before the draft, so the box takes it once it holds that.
	const hasDraft = draft.kept !== null;
	useEffect(
		() => (hasDraft ? host.outbox.connect({ restore, send: sendText }) : undefined),
		[hasDraft, host.outbox, restore, sendText],
	);
	// What came back before the box showed says so as one sent from it would: why, in the box, or that
	// it may have gone all the same, with the way to put it back, once, for the person to go on with
	// in the box.
	const tookBack = useMemoizedFn((back: ConversationReturnedMessage) => {
		if (!back.unsure) {
			const what =
				back.unopened === true
					? agentConversationNavigationMessages.resumeConversationFailed
					: messages.notSent;
			note(failure(intl, intl.formatMessage(what), back.reason), 'error', null, back.cause ?? null);
			return;
		}
		const action: NonNullable<ComposerNote['action']> = {
			label: intl.formatMessage(messages.putBack),
			run: () => {
				setNotes((current) => current.filter((one) => one.action !== action));
				restoreText(back.text);
				goOn();
			},
		};
		note(intl.formatMessage(messages.unsure), 'info', action);
	});

	const stopRequest = useStopRequest(actions.stop, host.now, (result) => {
		if (result.kind === 'done') setStoppedQueue('confirmed');
		else {
			const said = failure(intl, intl.formatMessage(messages.stopFailed, { agent }), result.reason);
			note(said, 'error', null, result.cause ?? null);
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
			case 'fork-held':
				return switches.copy?.held === said;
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
	// The buttons at the box's end go or take no press once they did what they are for, and the box is
	// where the person goes on, as after Enter there.
	const stopFromBox = useMemoizedFn(() => {
		goOn();
		requestStop();
	});
	const sendFromBox = useMemoizedFn((mode: ConversationSendMode | null) => {
		goOn();
		send(mode);
	});

	const history = (): readonly string[] =>
		sentHistory(host.conversation(), capabilities.shellCommands);
	/** Whether the box still holds the message it recalled last, as it was. */
	const recalled = recall !== null && text === recall.text && quotes.items === recall.quotes;
	/** Has the box hold `sent`, the message sent `index` before the last. */
	const recallTo = (index: number, sent: string): void => {
		const { quotes: quoted, words } = quotesApart(sent, isCommand(sent));
		setRecall({ index, quotes: quotes.replace(quoted), text: words });
		place(words, words.length);
	};
	/** Recalls the message sent before the one recalled, or the last; false where ↑ only moves the caret. */
	const recallOlder = (at: number): boolean => {
		const continuing = recalled && text !== '';
		if (text !== '' && (!continuing || text.slice(0, at).includes('\n'))) return false;
		if (!continuing && (withPieces || withQuoted)) return false;
		const index = continuing ? recall.index + 1 : 0;
		const older = history()[index];
		if (older === undefined) return false;
		recallTo(index, older);
		return true;
	};
	/** Recalls the message sent after the one recalled, or empties the box past the last. */
	const recallNewer = (at: number): boolean => {
		if (!recalled || text.slice(at).includes('\n')) return false;
		if (recall.index === 0) {
			setRecall(null);
			quotes.replace([]);
			place('', 0);
			return true;
		}
		const newer = history()[recall.index - 1];
		if (newer === undefined) return false;
		recallTo(recall.index - 1, newer);
		return true;
	};

	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLTextAreaElement>) => {
		// A key that finishes composing text in an input method belongs to the input method.
		if (event.nativeEvent.isComposing || event.keyCode === 229) return;
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (!canType) {
			// The box of an Agent that exited holds the keys for the button beside it.
			if (plain && event.key === 'Enter' && !event.repeat && reopen?.held === null) {
				event.preventDefault();
				openAgain();
			}
			return;
		}
		const element = event.currentTarget;
		const at = element.selectionStart;
		const collapsed = at === element.selectionEnd;
		if (suggestions.trigger !== null) {
			const listed = suggestions.suggestions.length > 0;
			if (plain && listed && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
				event.preventDefault();
				suggestions.move(event.key === 'ArrowDown' ? 1 : -1);
				return;
			}
			const enters = event.key === 'Enter' && suggestions.highlight !== null;
			const completes = event.key === 'Tab' && listed;
			const waits = suggestions.more && (event.key === 'Enter' || event.key === 'Tab');
			if (plain && (enters || completes || waits)) {
				event.preventDefault();
				suggestions.accept(() => {
					if (event.key === 'Enter') send(null);
				});
				return;
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				suggestions.dismiss();
				return;
			}
		}
		// Before the text there is nothing left to delete but what stands above it. A key held down to
		// clear the text ends with the text.
		const lastQuote = quotes.items.at(-1);
		if (plain && collapsed && at === 0 && event.key === 'Backspace' && lastQuote !== undefined) {
			event.preventDefault();
			if (!event.repeat) quotes.remove(lastQuote.key);
			return;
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

	/** Adds a long text as a piece above the box; false for one that goes into the box itself. */
	const addPiece = useMemoizedFn((words: string): boolean => {
		if (lineCount(words) <= PASTE_PIECE_LINES && words.length <= PASTE_PIECE_CHARACTERS) {
			return false;
		}
		pasteSerial.current += 1;
		changePasted([...pasted, { key: pasteSerial.current, text: words }]);
		return true;
	});
	const paste = useMemoizedFn((event: ClipboardEvent<HTMLTextAreaElement>) => {
		if (!canType) return;
		const files = [...event.clipboardData.files];
		const words = plainText(event.clipboardData.getData('text/plain'));
		// Cells of a sheet come with a picture of themselves, and files with their names.
		if (files.length > 0 && namesOnly(words, files)) {
			event.preventDefault();
			attachments.add(files, placesOf?.());
			return;
		}
		if (addPiece(words)) event.preventDefault();
	});
	const addText = useMemoizedFn((added: string) => {
		const words = plainText(added);
		if (!addPiece(words)) {
			const from = caretNow();
			const before = newest.current.slice(0, from);
			const insert = before === '' || /\s$/u.test(before) ? words : ` ${words}`;
			const after = newest.current.slice(input.current?.selectionEnd ?? from);
			place(before + insert + after, from + insert.length);
			// A menu opens only for what the person types there.
			setReturned(before + insert + after);
		}
		goOnWithAdded();
	});
	const addFiles = useMemoizedFn((paths: readonly string[], forShell: string) => {
		// A command takes its files as the shell does.
		if (shell || !capabilities.readsPaths) {
			addText(forShell);
			return;
		}
		attachments.addPicked(paths.map((path) => ({ image: null, name: fileName(path), path })));
		goOnWithAdded();
	});
	const addDropped = useMemoizedFn((files: readonly File[]) => {
		attachments.add(files, placesOf?.());
		goOnWithAdded();
	});
	const dragging = useInputOffer({
		addDropped,
		addFiles,
		addText,
		area: host.dropArea,
		offerInput: host.ports.offerInput,
		takesText: canType,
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
			const effort = list === null ? undefined : listedEffort(list, chosen);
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
		const failed = ({ cause, reason }: Refused): void => {
			note(
				failure(intl, intl.formatMessage(messages.modelListCloseFailed), reason),
				'error',
				null,
				cause ?? null,
			);
		};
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
	const toggleQueue = useMemoizedFn(() => setQueueOpen((open) => !open));
	const togglePasted = useMemoizedFn((key: number) =>
		setOpenPasted((open) => (open === key ? null : key)),
	);
	const removePasted = useMemoizedFn((key: number) => {
		changePasted(pasted.filter((piece) => piece.key !== key));
		goOn();
	});
	const removeQuote = useMemoizedFn((key: number) => {
		quotes.remove(key);
		goOn();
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
				// The button that had the keys is gone.
				if (document.activeElement === document.body) goOn();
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
		// Its text comes back out of the Agent's queue, which the box takes as it comes.
		actOnQueued(message, 'taking', edit, messages.queueEditFailed, () => {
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

	const stopTaskFailed = useMemoizedFn((task: BackgroundTask, why: string | null) => {
		const title = backgroundName(task);
		note(failure(intl, intl.formatMessage(messages.backgroundStopFailed, { title }), why));
	});
	const showOutputFailed = useMemoizedFn((task: BackgroundTask, why: string | null) => {
		const title = backgroundName(task);
		note(failure(intl, intl.formatMessage(messages.backgroundOutputFailed, { title }), why));
	});

	const focus = useMemoizedFn((): boolean => {
		// The box of an Agent that exited keeps the keys until it starts again.
		if ((!canType && !away) || textPart.current?.hidden === true) return false;
		input.current?.focus();
		return true;
	});
	/** Gives the box the keys for the person to go on writing, which a finger asks for by itself. */
	const goOn = useMemoizedFn(() => {
		if (!touch) focus();
	});
	/** The person added something to the message with no key or press in the view. */
	const goOnWithAdded = useMemoizedFn(() => {
		actions.noteGoingOn?.();
		goOn();
	});
	/** A press beside what stands around the text is one on the text. */
	const pressBox = useMemoizedFn((event: MouseEvent<HTMLDivElement>) => {
		const { button, currentTarget, defaultPrevented, target } = event;
		if (button !== 0 || defaultPrevented || !(target instanceof Element)) return;
		const pressed = target.closest(PRESSED_IN_BOX);
		if (pressed !== null && currentTarget.contains(pressed)) return;
		if (focus()) event.preventDefault();
	});
	const rests = useMemoizedFn(
		(): boolean => text === '' && !withQuoted && document.activeElement === input.current,
	);
	const appendToDraft = useMemoizedFn((appended: string) => {
		const next = joinedTexts(text, appended);
		change(next, next.length);
	});
	const addQuote = useMemoizedFn((quoted: string) => {
		quotes.add(quoted);
		goOn();
	});
	const takesQuotes = useMemoizedFn((): boolean => canType && !onlyRead);
	useImperativeHandle(
		ref,
		() => ({
			addQuote,
			appendToDraft,
			focus,
			noteFailure,
			rests,
			sendOtherWay,
			stop: requestStop,
			takesQuotes,
		}),
		[addQuote, appendToDraft, focus, noteFailure, requestStop, rests, sendOtherWay, takesQuotes],
	);

	const { reopen } = switches;
	const openAgain = useMemoizedFn(() => {
		setNotes([]);
		reopen?.take();
	});
	// No text ever goes in here, so what the box is for otherwise is left out.
	const onlyRead = subagent && actions.send === undefined;
	let reason: string | null = null;
	// What stands in the way that the reason says, which a note that says the same leaves to it.
	let says: ComposerNoteCause | null = null;
	if (agentState === 'ended') {
		reason = intl.formatMessage(messages.disabledEnded, { agent });
		says = 'agent-gone';
	} else if (disconnected) reason = intl.formatMessage(messages.disabledDisconnected, { agent });
	else if (onlyRead) {
		reason = intl.formatMessage(messages.disabledSubagent);
	} else if (actions.send === undefined) reason = intl.formatMessage(messages.disabledReplay);
	else if (waitsOn === 'question') reason = intl.formatMessage(messages.answerFirst);
	else if (waitsOn === 'start') reason = intl.formatMessage(messages.startStarting, { agent });
	else if (waitsOn === 'unread-request') {
		reason = intl.formatMessage(messages.waitForStep);
		says = 'agent-screen';
	} else if (waitsOn !== null) {
		reason = intl.formatMessage(messages.dealWithAbove);
		if (waitsOn === 'screen') says = 'agent-screen';
	} else if (switches.underWay !== null) reason = switches.underWay;
	else if (way !== null) {
		reason = way.held;
		if (reason !== null) says = leaves?.cause ?? null;
	} else if (time === 'never') {
		reason = intl.formatMessage(messages.commandNotHere, { command });
	} else if (afterTurn) {
		reason = intl.formatMessage(
			awaitsCommand ? messages.commandAfterCommand : messages.commandAfterTurn,
			{ command },
		);
		says = 'turn';
	} else if (needed !== null) {
		// What follows a command the person chose from the menu shows faint after it in the box.
		if (hint === null)
			reason = intl.formatMessage(messages.commandNeeds, { argument: needed, command });
	} else if (filesKeep) reason = intl.formatMessage(messages.commandNoFiles);
	else if (quotesKeep) reason = intl.formatMessage(messages.commandNoQuotes);
	else if (busy && filled && !goes) {
		reason = intl.formatMessage(messages.waitForTurn);
		says = 'turn';
	} else if (shell) reason = intl.formatMessage(messages.commandRuns, { agent });
	else if (opens) reason = intl.formatMessage(messages.startStarting, { agent });
	// A note shows only where the box does not say the same.
	const shownNotes = says === null ? standing : standing.filter(({ cause }) => cause !== says);
	// The placeholder says what Enter does; where nothing can go, the reason above says why.
	let placeholder = '';
	const defaultMode = modes[0];
	if (!canType || actions.send === undefined || waitsOn !== null) placeholder = '';
	else if (!busy) placeholder = intl.formatMessage(messages.placeholderIdle, { agent });
	else if (defaultMode === undefined) placeholder = intl.formatMessage(messages.waitForTurn);
	else if (awaitsCommand) placeholder = intl.formatMessage(messages.placeholderAfterCommand);
	else placeholder = intl.formatMessage(PLACEHOLDERS[defaultMode]);
	const highlight = suggestions.highlight;
	return (
		<DockBox
			dragging={dragging}
			lines={
				<>
					{lines}
					<BackgroundList
						host={host}
						revealItem={revealItem}
						// While something waits above, the Agent takes nothing else.
						showOutput={waitsOn === null ? showOutput : null}
						stopTask={waitsOn === null ? (actions.stopBackground ?? null) : null}
						tasks={background}
						onFocusLost={goOn}
						onShowFailed={showOutputFailed}
						onStopFailed={stopTaskFailed}
					/>
					{shownQueue.length === 0 ? null : (
						<QueueList
							actions={queueActions}
							afterCommand={awaitsCommand}
							clock={host.clock}
							editBlocked={text !== ''}
							messages={shownQueue}
							open={queueOpen}
							shellCommands={capabilities.shellCommands}
							work={queueWork}
							onToggle={toggleQueue}
						/>
					)}
					{hides && holds ? (
						<DockLine icon={<ProductIcon name='edit' />}>
							{text.trim() === ''
								? intl.formatMessage(messages.draftKeptPieces)
								: intl.formatMessage(messages.draftKept, { text: firstLine(text.trim()) })}
						</DockLine>
					) : null}
					<ComposerNotes
						agent={agent}
						clock={host.clock}
						exitKeys={exitKeys}
						notes={shownNotes}
						stoppedQueue={stoppedQueue === 'shown' ? shownQueue.length : 0}
						stoppingSince={busy && !awaitsCommand ? stopRequest.since : null}
						waitingFiles={attachments.waiting}
						onDismiss={dismissNote}
						onStopAgain={stopAgain}
					/>
					{start?.lastShown ? (
						<LastShown
							agent={agentName(intl, start.agent)}
							shown={start.lastShown}
							showTerminal={host.ports.showTerminal}
							starting={start.progress !== null}
						/>
					) : null}
				</>
			}
			under={under}
		>
			{cards}
			<div
				ref={textPart}
				className={styles['text']}
				data-disabled={canType ? undefined : ''}
				hidden={hides}
				onBlur={() => {
					// Another window in front of this one takes no keys from the box for good.
					if (document.activeElement !== input.current) setWriting(false);
				}}
				onFocus={() => setWriting(document.activeElement === input.current)}
				onMouseDown={pressBox}
			>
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
						{backToMain === null || !onlyRead ? null : (
							<Button size='sm' type='button' variant='secondary' onClick={backToMain}>
								{intl.formatMessage(messages.backToMain)}
							</Button>
						)}
						{reopen === null ? null : (
							// It goes as the Agent starts, and the input box takes the keys over from it.
							<Button
								aria-disabled={reopen.held === null ? undefined : true}
								size='sm'
								type='button'
								variant='secondary'
								onClick={reopen.held === null ? openAgain : undefined}
							>
								{reopen.underWay ? <BusyIcon /> : null}
								{reopen.label}
							</Button>
						)}
					</p>
				)}
				{withQuoted ? <QuoteList quotes={quotes.items} onRemove={removeQuote} /> : null}
				{withPieces ? (
					<AttachmentStrip
						items={attachments.items}
						openPasted={openPasted}
						pasted={pasted}
						readImage={host.ports.readImage}
						onRemove={attachments.remove}
						onRemovePasted={removePasted}
						onRetry={attachments.retry}
						onTogglePasted={togglePasted}
					/>
				) : null}
				{onlyRead ? null : (
					<>
						<ComposerInput
							code={shell}
							describedBy={reason === null ? undefined : reasonId}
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
							readOnly={!canType}
							value={text}
							onCaret={setCaret}
							onChange={enterText}
							onKeyDown={keyDown}
							onPaste={paste}
						/>
						<div className={styles['foot']}>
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
								onPick={pickFiles === undefined ? null : pick}
							/>
							<ControlBar
								ref={controlBar}
								autoAllow={autoAllow}
								autoAllowPending={autoAllowPending}
								controls={controls}
								focusAfter={input}
								list={controlList}
								now={host.now}
								source={source}
								switching={switching}
								usage={usage}
								usageDetails={usageDetails}
								usageOpen={usageOpen && usage !== null}
								onChoose={actions.setControl === undefined ? null : choose}
								onChooseAutoAllow={actions.setAutoAllow === undefined ? null : chooseAutoAllow}
								onUsageOpen={setUsageOpen}
							/>
							<SendControls
								awaitsCommand={awaitsCommand}
								busy={busy}
								canSend={canSend || sendsNext}
								canStop={canStop}
								filled={filled}
								modes={typed === null ? modes : NO_MODES}
								otherWayKeys={conversationShortcutKeys(
									'send-other-way',
									host.ports.shortcutPlatform,
								)}
								stopKeys={conversationShortcutKeys('stop', host.ports.shortcutPlatform)}
								stopping={stopping || stopRequest.since !== null}
								onSend={sendFromBox}
								onStop={stopFromBox}
							/>
						</div>
					</>
				)}
			</div>
		</DockBox>
	);
});
