import {
	agentConversationPreviewMessages,
	workbenchMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentConversation,
	ConversationActivity,
	ConversationError,
	ConversationNotice,
} from '../agent-conversation-model';
import type { ConversationActions, ConversationSnapshot } from '../agent-conversation-view';
import {
	scenarioAttach,
	scenarioCompact,
	scenarioControlStops,
	scenarioConversations,
	scenarioDraft,
	scenarioEarlier,
	scenarioHeldDraft,
	scenarioModelList,
	scenarioQueueActions,
	scenarioSend,
	scenarioSetAutoAllow,
	scenarioSetControl,
	scenarioStop,
	scenarioStopBackground,
	scenarioSuggest,
} from './composer-scenario-agent';
import {
	ANTIGRAVITY_MODELS,
	antigravityControls,
	backgroundTasks,
	CAPABLE,
	cartConversation,
	claudeControls,
	codexControls,
	queuedMessage,
} from './composer-scenario-data';
import type {
	PreviewScenario,
	PreviewScenarioArea,
	ScenarioIsland,
	ScenarioStage,
} from './preview-scenario';
import {
	scenarioActivity,
	scenarioSnapshot,
	scenarioTurn,
	scenarioUserMessage,
} from './scenario-builders';

const MINUTE = 60_000;
const messages = agentConversationPreviewMessages;

/** How the made-up Agent stands, and what the person sees of it beyond the conversation. */
interface ComposerSetup {
	readonly conversation: AgentConversation;
	readonly activity: ConversationActivity;
	readonly snapshot?: Partial<Omit<ConversationSnapshot, 'activity' | 'conversation'>>;
	/** The Agent's draft, which the input box shows when the scenario starts. */
	readonly draft?: string;
	/** What the Agent does otherwise than take everything at once. */
	readonly actions?: Partial<ConversationActions>;
	/** What the Agent draws itself, which the conversation shows in its place for it. */
	readonly island?: ScenarioIsland;
}

/** A made-up question of the Agent's that the conversation cannot show yet, as the Agent draws it. */
const TRUST_ROWS: readonly string[] = [
	'╭────────────────────────────────────────────────────────╮',
	'│ Do you trust the files in this folder?                 │',
	'│                                                        │',
	'│   ~/work/cart-demo                                     │',
	'│                                                        │',
	'│ The agent may read, change and run the files here.     │',
	'│                                                        │',
	'│ > 1. Yes, trust this folder                            │',
	'│   2. No, leave                                         │',
	'╰────────────────────────────────────────────────────────╯',
];

/** The Agent's own input box, as it draws it, with what the person started typing in it. */
const INPUT_ROWS: readonly string[] = [
	'╭────────────────────────────────────────────────────────╮',
	'│ > Check the coupon path too                            │',
	'╰────────────────────────────────────────────────────────╯',
];

/** The actions of a made-up Claude Code that takes everything the person does after a moment. */
function capableActions(stage: ScenarioStage, draft: string): Partial<ConversationActions> {
	return {
		...scenarioDraft(draft),
		...scenarioQueueActions(stage),
		attach: scenarioAttach(stage),
		compact: scenarioCompact(stage),
		send: scenarioSend(stage, { kind: 'taken' }),
		setAutoAllow: scenarioSetAutoAllow(stage),
		setControl: scenarioSetControl(stage, null),
		stop: scenarioStop(stage, true),
		stopBackground: scenarioStopBackground(stage),
		suggest: scenarioSuggest(stage),
	};
}

function scenario(
	area: PreviewScenarioArea,
	id: string,
	title: MessageDescriptor,
	setup: (stage: ScenarioStage) => ComposerSetup,
): PreviewScenario {
	return {
		area,
		id,
		start: (stage) => {
			const {
				actions = {},
				activity,
				conversation,
				draft = '',
				island,
				snapshot = {},
			} = setup(stage);
			return {
				actions: { ...capableActions(stage, draft), ...actions },
				island,
				snapshot: scenarioSnapshot(conversation, activity, {
					autoAllow: 'off',
					capabilities: CAPABLE,
					controls: claudeControls(),
					...snapshot,
				}),
			};
		},
		title,
	};
}

/** An idle Agent at the end of the made-up conversation. */
function idleAgent(
	id: string,
	stage: ScenarioStage,
): Pick<ComposerSetup, 'activity' | 'conversation'> {
	return { activity: scenarioActivity('idle', null), conversation: cartConversation(id, stage) };
}

/** A busy Agent, a minute and a half into its turn. */
function busyAgent(
	id: string,
	stage: ScenarioStage,
): Pick<ComposerSetup, 'activity' | 'conversation'> {
	return {
		activity: scenarioActivity('working', stage.now() - 90_000),
		conversation: cartConversation(id, stage, { busy: true }),
	};
}

/** A notice that Orchbee stopped allowing the Agent's routine confirmations. */
function autoAllowStopped(time: number): ConversationNotice {
	return {
		command: null,
		goal: null,
		id: 'turn-2:auto-allow-stopped',
		kind: 'notice',
		task: null,
		text: { kind: 'inline', text: '' },
		time,
		topic: 'auto-allow-stopped',
	};
}

/** The made-up conversation grown past what the model reads, which its last message ran into. */
function tooLongConversation(id: string, stage: ScenarioStage): AgentConversation {
	const conversation = cartConversation(id, stage);
	const startedAt = stage.now() - MINUTE;
	const error: ConversationError = {
		cause: 'too-long',
		id: 'turn-3:too-long',
		kind: 'error',
		resetsAt: null,
		text: { kind: 'inline', text: 'prompt is too long: 208310 tokens > 200000 maximum' },
		time: startedAt + 2_000,
	};
	const turn = scenarioTurn('turn-3', startedAt, 'Check the coupon path too.', [error], 2_000);
	return { ...conversation, entries: [...conversation.entries, { ...turn, ending: 'failed' }] };
}

/**
 * Scenarios of the input box and what goes with it: sending and stopping, the queue, the Agent's
 * model, effort and modes, Orchbee's auto-allow, its context and usage, and its background tasks.
 */
export const composerScenarios: readonly PreviewScenario[] = [
	scenario('composer', 'composer-idle', messages.scenarioComposerIdle, (stage) => ({
		...idleAgent('composer-idle', stage),
		draft: 'Also check what happens when a coupon makes the total negative.',
	})),
	scenario('composer', 'composer-send-modes', messages.scenarioComposerSendModes, (stage) => ({
		...busyAgent('composer-send-modes', stage),
		draft: 'Use the shared money formatter for the totals.',
	})),
	scenario('composer', 'composer-queued', messages.scenarioComposerQueued, (stage) => ({
		...busyAgent('composer-queued', stage),
		snapshot: {
			queue: [
				queuedMessage('queued-1', 'Also rename `sumLines` to `lineTotal`.'),
				queuedMessage('queued-2', 'Keep the old export for one release.'),
				queuedMessage('queued-3', 'Then run the cart tests.'),
			],
		},
	})),
	scenario(
		'composer',
		'composer-stopped-queue',
		messages.scenarioComposerStoppedQueue,
		(stage) => ({
			...busyAgent('composer-stopped-queue', stage),
			snapshot: {
				queue: [
					queuedMessage('queued-1', 'Keep the old export for one release.'),
					queuedMessage('queued-2', 'Then run the cart tests.'),
				],
			},
		}),
	),
	scenario('composer', 'composer-send-failed', messages.scenarioComposerSendFailed, (stage) => ({
		...idleAgent('composer-send-failed', stage),
		actions: {
			send: scenarioSend(stage, {
				afterMs: 5_000,
				kind: 'failed',
				reason: 'The agent did not take the text',
			}),
		},
		draft: 'Rename `sumLines` to `lineTotal` as well.',
	})),
	scenario('composer', 'composer-send-unsure', messages.scenarioComposerSendUnsure, (stage) => {
		const sentAt = stage.now() - 8_000;
		const base = cartConversation('composer-send-unsure', stage);
		const prompt = {
			...scenarioUserMessage('unsure:prompt', sentAt, 'Run the checkout tests again.'),
			sending: { localId: 'unsure-1', sentAt },
		};
		return {
			actions: { send: scenarioSend(stage, { kind: 'unanswered' }) },
			activity: scenarioActivity('working', sentAt),
			conversation: {
				...base,
				entries: [
					...base.entries,
					{
						continued: false,
						durationMs: null,
						ending: null,
						id: 'unsure',
						items: [],
						kind: 'turn',
						prompt,
						startedAt: sentAt,
						unrecognized: [],
					},
				],
			},
		};
	}),
	scenario('composer', 'composer-agent-draft', messages.scenarioComposerAgentDraft, (stage) => ({
		activity: scenarioActivity('idle', null),
		actions: {
			...scenarioModelList(stage, ANTIGRAVITY_MODELS),
			send: scenarioHeldDraft(stage, scenarioSend(stage, { kind: 'taken' })),
		},
		conversation: cartConversation('composer-agent-draft', stage, { source: 'antigravity' }),
		draft: 'Check the coupon path too.',
		snapshot: { controls: antigravityControls('default', {}) },
	})),
	scenario('composer', 'composer-model-changed', messages.scenarioComposerModelChanged, (stage) =>
		idleAgent('composer-model-changed', stage),
	),
	scenario('composer', 'composer-model-failed', messages.scenarioComposerModelFailed, (stage) => ({
		...idleAgent('composer-model-failed', stage),
		actions: { setControl: scenarioSetControl(stage, 'This model is not included in your plan') },
	})),
	scenario('composer', 'composer-locked', messages.scenarioComposerLocked, (stage) => ({
		...busyAgent('composer-locked', stage),
		snapshot: { controls: claudeControls({ state: 'locked' }) },
	})),
	scenario('composer', 'composer-mode-stopped', messages.scenarioComposerModeStopped, (stage) => ({
		activity: scenarioActivity('idle', null),
		actions: {
			...scenarioModelList(stage, ANTIGRAVITY_MODELS),
			setControl: scenarioControlStops(
				stage,
				'accept-edits',
				'Other typing reached the agent, so it stopped',
			),
		},
		conversation: cartConversation('composer-mode-stopped', stage, { source: 'antigravity' }),
		snapshot: {
			controls: antigravityControls('default', { auto: { unavailable: 'not-offered' } }),
		},
	})),
	scenario('composer', 'composer-mode-in-turn', messages.scenarioComposerModeInTurn, (stage) => {
		const conversation = cartConversation('composer-mode-in-turn', stage, {
			busy: true,
			source: 'antigravity',
		});
		return {
			...busyAgent('composer-mode-in-turn', stage),
			actions: {
				...scenarioConversations(stage, conversation),
				...scenarioModelList(stage, ANTIGRAVITY_MODELS),
			},
			conversation,
			snapshot: { controls: antigravityControls('auto', { plan: { fromNextMessage: true } }) },
		};
	}),
	scenario('composer', 'composer-earlier-list', messages.scenarioComposerEarlierList, (stage) => {
		const conversation = cartConversation('composer-earlier-list', stage, {
			source: 'antigravity',
		});
		return {
			activity: scenarioActivity('idle', null),
			actions: {
				...scenarioConversations(stage, conversation),
				...scenarioEarlier(stage, conversation, true),
				...scenarioModelList(stage, ANTIGRAVITY_MODELS),
			},
			conversation,
			snapshot: { controls: antigravityControls('default', {}) },
		};
	}),
	scenario('composer', 'composer-agent-list', messages.scenarioComposerAgentList, (stage) => {
		const conversation = cartConversation('composer-agent-list', stage, {
			source: 'antigravity',
		});
		const earlier = scenarioEarlier(stage, conversation, false);
		return {
			activity: scenarioActivity('idle', null),
			actions: {
				...earlier,
				// The Agent's own list closes as it goes to the conversation picked.
				resumeConversation: (conversationId) =>
					earlier.resumeConversation(conversationId).then((result) => {
						stage.update((snapshot) => ({ ...snapshot, agentListOpen: false }));
						return result;
					}),
				...scenarioModelList(stage, ANTIGRAVITY_MODELS),
			},
			conversation,
			snapshot: { agentListOpen: true, controls: antigravityControls('default', {}) },
		};
	}),
	scenario(
		'composer',
		'composer-new-conversation',
		messages.scenarioComposerNewConversation,
		(stage) => {
			const previous = cartConversation('composer-new-conversation', stage, {
				source: 'antigravity',
			});
			return {
				activity: scenarioActivity('idle', null),
				actions: {
					...scenarioConversations(stage, previous),
					...scenarioModelList(stage, ANTIGRAVITY_MODELS),
				},
				conversation: { ...previous, entries: [], title: null },
				snapshot: { controls: antigravityControls('default', {}) },
			};
		},
	),
	scenario(
		'composer',
		'composer-model-list-elsewhere',
		messages.scenarioComposerModelListElsewhere,
		(stage) => {
			const list = { ...ANTIGRAVITY_MODELS, more: true, openedElsewhere: true };
			return {
				activity: scenarioActivity('idle', null),
				actions: scenarioModelList(stage, list),
				conversation: cartConversation('composer-model-list-elsewhere', stage, {
					source: 'antigravity',
				}),
				snapshot: { controls: antigravityControls('default', {}, list) },
			};
		},
	),
	scenario(
		'composer',
		'composer-screen-waiting',
		messages.scenarioComposerScreenWaiting,
		(stage) => ({
			activity: scenarioActivity('waiting', stage.now() - 20_000),
			conversation: cartConversation('composer-screen-waiting', stage, {
				busy: true,
				source: 'antigravity',
			}),
			island: {
				card: {
					title: workbenchMessages.panelConversationWaitingCard,
					way: workbenchMessages.panelConversationAnswerHere,
				},
				kind: 'waiting',
				rows: TRUST_ROWS,
				title: workbenchMessages.panelConversationAreaWaiting,
			},
			snapshot: { controls: antigravityControls('default', {}) },
		}),
	),
	scenario(
		'composer',
		'composer-screen-typing',
		messages.scenarioComposerScreenTyping,
		(stage) => ({
			activity: scenarioActivity('idle', null),
			conversation: cartConversation('composer-screen-typing', stage, { source: 'antigravity' }),
			island: {
				kind: 'typing',
				rows: INPUT_ROWS,
				title: workbenchMessages.panelConversationAreaInput,
			},
			snapshot: { controls: antigravityControls('default', {}) },
		}),
	),
	scenario('composer', 'composer-no-model-list', messages.scenarioComposerNoModelList, (stage) => ({
		...idleAgent('composer-no-model-list', stage),
		snapshot: {
			controls: claudeControls({ model: { kind: 'other', name: 'Opus 5.5' }, modelList: false }),
		},
	})),
	scenario(
		'composer',
		'composer-two-mode-groups',
		messages.scenarioComposerTwoModeGroups,
		(stage) => ({
			activity: scenarioActivity('idle', null),
			conversation: cartConversation('composer-two-mode-groups', stage, { source: 'codex' }),
			snapshot: { controls: codexControls() },
		}),
	),
	scenario('composer', 'composer-danger', messages.scenarioComposerDanger, (stage) => ({
		...idleAgent('composer-danger', stage),
		snapshot: { controls: claudeControls({ mode: 'bypassPermissions' }) },
	})),
	scenario('composer', 'composer-plan-mode', messages.scenarioComposerPlanMode, (stage) => ({
		...idleAgent('composer-plan-mode', stage),
		snapshot: { controls: claudeControls({ mode: 'plan' }) },
	})),
	scenario('composer', 'composer-custom-mode', messages.scenarioComposerCustomMode, (stage) => ({
		...idleAgent('composer-custom-mode', stage),
		snapshot: { controls: claudeControls({ mode: { kind: 'other', name: null } }) },
	})),
	scenario('composer', 'composer-auto-allow', messages.scenarioComposerAutoAllow, (stage) => ({
		activity: scenarioActivity('idle', null),
		conversation: cartConversation('composer-auto-allow', stage, {
			extra: [autoAllowStopped(stage.now() - 8 * MINUTE - 20_000)],
		}),
		snapshot: { autoAllow: 'run' },
	})),
	scenario('composer', 'composer-attachments', messages.scenarioComposerAttachments, (stage) => ({
		...idleAgent('composer-attachments', stage),
		draft: 'The screenshot shows the wrong total.',
	})),
	scenario('composer', 'composer-mentions', messages.scenarioComposerMentions, (stage) =>
		idleAgent('composer-mentions', stage),
	),
	scenario('composer', 'composer-context-high', messages.scenarioComposerContextHigh, (stage) => ({
		...idleAgent('composer-context-high', stage),
		snapshot: {
			usage: {
				context: 0.82,
				cost: { amount: 3.12, currency: 'USD' },
				durationMs: 47 * MINUTE,
				quota: null,
			},
		},
	})),
	scenario('composer', 'composer-context-full', messages.scenarioComposerContextFull, (stage) => ({
		activity: scenarioActivity('idle', null),
		conversation: tooLongConversation('composer-context-full', stage),
		snapshot: {
			usage: {
				context: 0.93,
				cost: { amount: 4.57, currency: 'USD' },
				durationMs: 72 * MINUTE,
				quota: null,
			},
		},
	})),
	scenario('composer', 'composer-quota', messages.scenarioComposerQuota, (stage) => ({
		...idleAgent('composer-quota', stage),
		snapshot: {
			usage: {
				context: 0.41,
				cost: null,
				durationMs: 26 * MINUTE,
				quota: { resetsAt: stage.now() + 135 * MINUTE, used: 0.91 },
			},
		},
	})),
	scenario('composer', 'composer-background', messages.scenarioComposerBackground, (stage) => ({
		activity: scenarioActivity('idle', null),
		conversation: cartConversation('composer-background', stage, { devServer: true }),
		snapshot: { background: backgroundTasks(stage) },
	})),
	scenario('composer', 'composer-ended', messages.scenarioComposerEnded, (stage) => ({
		activity: scenarioActivity('ended', null),
		conversation: cartConversation('composer-ended', stage),
		draft: 'Check the coupon path.',
	})),
	scenario(
		'running',
		'running-stop-no-response',
		messages.scenarioRunningStopNoResponse,
		(stage) => ({
			...busyAgent('running-stop-no-response', stage),
			actions: { stop: scenarioStop(stage, false) },
		}),
	),
];
