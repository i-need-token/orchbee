import type {
	AgentConversation,
	ConversationActivity,
	ConversationAttachment,
	ConversationControl,
	ConversationControlList,
	ConversationEntry,
	ConversationSending,
	ConversationSuggestion,
	ConversationTurn,
	ConversationUserMessage,
	QueuedMessage,
} from '../agent-conversation-model';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationAttachResult,
	ConversationElsewhere,
	ConversationOutgoingMessage,
	ConversationSnapshot,
	ConversationUnsentDraft,
} from '../agent-conversation-view';
import type { ScenarioStage } from './preview-scenario';
import { DONE, scenarioAnswer, scenarioUserMessage } from './scenario-builders';

/** How long the made-up Agent takes to confirm what the person does. */
const CONFIRM_MS = 600;
/** How long it takes to answer a message once it took it. */
const ANSWER_MS = 2_500;
/** How long it takes to compact what came before. */
const COMPACT_MS = 12_000;
/** How long it takes to start again once it exited. */
const REOPEN_MS = 4_000;
/** How long it takes to change a setting. */
const SWITCH_MS = 900;
/** How long each quarter of a file takes to read. */
const READ_STEP_MS = 350;

/** What happens to a message the person sends: the Agent takes it, says it did not, or never answers. */
export type ScenarioSendOutcome =
	| { readonly kind: 'failed'; readonly afterMs: number; readonly reason: string }
	| { readonly kind: 'taken' }
	| { readonly kind: 'unanswered' };

/** An answer that never comes, as from an Agent that stopped responding. */
function never<Value>(): Promise<Value> {
	return new Promise<Value>(() => undefined);
}

function busy(activity: ConversationActivity | null): boolean {
	return activity?.state === 'working' || activity?.state === 'waiting';
}

function lastTurn(snapshot: ConversationSnapshot): ConversationTurn | null {
	const last = snapshot.conversation.entries.at(-1);
	return last?.kind === 'turn' ? last : null;
}

/** `snapshot` with its last turn changed by `change`. */
function withLastTurn(
	snapshot: ConversationSnapshot,
	change: (turn: ConversationTurn) => ConversationTurn,
): ConversationSnapshot {
	const { entries } = snapshot.conversation;
	const turn = lastTurn(snapshot);
	if (turn === null) return snapshot;
	return {
		...snapshot,
		conversation: { ...snapshot.conversation, entries: [...entries.slice(0, -1), change(turn)] },
	};
}

function withEntries(
	snapshot: ConversationSnapshot,
	entries: readonly ConversationEntry[],
): ConversationSnapshot {
	return { ...snapshot, conversation: { ...snapshot.conversation, entries } };
}

function sentMessage(
	id: string,
	message: ConversationOutgoingMessage,
	sending: ConversationSending,
	via: ConversationUserMessage['via'],
): ConversationUserMessage {
	return {
		...scenarioUserMessage(id, sending.sentAt, message.text),
		files: message.attachments.filter(({ kind }) => kind === 'file').map(({ name }) => name),
		images: message.attachments
			.filter(({ kind }) => kind === 'image')
			.map(({ name }) => ({ kind: 'file', path: name })),
		sending,
		via,
	};
}

/** The turn under way ended as `ending`, at `now`. */
function ended(
	turn: ConversationTurn,
	ending: 'completed' | 'interrupted',
	now: number,
): ConversationTurn {
	return {
		...turn,
		durationMs: turn.startedAt === null ? null : now - turn.startedAt,
		ending,
		items: turn.items.map((item) =>
			item.kind === 'assistant-message' && item.writing ? { ...item, writing: false } : item,
		),
	};
}

function idle(snapshot: ConversationSnapshot): ConversationSnapshot {
	const { activity } = snapshot;
	return {
		...snapshot,
		activity:
			activity === null
				? null
				: {
						...activity,
						compactingSince: null,
						retry: null,
						state: 'idle',
						stopping: false,
						turnStartedAt: null,
					},
	};
}

function working(snapshot: ConversationSnapshot, startedAt: number): ConversationSnapshot {
	const { activity } = snapshot;
	return {
		...snapshot,
		activity:
			activity === null
				? null
				: {
						...activity,
						retry: null,
						state: 'working',
						stopping: false,
						turnStartedAt: startedAt,
					},
	};
}

/** Where a message the Agent has not confirmed stands: which entry holds it. */
type Placed =
	| { readonly kind: 'item'; readonly id: string }
	| { readonly kind: 'queue'; readonly id: string }
	| { readonly kind: 'turn'; readonly id: string };

/** `snapshot` with the message no longer waiting for the Agent, which took it. */
function confirmed(snapshot: ConversationSnapshot, placed: Placed): ConversationSnapshot {
	switch (placed.kind) {
		case 'queue':
			return {
				...snapshot,
				queue: snapshot.queue.map((entry) =>
					entry.id === placed.id ? { ...entry, sending: null } : entry,
				),
			};
		case 'item':
			return withLastTurn(snapshot, (turn) => ({
				...turn,
				items: turn.items.map((item) =>
					item.id === placed.id && item.kind === 'user-message' ? { ...item, sending: null } : item,
				),
			}));
		case 'turn':
			return withLastTurn(snapshot, (turn) =>
				turn.id === placed.id && turn.prompt !== null
					? { ...turn, prompt: { ...turn.prompt, sending: null } }
					: turn,
			);
	}
}

/** `snapshot` without the message the Agent did not take. */
function withdrawn(snapshot: ConversationSnapshot, placed: Placed): ConversationSnapshot {
	switch (placed.kind) {
		case 'queue':
			return { ...snapshot, queue: snapshot.queue.filter(({ id }) => id !== placed.id) };
		case 'item':
			return withLastTurn(snapshot, (turn) => ({
				...turn,
				items: turn.items.filter(({ id }) => id !== placed.id),
			}));
		case 'turn':
			return idle(
				withEntries(
					snapshot,
					snapshot.conversation.entries.filter(({ id }) => id !== placed.id),
				),
			);
	}
}

/**
 * Sends as a made-up Claude Code would: an idle Agent starts a turn with the message and answers it;
 * a busy one queues it, takes it into the turn under way, or stops and starts again, as the person
 * chose. `outcome` decides whether it confirms, fails, or never answers.
 */
export function scenarioSend(
	stage: ScenarioStage,
	outcome: ScenarioSendOutcome,
): ConversationActions['send'] {
	let serial = 0;
	return (message) => {
		serial += 1;
		const sending: ConversationSending = { localId: message.localId, sentAt: stage.now() };
		const id = `sent-${String(serial)}`;
		let placed: Placed;
		const current = stage.current();
		if (busy(current.activity) && message.mode === 'after-turn') {
			placed = { id, kind: 'queue' };
			const queued: QueuedMessage = {
				attachments: message.attachments,
				canEdit: true,
				canRemove: true,
				canSendNow: true,
				delivery: 'after-turn',
				id,
				sending,
				text: message.text,
			};
			stage.update((snapshot) => ({ ...snapshot, queue: [...snapshot.queue, queued] }));
		} else if (busy(current.activity) && message.mode === 'into-turn') {
			placed = { id, kind: 'item' };
			stage.update((snapshot) =>
				withLastTurn(snapshot, (turn) => ({
					...turn,
					items: [...turn.items, sentMessage(id, message, sending, 'queued')],
				})),
			);
		} else {
			placed = { id, kind: 'turn' };
			const turn: ConversationTurn = {
				continued: false,
				durationMs: null,
				ending: null,
				id,
				items: [],
				kind: 'turn',
				prompt: sentMessage(`${id}:prompt`, message, sending, 'typed'),
				startedAt: sending.sentAt,
				unrecognized: [],
			};
			stage.update((snapshot) => {
				const stopped = busy(snapshot.activity)
					? withLastTurn(snapshot, (last) => ended(last, 'interrupted', sending.sentAt))
					: snapshot;
				return working(
					withEntries(stopped, [...stopped.conversation.entries, turn]),
					sending.sentAt,
				);
			});
		}
		switch (outcome.kind) {
			case 'unanswered':
				return never();
			case 'failed':
				return stage
					.reply(outcome.afterMs, { kind: 'failed', reason: outcome.reason } as const)
					.then((result) => {
						stage.update((snapshot) => withdrawn(snapshot, placed));
						return result;
					});
			case 'taken':
				return stage.reply(CONFIRM_MS, DONE).then((result) => {
					stage.update((snapshot) => confirmed(snapshot, placed));
					if (placed.kind === 'turn') answerLater(stage, placed.id);
					return result;
				});
		}
	};
}

/**
 * Refuses each message for a long text the made-up Agent's own input box holds, which shows only in
 * part, with the way to discard it, which does once a moment has passed; from then on it sends as
 * `send` does.
 */
export function scenarioHeldDraft(
	stage: ScenarioStage,
	send: ConversationActions['send'],
): ConversationActions['send'] {
	let held = true;
	const clearDraft = (): Promise<ConversationActionResult> =>
		stage.reply(CONFIRM_MS, DONE).then((result) => {
			held = false;
			stage.update((snapshot) => ({ ...snapshot, agentDraft: null }));
			return result;
		});
	return (message) =>
		held
			? stage.reply(CONFIRM_MS, {
					cause: 'agent-draft',
					clearDraft,
					kind: 'failed',
					reason: 'a long text before it was never sent, and only part of it can be read here',
				} as const)
			: send(message);
}

/** Answers the turn the Agent started, and ends it, once a moment has passed. */
function answerLater(stage: ScenarioStage, turnId: string): void {
	stage.after(ANSWER_MS, () =>
		stage.update((snapshot) => {
			const turn = lastTurn(snapshot);
			if (turn?.id !== turnId || turn.ending !== null) return snapshot;
			const now = stage.now();
			const answer = scenarioAnswer(
				`${turnId}:answer`,
				now,
				'Done. The totals now round once, after tax, and the cart tests pass.',
			);
			return idle(
				withLastTurn(snapshot, (last) =>
					ended({ ...last, items: [...last.items, answer] }, 'completed', now),
				),
			);
		}),
	);
}

/** Stops the turn under way once a moment has passed, leaving the queue as it is; or never answers. */
export function scenarioStop(stage: ScenarioStage, answers: boolean): ConversationActions['stop'] {
	return () => {
		if (!answers) return never();
		return stage.reply(CONFIRM_MS, DONE).then((result) => {
			stage.update((snapshot) =>
				idle(withLastTurn(snapshot, (turn) => ended(turn, 'interrupted', stage.now()))),
			);
			return result;
		});
	};
}

/** Starts the made-up Agent that exited again, in the same conversation. */
export function scenarioReopen(stage: ScenarioStage): ConversationActions['reopen'] {
	return () => {
		stage.update((snapshot) =>
			snapshot.activity === null
				? snapshot
				: { ...snapshot, activity: { ...snapshot.activity, state: 'opening' } },
		);
		return stage.reply(REOPEN_MS, DONE).then((result) => {
			stage.update(idle);
			return result;
		});
	};
}

/** Compacts what came before in a turn of its own, as the command that asks for it does. */
export function scenarioCompact(stage: ScenarioStage): ConversationActions['compact'] {
	let serial = 0;
	return () => {
		serial += 1;
		const id = `compact-${String(serial)}`;
		const startedAt = stage.now();
		const turn: ConversationTurn = {
			continued: false,
			durationMs: null,
			ending: null,
			id,
			items: [],
			kind: 'turn',
			prompt: { ...scenarioUserMessage(`${id}:prompt`, startedAt, '/compact'), via: 'command' },
			startedAt,
			unrecognized: [],
		};
		stage.update((snapshot) => {
			const next = working(
				withEntries(snapshot, [...snapshot.conversation.entries, turn]),
				startedAt,
			);
			return next.activity === null
				? next
				: { ...next, activity: { ...next.activity, compactingSince: startedAt } };
		});
		stage.after(COMPACT_MS, () =>
			stage.update((snapshot) => {
				const last = lastTurn(snapshot);
				if (last?.id !== id || last.ending !== null) return snapshot;
				const compacted = withLastTurn(snapshot, (one) => ended(one, 'completed', stage.now()));
				const separator: ConversationEntry = {
					compaction: {
						summary: {
							kind: 'inline',
							text: 'The cart rounds once, after tax, and a test covers it.',
						},
						tokensAfter: null,
						tokensBefore: null,
						trigger: 'manual',
					},
					id: `${id}:done`,
					kind: 'separator',
					origin: null,
					separator: 'compaction',
					settings: [],
					time: stage.now(),
					turns: [],
				};
				return idle(withEntries(compacted, [...compacted.conversation.entries, separator]));
			}),
		);
		return stage.reply(CONFIRM_MS, DONE);
	};
}

/**
 * Goes to a conversation with nothing in it yet and from there back to `previous`, each once a moment
 * has passed.
 */
export function scenarioConversations(
	stage: ScenarioStage,
	previous: AgentConversation,
): Pick<ConversationActions, 'newConversation' | 'previousConversation'> {
	const goTo = (conversation: AgentConversation) => (): Promise<ConversationActionResult> => {
		stage.after(CONFIRM_MS, () => stage.update((snapshot) => ({ ...snapshot, conversation })));
		return stage.reply(CONFIRM_MS, DONE);
	};
	return {
		newConversation: goTo({ ...previous, entries: [], title: null }),
		previousConversation: goTo(previous),
	};
}

/**
 * Made-up earlier conversations of the cart project, the newest first, as long ago as each says: one
 * is open in another tab, which this page has none of to go to, and one outside the application.
 */
const EARLIER: readonly {
	readonly id: string;
	readonly title: string | null;
	readonly ago: number;
	readonly open?: ConversationElsewhere;
}[] = [
	{
		ago: 5 * 60_000,
		id: 'earlier-coupons',
		open: { show: () => false },
		title: 'Coupons that make the total negative',
	},
	{
		ago: 3 * 3_600_000,
		id: 'earlier-tax',
		open: { show: null },
		title: 'Round the tax per line, not per order',
	},
	{ ago: 26 * 3_600_000, id: 'earlier-untitled', title: null },
	{ ago: 3 * 86_400_000, id: 'earlier-currency', title: 'Show prices in the shopper’s currency' },
	{ ago: 9 * 86_400_000, id: 'earlier-tests', title: 'Speed up the checkout tests' },
	{ ago: 40 * 86_400_000, id: 'earlier-refunds', title: 'Refund part of an order' },
];

/**
 * Lists the Agent's earlier conversations once a moment has passed, the first time failing where
 * `failsFirst`, with the one under way among them as a Session lists it, and goes to the one picked
 * once another moment has passed, with nothing in it but its title. The page to manage them on does
 * not open.
 */
export function scenarioEarlier(
	stage: ScenarioStage,
	current: AgentConversation,
	failsFirst: boolean,
): Pick<
	ConversationActions,
	'earlierConversations' | 'manageConversations' | 'resumeConversation' | 'returnToConversation'
> {
	let lists = 0;
	const goTo = (conversationId: string): Promise<ConversationActionResult> => {
		const title = EARLIER.find(({ id }) => id === conversationId)?.title ?? null;
		stage.after(CONFIRM_MS, () =>
			stage.update((snapshot) => ({
				...snapshot,
				conversation: { ...current, entries: [], id: conversationId, title },
			})),
		);
		return stage.reply(CONFIRM_MS, DONE);
	};
	return {
		earlierConversations: () => {
			lists += 1;
			if (failsFirst && lists === 1) return stage.reply(CONFIRM_MS, null);
			const now = stage.now();
			return stage.reply(CONFIRM_MS, {
				conversations: [
					{ id: current.id, lastActive: now, open: null, title: current.title },
					...EARLIER.map(({ ago, id, open = null, title }) => ({
						id,
						lastActive: now - ago,
						open,
						title,
					})),
				],
				more: true,
			});
		},
		manageConversations: () => stage.reply(CONFIRM_MS, DONE),
		resumeConversation: goTo,
		returnToConversation: goTo,
	};
}

/** The Agent's draft, which it keeps while the scenario shows. */
export function scenarioDraft(
	initial: string,
): Pick<ConversationActions, 'readDraft' | 'writeDraft'> {
	let draft: ConversationUnsentDraft = { over: null, text: initial };
	return {
		readDraft: () => Promise.resolve(draft),
		writeDraft: (written) => {
			draft = written;
			return Promise.resolve(DONE);
		},
	};
}

function optionOf(control: ConversationControl, optionId: string) {
	return control.options?.find(({ id }) => id === optionId);
}

/** Puts a setting in a state, and at another value where one is given. */
function changeControl(
	stage: ScenarioStage,
	controlId: string,
	state: ConversationControl['state'],
	value: ConversationControl['current'] | null,
): void {
	stage.update((snapshot) => ({
		...snapshot,
		controls: snapshot.controls.map((control) =>
			control.id === controlId ? { ...control, current: value ?? control.current, state } : control,
		),
	}));
}

/**
 * Opens and closes the Agent's own `list` of its models, and takes a model or an effort from it, each
 * once a moment has passed, as Antigravity CLI does.
 */
export function scenarioModelList(
	stage: ScenarioStage,
	list: ConversationControlList,
): Pick<ConversationActions, 'closeControl' | 'openControl' | 'setControl'> {
	const others = scenarioSetControl(stage, null);
	let shown = list;
	const show = (now: ConversationControl['list'], name: string | null): void =>
		stage.update((snapshot) => ({
			...snapshot,
			controls: snapshot.controls.map((control) =>
				control.list === null
					? control
					: {
							...control,
							current: name === null ? control.current : { kind: 'other', name },
							list: now,
						},
			),
		}));
	return {
		closeControl: () =>
			stage.reply(CONFIRM_MS, DONE).then((result) => {
				show('closed', null);
				return result;
			}),
		openControl: () =>
			stage.reply(CONFIRM_MS, DONE).then((result) => {
				show(shown, null);
				return result;
			}),
		setControl: (controlId, optionId) => {
			if (controlId !== 'model') return others(controlId, optionId);
			return stage.reply(SWITCH_MS, DONE).then((result) => {
				const effort = shown.efforts?.options.some(({ id }) => id === optionId) ?? false;
				const current = effort ? shown.current : optionId;
				const efforts =
					shown.efforts === null || !effort
						? shown.efforts
						: { ...shown.efforts, current: optionId };
				shown = { ...shown, current, efforts };
				show('closed', [current, efforts?.current].filter(Boolean).join(' · '));
				return result;
			});
		},
	};
}

/** Leaves a setting partway, at an option that asks the person less than before, and says why. */
export function scenarioControlStops(
	stage: ScenarioStage,
	optionId: string,
	reason: string,
): ConversationActions['setControl'] {
	return (controlId) => {
		changeControl(stage, controlId, 'switching', null);
		return stage
			.reply(SWITCH_MS, { freer: true, kind: 'stopped' as const, optionId, reason })
			.then((answer) => {
				changeControl(stage, controlId, 'ready', { kind: 'option', optionId });
				return answer;
			});
	};
}

/**
 * Changes a setting once a moment has passed and marks the change between turns; or, where `failure`
 * gives a reason, keeps the value and says why.
 */
export function scenarioSetControl(
	stage: ScenarioStage,
	failure: string | null,
): ConversationActions['setControl'] {
	return (controlId, optionId) => {
		changeControl(stage, controlId, 'switching', null);
		const result: ConversationActionResult =
			failure === null ? DONE : { kind: 'failed', reason: failure };
		return stage.reply(SWITCH_MS, result).then((answer) => {
			if (answer.kind === 'failed') {
				changeControl(stage, controlId, 'ready', null);
				return answer;
			}
			changeControl(stage, controlId, 'ready', { kind: 'option', optionId });
			stage.update((snapshot) => {
				const control = snapshot.controls.find(({ id }) => id === controlId);
				const option = control === undefined ? undefined : optionOf(control, optionId);
				if (control === undefined || option === undefined) return snapshot;
				const separator: ConversationEntry = {
					compaction: null,
					id: `settings-${String(stage.now())}`,
					kind: 'separator',
					origin: null,
					separator: 'settings',
					settings: [{ category: control.category, value: option.original }],
					time: stage.now(),
					turns: [],
				};
				return withEntries(snapshot, [...snapshot.conversation.entries, separator]);
			});
			return answer;
		});
	};
}

/** Takes a queued message out of the queue once a moment has passed, to edit, to drop, or to send now. */
export function scenarioQueueActions(
	stage: ScenarioStage,
): Pick<ConversationActions, 'editQueued' | 'removeQueued' | 'sendQueuedNow' | 'takeHandedBack'> {
	const take = (
		messageId: string,
		way: 'drop' | 'edit' | 'send',
	): Promise<ConversationActionResult> =>
		stage.reply(CONFIRM_MS, DONE).then((result) => {
			stage.update((snapshot) => {
				const message = snapshot.queue.find(({ id }) => id === messageId);
				const queue = snapshot.queue.filter(({ id }) => id !== messageId);
				if (way === 'drop' || message === undefined) return { ...snapshot, queue };
				if (way === 'edit') {
					const back = { asked: true, id: `back-${message.id}`, text: message.text };
					return { ...snapshot, handedBack: [...(snapshot.handedBack ?? []), back], queue };
				}
				const item: ConversationUserMessage = {
					...scenarioUserMessage(message.id, stage.now(), message.text),
					via: 'queued',
				};
				return withLastTurn({ ...snapshot, queue }, (turn) => ({
					...turn,
					items: [...turn.items, item],
				}));
			});
			return result;
		});
	return {
		editQueued: (messageId) => take(messageId, 'edit'),
		removeQueued: (messageId) => take(messageId, 'drop'),
		sendQueuedNow: (messageId) => take(messageId, 'send'),
		takeHandedBack: (id) =>
			stage.update((snapshot) => ({
				...snapshot,
				handedBack: snapshot.handedBack?.filter((back) => back.id !== id),
			})),
	};
}

/** The files the made-up editor has open, which the Agent lists first. */
const OPEN_FILES: readonly ConversationSuggestion[] = [
	{
		description: null,
		group: null,
		hint: null,
		id: 'open-summary',
		insert: '@src/cart/CartSummary.tsx',
		kind: 'file',
		name: 'src/cart/CartSummary.tsx',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'open-totals',
		insert: '@src/cart/totals.ts',
		kind: 'file',
		name: 'src/cart/totals.ts',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'open-checkout',
		insert: '@src/checkout/CheckoutPage.tsx',
		kind: 'file',
		name: 'src/checkout/CheckoutPage.tsx',
	},
];

/** The rest of the made-up project, which a search of its files finds later. */
const PROJECT_FILES: readonly ConversationSuggestion[] = [
	{
		description: null,
		group: null,
		hint: null,
		id: 'folder-cart',
		insert: '@src/cart',
		kind: 'folder',
		name: 'src/cart',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'file-totals-test',
		insert: '@src/cart/totals.test.ts',
		kind: 'file',
		name: 'src/cart/totals.test.ts',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'file-discounts',
		insert: '@src/cart/discounts.ts',
		kind: 'file',
		name: 'src/cart/discounts.ts',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'file-shipping',
		insert: '@src/checkout/shipping.ts',
		kind: 'file',
		name: 'src/checkout/shipping.ts',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'file-rounding',
		insert: '@docs/cart-rounding.md',
		kind: 'file',
		name: 'docs/cart-rounding.md',
	},
	{
		description: null,
		group: null,
		hint: null,
		id: 'file-package',
		insert: '@package.json',
		kind: 'file',
		name: 'package.json',
	},
];

/**
 * The Agent's commands the conversation has no part of its own for: two of the Agent's, one the person
 * wrote, and a skill. The view offers compacting, a new conversation and the rest by itself.
 */
const COMMANDS: readonly ConversationSuggestion[] = [
	{
		description: 'Review the changes on this branch',
		group: 'agent',
		hint: null,
		id: 'command-review',
		insert: '/review',
		kind: 'command',
		name: 'review',
	},
	{
		description: 'Write notes for this project that every conversation reads',
		group: 'agent',
		hint: null,
		id: 'command-init',
		insert: '/init',
		kind: 'command',
		name: 'init',
	},
	{
		description: 'Fix the issue with the number given, then open a pull request',
		group: 'yours',
		hint: '[issue number]',
		id: 'command-fix-issue',
		insert: '/fix-issue',
		kind: 'command',
		name: 'fix-issue',
	},
	{
		description: 'Write release notes from the changes since the last tag',
		group: 'skill',
		hint: null,
		id: 'command-release-notes',
		insert: '/release-notes',
		kind: 'command',
		name: 'release-notes',
	},
];

function matching(
	suggestions: readonly ConversationSuggestion[],
	query: string,
): ConversationSuggestion[] {
	const needle = query.toLowerCase();
	return suggestions.filter(({ name }) => name.toLowerCase().includes(needle));
}

/**
 * Lists files after `@` in two batches, the open files first and the project's later, and the
 * Agent's commands after `/` at once.
 */
export function scenarioSuggest(stage: ScenarioStage): ConversationActions['suggest'] {
	return (trigger, query, receive) => {
		let live = true;
		const send = (ms: number, suggestions: ConversationSuggestion[], more: boolean): void =>
			stage.after(ms, () => {
				if (live) receive({ more, suggestions });
			});
		if (trigger === '/') send(120, matching(COMMANDS, query), false);
		else {
			send(150, matching(OPEN_FILES, query), true);
			send(1_200, matching(PROJECT_FILES, query), false);
		}
		return () => {
			live = false;
		};
	};
}

/**
 * Reads a file a quarter at a time. The first file read fails halfway, and reads once tried again;
 * an archive the Agent does not take.
 */
export function scenarioAttach(
	stage: ScenarioStage,
	folder: string | null = null,
): ConversationActions['attach'] {
	let reads = 0;
	return (file, progress) => {
		reads += 1;
		const failsHalfway = reads === 1;
		if (file.name.endsWith('.zip')) {
			return stage.reply<ConversationAttachResult>(READ_STEP_MS, {
				kind: 'refused',
				reason: 'Archives are not read; attach the files inside',
			});
		}
		return new Promise((resolve) => {
			const step = (share: number): void =>
				stage.after(READ_STEP_MS, () => {
					if (failsHalfway && share >= 0.5) {
						resolve({ kind: 'failed', reason: 'The file changed while it was read' });
						return;
					}
					if (share < 1) {
						progress(share);
						step(share + 0.25);
						return;
					}
					const attachment: ConversationAttachment = {
						bytes: file.size,
						id: `attachment-${String(reads)}`,
						kind: file.type.startsWith('image/') ? 'image' : 'file',
						name: file.name,
						path: folder === null ? null : `${folder}\\${String(reads)}-${file.name}`,
					};
					resolve({ attachment, kind: 'done' });
				});
			step(0.25);
		});
	};
}

/** Changes Orchbee's auto-allow once a moment has passed. */
export function scenarioSetAutoAllow(stage: ScenarioStage): ConversationActions['setAutoAllow'] {
	return (choice) =>
		stage.reply(CONFIRM_MS, DONE).then((result) => {
			stage.update((snapshot) => ({ ...snapshot, autoAllow: choice }));
			return result;
		});
}

/** Stops a background task once a moment has passed. */
export function scenarioStopBackground(
	stage: ScenarioStage,
): ConversationActions['stopBackground'] {
	return (taskId) =>
		stage.reply(CONFIRM_MS, DONE).then((result) => {
			stage.update((snapshot) => ({
				...snapshot,
				background: snapshot.background.filter(({ id }) => id !== taskId),
			}));
			return result;
		});
}
