import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type RefObject,
} from 'react';
import { flushSync } from 'react-dom';

import type { AgentConversation, ConversationToolStep } from '../../../../agent-conversation-model';
import { turnChanges, type TurnChanges } from '../../../../agent-conversation-policy';
import type { AskedChanges, ShownChanges } from '../../../ShownChanges';
import { giveListKeys } from '../utils/giveListKeys';

/** How wide a view shows the changes beside its conversation, in pixels; a narrower one over its list. */
const BESIDE = 1024;

interface ChangesPaneOptions {
	readonly changes: ShownChanges;
	/** The conversation as the list shows it. */
	readonly conversation: AgentConversation;
	readonly focusList: () => void;
	/** The view's root. */
	readonly frame: RefObject<HTMLElement | null>;
}

/** The pane of a turn's changes in a view, and how it opens and closes. */
interface ChangesPaneHandle {
	/** What the pane shows, and from where on; null while it does not show. */
	readonly shown: { readonly asked: AskedChanges; readonly told: TurnChanges } | null;
	/** Whether the pane stands beside the conversation; else it lies over its list. */
	readonly beside: boolean;
	/** The part of the pane that scrolls. */
	readonly room: RefObject<HTMLDivElement | null>;
	readonly close: () => void;
	/** Closes the pane for a key that means so, which it then takes. */
	readonly closeByKey: (event: KeyboardEvent<HTMLElement>) => void;
	/** Goes to the file before or after the one in sight, while the keys are in the pane; whether they are. */
	readonly toFile: (direction: 'next' | 'previous') => boolean;
	/** Shows a turn's changes from a file of theirs, a step's first, or their first on; whether they hold it. */
	readonly show: (turn: string | null, from: ConversationToolStep | string | null) => boolean;
	/** Has the list in sight, for what is to show in it. */
	readonly uncover: () => void;
}

/** What a turn of a conversation changed; null for a turn it does not hold, or one that changed nothing. */
function changesOf(conversation: AgentConversation, turn: string | null): TurnChanges | null {
	if (turn === null) return null;
	const entry = conversation.entries.find(({ id }) => id === turn);
	if (entry?.kind !== 'turn') return null;
	const told = turnChanges(entry, conversation.workspace);
	return told.files.length === 0 ? null : told;
}

/**
 * Shows what a turn changed in a pane, beside the conversation or over its list as the view has room.
 * The keys go into the pane where they came from the list, and back to the line that opened it once
 * it closes; what the person types stays in the input box.
 */
export function useChangesPane({
	changes,
	conversation,
	focusList,
	frame,
}: ChangesPaneOptions): ChangesPaneHandle {
	const asked = useSyncExternalStore(changes.subscribe, changes.asked);
	const [beside, setBeside] = useState(false);
	useLayoutEffect(() => {
		const element = frame.current;
		if (element === null) return undefined;
		const measure = (): void => setBeside(element.clientWidth >= BESIDE);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [frame]);
	const turn = asked?.turn ?? null;
	const told = useMemo(() => changesOf(conversation, turn), [conversation, turn]);
	// A turn that went, as the conversation went back to before it, takes its changes with it; one not
	// read yet, as while the record is still being read, has them to come.
	const [had, setHad] = useState<string | null>(null);
	if (told !== null && had !== turn) setHad(turn);
	const gone = turn !== null && told === null && had === turn;
	useEffect(() => {
		if (gone) changes.close();
	}, [changes, gone]);

	const room = useRef<HTMLDivElement>(null);
	/** What the pane was opened from, which takes the keys back. */
	const opener = useRef<HTMLElement | null>(null);
	const takesKeys = useRef(false);
	useLayoutEffect(() => {
		if (told === null || !takesKeys.current) return;
		takesKeys.current = false;
		giveListKeys(room.current);
	}, [asked, told]);
	const show = useMemoizedFn(
		(of: string | null, from: ConversationToolStep | string | null): boolean => {
			const files = changesOf(conversation, of)?.files;
			if (of === null || files === undefined) return false;
			let path: string | null = null;
			let change: number | null = null;
			if (typeof from === 'string') path = from;
			else if (from !== null) {
				for (const file of files) {
					const index = file.changes.findIndex((one) => from.changes.includes(one));
					if (index < 0) continue;
					path = file.path;
					change = index;
					break;
				}
				if (path === null) return false;
			}
			const { activeElement } = document;
			const from_ = activeElement instanceof HTMLElement ? activeElement : null;
			const inView = from_ !== null && frame.current?.contains(from_) === true;
			if (inView && room.current?.contains(from_) !== true && !from_.matches('textarea, input')) {
				opener.current = from_;
				// The pane that lies over the list hides what had the keys there.
				takesKeys.current = !beside || from_.matches(':focus-visible');
			}
			changes.show({ change, path, turn: of });
			return true;
		},
	);
	const close = useMemoizedFn(() => {
		const { activeElement, body } = document;
		const had_ = activeElement === body || room.current?.parentElement?.contains(activeElement);
		// The list takes no keys before it is in sight again.
		flushSync(() => changes.close());
		const back = opener.current;
		opener.current = null;
		if (had_ !== true) return;
		if (back?.isConnected === true) back.focus({ focusVisible: false, preventScroll: true });
		else focusList();
	});
	const closeByKey = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		const { altKey, ctrlKey, currentTarget, defaultPrevented, key, metaKey, shiftKey, target } =
			event;
		if (key !== 'Escape' || altKey || ctrlKey || metaKey || shiftKey || defaultPrevented) return;
		if (told === null || event.nativeEvent.isComposing) return;
		// A popup's keys come here too, though it stands elsewhere in the page.
		if (!(target instanceof Node) || !currentTarget.contains(target)) return;
		event.preventDefault();
		close();
	});
	const toFile = useMemoizedFn((direction: 'next' | 'previous'): boolean => {
		const pane = room.current?.parentElement;
		if (told === null || turn === null || pane?.contains(document.activeElement) !== true) {
			return false;
		}
		const at = told.files.findIndex(({ path }) => path === changes.fileOf(turn));
		const file = told.files[at + (direction === 'next' ? 1 : -1)];
		if (file !== undefined) changes.show({ change: null, path: file.path, turn });
		return true;
	});
	const uncover = useMemoizedFn(() => {
		if (!beside) changes.close();
	});
	return {
		beside,
		close,
		closeByKey,
		room,
		show,
		shown: asked === null || told === null ? null : { asked, told },
		toFile,
		uncover,
	};
}
