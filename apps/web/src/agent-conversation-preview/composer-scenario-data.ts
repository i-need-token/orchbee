import type {
	AgentConversation,
	AgentConversationSource,
	BackgroundTask,
	ConversationCapabilities,
	ConversationControl,
	ConversationControlList,
	ConversationControlOption,
	ConversationItem,
	ConversationToolStep,
	ConversationTurn,
	ConversationUsage,
	QueuedMessage,
} from '../agent-conversation-model';
import type { ScenarioStage } from './preview-scenario';
import { scenarioAnswer, scenarioConversation, scenarioTurn } from './scenario-builders';

const MINUTE = 60_000;

/** An Agent that takes everything the input box offers, as Claude Code does. */
export const CAPABLE: ConversationCapabilities = {
	answersAfterTurn: false,
	attachesFiles: true,
	attachesImages: true,
	attachmentBytes: 5 * 1024 * 1024,
	// Claude Code shows a message sent while it works at its next step, which is its Enter.
	busySendModes: ['into-turn', 'after-turn', 'stop-and-send'],
	commands: true,
	mentions: true,
	messagesSubagents: false,
	readsPaths: false,
	sendsCommands: true,
	shellCommands: false,
	sideQuestions: false,
};

/** The step of the turn under way that started the dev server, which a background task names. */
const DEV_SERVER_STEP = 'turn-3:dev-server';

function option(
	id: string,
	original: string,
	extra: Partial<Omit<ConversationControlOption, 'id' | 'original'>> = {},
): ConversationControlOption {
	return {
		danger: false,
		description: null,
		fromNextMessage: false,
		id,
		original,
		unavailable: null,
		...extra,
	};
}

function control(
	id: string,
	category: ConversationControl['category'],
	groupLabel: string | null,
	current: string | ConversationControl['current'],
	options: readonly ConversationControlOption[] | null,
): ConversationControl {
	return {
		category,
		current: typeof current === 'string' ? { kind: 'option', optionId: current } : current,
		groupLabel,
		id,
		list: null,
		lockedReason: null,
		options,
		state: 'ready',
	};
}

const CLAUDE_MODELS: readonly ConversationControlOption[] = [
	option('opus', 'Opus 5.5', { description: 'Most capable for complex work' }),
	option('sonnet', 'Sonnet 5', { description: 'Best for everyday tasks' }),
	option('haiku', 'Haiku 5', { description: 'Fastest for quick answers' }),
];

const CLAUDE_EFFORTS: readonly ConversationControlOption[] = [
	option('low', 'low'),
	option('medium', 'medium'),
	option('high', 'high'),
	option('xhigh', 'xhigh'),
	option('max', 'max'),
];

const CLAUDE_MODES: readonly ConversationControlOption[] = [
	option('default', 'default'),
	option('acceptEdits', 'acceptEdits'),
	option('plan', 'plan'),
	option('auto', 'auto'),
	option('bypassPermissions', 'bypassPermissions', { danger: true }),
];

/**
 * Claude Code's model, effort and permission mode, set as `values` says, each changeable where
 * `state` is ready.
 */
export function claudeControls(
	values: {
		readonly model?: string | ConversationControl['current'];
		readonly mode?: string | ConversationControl['current'];
		readonly state?: ConversationControl['state'];
		/** Whether the Agent gives its list of models. */
		readonly modelList?: boolean;
	} = {},
): readonly ConversationControl[] {
	const state = values.state ?? 'ready';
	const controls = [
		control(
			'model',
			'model',
			null,
			values.model ?? 'opus',
			values.modelList === false ? null : CLAUDE_MODELS,
		),
		control('effort', 'effort', null, 'high', CLAUDE_EFFORTS),
		control('mode', 'mode', null, values.mode ?? 'default', CLAUDE_MODES),
	];
	return controls.map((one) => ({ ...one, state }));
}

/** Codex's model and effort, and its two groups of modes: permissions, and how it works with the person. */
export function codexControls(): readonly ConversationControl[] {
	return [
		control('model', 'model', null, 'codex-large', [
			option('codex-large', 'gpt-codex-large', { description: 'For long, careful work' }),
			option('codex-small', 'gpt-codex-small', { description: 'For quick edits' }),
		]),
		control('effort', 'effort', null, 'medium', [
			option('low', 'low'),
			option('medium', 'medium'),
			option('high', 'high'),
			option('xhigh', 'xhigh'),
		]),
		control('permissions', 'mode', 'Permissions', 'auto', [
			option('read-only', 'Read Only'),
			option('auto', 'Auto'),
			option('full-access', 'Full Access', { danger: true }),
		]),
		control('collaboration', 'mode', 'Collaboration', 'default', [
			option('default', 'Default'),
			option('plan', 'Plan'),
		]),
	];
}

const UNTOLD: ConversationControl['current'] = { kind: 'untold' };

/** Antigravity CLI's own list of its models, open at the one it answers with. */
export const ANTIGRAVITY_MODELS: ConversationControlList = {
	current: 'Gemini 3.5 Pro',
	efforts: {
		current: 'high',
		options: ['low', 'medium', 'high', 'xhigh', 'max'].map((effort) => option(effort, effort)),
	},
	more: false,
	open: true,
	options: [
		option('Gemini 3.5 Pro', 'Gemini 3.5 Pro'),
		option('Gemini 3.5 Flash', 'Gemini 3.5 Flash'),
		option('Claude Sonnet 5', 'Claude Sonnet 5'),
		option('studio/coder-large', 'studio/coder-large', {
			description: 'team/studio (images, toolCalls, thinking)',
		}),
	],
	writesAgentConfig: true,
};

/** Antigravity CLI's own list with the models of two providers the person added beside its own. */
export const ANTIGRAVITY_MANY_MODELS: ConversationControlList = {
	...ANTIGRAVITY_MODELS,
	current: 'studio/coder-large',
	options: [
		...ANTIGRAVITY_MODELS.options,
		...['studio/coder-small', 'studio/writer', 'studio/vision'].map((name) =>
			option(name, name, { description: 'team/studio (images, toolCalls, thinking)' }),
		),
		...['falcon-2', 'falcon-2-mini', 'heron-7b', 'heron-70b', 'kestrel', 'osprey', 'wren'].map(
			(name) => option(`workshop/${name}`, `workshop/${name}`, { description: 'home/workshop' }),
		),
	],
};

/** Antigravity CLI's `model`, from a list of its own, and its modes, `held` as given; neither told where `current` is null. */
export function antigravityControls(
	current: string | null,
	held: Readonly<Record<string, Partial<ConversationControlOption>>>,
	list: ConversationControl['list'] = 'closed',
	model = 'Gemini 3.5 Pro · high',
): readonly ConversationControl[] {
	const modes = ['default', 'accept-edits', 'auto', 'plan'];
	return [
		{
			...control(
				'model',
				'model',
				null,
				current === null ? UNTOLD : { kind: 'other', name: model },
				null,
			),
			list,
		},
		control(
			'mode',
			'mode',
			null,
			current ?? UNTOLD,
			modes.map((mode) => option(mode, mode, held[mode])),
		),
	];
}

/** The tokens Antigravity CLI's own models can take before it compacts a conversation. */
const COMPACTS_AT = 190_464;

/** What the Agent used where it tells only how much of its context a conversation takes. */
export function contextUsage(
	share: number,
	compactsAt: number | null = COMPACTS_AT,
): ConversationUsage {
	const size = { kind: 'counted', tokens: Math.round(share * COMPACTS_AT) } as const;
	return { context: { compactsAt, size }, cost: null, durationMs: null, quota: null };
}

/** A queued message, which the Agent lets the person edit, remove or send now. */
export function queuedMessage(id: string, text: string): QueuedMessage {
	return {
		attachments: [],
		canEdit: true,
		canRemove: true,
		canSendNow: true,
		delivery: 'after-turn',
		id,
		sending: null,
		text,
	};
}

/** A command the Agent ran, which went on in the background after the step returned. */
function devServerStep(time: number): ConversationToolStep {
	return {
		action: 'run',
		backgroundId: 'task-dev-server',
		changes: [],
		command: {
			commandLine: 'npm run dev',
			description: 'Start the dev server',
			exitCode: null,
			exitNote: null,
			stdin: [],
			workingDirectory: null,
		},
		durationMs: null,
		failure: null,
		id: DEV_SERVER_STEP,
		images: [],
		input: null,
		kind: 'tool',
		matches: null,
		message: null,
		output: { kind: 'inline', text: 'Local: http://localhost:5173/' },
		outputCut: null,
		plan: null,
		readRange: null,
		schedule: null,
		scope: null,
		server: null,
		sources: [],
		status: 'background',
		subagent: null,
		subject: 'npm run dev',
		target: null,
		time,
		toolName: 'Bash',
	};
}

/** How the made-up conversation stands now. */
interface CartConversationShape {
	/** Whether a turn is under way, which started a minute and a half ago. */
	readonly busy?: boolean;
	/** Whether the last turn started a dev server, which goes on in the background. */
	readonly devServer?: boolean;
	readonly source?: AgentConversationSource;
	/** What the second turn holds before its answer. */
	readonly extra?: readonly ConversationItem[];
}

/**
 * A made-up conversation about a storefront's cart: two turns that ended, and a third that started a
 * dev server, under way where `busy`, its answer still being written.
 */
export function cartConversation(
	id: string,
	stage: ScenarioStage,
	shape: CartConversationShape = {},
): AgentConversation {
	const now = stage.now();
	const { busy = false, devServer = busy, extra = [], source = 'claude-code' } = shape;
	const turns: ConversationTurn[] = [
		scenarioTurn(
			'turn-1',
			now - 24 * MINUTE,
			'Find why the cart total is off by a cent.',
			[
				scenarioAnswer(
					'turn-1:answer',
					now - 22 * MINUTE,
					'The discount was rounded before tax. I now round once, after tax, in `cart/totals.ts`.',
				),
			],
			140_000,
		),
		scenarioTurn(
			'turn-2',
			now - 9 * MINUTE,
			'Add a test for the rounding.',
			[
				...extra,
				scenarioAnswer(
					'turn-2:answer',
					now - 8 * MINUTE,
					'Added `totals.test.ts`; all 18 cart tests pass.',
				),
			],
			65_000,
		),
	];
	if (devServer) {
		const startedAt = now - 90_000;
		turns.push(
			scenarioTurn(
				'turn-3',
				startedAt,
				'Move the cart totals into their own module and check the page still loads.',
				[
					devServerStep(startedAt + 20_000),
					scenarioAnswer(
						'turn-3:answer',
						startedAt + 80_000,
						busy
							? 'I moved the totals into `cart/totals.ts` and am updating the callers'
							: 'The totals live in `cart/totals.ts` now, and the cart page loads with the dev server still running.',
						busy,
					),
				],
				busy ? null : 85_000,
			),
		);
	}
	return { ...scenarioConversation(id, turns), source };
}

/** What the Agent runs in the background: a dev server, a watch on a log, and a schedule. */
export function backgroundTasks(stage: ScenarioStage): readonly BackgroundTask[] {
	const now = stage.now();
	return [
		{
			canStop: true,
			conversation: null,
			description: 'Start the dev server',
			endsAt: null,
			id: 'task-dev-server',
			kind: 'command',
			nextFireAt: null,
			startedAt: now - 70_000,
			state: 'running',
			stepId: DEV_SERVER_STEP,
			title: 'npm run dev',
		},
		{
			canStop: true,
			conversation: null,
			description: null,
			endsAt: null,
			id: 'task-log',
			kind: 'monitor',
			nextFireAt: null,
			startedAt: now - 5 * MINUTE,
			state: 'unknown',
			stepId: null,
			title: 'tail -f logs/checkout.log',
		},
		{
			canStop: false,
			conversation: null,
			description: null,
			endsAt: null,
			id: 'task-deploy-check',
			kind: 'schedule',
			nextFireAt: now + 7 * MINUTE,
			startedAt: now - 13 * MINUTE,
			state: 'waiting',
			stepId: null,
			title: 'Check the preview deploy',
		},
	];
}
