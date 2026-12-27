import { agentConversationPreviewMessages } from '@orchbee/i18n';

import type {
	AgentConversation,
	ConversationControl,
	ConversationControlOption,
	ConversationTurn,
	QueuedMessage,
} from '../agent-conversation-model';
import {
	AGENT_OWN_SETTING,
	type ConversationActionResult,
	type ConversationActions,
	type ConversationSnapshot,
	type ConversationStart,
} from '../agent-conversation-view';
import {
	scenarioAttach,
	scenarioDraft,
	scenarioQueueActions,
	scenarioSend,
	scenarioSetControl,
	scenarioSuggest,
} from './composer-scenario-agent';
import { antigravityControls, CAPABLE, cartConversation } from './composer-scenario-data';
import { scenarioEarlier } from './scenarioEarlier';
import type { PreviewScenario, ScenarioStage } from './preview-scenario';
import { approvalRequest, answeringActions, scenarioOption } from './request-scenario-kit';
import {
	DONE,
	scenarioActivity,
	scenarioAnswer,
	scenarioSnapshot,
	scenarioUserMessage,
} from './scenario-builders';

const messages = agentConversationPreviewMessages;
/** The made-up workspace's folder. */
const FOLDER = '/home/dev/projects/cart-demo';
/** How long each step of the made-up Agent's start takes. */
const STEP_MS = 1_400;

function option(id: string, original: string): ConversationControlOption {
	return {
		danger: false,
		description: null,
		fromNextMessage: false,
		id,
		original,
		unavailable: null,
	};
}

/** The made-up Antigravity CLI's modes, models and efforts before it starts, as it is set to itself. */
function startControls(): readonly ConversationControl[] {
	const control = (
		category: ConversationControl['category'],
		current: string,
		options: readonly ConversationControlOption[],
	): ConversationControl => ({
		category,
		current: { kind: 'option', optionId: current },
		id: category,
		groupLabel: null,
		list: null,
		lockedReason: null,
		options,
		state: 'ready',
	});
	return [
		control('mode', AGENT_OWN_SETTING, [
			option(AGENT_OWN_SETTING, AGENT_OWN_SETTING),
			option('accept-edits', 'accept-edits'),
			option('auto', 'auto'),
			option('plan', 'plan'),
		]),
		control('model', 'gemini-3.5-pro', [
			option('gemini-3.5-pro', 'Gemini 3.5 Pro'),
			option('gemini-3.5-flash', 'Gemini 3.5 Flash'),
			option('claude-opus-5.5', 'Claude Opus 5.5'),
		]),
		control('effort', 'high', [
			option('low', 'low'),
			option('medium', 'medium'),
			option('high', 'high'),
		]),
	];
}

const START: ConversationStart = {
	agent: 'antigravity',
	agents: ['antigravity', 'claude-code', 'codex'],
	folder: 'workspace',
	lastShown: null,
	progress: null,
	workspaceFolder: FOLDER,
	worktrees: true,
};

/** The conversation of a new Agent, nothing in it yet. */
function draftConversation(id: string, stage: ScenarioStage): AgentConversation {
	return { ...cartConversation(id, stage, { source: 'antigravity' }), entries: [], title: null };
}

function withStart(
	snapshot: ConversationSnapshot,
	progress: ConversationStart['progress'],
): ConversationSnapshot {
	const start = snapshot.start ?? START;
	return { ...snapshot, start: { ...start, progress } };
}

/** How the made-up Agent's start goes once the first message went. */
type StartPlan =
	| { readonly kind: 'asks' }
	| { readonly kind: 'delivers' }
	| { readonly kind: 'fails'; readonly reason: string };

/**
 * Starts the made-up Agent with the first message, which shows at once under a line that says how
 * the start goes: it delivers the message, asks first whether to trust the folder and delivers it
 * once answered, or fails, when the message goes back into the input box.
 */
function startSend(
	stage: ScenarioStage,
	plan: StartPlan,
): Pick<ConversationActions, 'answer' | 'dismiss' | 'send'> {
	let delivered: (() => void) | null = null;
	const deliver = (): void =>
		stage.after(STEP_MS / 2, () => {
			stage.update((snapshot) => withStart(snapshot, 'taking'));
			stage.after(STEP_MS / 2, () => delivered?.());
		});
	const answers = answeringActions(stage, deliver);
	// Once the Agent has started, it takes messages as any does.
	const started = scenarioSend(stage, { kind: 'taken' });
	return {
		...answers,
		send: (message) => {
			const { start } = stage.current();
			if (start === null || start === undefined) return started(message);
			// While it starts, a next message waits for the end of the first turn.
			if (start.progress !== null) return queued(stage, message);
			const sentAt = stage.now();
			const prompt = scenarioUserMessage('first:prompt', sentAt, message.text);
			const turn: ConversationTurn = {
				continued: false,
				durationMs: null,
				ending: null,
				id: 'first',
				items: [],
				kind: 'turn',
				prompt: { ...prompt, sending: { localId: message.localId, sentAt } },
				startedAt: sentAt,
				unrecognized: [],
			};
			stage.update((snapshot) =>
				withStart(
					{ ...snapshot, conversation: { ...snapshot.conversation, entries: [turn] } },
					'starting',
				),
			);
			return new Promise((resolve) => {
				if (plan.kind === 'fails') {
					stage.after(STEP_MS, () => {
						stage.update((snapshot) =>
							withStart(
								{ ...snapshot, conversation: { ...snapshot.conversation, entries: [] } },
								null,
							),
						);
						resolve({ kind: 'failed', reason: plan.reason });
					});
					return;
				}
				delivered = () => {
					const now = stage.now();
					// The Agent started: its own model and mode show, as it reports them.
					stage.update((snapshot) => ({
						...snapshot,
						activity: scenarioActivity('working', sentAt),
						autoAllow: 'off',
						controls: antigravityControls('default', {}),
						conversation: {
							...snapshot.conversation,
							entries: [{ ...turn, prompt }],
						},
						start: null,
					}));
					resolve(DONE);
					stage.after(STEP_MS * 2, () =>
						stage.update((snapshot) => ({
							...snapshot,
							activity: scenarioActivity('idle', null),
							conversation: {
								...snapshot.conversation,
								entries: [
									{
										...turn,
										durationMs: stage.now() - now,
										ending: 'completed',
										items: [
											scenarioAnswer(
												'first:answer',
												stage.now(),
												'The total is off because the discount is rounded before tax. I can round once, after tax, in `cart/totals.ts`.',
											),
										],
										prompt,
									},
								],
							},
						})),
					);
				};
				if (plan.kind === 'delivers') {
					stage.after(STEP_MS, deliver);
					return;
				}
				stage.after(STEP_MS, () =>
					stage.update((snapshot) => ({
						...withStart(snapshot, 'asking'),
						pending: [
							approvalRequest(
								'start-trust',
								{
									options: [
										scenarioOption('trust', 'trust', 'Yes, I trust this folder', {
											writesAgentConfig: true,
										}),
										scenarioOption('exit', 'trust-not', 'No, exit'),
									],
									subject: { kind: 'trust', path: FOLDER },
								},
								{ createdAt: stage.now(), cursor: 'trust' },
							),
						],
					})),
				);
			});
		},
	};
}

/** Queues `message` to go once the turn under way ends. */
function queued(
	stage: ScenarioStage,
	message: Parameters<ConversationActions['send']>[0],
): Promise<ConversationActionResult> {
	const sending = { localId: message.localId, sentAt: stage.now() };
	const entry: QueuedMessage = {
		attachments: message.attachments,
		canEdit: true,
		canRemove: true,
		canSendNow: false,
		delivery: 'after-turn',
		id: `queued-${message.localId}`,
		sending,
		text: message.text,
	};
	stage.update((snapshot) => ({ ...snapshot, queue: [...snapshot.queue, entry] }));
	return stage.reply(STEP_MS / 3, DONE).then((result) => {
		stage.update((snapshot) => ({
			...snapshot,
			queue: snapshot.queue.map((queuedEntry) =>
				queuedEntry.id === entry.id ? { ...queuedEntry, sending: null } : queuedEntry,
			),
		}));
		return result;
	});
}

/** Changes the made-up Agent's folder or Agent once a moment has passed. */
function chooseStart(stage: ScenarioStage): ConversationActions['chooseStart'] {
	return (choice) => {
		stage.after(STEP_MS / 3, () =>
			stage.update((snapshot) => {
				const start = snapshot.start ?? START;
				return {
					...snapshot,
					conversation: {
						...snapshot.conversation,
						source: choice.kind === 'agent' ? choice.agent : snapshot.conversation.source,
					},
					start:
						choice.kind === 'agent'
							? { ...start, agent: choice.agent }
							: { ...start, folder: choice.folder },
				};
			}),
		);
		return stage.reply(STEP_MS / 3, DONE);
	};
}

/** What the made-up Antigravity CLI showed last before it stopped. */
const EXITED: ConversationStart['lastShown'] = {
	ran: true,
	rows: [
		'Error: model "gemini-9-ultra" is not available for your account.',
		'Run `agy models` to see the models you can use.',
	],
};
const NEVER_RAN: ConversationStart['lastShown'] = {
	ran: false,
	rows: [
		"agy: The term 'agy' is not recognized as a name of a cmdlet, function, script file, or executable program.",
		'Check the spelling of the name, or if a path was included, verify that the path is correct and try again.',
	],
};

function startScenario(
	id: string,
	title: PreviewScenario['title'],
	plan: StartPlan,
	more: { readonly draft?: string; readonly lastShown?: ConversationStart['lastShown'] } = {},
): PreviewScenario {
	return {
		area: 'composer',
		id,
		start: (stage) => ({
			actions: {
				...scenarioDraft(more.draft ?? ''),
				...scenarioQueueActions(stage),
				...startSend(stage, plan),
				...scenarioEarlier(stage, draftConversation(id, stage), false),
				attach: scenarioAttach(stage),
				chooseStart: chooseStart(stage),
				setControl: scenarioSetControl(stage, null),
				suggest: scenarioSuggest(stage),
			},
			// An Agent that has not started has no state to show.
			snapshot: {
				...scenarioSnapshot(draftConversation(id, stage), scenarioActivity('idle', null), {
					autoAllow: null,
					capabilities: CAPABLE,
					controls: startControls(),
					start: { ...START, lastShown: more.lastShown ?? null },
				}),
				activity: null,
			},
		}),
		title,
	};
}

/** Scenarios of a new conversation before and as its Agent starts. */
export const startScenarios: readonly PreviewScenario[] = [
	startScenario('start-draft', messages.scenarioStartDraft, { kind: 'delivers' }),
	startScenario('start-trust', messages.scenarioStartTrust, { kind: 'asks' }),
	startScenario(
		'start-not-found',
		messages.scenarioStartNotFound,
		{ kind: 'fails', reason: 'Antigravity CLI didn’t start. See what the terminal showed' },
		{ draft: 'Find why the cart total is off by a cent.', lastShown: NEVER_RAN },
	),
	startScenario(
		'start-exited',
		messages.scenarioStartExited,
		{ kind: 'fails', reason: 'Antigravity CLI stopped before it took the message' },
		{ draft: 'Find why the cart total is off by a cent.', lastShown: EXITED },
	),
];
