import { agentOutOfReach } from '../agent-conversation-policy';
import type { ConversationActions, ConversationSnapshot } from '../agent-conversation-view';
import type {
	LiveConversationActivity,
	LiveConversationFeed,
	LiveTerminalActions,
} from './agent-conversation-live-contract';
import type { KeptConversation } from './KeptConversation';
import type { LiveRefused } from './live-interface-contract';
import type { LiveRecordFeed } from './LiveRecordFeed';
import { LiveWaits } from './LiveWaits';

/**
 * How long the conversation waits, once its record or its Agent's screen is read again, for the other
 * of the two, before it goes on without.
 */
const REST_MS = 1_500;
/** How long what the person does waits for that before they hear that it did not go. */
const ACT_MS = 10_000;

const NOT_READ: LiveRefused = { kind: 'refused', reason: 'unavailable' };

/**
 * What the Agent's own input box holds as far as the window knows: the text it knows there, `inBox`,
 * rather than one that has gone since.
 */
function agentDraft(
	then: ConversationSnapshot['agentDraft'],
	inBox: string | null,
): ConversationSnapshot['agentDraft'] {
	if (then === undefined) return undefined;
	if (inBox !== null) return { text: inBox };
	return then?.text === null ? then : null;
}

/**
 * The conversation as it showed last, as far as that can still stand where the Session sees the Agent
 * do something else `now`: a request goes unless the Agent waits, and all of what an Agent shows and
 * asks once nobody reaches it. What the next Ctrl+C does is told only as the Agent says it now.
 */
function standing(
	{ activity: then, snapshot: last }: KeptConversation,
	now: LiveConversationActivity,
	inBox: string | null,
): ConversationSnapshot {
	const snapshot = {
		...last,
		agentDraft: agentDraft(last.agentDraft, inBox),
		exitArmed: undefined,
	};
	if (now === then || snapshot.activity === null) return snapshot;
	const shown: ConversationSnapshot = {
		...snapshot,
		activity: { ...snapshot.activity, retry: null, state: now, stopping: false },
		pending: now === 'waiting' ? snapshot.pending : [],
	};
	if (!agentOutOfReach(now)) return shown;
	return {
		...shown,
		agentDraft: undefined,
		agentPage: null,
		agentStatusLine: null,
		queue: [],
		reviews: 0,
	};
}

/** `terminal`, whose every act waits until `read` says that the Agent's screen is read, or never goes. */
function actsOnceRead(
	terminal: LiveTerminalActions,
	read: () => Promise<boolean>,
): LiveTerminalActions {
	const once = async <Result>(act: () => Promise<Result>): Promise<LiveRefused | Result> =>
		(await read()) ? act() : NOT_READ;
	const { cancelSideQuestion, copyConversation, goBackTo } = terminal;
	return {
		actOnPage: (step) => once(() => terminal.actOnPage(step)),
		answer: (answer) => once(() => terminal.answer(answer)),
		cancelSideQuestion:
			cancelSideQuestion === null
				? null
				: (questionId) => once(() => cancelSideQuestion(questionId)),
		clearInput: () => once(() => terminal.clearInput()),
		closeControl: (controlId) => once(() => terminal.closeControl(controlId)),
		compact: () => once(() => terminal.compact()),
		copyConversation: copyConversation === null ? null : () => once(copyConversation),
		dismiss: (requestId) => once(() => terminal.dismiss(requestId)),
		editQueued: (messageId) => once(() => terminal.editQueued(messageId)),
		goBackTo:
			goBackTo === null ? null : (messageId, files) => once(() => goBackTo(messageId, files)),
		manageConversations: () => once(() => terminal.manageConversations()),
		newConversation: () => once(() => terminal.newConversation()),
		openControl: (controlId) => once(() => terminal.openControl(controlId)),
		removeQueued: (messageId) => once(() => terminal.removeQueued(messageId)),
		resume: (conversationId) => once(() => terminal.resume(conversationId)),
		send: (message) => once(() => terminal.send(message)),
		sendQueuedNow: (messageId) => once(() => terminal.sendQueuedNow(messageId)),
		setControl: (controlId, optionId) => once(() => terminal.setControl(controlId, optionId)),
		showBackground: (taskId) => once(() => terminal.showBackground(taskId)),
		stop: () => once(() => terminal.stop()),
		stopBackground: (taskId) => once(() => terminal.stopBackground(taskId)),
		takeHandedBack: (id) => terminal.takeHandedBack(id),
	};
}

/**
 * The feed of a conversation that shows again. It shows the conversation as it showed last until both
 * its record and its Agent's screen are read again, so that nothing of it comes in piece by piece, and
 * is `live` from then on. Nothing acts on the Agent on the ground of what was read before: what the
 * person does meanwhile waits for `live`, which takes it by the screen as it is.
 */
export class ReturningFeed implements LiveConversationFeed {
	readonly actions: Partial<ConversationActions>;
	readonly terminal: LiveTerminalActions | null;
	#activity: LiveConversationActivity;
	/** What shows until all is read again; null from then on. */
	#before: ConversationSnapshot | null;
	readonly #inBox: string | null;
	readonly #kept: KeptConversation;
	readonly #listeners = new Set<() => void>();
	readonly #live: LiveRecordFeed;
	#rest: ReturnType<typeof setTimeout> | null = null;
	/** The messages sent since, until each went or came back. */
	readonly #sending = new Set<Promise<unknown>>();
	readonly #waits = new LiveWaits();

	/** `inBox` is the text the Agent's own input box holds as the window last knew it; null for none. */
	constructor(
		live: LiveRecordFeed,
		kept: KeptConversation,
		activity: LiveConversationActivity,
		inBox: string | null,
	) {
		this.#activity = activity;
		this.#before = standing(kept, activity, inBox);
		this.#inBox = inBox;
		this.#kept = kept;
		this.#live = live;
		this.actions = live.actions;
		const { terminal } = live;
		if (terminal === null) this.terminal = null;
		else {
			const acts = actsOnceRead(terminal, () =>
				this.#waits.until(() => this.#before === null, ACT_MS),
			);
			this.terminal = {
				...acts,
				send: (message) => {
					const sent = acts.send(message);
					this.#sending.add(sent);
					void sent.finally(() => this.#sending.delete(sent));
					return sent;
				},
			};
		}
		live.subscribe(() => {
			if (this.#before === null) this.#changed();
		});
	}

	/** The conversation as the window kept it, while it still shows so; null once all is read again. */
	get before(): KeptConversation | null {
		return this.#before === null ? null : this.#kept;
	}

	readonly current = (): ConversationSnapshot => this.#before ?? this.#live.current();

	readonly now = (): number => this.#live.now();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Takes what the Session observes the Agent doing now. */
	setActivity(activity: LiveConversationActivity): void {
		if (this.#before === null || activity === this.#activity) return;
		this.#activity = activity;
		this.#before = standing(this.#kept, activity, this.#inBox);
		this.#changed();
	}

	/** Takes how much is read again: `some` of it, the record or the screen, or `all`. */
	read(much: 'all' | 'some'): void {
		if (this.#before === null) return;
		if (much === 'some') {
			this.#rest ??= setTimeout(() => this.#goOn(), REST_MS);
			return;
		}
		this.#goOn();
	}

	/** Settles once what was sent before all was read went or came back; null for nothing. */
	sending(): Promise<unknown> | null {
		return this.#sending.size === 0 ? null : Promise.allSettled(this.#sending);
	}

	dispose(): void {
		if (this.#rest !== null) clearTimeout(this.#rest);
		this.#rest = null;
		this.#waits.end();
		this.#listeners.clear();
	}

	/** Shows the conversation as it is from now on. */
	#goOn(): void {
		if (this.#rest !== null) clearTimeout(this.#rest);
		this.#rest = null;
		this.#before = null;
		this.#changed();
		this.#waits.look();
	}

	#changed(): void {
		for (const listener of this.#listeners) listener();
	}
}
