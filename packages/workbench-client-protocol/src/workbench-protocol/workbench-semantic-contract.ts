import { WorkbenchAgentStartProviderSchema } from '../agent-launch-settings';
import { z } from 'zod';

import {
	dockedTerminalContexts,
	workspaceTerminalContexts,
	type WorkbenchAreaNode,
	type WorkbenchWorkspaceLayout,
} from './workbench-area-layout';

export const WORKBENCH_PROTOCOL_VERSION = 1;
export const WORKBENCH_MAXIMUM_ENCODED_INTENT_BYTES = 16 * 1024;
export const WORKBENCH_MAXIMUM_ENCODED_PROJECTION_BYTES = 1024 * 1024;
/** The most Unicode scalars a Project, Workspace, Tab, group or Panel label may hold. */
export const WORKBENCH_MAXIMUM_LABEL_LENGTH = 512;
const WORKBENCH_MAXIMUM_PROJECTS = 256;
const WORKBENCH_MAXIMUM_DIRECTORIES_PER_PROJECT = 256;
const WORKBENCH_MAXIMUM_DIRECTORIES =
	WORKBENCH_MAXIMUM_PROJECTS * WORKBENCH_MAXIMUM_DIRECTORIES_PER_PROJECT;
const WORKBENCH_MAXIMUM_DIRECTORY_PATH_BYTES = 4096;
const WORKBENCH_MAXIMUM_WORKSPACES_PER_PROJECT = 256;
const WORKBENCH_MAXIMUM_WORKSPACES = 1024;
/** Every Area of Tabs of every Workspace. */
const WORKBENCH_MAXIMUM_TERMINAL_CONTEXTS = 4096;
/** The Areas of Tabs of one Workspace, in its split tree and floating. */
const WORKBENCH_MAXIMUM_AREAS_PER_WORKSPACE = 256;
const WORKBENCH_MAXIMUM_AREA_NODE_DEPTH = 16;
/** The most UTF-8 bytes a file content's editor text holds. */
const WORKBENCH_MAXIMUM_FILE_EDITOR_BYTES = 8 * 1024;
const WORKBENCH_MAXIMUM_WEB_CONTENT_URL_BYTES = 8 * 1024;
const WORKBENCH_MAXIMUM_WEB_CONTENT_TITLE_LENGTH = 512;
const WORKBENCH_MAXIMUM_BROWSER_PROFILES = 64;
export const WORKBENCH_MAXIMUM_BROWSER_PROFILE_NAME_BYTES = 128;
/**
 * The Default and Temporary profiles' names in every locale Orchbee ships, which no named profile
 * takes in any case.
 */
export const WORKBENCH_RESERVED_BROWSER_PROFILE_NAMES: readonly string[] = [
	'Default',
	'Temporary',
	'默认',
	'临时',
];
const WORKBENCH_MAXIMUM_TAB_GROUPS_PER_CONTEXT = 64;
export const WORKBENCH_MAXIMUM_TABS_PER_CONTEXT = 256;
export const WORKBENCH_MAXIMUM_PANEL_NODE_DEPTH = 16;
export const WORKBENCH_MAXIMUM_PANEL_NODES_PER_CONTEXT = 4096;
const WORKBENCH_MAXIMUM_DELTA_CHANGES = 1024;

const MAXIMUM_UINT64_TEXT = '18446744073709551615';
const ZERO_IDENTITY = '00000000000000000000000000000000';
const MAXIMUM_DECODED_VALUE_DEPTH = 64;
const excessiveDepthSentinel = Symbol('orchbee-workbench-excessive-value-depth');

const identitySchema = z
	.string()
	.regex(/^[0-9a-f]{32}$/u)
	.refine((value) => value !== ZERO_IDENTITY, 'Identity must not use the zero sentinel');

export const SessionIdSchema = identitySchema.brand<'SessionId'>();
export const WorkbenchRequestIdSchema = identitySchema.brand<'WorkbenchRequestId'>();
export const WorkbenchProjectIdSchema = identitySchema.brand<'WorkbenchProjectId'>();
export const WorkbenchWorkspaceIdSchema = identitySchema.brand<'WorkbenchWorkspaceId'>();
export const WorkbenchDirectoryIdSchema = identitySchema.brand<'WorkbenchDirectoryId'>();
export const WorkbenchTerminalContextIdSchema =
	identitySchema.brand<'WorkbenchTerminalContextId'>();
export const WorkbenchTabGroupIdSchema = identitySchema.brand<'WorkbenchTabGroupId'>();
export const WorkbenchTabIdSchema = identitySchema.brand<'WorkbenchTabId'>();
export const WorkbenchPanelIdSchema = identitySchema.brand<'WorkbenchPanelId'>();
export const WorkbenchSplitIdSchema = identitySchema.brand<'WorkbenchSplitId'>();
export const WorkbenchPanelSlotIdSchema = identitySchema.brand<'WorkbenchPanelSlotId'>();
export const TerminalPresentationIdSchema = identitySchema.brand<'TerminalPresentationId'>();
/** A Panel's content other than a terminal, which its main terminal's Presentation names instead. */
export const WorkbenchContentIdSchema = identitySchema.brand<'WorkbenchContentId'>();
/** An Area other than an Area of Tabs, whose Terminal Context names it instead. */
const WorkbenchAreaIdSchema = identitySchema.brand<'WorkbenchAreaId'>();
export const WorkbenchAreaSplitIdSchema = identitySchema.brand<'WorkbenchAreaSplitId'>();
const WorkbenchAreaSlotIdSchema = identitySchema.brand<'WorkbenchAreaSlotId'>();
export const WorkerIdSchema = identitySchema.brand<'WorkerId'>();
/** A machine of the Session's own catalog, as the `id` of its record names it. */
export const WorkbenchMachineIdSchema = identitySchema.brand<'WorkbenchMachineId'>();
/** A named browser profile of the Session's catalog. */
export const WorkbenchBrowserProfileIdSchema = identitySchema.brand<'WorkbenchBrowserProfileId'>();
/** A Temporary profile instance, which the pages opened from one another share. */
const WorkbenchTemporaryProfileIdSchema = identitySchema.brand<'WorkbenchTemporaryProfileId'>();
/** Where a level places its terminals: `local` for this computer, else a machine of the catalog. */
export const WorkbenchPlacementSchema = z.union([z.literal('local'), WorkbenchMachineIdSchema]);
export const TerminalIdSchema = identitySchema.brand<'TerminalId'>();
/** The identity a Session stop is recorded and read under, as `server stop --request-id` names it. */
export const WorkbenchStopIdSchema = identitySchema.brand<'WorkbenchStopId'>();

export const WorkbenchRevisionSchema = z
	.string()
	.regex(/^(?:0|[1-9][0-9]{0,19})$/u)
	.refine(
		(value) =>
			value.length < MAXIMUM_UINT64_TEXT.length ||
			(value.length === MAXIMUM_UINT64_TEXT.length && value <= MAXIMUM_UINT64_TEXT),
		'Revision exceeds unsigned 64-bit range',
	)
	.brand<'WorkbenchRevision'>();

export const WorkbenchTabGroupLabelSchema = z
	.string()
	.refine(
		(value) => !/[\uD800-\uDFFF]/u.test(value),
		'Label contains an unpaired Unicode surrogate',
	)
	.refine(
		(value) => [...value].length <= WORKBENCH_MAXIMUM_LABEL_LENGTH,
		'Label exceeds the Unicode code-point limit',
	);

export const WorkbenchLabelSchema = WorkbenchTabGroupLabelSchema.refine(
	(value) => /[^\p{White_Space}]/u.test(value),
	'Label must not be empty or whitespace-only',
);

export const WorkbenchPanelCustomLabelSchema = WorkbenchLabelSchema.refine(
	(value) => !/^\p{White_Space}|\p{White_Space}$/u.test(value),
	'Panel custom label must already be trimmed',
);

export const WorkbenchPanelLabelUpdateSchema = z
	.string()
	.refine(
		(value) => !/[\uD800-\uDFFF]/u.test(value),
		'Label contains an unpaired Unicode surrogate',
	)
	.refine(
		(value) => [...value].length <= WORKBENCH_MAXIMUM_LABEL_LENGTH,
		'Label exceeds the Unicode code-point limit',
	)
	.nullish()
	.transform((value) => value?.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '') || null);

export const WorkbenchDirectoryPathSchema = z
	.string()
	.min(1)
	.max(WORKBENCH_MAXIMUM_DIRECTORY_PATH_BYTES)
	.refine(
		(value) => /^(?:\/|(?:\\\\\?\\)?[A-Za-z]:[/\\])/u.test(value),
		'Directory path must be absolute local-platform text',
	)
	.refine(
		(value) => !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value),
		'Directory path must contain UTF-8 text without NUL',
	)
	.refine(
		(value) => new TextEncoder().encode(value).length <= WORKBENCH_MAXIMUM_DIRECTORY_PATH_BYTES,
		'Directory path exceeds the UTF-8 byte limit',
	)
	.brand<'WorkbenchDirectoryPath'>();

type WorkbenchProjectId = z.infer<typeof WorkbenchProjectIdSchema>;

type WorkbenchTerminalContextId = z.infer<typeof WorkbenchTerminalContextIdSchema>;
type WorkbenchTabGroupId = z.infer<typeof WorkbenchTabGroupIdSchema>;
type WorkbenchTabId = z.infer<typeof WorkbenchTabIdSchema>;
type WorkbenchPanelId = z.infer<typeof WorkbenchPanelIdSchema>;
type WorkbenchSplitId = z.infer<typeof WorkbenchSplitIdSchema>;
type WorkbenchPanelSlotId = z.infer<typeof WorkbenchPanelSlotIdSchema>;
type TerminalPresentationId = z.infer<typeof TerminalPresentationIdSchema>;
type WorkbenchContentId = z.infer<typeof WorkbenchContentIdSchema>;
type WorkbenchAreaId = z.infer<typeof WorkbenchAreaIdSchema>;
type WorkbenchAreaSplitId = z.infer<typeof WorkbenchAreaSplitIdSchema>;
type WorkbenchAreaSlotId = z.infer<typeof WorkbenchAreaSlotIdSchema>;
type WorkbenchPlacement = z.infer<typeof WorkbenchPlacementSchema>;
type WorkbenchBrowserProfileId = z.infer<typeof WorkbenchBrowserProfileIdSchema>;
type WorkbenchTemporaryProfileId = z.infer<typeof WorkbenchTemporaryProfileIdSchema>;

type TerminalId = z.infer<typeof TerminalIdSchema>;
export const WorkbenchPresentationBindingSchema = z
	.strictObject({ terminalId: TerminalIdSchema, workerId: WorkerIdSchema })
	.readonly();

const launchUtf8 = new TextEncoder();

/** Applies the explicit launch selection's combined UTF-8 and worst-case escaped budgets. */
export function fitsWorkbenchLaunchSelectionBudget(texts: readonly string[]): boolean {
	let bytes = 0;
	let escaped = 0;
	for (const text of texts) {
		for (const byte of launchUtf8.encode(text)) {
			bytes += 1;
			if (byte <= 31) escaped += 6;
			else if (byte === 34 || byte === 92) escaped += 2;
			else escaped += 1;
		}
	}
	return bytes <= 30 * 1024 && escaped <= 30 * 1024;
}

export const WorkbenchLaunchTextSchema = z
	.string()
	.refine(
		(value) => !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value),
		'Launch text must be NUL-free Unicode scalar text',
	);

export const WorkbenchLaunchExecutableSchema = WorkbenchLaunchTextSchema.refine(
	(value) => /^(?:\/|(?:\\\\\?\\)?[A-Za-z]:[/\\])/u.test(value),
	'Launch executable must be an absolute path',
);

export const WorkbenchTerminalFailureReasonSchema = z.enum(['terminal-create-failed']);

/**
 * Why a Presentation shows no running terminal: its bound creation failed, or a restore held it
 * because its saved directory was unavailable or because its terminal had ended before the restart.
 * A Server sends `ended-before-restart` only to a Client that negotiated `ended-before-restart`.
 */
const WorkbenchPresentationLaunchFailureReasonSchema = z.enum([
	'terminal-create-failed',
	'directory-unavailable',
	'ended-before-restart',
]);

const WORKBENCH_MAXIMUM_SAFE_UINT32 = 0xffff_ffff;

/** How a terminal held by a restore had ended before the restart. */
const WorkbenchPresentationTerminalEndSchema = z.discriminatedUnion('kind', [
	/** Its process exited with `code`, which keeps a Windows status unsigned. */
	z
		.strictObject({
			code: z.number().int().min(0).max(WORKBENCH_MAXIMUM_SAFE_UINT32),
			kind: z.literal('exited'),
		})
		.readonly(),
	/** A signal ended its process. */
	z
		.strictObject({
			kind: z.literal('signaled'),
			signal: z.number().int().min(0).max(WORKBENCH_MAXIMUM_SAFE_UINT32),
		})
		.readonly(),
	/** Its process ended without an exit code the machine could read. */
	z.strictObject({ kind: z.literal('unknown') }).readonly(),
	/** The terminal stopped after a runtime failure. */
	z.strictObject({ kind: z.literal('failed') }).readonly(),
]);

/**
 * What the machine that runs a terminal found at the directory its failed creation was to start
 * in. A Server sends it only to a Client that negotiated `launch-failure-cause`.
 */
const WorkbenchPresentationLaunchFailureCauseSchema = z.enum([
	'directory-missing',
	'not-a-directory',
	'directory-inaccessible',
]);

/**
 * The Server's fact that the bound terminal never started, or that a restore held the unbound
 * Presentation because its saved directory was unavailable or its terminal had ended before the
 * restart. It never carries arguments.
 */
const WorkbenchPresentationLaunchFailureSchema = z
	.strictObject({
		/** With `directory-unavailable` only: a retained Agent conversation waits for that directory. */
		agentResume: z.boolean().optional(),
		/** With `terminal-create-failed` only, and exactly beside a `directory`. */
		cause: WorkbenchPresentationLaunchFailureCauseSchema.optional(),
		/**
		 * The saved directory a restore could not reach, present exactly with `directory-unavailable`;
		 * the directory a failed creation was to start in, present exactly with `cause`; or, with
		 * `ended-before-restart`, the directory its terminal starts again in, absent for the home
		 * folder.
		 */
		directory: WorkbenchDirectoryPathSchema.optional(),
		/** How its terminal ended, present exactly with `ended-before-restart`. */
		end: WorkbenchPresentationTerminalEndSchema.optional(),
		executable: WorkbenchLaunchExecutableSchema.refine(
			(value) => fitsWorkbenchLaunchSelectionBudget([value]),
			'Launch executable exceeds its byte budget',
		).nullable(),
		reason: WorkbenchPresentationLaunchFailureReasonSchema,
	})
	.readonly();

const WORKBENCH_MAXIMUM_LAUNCH_PROGRAM_BYTES = 128;

/** The file name of the program the current binding launches; it never carries a directory. */
const WorkbenchPresentationLaunchProgramSchema = z
	.string()
	.min(1)
	.refine(
		(value) =>
			!/[\uD800-\uDFFF]/u.test(value) &&
			![...value].some((character) => {
				const code = character.charCodeAt(0);
				return code < 32 || (code >= 127 && code <= 159) || character === '/' || character === '\\';
			}) &&
			launchUtf8.encode(value).length <= WORKBENCH_MAXIMUM_LAUNCH_PROGRAM_BYTES,
		'Launch program must be a bounded file name without a separator or control character',
	);

/**
 * The Server gave up resuming a retained Agent conversation in the current binding's terminal and
 * typed nothing, at `at` Unix milliseconds. It names the provider, never the session.
 */
const WorkbenchPresentationAgentNotResumedSchema = z
	.strictObject({
		at: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
		providerId: z
			.string()
			.max(64)
			.regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u),
		reason: z.enum(['prompt-unconfirmed', 'terminal-too-old']),
	})
	.readonly();

export {
	WorkbenchAgentStartProviderSchema,
	type WorkbenchAgentStartProvider,
} from '../agent-launch-settings';

/**
 * The Server found that the Agent start the Presentation's creation carried did not happen in the
 * current binding's terminal, at `at` Unix milliseconds. Clients show it once.
 */
/**
 * What a person chose for one run of the Agent a start names: a model as the Agent's `start-options`
 * lookup lists it, effort included; a mode; and an earlier conversation to continue. Each null keeps
 * what the Agent's configured launch arguments give.
 */
export const WorkbenchAgentChoicesSchema = z
	.strictObject({
		model: z
			.string()
			.regex(/^[A-Za-z0-9][A-Za-z0-9._:/@+=-]{0,127}$/u)
			.nullable(),
		mode: z.enum(['default', 'accept-edits', 'auto', 'plan']).nullable(),
		conversationId: z
			.string()
			.regex(/^[0-9A-Za-z_-]{1,128}$/u)
			.nullable(),
	})
	.readonly();

/** What a person chose for one run of an Agent. */
export type WorkbenchAgentChoices = z.output<typeof WorkbenchAgentChoicesSchema>;
type WorkbenchAgentStartProvider = z.output<typeof WorkbenchAgentStartProviderSchema>;

/**
 * What a start of each Agent takes beside its Agent, as the Server passes them as the Agent's own
 * launch options: its choices, the modes it starts in, and a first message, which needs the Server
 * to read its screens. Any other Agent takes none of them.
 */
const AGENT_START_TAKES: Partial<
	Record<
		WorkbenchAgentStartProvider,
		{
			readonly conversation: boolean;
			readonly message: boolean;
			readonly model: boolean;
			readonly modes: readonly NonNullable<WorkbenchAgentChoices['mode']>[];
		}
	>
> = {
	// agy 1.6 takes only these three in `--mode`; its unnamed mode that asks first is reached only
	// from its own settings.
	antigravity: {
		conversation: true,
		message: true,
		model: true,
		modes: ['accept-edits', 'auto', 'plan'],
	},
};

/** Whether a start of `provider` takes each of `choices` that is not null. */
export function workbenchAgentTakesChoices(
	provider: WorkbenchAgentStartProvider,
	choices: WorkbenchAgentChoices,
): boolean {
	const takes = AGENT_START_TAKES[provider];
	return (
		(choices.model === null || takes?.model === true) &&
		(choices.mode === null || takes?.modes.includes(choices.mode) === true) &&
		(choices.conversationId === null || takes?.conversation === true)
	);
}

/** Whether a start of `provider` may go on with one of its earlier conversations. */
export function workbenchAgentTakesConversation(provider: WorkbenchAgentStartProvider): boolean {
	return AGENT_START_TAKES[provider]?.conversation === true;
}

/** Whether a start of `provider` may carry a first message, which the Server sees the Agent take. */
export function workbenchAgentTakesMessage(provider: WorkbenchAgentStartProvider): boolean {
	return AGENT_START_TAKES[provider]?.message === true;
}

/**
 * An Agent's start that waits for a person to start it, which a Presentation holds in place of a
 * terminal where the Session lists `agent-drafts`: the Agent, the choices its start passes (null for
 * what its launch settings give), the folder it starts in (null for the folder a new Tab of its
 * Workspace starts in) and its machine. It never holds what the person writes for it.
 */
export const WorkbenchAgentDraftSchema = z
	.strictObject({
		providerId: WorkbenchAgentStartProviderSchema,
		choices: WorkbenchAgentChoicesSchema.nullable(),
		directory: WorkbenchDirectoryPathSchema.nullable(),
		machine: WorkbenchPlacementSchema,
	})
	.readonly();

export type WorkbenchAgentDraft = z.output<typeof WorkbenchAgentDraftSchema>;

/**
 * The Agent a draft's start runs in the current binding's terminal, from that start until the Agent
 * exits or the start fails, which a Session sends where it lists `agent-new-conversation`.
 */
const WorkbenchPresentationNewConversationSchema = z
	.strictObject({ providerId: WorkbenchAgentStartProviderSchema })
	.readonly();

const WORKBENCH_MAXIMUM_CONVERSATION_TITLE_BYTES = 512;

/**
 * The title of the conversation the Agent in the current binding's terminal holds, which a Session
 * sends where it lists `agent-conversation-title`: one nonblank line of at most 512 UTF-8 bytes
 * without a control, line or paragraph separator, bidirectional control or byte-order mark.
 */
const WorkbenchPresentationConversationTitleSchema = z
	.string()
	.refine(
		(value) =>
			value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '').length > 0 &&
			!/[\p{Cc}\u061C\u200E\u200F\u2028-\u202E\u2066-\u2069\uFEFF\uD800-\uDFFF]/u.test(value) &&
			launchUtf8.encode(value).length <= WORKBENCH_MAXIMUM_CONVERSATION_TITLE_BYTES,
		'A conversation title must be one nonblank bounded line without a control or direction mark',
	);

const WorkbenchPresentationAgentStartFailureSchema = z
	.strictObject({
		at: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
		providerId: WorkbenchAgentStartProviderSchema,
		reason: z.enum([
			'not-found',
			'exited',
			'unsupported-shell',
			'prompt-unconfirmed',
			'terminal-too-old',
		]),
	})
	.readonly();

export const WorkbenchPresentationSchema = z
	.strictObject({
		// An Agent's start that waits for a person, in place of a terminal; only a Panel's main one holds it.
		agentDraft: WorkbenchAgentDraftSchema.optional(),
		agentNotResumed: WorkbenchPresentationAgentNotResumedSchema.optional(),
		agentStartFailure: WorkbenchPresentationAgentStartFailureSchema.optional(),
		binding: WorkbenchPresentationBindingSchema.nullable(),
		// The title of the conversation the Agent in its terminal holds, which names it meanwhile.
		conversationTitle: WorkbenchPresentationConversationTitleSchema.optional(),
		customLabel: WorkbenchPanelCustomLabelSchema.nullable(),
		label: WorkbenchLabelSchema,
		launchFailure: WorkbenchPresentationLaunchFailureSchema.optional(),
		launchProgram: WorkbenchPresentationLaunchProgramSchema.optional(),
		// Where its terminal runs, present only while that differs from its Workspace's machine.
		machine: WorkbenchPlacementSchema.optional(),
		// The Agent a draft's start runs in its terminal, which names the Presentation meanwhile.
		newConversation: WorkbenchPresentationNewConversationSchema.optional(),
		presentationId: TerminalPresentationIdSchema,
	})
	.readonly();

export type WorkbenchPresentation = z.infer<typeof WorkbenchPresentationSchema>;

/** A main terminal with its ordered child terminals; its main Presentation's identity names it. */
export interface WorkbenchTerminalContent {
	readonly childPresentations: readonly WorkbenchPresentation[];
	readonly kind: 'terminal';
	readonly primaryPresentation: WorkbenchPresentation;
}

/**
 * A file on a machine, or another view the File Bar's editors open. Only those editors read `editor`;
 * equal text on one machine names the same view. It holds `editor`, `path` or both.
 */
interface WorkbenchFileContent {
	readonly contentId: WorkbenchContentId;
	/**
	 * The view the File Bar's editors show, absent while none has named one for a content a layout
	 * placed by its path: they then show that file as opening it from the File Bar does.
	 */
	readonly editor?: string | undefined;
	readonly kind: 'file';
	/** Its title, for readers that cannot read `editor`. */
	readonly label: string;
	/** The machine whose files it reads, which a move never changes. */
	readonly machine: WorkbenchPlacement;
	/** The file it shows, present when it shows one file. */
	readonly path?: string | undefined;
}

/** Whose logins a web page uses: the Session's Default profile, a named one, or a Temporary instance. */
type WorkbenchWebContentProfile =
	| { readonly kind: 'default' }
	| { readonly kind: 'named'; readonly profileId: WorkbenchBrowserProfileId }
	| { readonly kind: 'temporary'; readonly temporaryId: WorkbenchTemporaryProfileId };

/** What opened a web page: a terminal by the Presentation it runs in, or another page. */
type WorkbenchWebContentOpener =
	| { readonly contentId: WorkbenchContentId; readonly kind: 'page' }
	| { readonly kind: 'terminal'; readonly presentationId: TerminalPresentationId };

/** A web page, which runs in Desktop on its machine; only a Client reading `workbench-web-pages` sees one. */
interface WorkbenchWebContent {
	readonly contentId: WorkbenchContentId;
	/**
	 * The address of the file of its machine it shows, never beside `url`; only a Client reading
	 * `workbench-local-pages` sees such a page.
	 */
	readonly fileUrl?: string | undefined;
	readonly kind: 'web';
	/** The machine `localhost` and LAN names resolve on, and every request of the page leaves from. */
	readonly machine: WorkbenchPlacement;
	/** What opened it, when a terminal or another page did. It may have closed since. */
	readonly opener?: WorkbenchWebContentOpener | undefined;
	readonly profile: WorkbenchWebContentProfile;
	/** The title the page last named, empty while it names none. */
	readonly title: string;
	/** The address on the web it shows, absent for a new blank page and for one that shows a file. */
	readonly url?: string | undefined;
}

/**
 * The page of ports and processes on one of its categories, the same in every window; only a Client
 * reading `workbench-processes` sees one. What it lists comes from `workbench.processes`.
 */
interface WorkbenchProcessesContent {
	readonly contentId: WorkbenchContentId;
	readonly kind: 'processes';
	readonly view: z.infer<typeof WorkbenchProcessesViewSchema>;
}

/**
 * The page that adds up what the Agents on every machine used; only a Client reading
 * `workbench-usage` sees one. What it shows comes from `workbench.usage`.
 */
interface WorkbenchUsageContent {
	readonly contentId: WorkbenchContentId;
	readonly kind: 'usage';
}

type WorkbenchPanelContent =
	| WorkbenchTerminalContent
	| WorkbenchFileContent
	| WorkbenchWebContent
	| WorkbenchProcessesContent
	| WorkbenchUsageContent;

/** A Panel holding a terminal, spelled as every earlier binding reads it. */
interface WorkbenchTerminalPanel {
	readonly childPresentations: readonly WorkbenchPresentation[];
	readonly kind: 'panel';
	readonly panelId: WorkbenchPanelId;
	readonly primaryPresentation: WorkbenchPresentation;
}

/** A Panel holding any other content, which is never a terminal. */
interface WorkbenchContentPanel {
	readonly content: Exclude<WorkbenchPanelContent, WorkbenchTerminalContent>;
	readonly kind: 'panel';
	readonly panelId: WorkbenchPanelId;
}

/**
 * A Panel, one cell of a Tab's split holding exactly one content, as the Server spells it, which a
 * decode keeps, so a decoded snapshot encodes back to the bytes it came from. `panelContent` reads
 * either spelling.
 */
export type WorkbenchPanel = WorkbenchContentPanel | WorkbenchTerminalPanel;

interface WorkbenchPanelNodeSlot {
	readonly node: WorkbenchPanelNode;
	readonly slotId: WorkbenchPanelSlotId;
}

export const WorkbenchSplitRatioSchema = z.number().finite().min(0.1).max(0.9);

interface WorkbenchPanelNodeSplit {
	readonly children: readonly [WorkbenchPanelNodeSlot, WorkbenchPanelNodeSlot];
	readonly kind: 'split';
	readonly orientation: 'horizontal' | 'vertical';
	readonly splitId: WorkbenchSplitId;
	readonly ratio?: number | undefined;
}

export type WorkbenchPanelNode = WorkbenchPanel | WorkbenchPanelNodeSplit;

/** What a window's editor needs to show a file content; equal text names the same view. */
export const WorkbenchFileContentEditorSchema = z
	.string()
	.min(1)
	.max(WORKBENCH_MAXIMUM_FILE_EDITOR_BYTES)
	.refine(
		(value) =>
			!/[\uD800-\uDFFF]/u.test(value) &&
			new TextEncoder().encode(value).length <= WORKBENCH_MAXIMUM_FILE_EDITOR_BYTES,
		"A file content's editor text exceeds the UTF-8 byte limit",
	);

const WorkbenchFileContentSchema = z
	.strictObject({
		contentId: WorkbenchContentIdSchema,
		editor: WorkbenchFileContentEditorSchema.optional(),
		kind: z.literal('file'),
		label: WorkbenchLabelSchema,
		machine: WorkbenchPlacementSchema,
		path: WorkbenchDirectoryPathSchema.optional(),
	})
	.refine(
		(content) => content.editor !== undefined || content.path !== undefined,
		'A file content names its view, its file or both',
	)
	.readonly();

/** An absolute `http` or `https` address as a browser serializes it: printable ASCII, a lowercase scheme, then a host. */
export const WorkbenchWebContentUrlSchema = z
	.string()
	.max(WORKBENCH_MAXIMUM_WEB_CONTENT_URL_BYTES)
	.regex(
		/^https?:\/\/[!"$-.0->@-~][!-~]*$/u,
		"A web content's address must be an absolute http or https URL of printable ASCII",
	);

/**
 * The address of a file on a page's machine as a browser serializes it: `file:///`, the path from the
 * root, and a query and fragment, printable ASCII with valid escapes. It names no computer, and its
 * path holds no backslash, no escaped separator or control character and no `.` or `..` segment,
 * escaped or not.
 */
export const WorkbenchWebContentFileUrlSchema = z
	.string()
	.max(WORKBENCH_MAXIMUM_WEB_CONTENT_URL_BYTES)
	.regex(
		/^file:\/\/\/(?!\/)(?!(?:[^?#]*\/)?(?:\.|%2[Ee]){1,2}(?:[/?#]|$))(?:[!"$&->@-[\]-~]|%(?:2[0-9A-Ea-e]|[34][0-9A-Fa-f]|5[0-9ABD-Fabd-f]|6[0-9A-Fa-f]|7[0-9A-Ea-e]|[89A-Fa-f][0-9A-Fa-f]))*(?:[?#][!-~]*)?$/u,
		"A file's address must be a file URL without a host, of printable ASCII and valid escapes, without . or .. segments",
	);

/** What a document names a page's address by: `url` on the web, `fileUrl` for a file, never both. */
export function namesOneWebContentAddress(value: {
	readonly fileUrl?: string | undefined;
	readonly url?: string | undefined;
}): boolean {
	return value.url === undefined || value.fileUrl === undefined;
}

export const ONE_WEB_CONTENT_ADDRESS = 'A web page shows one address';

/** Control characters and line breaks, which a page host replaces before reporting a title. */
const controlsOrBreaksLine = /[\p{Cc}\u2028\u2029\uD800-\uDFFF]/u;

export const WorkbenchWebContentTitleSchema = z
	.string()
	.refine(
		(value) => !controlsOrBreaksLine.test(value),
		"A web content's title holds no control characters or line breaks",
	)
	.refine(
		(value) => [...value].length <= WORKBENCH_MAXIMUM_WEB_CONTENT_TITLE_LENGTH,
		"A web content's title exceeds the Unicode code-point limit",
	);

export const WorkbenchWebContentProfileSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('default') }).readonly(),
	z
		.strictObject({ kind: z.literal('named'), profileId: WorkbenchBrowserProfileIdSchema })
		.readonly(),
	z
		.strictObject({ kind: z.literal('temporary'), temporaryId: WorkbenchTemporaryProfileIdSchema })
		.readonly(),
]);

/**
 * The profile a command gives a page: the Default profile, a named profile of the catalog, or a
 * Temporary instance, a new blank one when no `temporaryId` names a live instance to share.
 */
export const WorkbenchWebContentProfileChoiceSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('default') }).readonly(),
	z
		.strictObject({ kind: z.literal('named'), profileId: WorkbenchBrowserProfileIdSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('temporary'),
			temporaryId: WorkbenchTemporaryProfileIdSchema.optional(),
		})
		.readonly(),
]);

export const WorkbenchWebContentOpenerSchema = z.discriminatedUnion('kind', [
	z.strictObject({ contentId: WorkbenchContentIdSchema, kind: z.literal('page') }).readonly(),
	z
		.strictObject({ kind: z.literal('terminal'), presentationId: TerminalPresentationIdSchema })
		.readonly(),
]);

const WorkbenchWebContentSchema = z
	.strictObject({
		contentId: WorkbenchContentIdSchema,
		fileUrl: WorkbenchWebContentFileUrlSchema.optional(),
		kind: z.literal('web'),
		machine: WorkbenchPlacementSchema,
		opener: WorkbenchWebContentOpenerSchema.optional(),
		profile: WorkbenchWebContentProfileSchema,
		title: WorkbenchWebContentTitleSchema,
		url: WorkbenchWebContentUrlSchema.optional(),
	})
	.refine(namesOneWebContentAddress, ONE_WEB_CONTENT_ADDRESS)
	.readonly();

/** The services that listen on a port, or the processes of each terminal. */
export const WorkbenchProcessesViewSchema = z.enum(['ports', 'processes']);

const WorkbenchProcessesContentSchema = z
	.strictObject({
		contentId: WorkbenchContentIdSchema,
		kind: z.literal('processes'),
		view: WorkbenchProcessesViewSchema,
	})
	.readonly();

const WorkbenchUsageContentSchema = z
	.strictObject({ contentId: WorkbenchContentIdSchema, kind: z.literal('usage') })
	.readonly();

/** The content of a Panel that holds no terminal: a file, a web page or a page of Orchbee's own. */
const WorkbenchPanelContentSchema = z.discriminatedUnion('kind', [
	WorkbenchFileContentSchema,
	WorkbenchWebContentSchema,
	WorkbenchProcessesContentSchema,
	WorkbenchUsageContentSchema,
]);

/** Whether two browser profile names name the same profile: names compare without regard to case. */
function sameBrowserProfileName(left: string, right: string): boolean {
	return left.toLowerCase() === right.toLowerCase();
}

/**
 * A named profile's name: 1 to 128 UTF-8 bytes without control characters or line breaks, neither
 * starting nor ending with whitespace, and never Default or Temporary in any shipped locale or case.
 */
export const WorkbenchBrowserProfileNameSchema = z
	.string()
	.min(1)
	.refine(
		(value) =>
			new TextEncoder().encode(value).byteLength <= WORKBENCH_MAXIMUM_BROWSER_PROFILE_NAME_BYTES,
		"A browser profile's name exceeds the UTF-8 byte limit",
	)
	.refine(
		(value) => !controlsOrBreaksLine.test(value) && !/^\s|\s$/u.test(value),
		"A browser profile's name holds no control characters, line breaks or surrounding whitespace",
	)
	.refine(
		(value) =>
			!WORKBENCH_RESERVED_BROWSER_PROFILE_NAMES.some((reserved) =>
				sameBrowserProfileName(reserved, value),
			),
		"A browser profile's name is never the Default or Temporary profile's",
	);

/**
 * A named profile of the Session's catalog. One `deleting` takes no new page while Desktop clears its
 * logins on every machine, and leaves the catalog once they are cleared.
 */
const WorkbenchBrowserProfileSchema = z
	.strictObject({
		deleting: z.boolean().optional(),
		name: WorkbenchBrowserProfileNameSchema,
		profileId: WorkbenchBrowserProfileIdSchema,
	})
	.readonly();

/**
 * A Panel holding a terminal spells its Presentations, as every earlier binding reads it; any other
 * Panel spells its content, which is never a terminal.
 */
const WorkbenchPanelSchema = z.union([
	z
		.strictObject({
			childPresentations: z.array(WorkbenchPresentationSchema).readonly(),
			kind: z.literal('panel'),
			panelId: WorkbenchPanelIdSchema,
			primaryPresentation: WorkbenchPresentationSchema,
		})
		.readonly(),
	z
		.strictObject({
			content: WorkbenchPanelContentSchema,
			kind: z.literal('panel'),
			panelId: WorkbenchPanelIdSchema,
		})
		.readonly(),
]);

export const WorkbenchPanelNodeSchema: z.ZodType<WorkbenchPanelNode> = z.lazy(() =>
	z.union([
		WorkbenchPanelSchema,
		z
			.strictObject({
				children: z
					.tuple([
						z
							.strictObject({
								node: WorkbenchPanelNodeSchema,
								slotId: WorkbenchPanelSlotIdSchema,
							})
							.readonly(),
						z
							.strictObject({
								node: WorkbenchPanelNodeSchema,
								slotId: WorkbenchPanelSlotIdSchema,
							})
							.readonly(),
					])
					.readonly(),
				kind: z.literal('split'),
				orientation: z.enum(['horizontal', 'vertical']),
				splitId: WorkbenchSplitIdSchema,
				ratio: WorkbenchSplitRatioSchema.optional(),
			})
			.readonly(),
	]),
);

const WorkbenchTabsAreaSchema = z
	.strictObject({ kind: z.literal('tabs'), terminalContextId: WorkbenchTerminalContextIdSchema })
	.readonly();
/**
 * A floating Area of Tabs, with whether a command opened it for every window to show: a window it
 * appears in while that window runs shows it as a window, where one a person floated elsewhere starts
 * as picture in picture.
 */
const WorkbenchFloatingTabsAreaSchema = z
	.strictObject({
		kind: z.literal('tabs'),
		raised: z.boolean().optional(),
		terminalContextId: WorkbenchTerminalContextIdSchema,
	})
	.readonly();
const WorkbenchFileBarAreaSchema = z
	.strictObject({ areaId: WorkbenchAreaIdSchema, kind: z.literal('file-bar') })
	.readonly();
/** A floating File Bar, with the layout edge it goes back to; absent means the right. */
const WorkbenchFloatingFileBarAreaSchema = z
	.strictObject({
		areaId: WorkbenchAreaIdSchema,
		kind: z.literal('file-bar'),
		side: z.enum(['left', 'right']).optional(),
	})
	.readonly();

const WorkbenchAreaNodeSchema: z.ZodType<WorkbenchAreaNode> = z.lazy(() =>
	z.discriminatedUnion('kind', [
		WorkbenchTabsAreaSchema,
		WorkbenchFileBarAreaSchema,
		z
			.strictObject({
				children: z
					.tuple([
						z
							.strictObject({ node: WorkbenchAreaNodeSchema, slotId: WorkbenchAreaSlotIdSchema })
							.readonly(),
						z
							.strictObject({ node: WorkbenchAreaNodeSchema, slotId: WorkbenchAreaSlotIdSchema })
							.readonly(),
					])
					.readonly(),
				kind: z.literal('split'),
				orientation: z.enum(['horizontal', 'vertical']),
				ratio: WorkbenchSplitRatioSchema.optional(),
				splitId: WorkbenchAreaSplitIdSchema,
			})
			.readonly(),
	]),
);

/**
 * A Workspace's Areas: its split tree and its floating Areas, oldest first. Every Terminal Context of
 * the Workspace and its File Bar appear once, and the tree holds an Area of Tabs.
 */
const WorkbenchWorkspaceLayoutSchema: z.ZodType<WorkbenchWorkspaceLayout> = z
	.strictObject({
		floating: z
			.array(
				z.discriminatedUnion('kind', [
					WorkbenchFloatingTabsAreaSchema,
					WorkbenchFloatingFileBarAreaSchema,
				]),
			)
			.max(WORKBENCH_MAXIMUM_AREAS_PER_WORKSPACE)
			.readonly()
			.optional(),
		root: WorkbenchAreaNodeSchema,
	})
	.readonly();

export const WorkbenchTabGroupSchema = z
	.strictObject({
		color: z.enum(['blue', 'cyan', 'green', 'grey', 'orange', 'pink', 'purple', 'red', 'yellow']),
		groupId: WorkbenchTabGroupIdSchema,
		label: WorkbenchTabGroupLabelSchema,
	})
	.readonly();

const WorkbenchTabSchema = z
	.strictObject({
		automaticLabel: z.boolean().optional(),
		groupId: WorkbenchTabGroupIdSchema.nullable(),
		label: WorkbenchLabelSchema,
		// Where its new Panels place their terminals, present only while that differs from its
		// Workspace's machine.
		machine: WorkbenchPlacementSchema.optional(),
		pinned: z.boolean(),
		root: WorkbenchPanelNodeSchema,
		tabId: WorkbenchTabIdSchema,
	})
	.readonly();

const WorkbenchTerminalContextSchema = z
	.strictObject({
		groups: z
			.array(WorkbenchTabGroupSchema)
			.max(WORKBENCH_MAXIMUM_TAB_GROUPS_PER_CONTEXT)
			.readonly(),
		tabs: z.array(WorkbenchTabSchema).max(WORKBENCH_MAXIMUM_TABS_PER_CONTEXT).readonly(),
		terminalContextId: WorkbenchTerminalContextIdSchema,
	})
	.readonly();

const WorkbenchDirectorySchema = z
	.strictObject({
		directoryId: WorkbenchDirectoryIdSchema,
		workerId: WorkerIdSchema,
		path: WorkbenchDirectoryPathSchema,
		machine: WorkbenchMachineIdSchema.optional(),
	})
	.readonly();

export const WorkbenchWorkspaceSchema = z
	.strictObject({
		automaticLabel: z.boolean().optional(),
		label: WorkbenchLabelSchema,
		projectId: WorkbenchProjectIdSchema.nullable(),
		primaryDirectoryId: WorkbenchDirectoryIdSchema.nullable(),
		terminalContextId: WorkbenchTerminalContextIdSchema,
		terminalDirectory: WorkbenchDirectoryPathSchema.optional(),
		/**
		 * Its Areas, which a Server sends only to a Client that reads `workbench-areas`, and then for every
		 * Workspace; without it the Workspace has one Area of Tabs, `terminalContextId`.
		 */
		layout: WorkbenchWorkspaceLayoutSchema.optional(),
		workspaceId: WorkbenchWorkspaceIdSchema,
	})
	.readonly();

type WorkbenchWorkspace = z.infer<typeof WorkbenchWorkspaceSchema>;

const WorkbenchProjectSchema = z
	.strictObject({
		label: WorkbenchLabelSchema,
		projectId: WorkbenchProjectIdSchema,
	})
	.readonly();

export const WorkbenchWorkspacePlacementSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('ungrouped') }).readonly(),
	z.strictObject({ kind: z.literal('project'), projectId: WorkbenchProjectIdSchema }).readonly(),
	z.strictObject({ kind: z.literal('new-project'), label: WorkbenchLabelSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('alongside'),
			workspaceId: WorkbenchWorkspaceIdSchema,
			projectLabel: WorkbenchLabelSchema,
		})
		.readonly(),
]);

function validateDisplayOrder(
	order: readonly string[] | undefined,
	members: readonly string[],
	entity: string,
	context: z.RefinementCtx,
): void {
	if (order === undefined || order.length === 0) return;
	const identities = new Set(members);
	if (
		order.length !== members.length ||
		identities.size !== members.length ||
		new Set(order).size !== order.length ||
		order.some((id) => !identities.has(id))
	) {
		context.addIssue({
			code: 'custom',
			message: `${entity} display order must be an exact permutation of navigation membership`,
		});
	}
}

const WorkbenchNavigationSchema = z
	.strictObject({
		directories: z.array(WorkbenchDirectorySchema).max(WORKBENCH_MAXIMUM_DIRECTORIES).readonly(),
		projects: z.array(WorkbenchProjectSchema).max(WORKBENCH_MAXIMUM_PROJECTS).readonly(),
		projectOrder: z
			.array(WorkbenchProjectIdSchema)
			.max(WORKBENCH_MAXIMUM_PROJECTS)
			.readonly()
			.optional(),
		workspaces: z.array(WorkbenchWorkspaceSchema).max(WORKBENCH_MAXIMUM_WORKSPACES).readonly(),
		workspaceOrder: z
			.array(WorkbenchWorkspaceIdSchema)
			.max(WORKBENCH_MAXIMUM_WORKSPACES)
			.readonly()
			.optional(),
		/** The Session's named browser profiles, sent only to a Client reading `workbench-web-pages`. */
		browserProfiles: z
			.array(WorkbenchBrowserProfileSchema)
			.max(WORKBENCH_MAXIMUM_BROWSER_PROFILES)
			.readonly()
			.optional(),
	})
	.superRefine((navigation, context) => {
		const browserProfiles = navigation.browserProfiles ?? [];
		validateCanonicalOrder(
			browserProfiles.map((profile) => profile.profileId),
			'Browser profiles',
			context,
		);
		if (
			browserProfiles.some(({ name }, index) =>
				browserProfiles.slice(index + 1).some((other) => sameBrowserProfileName(name, other.name)),
			)
		) {
			context.addIssue({
				code: 'custom',
				message: 'Browser profile names must differ in more than case',
			});
		}
		validateCanonicalOrder(
			navigation.projects.map((project) => project.projectId),
			'Projects',
			context,
		);
		validateCanonicalOrder(
			navigation.directories.map((directory) => directory.directoryId),
			'Directories',
			context,
		);
		validateCanonicalOrder(
			navigation.workspaces.map((workspace) => workspace.workspaceId),
			'Workspaces',
			context,
		);
		const projects = new Set(navigation.projects.map((project) => project.projectId));
		const directories = new Set(navigation.directories.map((directory) => directory.directoryId));
		const groupSizes = new Map<WorkbenchProjectId, number>();
		const contexts = new Set<WorkbenchTerminalContextId>();
		const layoutIdentities: LayoutValidationIdentities = {
			areaIds: new Set(),
			slotIds: new Set(),
			splitIds: new Set(),
		};
		for (const workspace of navigation.workspaces) {
			validateWorkspaceLayout(workspace, layoutIdentities, context);
			for (const terminalContextId of workspaceTerminalContexts(workspace)) {
				if (contexts.has(terminalContextId)) {
					context.addIssue({
						code: 'custom',
						message: 'Each Terminal Context has exactly one navigation owner',
					});
				}
				contexts.add(terminalContextId);
			}
			if (workspace.projectId !== null) {
				const count = (groupSizes.get(workspace.projectId) ?? 0) + 1;
				groupSizes.set(workspace.projectId, count);
				if (
					!projects.has(workspace.projectId) ||
					count > WORKBENCH_MAXIMUM_WORKSPACES_PER_PROJECT
				) {
					context.addIssue({
						code: 'custom',
						message: 'Workspace Project must resolve within its membership bound',
					});
				}
			}
			if (workspace.primaryDirectoryId !== null && !directories.has(workspace.primaryDirectoryId)) {
				context.addIssue({
					code: 'custom',
					message: 'Workspace Directory must resolve in the Session',
				});
			}
		}
		validateDisplayOrder(
			navigation.projectOrder,
			navigation.projects.map((project) => project.projectId),
			'Project',
			context,
		);
		validateDisplayOrder(
			navigation.workspaceOrder,
			navigation.workspaces.map((workspace) => workspace.workspaceId),
			'Workspace',
			context,
		);
	})
	.readonly();

const workbenchSnapshotShapeSchema = z.strictObject({
	kind: z.literal('workbench.snapshot'),
	navigation: WorkbenchNavigationSchema,
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	revision: WorkbenchRevisionSchema,
	sessionId: SessionIdSchema,
	terminalContexts: z
		.array(WorkbenchTerminalContextSchema)
		.max(WORKBENCH_MAXIMUM_TERMINAL_CONTEXTS)
		.readonly(),
});

type WorkbenchSnapshotShape = z.infer<typeof workbenchSnapshotShapeSchema>;

const workbenchSnapshotBaseSchema: z.ZodType<WorkbenchSnapshotShape> = workbenchSnapshotShapeSchema
	.superRefine(validateWorkbenchSnapshot)
	.readonly();

export const WorkbenchSnapshotSchema = z.preprocess(
	(value) => (hasExcessiveDecodedDepth(value) ? excessiveDepthSentinel : value),
	workbenchSnapshotBaseSchema,
);

export const WorkbenchSnapshotReadIntentSchema = z
	.strictObject({
		kind: z.literal('workbench.snapshot.read'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
	})
	.readonly();

const WorkbenchDeltaChangeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({ kind: z.literal('navigation-replaced'), navigation: WorkbenchNavigationSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('terminal-context-upserted'),
			terminalContext: WorkbenchTerminalContextSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('terminal-context-removed'),
			terminalContextId: WorkbenchTerminalContextIdSchema,
		})
		.readonly(),
]);

const workbenchDeltaBaseSchema = z
	.strictObject({
		baseRevision: WorkbenchRevisionSchema,
		changes: z.array(WorkbenchDeltaChangeSchema).max(WORKBENCH_MAXIMUM_DELTA_CHANGES).readonly(),
		kind: z.literal('workbench.delta'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		revision: WorkbenchRevisionSchema,
		sessionId: SessionIdSchema,
	})
	.readonly();

export const WorkbenchDeltaSchema = z.preprocess(
	(value) => (hasExcessiveDecodedDepth(value) ? excessiveDepthSentinel : value),
	workbenchDeltaBaseSchema,
);

export type WorkbenchTerminalContext = z.infer<typeof WorkbenchTerminalContextSchema>;

export type WorkbenchSnapshot = z.infer<typeof WorkbenchSnapshotSchema>;

interface SnapshotValidationIdentities {
	readonly boundTerminalIds: Set<TerminalId>;
	/** Every Presentation's identity and every file or page content's, which name contents alike. */
	readonly contentIdentities: Set<string>;
	readonly groupIds: Set<WorkbenchTabGroupId>;
	/** Every named browser profile a page uses, each of which the catalog must list. */
	readonly namedProfiles: Set<WorkbenchBrowserProfileId>;
	readonly panelIds: Set<WorkbenchPanelId>;
	readonly presentationIds: Set<TerminalPresentationId>;
	readonly slotIds: Set<WorkbenchPanelSlotId>;
	readonly splitIds: Set<WorkbenchSplitId>;
	readonly tabIds: Set<WorkbenchTabId>;
}

interface ContextTreeValidationState {
	nodeCount: number;
}

function validateWorkbenchSnapshot(
	snapshot: WorkbenchSnapshotShape,
	context: z.RefinementCtx,
): void {
	validateCanonicalOrder(
		snapshot.navigation.projects.map((project) => project.projectId),
		'Projects',
		context,
	);
	const referencedContextCounts = new Map<WorkbenchTerminalContextId, number>();
	for (const workspace of snapshot.navigation.workspaces) {
		for (const terminalContextId of workspaceTerminalContexts(workspace)) {
			incrementReference(referencedContextCounts, terminalContextId);
		}
	}

	validateCanonicalOrder(
		snapshot.terminalContexts.map((terminalContext) => terminalContext.terminalContextId),
		'Terminal Contexts',
		context,
	);
	const contextIds = new Set(
		snapshot.terminalContexts.map((terminalContext) => terminalContext.terminalContextId),
	);
	for (const [terminalContextId, count] of referencedContextCounts) {
		if (!contextIds.has(terminalContextId)) {
			context.addIssue({
				code: 'custom',
				message: `Missing referenced Terminal Context ${terminalContextId}`,
			});
		}
		if (count !== 1) {
			context.addIssue({
				code: 'custom',
				message: `Terminal Context ${terminalContextId} is referenced ${count} times`,
			});
		}
	}
	for (const terminalContextId of contextIds) {
		if (!referencedContextCounts.has(terminalContextId)) {
			context.addIssue({
				code: 'custom',
				message: `Unreferenced Terminal Context ${terminalContextId}`,
			});
		}
	}

	const identities: SnapshotValidationIdentities = {
		boundTerminalIds: new Set(),
		contentIdentities: new Set(),
		groupIds: new Set(),
		namedProfiles: new Set(),
		panelIds: new Set(),
		presentationIds: new Set(),
		slotIds: new Set(),
		splitIds: new Set(),
		tabIds: new Set(),
	};
	for (const terminalContext of snapshot.terminalContexts) {
		validateTerminalContext(terminalContext, identities, context);
	}
	const listedProfiles = new Set(
		(snapshot.navigation.browserProfiles ?? []).map((profile) => profile.profileId),
	);
	for (const profileId of identities.namedProfiles) {
		if (!listedProfiles.has(profileId)) {
			context.addIssue({
				code: 'custom',
				message: `A page uses browser profile ${profileId}, which the catalog does not list`,
			});
		}
	}
	const tabCounts = new Map(
		snapshot.terminalContexts.map((terminalContext) => [
			terminalContext.terminalContextId,
			terminalContext.tabs.length,
		]),
	);
	for (const workspace of snapshot.navigation.workspaces) {
		if (workspace.layout !== undefined) {
			validateLayoutOccupancy(workspace.layout, tabCounts, context);
		}
	}
}

interface LayoutValidationIdentities {
	readonly areaIds: Set<WorkbenchAreaId>;
	readonly slotIds: Set<WorkbenchAreaSlotId>;
	readonly splitIds: Set<WorkbenchAreaSplitId>;
}

/** A Panel's one content, whichever way it is spelled. */
export function panelContent(panel: WorkbenchPanel): WorkbenchPanelContent {
	if ('content' in panel) return panel.content;
	const { childPresentations, primaryPresentation } = panel;
	return { childPresentations, kind: 'terminal', primaryPresentation };
}

/**
 * The identity a command names a content by: a file's or page's own, or its main terminal's
 * Presentation's.
 */
export function workbenchContentId(content: WorkbenchPanelContent): string {
	return content.kind === 'terminal'
		? content.primaryPresentation.presentationId
		: content.contentId;
}

/** A Panel's terminal, when it holds one. */
export function panelSoleTerminal(panel: WorkbenchPanel): WorkbenchTerminalContent | undefined {
	const content = panelContent(panel);
	return content.kind === 'terminal' ? content : undefined;
}

/** A Panel's terminal, when it holds one, as a list of at most one. */
export function panelTerminals(panel: WorkbenchPanel): WorkbenchTerminalContent[] {
	const terminal = panelSoleTerminal(panel);
	return terminal === undefined ? [] : [terminal];
}

/** Every Presentation a Panel holds: its terminal's main terminal before its children. */
export function panelPresentations(panel: WorkbenchPanel): WorkbenchPresentation[] {
	return panelTerminals(panel).flatMap((terminal) => [
		terminal.primaryPresentation,
		...terminal.childPresentations,
	]);
}

/**
 * A layout holds the Workspace's File Bar once and at least one Area of Tabs in its split tree, the
 * first of which the Workspace names.
 */
function validateWorkspaceLayout(
	workspace: WorkbenchWorkspace,
	identities: LayoutValidationIdentities,
	context: z.RefinementCtx,
): void {
	const layout = workspace.layout;
	if (layout === undefined) return;
	const fileBars = { count: 0 };
	validateAreaNode(layout.root, 1, fileBars, identities, context);
	for (const area of layout.floating ?? []) {
		if (area.kind === 'file-bar') {
			fileBars.count += 1;
			requireUnique(identities.areaIds, area.areaId, 'Area', context);
		}
	}
	if (fileBars.count !== 1) {
		context.addIssue({ code: 'custom', message: "A layout holds its Workspace's File Bar once" });
	}
	if (dockedTerminalContexts(layout.root)[0] !== workspace.terminalContextId) {
		context.addIssue({
			code: 'custom',
			message: 'A Workspace names the first Area of Tabs in its split tree',
		});
	}
	if (workspaceTerminalContexts(workspace).length > WORKBENCH_MAXIMUM_AREAS_PER_WORKSPACE) {
		context.addIssue({ code: 'custom', message: 'A layout exceeds the Area limit' });
	}
}

function validateAreaNode(
	node: WorkbenchAreaNode,
	depth: number,
	fileBars: { count: number },
	identities: LayoutValidationIdentities,
	context: z.RefinementCtx,
): void {
	if (depth > WORKBENCH_MAXIMUM_AREA_NODE_DEPTH) {
		context.addIssue({ code: 'custom', message: 'An Area split tree exceeds the depth limit' });
		return;
	}
	switch (node.kind) {
		case 'tabs':
			return;
		case 'file-bar':
			fileBars.count += 1;
			requireUnique(identities.areaIds, node.areaId, 'Area', context);
			return;
		case 'split':
			requireUnique(identities.splitIds, node.splitId, 'Area Split', context);
			for (const child of node.children) {
				requireUnique(identities.slotIds, child.slotId, 'Area Slot', context);
				validateAreaNode(child.node, depth + 1, fileBars, identities, context);
			}
	}
}

/**
 * Only the last Area of Tabs in a split tree stays when empty: a floating Area, or one beside another
 * Area of Tabs in the tree, holds a Tab.
 */
function validateLayoutOccupancy(
	layout: WorkbenchWorkspaceLayout,
	tabCounts: ReadonlyMap<WorkbenchTerminalContextId, number>,
	context: z.RefinementCtx,
): void {
	const holdsTabs = (identity: WorkbenchTerminalContextId) => (tabCounts.get(identity) ?? 0) > 0;
	const docked = dockedTerminalContexts(layout.root);
	const floating = (layout.floating ?? []).flatMap((area) =>
		area.kind === 'tabs' ? [area.terminalContextId] : [],
	);
	if ((docked.length > 1 && !docked.every(holdsTabs)) || !floating.every(holdsTabs)) {
		context.addIssue({
			code: 'custom',
			message: 'Only the last Area of Tabs in a split tree stays when empty',
		});
	}
}

function validateTerminalContext(
	terminalContext: WorkbenchTerminalContext,
	identities: SnapshotValidationIdentities,
	context: z.RefinementCtx,
): void {
	const localGroupIds = new Set<WorkbenchTabGroupId>();
	for (const group of terminalContext.groups) {
		requireUnique(localGroupIds, group.groupId, 'Tab Group in Terminal Context', context);
		requireUnique(identities.groupIds, group.groupId, 'Tab Group', context);
	}

	let foundUnpinnedTab = false;
	const groupPositions = new Map<WorkbenchTabGroupId, number[]>();
	const treeState: ContextTreeValidationState = { nodeCount: 0 };
	for (const [index, tab] of terminalContext.tabs.entries()) {
		requireUnique(identities.tabIds, tab.tabId, 'Tab', context);
		if (tab.pinned) {
			if (foundUnpinnedTab) {
				context.addIssue({ code: 'custom', message: 'Pinned Tabs must form one leading prefix' });
			}
			if (tab.groupId !== null) {
				context.addIssue({ code: 'custom', message: `Pinned Tab ${tab.tabId} cannot be grouped` });
			}
		} else {
			foundUnpinnedTab = true;
		}
		if (tab.groupId !== null) {
			if (!localGroupIds.has(tab.groupId)) {
				context.addIssue({
					code: 'custom',
					message: `Tab ${tab.tabId} references a missing Tab Group`,
				});
			}
			const positions = groupPositions.get(tab.groupId) ?? [];
			positions.push(index);
			groupPositions.set(tab.groupId, positions);
		}
		validatePanelNode(tab.root, 1, treeState, identities, context);
	}
	for (const [groupId, positions] of groupPositions) {
		const first = positions[0];
		const last = positions.at(-1);
		if (first === undefined || last === undefined || last - first + 1 !== positions.length) {
			context.addIssue({
				code: 'custom',
				message: `Tab Group ${groupId} members must be contiguous`,
			});
		}
	}
	if (treeState.nodeCount > WORKBENCH_MAXIMUM_PANEL_NODES_PER_CONTEXT) {
		context.addIssue({
			code: 'custom',
			message: `Terminal Context ${terminalContext.terminalContextId} exceeds the Panel/Split node limit`,
		});
	}
}

function validatePanelNode(
	node: WorkbenchPanelNode,
	depth: number,
	state: ContextTreeValidationState,
	identities: SnapshotValidationIdentities,
	context: z.RefinementCtx,
): void {
	state.nodeCount += 1;
	if (depth > WORKBENCH_MAXIMUM_PANEL_NODE_DEPTH) {
		context.addIssue({ code: 'custom', message: 'Panel/Split tree exceeds the depth limit' });
	}
	if (node.kind === 'panel') {
		requireUnique(identities.panelIds, node.panelId, 'Panel', context);
		const content = panelContent(node);
		if (content.kind !== 'terminal') {
			requireUnique(identities.contentIdentities, content.contentId, 'content', context);
			if (content.kind === 'web' && content.profile.kind === 'named') {
				identities.namedProfiles.add(content.profile.profileId);
			}
			return;
		}
		validatePresentation(content.primaryPresentation, identities, context, true);
		for (const presentation of content.childPresentations) {
			validatePresentation(presentation, identities, context, false);
		}
		return;
	}
	requireUnique(identities.splitIds, node.splitId, 'Split', context);
	for (const child of node.children) {
		requireUnique(identities.slotIds, child.slotId, 'Panel Slot', context);
		validatePanelNode(child.node, depth + 1, state, identities, context);
	}
}

/** Whether `failure`'s members are the ones its reason carries. */
function admitsLaunchFailure(failure: z.infer<typeof WorkbenchPresentationLaunchFailureSchema>) {
	switch (failure.reason) {
		case 'terminal-create-failed':
			return (
				(failure.directory !== undefined) === (failure.cause !== undefined) &&
				failure.agentResume !== true &&
				failure.end === undefined
			);
		case 'directory-unavailable':
			return (
				failure.directory !== undefined &&
				failure.executable === null &&
				failure.cause === undefined &&
				failure.end === undefined
			);
		case 'ended-before-restart':
			return (
				failure.executable === null &&
				failure.cause === undefined &&
				failure.agentResume !== true &&
				failure.end !== undefined
			);
	}
}

function validatePresentation(
	presentation: WorkbenchPresentation,
	identities: SnapshotValidationIdentities,
	context: z.RefinementCtx,
	primary: boolean,
): void {
	if (
		presentation.agentDraft !== undefined &&
		(!primary ||
			presentation.binding !== null ||
			presentation.launchFailure !== undefined ||
			presentation.launchProgram !== undefined ||
			presentation.agentNotResumed !== undefined ||
			presentation.agentStartFailure !== undefined ||
			presentation.machine !== undefined)
	) {
		context.addIssue({
			code: 'custom',
			message:
				"An Agent draft stands only on a Panel's unbound main Presentation, beside no launch, failure or machine of its own",
		});
	}
	requireUnique(
		identities.presentationIds,
		presentation.presentationId,
		'Terminal Presentation',
		context,
	);
	requireUnique<string>(
		identities.contentIdentities,
		presentation.presentationId,
		'content',
		context,
	);
	const failure = presentation.launchFailure;
	const held =
		failure?.reason === 'directory-unavailable' || failure?.reason === 'ended-before-restart';
	if (failure !== undefined && !admitsLaunchFailure(failure)) {
		context.addIssue({
			code: 'custom',
			message:
				'An unavailable directory names its directory and may wait for an Agent conversation; an ended terminal names how it ended; a failed creation names a directory exactly beside its cause',
		});
	}
	if (
		presentation.newConversation !== undefined &&
		(presentation.launchFailure !== undefined || presentation.agentStartFailure !== undefined)
	) {
		context.addIssue({
			code: 'custom',
			message: "A new conversation's start stands beside no launch failure or start failure",
		});
	}
	if (presentation.binding !== null) {
		requireUnique(
			identities.boundTerminalIds,
			presentation.binding.terminalId,
			'bound Terminal',
			context,
		);
		if (held) {
			context.addIssue({
				code: 'custom',
				message: 'A restore holds only an unbound Terminal Presentation',
			});
		}
	} else {
		if (failure !== undefined && !held) {
			context.addIssue({
				code: 'custom',
				message: 'A launch failure describes only a bound Terminal Presentation',
			});
		}
		if (presentation.launchProgram !== undefined) {
			context.addIssue({
				code: 'custom',
				message: 'A launched program names only a bound Terminal Presentation',
			});
		}
		if (presentation.agentNotResumed !== undefined) {
			context.addIssue({
				code: 'custom',
				message: 'A resume that typed nothing names only a bound Terminal Presentation',
			});
		}
		if (presentation.agentStartFailure !== undefined) {
			context.addIssue({
				code: 'custom',
				message: 'A start that did not happen names only a bound Terminal Presentation',
			});
		}
		if (presentation.newConversation !== undefined) {
			context.addIssue({
				code: 'custom',
				message: "A new conversation's start names only a bound Terminal Presentation",
			});
		}
		if (presentation.conversationTitle !== undefined) {
			context.addIssue({
				code: 'custom',
				message: "A conversation's title names only a bound Terminal Presentation",
			});
		}
	}
}

function validateCanonicalOrder(
	identities: readonly string[],
	domain: string,
	context: z.RefinementCtx,
): void {
	let previous: string | undefined;
	for (const identity of identities) {
		if (previous !== undefined && compareIdentity(previous, identity) >= 0) {
			context.addIssue({
				code: 'custom',
				message: `${domain} must use unique canonical identity order`,
			});
			return;
		}
		previous = identity;
	}
}

function compareIdentity(left: string, right: string): number {
	if (left < right) return -1;
	return left === right ? 0 : 1;
}

function requireUnique<Identity extends string>(
	identities: Set<Identity>,
	identity: Identity,
	domain: string,
	context: z.RefinementCtx,
): void {
	if (identities.has(identity)) {
		context.addIssue({ code: 'custom', message: `Duplicate ${domain} identity ${identity}` });
		return;
	}
	identities.add(identity);
}

function incrementReference<Identity extends string>(
	counts: Map<Identity, number>,
	identity: Identity,
): void {
	counts.set(identity, (counts.get(identity) ?? 0) + 1);
}

function hasExcessiveDecodedDepth(value: unknown): boolean {
	const pending: { readonly depth: number; readonly value: unknown }[] = [{ depth: 0, value }];
	while (pending.length > 0) {
		const current = pending.pop();
		if (current === undefined) break;
		if (current.depth > MAXIMUM_DECODED_VALUE_DEPTH) return true;
		if (current.value === null || typeof current.value !== 'object') continue;
		for (const child of Object.values(current.value)) {
			pending.push({ depth: current.depth + 1, value: child });
		}
	}
	return false;
}
