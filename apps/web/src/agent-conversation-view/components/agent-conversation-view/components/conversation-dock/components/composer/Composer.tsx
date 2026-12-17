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
import {
	COMPACT_COMMAND,
	EARLIER_CONVERSATIONS_COMMAND,
	NEW_CONVERSATION_COMMAND,
} from '../../../../../../../agent-conversation-policy';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationControlResult,
	ConversationOutgoingMessage,
} from '../../../../../../agent-conversation-view-ports';
import { conversationShortcutKeys } from '../../../../../../agent-conversation-shortcuts';
import type { OutboxReturn } from '../../../../../../ConversationOutbox';
import type { ConversationSwitches } from '../../../../types/conversation-switches';
import { controlValueName } from '../../../../utils/control-names';
import type { ComposerHandle, ComposerHost, ComposerWait } from '../../types/dock-parts';
import { BackgroundList } from '../background-list/BackgroundList';
import styles from './Composer.module.css';
import { AttachmentStrip } from './components/attachment-strip/AttachmentStrip';
import { ComposerInput } from './components/composer-input/ComposerInput';
import { ComposerNotes } from './components/composer-notes/ComposerNotes';
import { ControlBar } from './components/control-bar/ControlBar';
import type { ControlListActions } from './components/control-bar/types/shown-control';
import { QueueList, type QueueWork } from './components/queue-list/QueueList';
import { SendControls } from './components/send-controls/SendControls';
import { SuggestionMenu } from './components/suggestion-menu/SuggestionMenu';
import { UsageDetails } from './components/usage-details/UsageDetails';
import { useComposerAttachments } from './hooks/useComposerAttachments';
import { useComposerDraft } from './hooks/useComposerDraft';
import { useComposerSuggestions } from './hooks/useComposerSuggestions';
import { useStopRequest } from './hooks/useStopRequest';
import type { ComposerNote } from './types/composer-parts';
import { agentName } from '../../../../utils/agentName';
import {
	joinBefore,
	mentionAt,
	suggestionTrigger,
	type SuggestionTrigger,
} from './utils/composer-text';
import { sentHistory } from './utils/sentHistory';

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
	readonly queue: readonly QueuedMessage[];
	readonly background: readonly BackgroundTask[];
	readonly controls: readonly ConversationControl[];
	readonly usage: ConversationUsage | null;
	readonly capabilities: ConversationCapabilities;
	readonly autoAllow: ConversationAutoAllow | null;
	/** The ways to another conversation, which the Agent's commands for them take too. */
	readonly switches: ConversationSwitches;
}

/** A message the box recalled with ↑: which, counting back from the last, and its text. */
interface Recall {
	readonly index: number;
	readonly text: string;
}

/** Whether the person stopped the Agent with messages queued: just now, and since it went idle. */
type StoppedQueue = 'confirmed' | 'none' | 'shown';

const messages = agentConversationComposerMessages;
const NO_MENTIONS: ReadonlySet<string> = new Set();
const NO_SWITCHING: ReadonlyMap<string, string> = new Map();
const NO_WORK: ReadonlyMap<string, QueueWork> = new Map();

const PLACEHOLDERS: Readonly<Record<ConversationSendMode, MessageDescriptor>> = {
	'after-turn': messages.placeholderAfterTurn,
	'into-turn': messages.placeholderIntoTurn,
	'stop-and-send': messages.placeholderStopAndSend,
};

/** What did not happen, with the Agent's reason where it gave one. */
function failure(intl: IntlShape, text: string, reason: string | null): string {
	return reason === null ? text : intl.formatMessage(messages.withReason, { reason, text });
}

/** The command a message starts with, as `/compact`; null for a message that starts with none. */
function commandOf(text: string): string | null {
	const trimmed = text.trimStart();
	return trimmed.startsWith('/') ? (trimmed.split(/\s/u, 1)[0] ?? null) : null;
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
 * The input box with the Agent's background tasks, queued messages and what did not work above it,
 * and its model, effort, modes, context and usage below. The box shares its draft with the Agent's
 * own; Enter sends as the Agent's own box would, which its placeholder says, and Shift+Enter starts a
 * line. A message sent shows at once, and comes back into the box if it does not reach the Agent.
 */
export const Composer = memo(function Composer({
	actions,
	agentState,
	autoAllow,
	background,
	capabilities,
	controls,
	host,
	queue,
	ref,
	revealItem,
	source,
	stopping,
	subagent,
	switches,
	usage,
	waitsOn,
}: ComposerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const input = useRef<HTMLTextAreaElement>(null);
	const menuId = useId();
	const reasonId = useId();
	const usageId = useId();
	const [text, setText] = useState('');
	const [caret, setCaret] = useState(0);
	const [mentions, setMentions] = useState<ReadonlySet<string>>(NO_MENTIONS);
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
	const withdrawn = useSyncExternalStore(host.outbox.subscribe, host.outbox.withdrawn);

	const busy = agentState === 'working' || agentState === 'waiting';
	const ended = agentState === 'ended';
	const disconnected = agentState === 'disconnected';
	const canType =
		!ended && !disconnected && (actions.send !== undefined || actions.writeDraft !== undefined);
	const modes = busy ? capabilities.busySendModes : [];
	// The Agent takes its commands only where the person types them, in its terminal, but for those
	// that do what the view can ask for: compacting, and going to another conversation.
	const command = capabilities.sendsCommands ? null : commandOf(text);
	const bare = command === text.trim() ? command : null;
	const compacts = bare === COMPACT_COMMAND && actions.compact !== undefined;
	const canCompact = canType && actions.compact !== undefined && waitsOn === null && !busy;
	let way = bare === NEW_CONVERSATION_COMMAND ? switches.fresh : null;
	if (bare === EARLIER_CONVERSATIONS_COMMAND) way = switches.earlier;
	let goes = command === null && (!busy || modes.length > 0);
	if (compacts) goes = canCompact;
	else if (way !== null) goes = way.held === null;
	const canSend =
		canType && actions.send !== undefined && waitsOn === null && !switches.underWay && goes;
	// A step that only the Agent's terminal shows is dealt with there, stopping included.
	const canStop =
		busy && actions.stop !== undefined && waitsOn !== 'step-above' && waitsOn !== 'terminal';

	const note = useMemoizedFn((said: string, tone: ComposerNote['tone'] = 'error') => {
		noteSerial.current += 1;
		const id = noteSerial.current;
		setNotes((current) => [...current, { id, text: said, tone }]);
	});
	const noteFailure = useMemoizedFn((said: string, why: string | null) =>
		note(failure(intl, said, why)),
	);
	const dismissNote = useMemoizedFn((id: number) =>
		setNotes((current) => current.filter((one) => one.id !== id)),
	);

	const restoreDraft = useMemoizedFn((saved: string) => {
		if (text !== '') return;
		setText(saved);
		setCaret(saved.length);
	});
	const draft = useComposerDraft(actions, restoreDraft);
	const change = useMemoizedFn((next: string, at: number) => {
		setText(next);
		setCaret(at);
		draft.change(next);
	});
	/** Changes the text and puts the caret at `at` at once, as for what the person chose. */
	const place = useMemoizedFn((next: string, at: number) => {
		change(next, at);
		const element = input.current;
		if (element === null) return;
		element.value = next;
		element.setSelectionRange(at, at);
	});

	const attachments = useComposerAttachments(actions.attach, capabilities, note);
	const filled = text.trim() !== '' || attachments.items.length > 0;

	const trigger = useMemo(
		() => (canType ? suggestionTrigger(text, caret, capabilities) : null),
		[canType, capabilities, caret, text],
	);
	const take = useMemoizedFn((at: SuggestionTrigger, suggestion: ConversationSuggestion) => {
		const end = at.start + 1 + at.query.length;
		const insert = `${suggestion.insert} `;
		place(text.slice(0, at.start) + insert + text.slice(end), at.start + insert.length);
		if (suggestion.kind !== 'command') {
			setMentions((current) => new Set([...current, suggestion.insert]));
		}
	});
	const suggestions = useComposerSuggestions(actions.suggest, trigger, take);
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

	const restore = useMemoizedFn((message: OutboxReturn) => {
		const next = joinBefore(message.text, text);
		change(next, next.length);
		attachments.restore(message.attachments);
	});
	useEffect(() => host.outbox.connect({ restore }), [host.outbox, restore]);

	const stopRequest = useStopRequest(actions.stop, host.now, (answer) => {
		if (answer.stopped) setStoppedQueue('confirmed');
		else note(failure(intl, intl.formatMessage(messages.stopFailed), answer.reason));
	});
	// The queued messages a stop kept from going say so once the Agent is idle, until its next turn.
	if (stoppedQueue === 'confirmed' && !busy) setStoppedQueue('shown');
	else if (stoppedQueue === 'shown' && busy) setStoppedQueue('none');
	const requestStop = useMemoizedFn((): boolean => {
		if (!canStop) return false;
		return stopRequest.since !== null || stopRequest.request();
	});
	const stopAgain = useMemoizedFn(() => {
		stopRequest.request();
	});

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
	const compact = useMemoizedFn((typed: boolean) => {
		const ask = actions.compact;
		if (ask === undefined || !canCompact) return;
		if (typed) takeCommand();
		setNotes([]);
		setUsageOpen(false);
		host.followEnd();
		const failed = (reason: string | null): void => {
			if (typed) restoreCommand(COMPACT_COMMAND);
			note(failure(intl, intl.formatMessage(messages.compactFailed), reason));
		};
		ask()
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason);
			})
			.catch(() => failed(null));
	});

	const send = useMemoizedFn((chosen: ConversationSendMode | null): void => {
		const deliver = actions.send;
		if (deliver === undefined || !canSend || !filled) return;
		if (compacts) {
			compact(true);
			return;
		}
		if (way !== null && bare !== null) {
			takeCommand();
			way.take(() => restoreCommand(bare));
			return;
		}
		const taken = attachments.taken();
		if (taken.kind === 'failed') {
			note(intl.formatMessage(messages.attachmentBlocks));
			return;
		}
		if (taken.kind === 'reading') {
			attachments.whenRead(() => send(chosen));
			return;
		}
		let mode: ConversationSendMode | null = null;
		if (busy) mode = chosen !== null && modes.includes(chosen) ? chosen : (modes[0] ?? null);
		const message: ConversationOutgoingMessage = {
			attachments: taken.attachments,
			localId: globalThis.crypto.randomUUID(),
			mode,
			text: text.trim(),
		};
		host.outbox.sent(message);
		draft.drop();
		setText('');
		setCaret(0);
		setMentions(NO_MENTIONS);
		setRecall(null);
		setNotes([]);
		setStoppedQueue('none');
		attachments.clear();
		if (mode === 'after-turn') setQueueOpen(true);
		else host.followEnd();
		// The box that shows when the answer comes takes the message back, though the person may have
		// switched away and back since; once the box has gone, the draft it shows again takes it.
		const failed = (reason: string | null): void => {
			if (!host.outbox.putBack(message.localId, message.text)) draft.keep(message.text);
			note(failure(intl, intl.formatMessage(messages.notSent), reason));
		};
		deliver(message)
			.then((result) => {
				if (result.kind === 'failed') {
					failed(result.reason);
				} else if (result.kind === 'queued') {
					setQueueOpen(true);
					note(failure(intl, intl.formatMessage(messages.queuedInstead), result.reason), 'info');
				}
			})
			.catch(() => failed(null));
	});

	/** Recalls the message sent before the one recalled, or the last; false where ↑ only moves the caret. */
	const recallOlder = (at: number): boolean => {
		const continuing = recall !== null && text !== '' && text === recall.text;
		if (text !== '' && (!continuing || text.slice(0, at).includes('\n'))) return false;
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
			const mention = mentionAt(text, at, mentions, direction);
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
		if (files.length === 0) return;
		if (event.clipboardData.getData('text/plain') === '') event.preventDefault();
		attachments.add(files);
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
				reason = intl.formatMessage(messages.modeNotOffered, { agent: agentName(intl, source) });
			} else {
				reason = result.reason;
			}
			if (result.kind === 'stopped') {
				said = intl.formatMessage(
					result.freer ? messages.controlStoppedFreer : messages.controlStopped,
					{ stopped: nameOf(result.optionId), value },
				);
			}
			note(failure(intl, said, reason));
		};
		setControl(control.id, optionId)
			.then(settle)
			.catch(() => settle({ kind: 'failed', reason: null }));
	});
	const closeList = useMemoizedFn((control: ConversationControl) => {
		const { closeControl } = actions;
		if (closeControl === undefined) return;
		const failed = (reason: string | null): void =>
			note(failure(intl, intl.formatMessage(messages.modelListCloseFailed), reason));
		closeControl(control.id)
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason);
			})
			.catch(() => failed(null));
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
		const settle = (failed: boolean, reason: string | null): void => {
			setAutoAllowPending((current) => (current === choice ? null : current));
			if (failed) note(failure(intl, intl.formatMessage(messages.autoAllowFailed), reason));
		};
		setAutoAllow(choice)
			.then((result) =>
				settle(result.kind === 'failed', result.kind === 'failed' ? result.reason : null),
			)
			.catch(() => settle(true, null));
	});
	const toTerminal = useMemoizedFn(() => {
		const { switchToTerminal } = actions;
		if (switchToTerminal === undefined) return;
		const failed = (reason: string | null): void =>
			note(failure(intl, intl.formatMessage(messages.terminalFailed), reason));
		switchToTerminal()
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason);
			})
			.catch(() => failed(null));
	});
	const toggleUsage = useMemoizedFn(() => setUsageOpen((open) => !open));
	const toggleQueue = useMemoizedFn(() => setQueueOpen((open) => !open));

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
				else note(failure(intl, intl.formatMessage(failed), result.reason));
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
			change(message.text, message.text.length);
			attachments.restore(message.attachments);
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
			switchToTerminal: actions.switchToTerminal ?? null,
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
	useImperativeHandle(ref, () => ({ appendToDraft, focus, noteFailure, stop: requestStop }), [
		appendToDraft,
		focus,
		noteFailure,
		requestStop,
	]);

	let reason: string | null = null;
	// Where the reason is the Agent's terminal, the way there goes with it.
	let terminalWay = false;
	if (ended) reason = intl.formatMessage(messages.disabledEnded);
	else if (disconnected) reason = intl.formatMessage(messages.disabledDisconnected);
	else if (actions.send === undefined && subagent) {
		reason = intl.formatMessage(messages.disabledSubagent);
	} else if (actions.send === undefined) reason = intl.formatMessage(messages.disabledReplay);
	else if (waitsOn === 'question') reason = intl.formatMessage(messages.answerFirst);
	else if (waitsOn === 'step-above') reason = intl.formatMessage(messages.dealWithAbove);
	else if (waitsOn === 'terminal') {
		reason = intl.formatMessage(messages.waitingInTerminal);
		terminalWay = true;
	} else if (switches.underWay) {
		reason = intl.formatMessage(agentConversationNavigationMessages.switching);
	} else if (compacts) {
		if (busy) reason = intl.formatMessage(messages.compactWhenIdle);
	} else if (way !== null) {
		reason = way.held;
	} else if (command !== null) {
		reason = intl.formatMessage(messages.commandInTerminal, { command });
		terminalWay = true;
	} else if (busy && modes.length === 0 && filled) {
		reason = intl.formatMessage(messages.waitForTurn);
	}
	let terminalAction: { readonly label: string; readonly run: () => void } | null = null;
	if (terminalWay && actions.typeInTerminal !== undefined) {
		terminalAction = { label: intl.formatMessage(messages.typeHere), run: actions.typeInTerminal };
	} else if (terminalWay && actions.switchToTerminal !== undefined) {
		terminalAction = { label: intl.formatMessage(messages.switchToTerminal), run: toTerminal };
	}
	// The placeholder says what Enter does; where nothing can go, the reason above says why.
	let placeholder = '';
	const defaultMode = modes[0];
	if (!canType || actions.send === undefined || waitsOn !== null) placeholder = '';
	else if (!busy) {
		placeholder = intl.formatMessage(messages.placeholderIdle, { agent: agentName(intl, source) });
	} else if (defaultMode === undefined) placeholder = intl.formatMessage(messages.waitForTurn);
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
					clock={host.clock}
					notes={notes}
					openList={
						strayList === undefined
							? null
							: {
									close: controlList === null ? null : () => closeList(strayList),
									text: intl.formatMessage(messages.modelListOpenElsewhere, {
										agent: agentName(intl, source),
									}),
								}
					}
					stoppedQueue={stoppedQueue === 'shown' ? shownQueue.length : 0}
					stoppingSince={busy ? stopRequest.since : null}
					waitingFiles={attachments.waiting}
					onDismiss={dismissNote}
					onStopAgain={stopAgain}
					onTerminal={actions.switchToTerminal === undefined ? null : toTerminal}
				/>
				<div
					className={styles['box']}
					data-disabled={canType ? undefined : ''}
					data-dragging={dragging ? '' : undefined}
					onDragLeave={dragLeave}
					onDragOver={dragOver}
					onDrop={drop}
				>
					{suggestions.trigger === null ? null : (
						<SuggestionMenu
							highlight={highlight?.id ?? null}
							id={menuId}
							more={suggestions.more}
							optionId={elementId}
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
							{terminalAction === null ? null : (
								<Button size='xs' variant='ghost' onClick={terminalAction.run}>
									{terminalAction.label}
								</Button>
							)}
						</p>
					)}
					{attachments.items.length === 0 ? null : (
						<AttachmentStrip
							items={attachments.items}
							onRemove={attachments.remove}
							onRetry={attachments.retry}
						/>
					)}
					<ComposerInput
						describedBy={reason === null ? undefined : reasonId}
						disabled={!canType}
						inputRef={input}
						label={intl.formatMessage(messages.inputLabel, { agent: agentName(intl, source) })}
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
						<ControlBar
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
							onTerminal={actions.switchToTerminal === undefined ? null : toTerminal}
							onToggleUsage={toggleUsage}
						/>
						<SendControls
							busy={busy}
							canSend={canSend}
							canStop={canStop}
							filled={filled}
							modes={modes}
							stopKeys={conversationShortcutKeys('stop', host.ports.shortcutPlatform)}
							stopping={stopping || stopRequest.since !== null}
							onSend={send}
							onStop={requestStop}
						/>
					</div>
				</div>
				{usageOpen && usage !== null ? (
					<UsageDetails
						canCompact={canCompact}
						id={usageId}
						now={host.now}
						usage={usage}
						onCompact={actions.compact === undefined ? null : () => compact(false)}
					/>
				) : null}
			</div>
		</div>
	);
});
