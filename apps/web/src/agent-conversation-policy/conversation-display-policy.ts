import {
	endsAtRefusal,
	type AgentConversation,
	type ConversationActivity,
	type ConversationAskedQuestions,
	type ConversationAssistantMessage,
	type ConversationError,
	type ConversationFileChange,
	type ConversationItem,
	type ConversationNotice,
	type ConversationPlan,
	type ConversationRequestRecord,
	type ConversationSubagent,
	type ConversationSubagentState,
	type ConversationText,
	type ConversationThinking,
	type ConversationToolStep,
	type ConversationTurn,
	type ConversationUserMessage,
} from '../agent-conversation-model';
import type {
	ActivityPresentation,
	ChangedFile,
	ConversationPlace,
	ConversationRow,
	StepRow,
	FilePlace,
	FilePlaces,
	FoldCategory,
	FoldCount,
	FoldSummary,
	PathParts,
	StepCounts,
	StepKind,
	StepOutcome,
	StepPresentation,
	SubagentPresentation,
	SubagentSibling,
	TaskNotice,
	TextPiece,
	TurnChanges,
	TurnResume,
	TurnTrigger,
} from './conversation-rows';
import { agentAway } from './agentAway';
import {
	staysOutsideFold,
	withoutReplacedPlanUpdates,
	withoutToldApprovals,
} from './conversation-request-policy';

/** The command that has an Agent compact what came before in its conversation, as a person types it. */
export const COMPACT_COMMAND = '/compact';

/**
 * Every limit the view shows content up to, in one place: what a row shows before "show all", and
 * when a long text splits into rows of its own.
 */
export const CONVERSATION_LIMITS = {
	/** A command's output up to this many lines shows whole... */
	outputLines: 20,
	/** ...and a longer one its first and last lines, with how many lie between. */
	outputHead: 5,
	outputTail: 15,
	/** Shown in full in place up to this many lines; a longer output opens in a viewer. */
	outputInPlace: 200,
	/** A line longer than this is cut, saying how much is left. */
	lineCharacters: 2000,
	/** The last lines of a turn's failed last command, which show without opening it. */
	failedTail: 10,
	/** A diff up to this many lines shows whole, one up to `diffInPlace` in place on request. */
	diffLines: 40,
	diffInPlace: 400,
	/** A new file shows its first lines up to this many. */
	createdFileLines: 20,
	/** A place of its own for changes shows each up to this many lines before the rest. */
	changeLines: 500,
	/** A step that changed more files than this shows each file's title line first. */
	stepFilesOpen: 3,
	/** The list of files a turn changed names this many before "more". */
	changedFiles: 5,
	/** A person's message, a notice or an error folds past this many lines. */
	messageLines: 12,
	/** A text a message quotes folds past this many lines, and past this many characters. */
	quoteLines: 4,
	quoteCharacters: 320,
	/** A code block in an answer folds past this many lines, and a table past this many rows. */
	codeBlockLines: 60,
	tableRows: 30,
	/** A compaction's summary and a side question's answer fold past this many lines. */
	summaryLines: 40,
	/** A step shows how long it took once that is past this. */
	stepDurationMs: 10_000,
	/** A subagent under way counts its time once it has gone on this long. */
	runningTimeMs: 3_000,
	/** A process text this long, and longer than the answer by this factor, is linked from its fold. */
	longerExplanationLength: 800,
	longerExplanationFactor: 2,
	/** A line that sums steps up names this many kinds of step and counts the rest together. */
	foldCounts: 3,
	/** A longer answer shows as rows of about this many characters each. */
	answerPieceLength: 6_000,
	/** A search's details list this many matches before saying how many more there are. */
	searchResults: 20,
	/** A subagent's card shows its last steps up to this many. */
	subagentSteps: 5,
	/** A parameter's value longer than this folds. */
	parameterCharacters: 200,
	/** A thumbnail is at most this tall, in CSS pixels, and keeps its proportions. */
	thumbnailHeight: 160,
	/** A message sent that the Agent has not confirmed in this long may not have reached it. */
	unconfirmedMs: 10_000,
	/** A stop the Agent has not confirmed in this long is one it does not answer. */
	stopUnansweredMs: 10_000,
	/** The input box warns once the Agent uses this share of the context it has before it compacts. */
	contextWarning: 0.9,
	/** The input box names how much of the person's quota is used past this share. */
	quotaShown: 0.8,
} as const;

/** The steps an Agent takes to find its own tools and Agents, which say nothing to a person. */
const INTERNAL_TOOLS: ReadonlySet<string> = new Set([
	'CronList',
	'ListAgents',
	'ToolSearch',
	'list_agents',
	'tool_search',
]);
const LIST_TOOLS: ReadonlySet<string> = new Set([
	'LS',
	'ListDirectory',
	'list_dir',
	'list_directory',
]);
const FIND_TOOLS: ReadonlySet<string> = new Set(['Glob', 'file_search', 'find_by_name', 'glob']);
const WEB_SEARCH_TOOLS: ReadonlySet<string> = new Set(['WebSearch', 'search_web', 'web_search']);
const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/iu;
/** Characters that change the direction text runs in, which can make one name look like another. */
const DIRECTION_CONTROLS = /[؜‎‏‪-‮⁦-⁩]/gu;

/** What the view knows of what the person opened and folded. */
export interface ConversationDisclosureView {
	/** As the person left the row, or `fallback` where they never opened or folded it. */
	readonly isOpen: (key: string, fallback: boolean) => boolean;
	/** The parts inside a row that the person opened. */
	readonly parts: (key: string) => ReadonlySet<string>;
}

export interface TurnRowsInput {
	readonly turn: ConversationTurn;
	/** The folder the Agent worked in, inside which a file shows by its name. */
	readonly workspace: string | null;
	readonly disclosure: ConversationDisclosureView;
	/** Shows the steps an Agent takes to find its own tools, which only debugging wants. */
	readonly showInternalSteps: boolean;
	/** Whether the turn's prompt is the task the Agent that started a subagent gave it. */
	readonly task: boolean;
	/** Whether the turn's answer is what a subagent sent back to the Agent that started it. */
	readonly handoff: boolean;
	/** What the Agent is doing, for a turn under way; null for any other turn, or where it says nothing. */
	readonly activity: ConversationActivity | null;
	/** Whether the conversation ends with the turn, so that what the person can do next is still to do. */
	readonly last: boolean;
}

/** Removes the characters that change the direction of text, for a name or a command on a row. */
export function withoutDirectionControls(text: string): string {
	return text.replace(DIRECTION_CONTROLS, '');
}

/** The text a `ConversationText` holds at hand: all of it, or its start. */
export function textAtHand(text: ConversationText): string {
	return text.kind === 'inline' ? text.text : text.preview;
}

/**
 * What Antigravity CLI keeps for a message, by which its lists name it: one it took in Plan mode as
 * its command for that and the text, which means the same whenever it is sent.
 */
export function keptWords({
	planned,
	text,
}: Pick<ConversationUserMessage, 'planned' | 'text'>): string {
	return planned ? `/plan ${textAtHand(text)}` : textAtHand(text);
}

function textLength(text: ConversationText): number {
	return text.kind === 'inline' ? text.text.length : text.length;
}

/** The key a row's height is kept under: its own key, and what is open in it. */
export function measureKeyOf(key: string, open: boolean, parts: ReadonlySet<string>): string {
	if (parts.size === 0) return open ? `${key}|o` : key;
	return `${key}|${open ? 'o' : ''}|${[...parts].sort().join(',')}`;
}

const TASK_PATTERNS: readonly (readonly [RegExp, (match: RegExpExecArray) => TaskNotice])[] = [
	[
		/^Background command "(.*)" completed \(exit code (\d+)[^)]*\)\s*$/su,
		(match) => ({
			command: noticeCommand(match[1]),
			description: null,
			exitCode: Number(match[2]),
			kind: 'background',
			state: 'finished',
		}),
	],
	[
		/^Background command "(.*)" failed with exit code (\d+)\s*$/su,
		(match) => ({
			command: noticeCommand(match[1]),
			description: null,
			exitCode: Number(match[2]),
			kind: 'background',
			state: 'failed',
		}),
	],
	[
		/^Background command "(.*)" was stopped\b/su,
		(match) => ({
			command: noticeCommand(match[1]),
			description: null,
			exitCode: null,
			kind: 'background',
			state: 'stopped',
		}),
	],
	[
		/^Agent "(.*)" finished\s*$/su,
		(match) => ({ kind: 'subagent', name: lineName(match[1]), state: 'finished' }),
	],
	[
		/^Agent "(.*)" failed\b/su,
		(match) => ({ kind: 'subagent', name: lineName(match[1]), state: 'failed' }),
	],
	[
		/^Agent "(.*)" was stopped\b/su,
		(match) => ({ kind: 'subagent', name: lineName(match[1]), state: 'stopped' }),
	],
];

/** A name or description as one line names it by, safe to show; null where there is none. */
function lineName(text: string | null | undefined): string | null {
	const line = text === null || text === undefined ? '' : firstLineOf(text);
	return line === '' ? null : withoutDirectionControls(line);
}

/** A command as a notice shows it, all of it, safe to show; null where there is none. */
function noticeCommand(text: string | undefined): string | null {
	return text === undefined || text.trim() === '' ? null : withoutDirectionControls(text);
}

/**
 * What a notice about a background task or a subagent says: as the Agent reported it, or where it
 * says it only in words, as those words follow the Agent's usual pattern. A message names the
 * subagent that sent it where the report does, or the main Agent.
 */
function taskNotice(notice: ConversationNotice): TaskNotice | null {
	const report = notice.task;
	if (notice.topic === 'message') {
		const target = report?.target ?? null;
		if (target?.kind !== 'subagent' && target?.kind !== 'main') return null;
		return { from: target.kind, kind: 'message', name: lineName(target.name) };
	}
	if (notice.topic !== 'task') return null;
	if (report !== null && report.target !== null && report.state !== null) {
		const { command, state, target } = report;
		const name = lineName(target.name);
		return target.kind === 'task'
			? {
					command: noticeCommand(command?.commandLine) ?? name,
					description: lineName(command?.description),
					exitCode: report.exitCode,
					kind: 'background',
					state,
				}
			: { kind: 'subagent', name, state };
	}
	if (notice.text.kind !== 'inline') return null;
	for (const [pattern, read] of TASK_PATTERNS) {
		const match = pattern.exec(notice.text.text);
		if (match !== null) return read(match);
	}
	return null;
}

/** A text's first line that is not blank, for a line that stands for all of it. */
function firstLineOf(text: string): string {
	for (const line of text.slice(0, 2048).split('\n')) {
		const trimmed = line.trim();
		if (trimmed !== '') return trimmed;
	}
	return '';
}

function normalizedPath(path: string): string {
	const slashed = path.replace(/\\/gu, '/');
	return /^[a-z]:\//iu.test(slashed) ? slashed.toLowerCase() : slashed;
}

function baseName(path: string): string {
	const trimmed = path.replace(/[\\/]+$/u, '');
	const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
	return index < 0 ? trimmed : trimmed.slice(index + 1);
}

function pathParts(path: string): string[] {
	return path.split(/[\\/]+/u).filter((part) => part !== '');
}

function isAbsolute(path: string): boolean {
	return /^(?:[a-z]:[\\/]|[\\/]|~)/iu.test(path);
}

function isDrive(part: string | undefined): boolean {
	return part !== undefined && /^[a-z]:$/iu.test(part);
}

/** A path's parts from the top of its computer, where it names one: a relative one from the workspace. */
function placedParts(path: string, workspace: string | null): string[] | null {
	if (isAbsolute(path)) return pathParts(path);
	return workspace === null ? null : [...pathParts(workspace), ...pathParts(path)];
}

/** Whether a path's parts begin with a folder's, a drive's in any case. */
function startsWith(parts: readonly string[], folder: readonly string[]): boolean {
	if (folder.length > parts.length) return false;
	const anyCase = isDrive(folder[0]);
	return folder.every((part, index) => {
		const other = parts[index];
		return anyCase ? other?.toLowerCase() === part.toLowerCase() : other === part;
	});
}

/** A folder's parts written as a path on the computer it is on, as `example` writes it. */
function folderPath(parts: readonly string[], example: string): string {
	if (isDrive(parts[0])) return parts.length === 1 ? `${parts[0] ?? ''}\\` : parts.join('\\');
	return example.startsWith('~') ? parts.join('/') : `/${parts.join('/')}`;
}

/**
 * Where a list of files shows each: its name after its folders from the workspace, or, when a file
 * lies outside it, from the folder all the files share, which the list names once. Files with no
 * such folder in common show their folders whole.
 */
export function filePlaces(paths: readonly string[], workspace: string | null): FilePlaces {
	const placed = paths.map((path) => ({ parts: placedParts(path, workspace), path }));
	let root: readonly string[] | null = null;
	let base: string | null = null;
	const workspaceParts = workspace === null ? null : pathParts(workspace);
	if (
		workspaceParts !== null &&
		placed.every((entry) => entry.parts !== null && startsWith(entry.parts, workspaceParts))
	) {
		root = workspaceParts;
	} else if (placed.length > 0 && placed.every((entry) => entry.parts !== null)) {
		let common = placed[0]?.parts?.slice(0, -1) ?? [];
		for (const entry of placed) {
			const folder = entry.parts?.slice(0, -1) ?? [];
			let shared = 0;
			while (shared < common.length && startsWith(folder, common.slice(0, shared + 1))) shared += 1;
			common = common.slice(0, shared);
		}
		// A drive or the top of a computer is no place a person would call the files' folder.
		if (common.length > 1 || (common.length === 1 && !isDrive(common[0]))) {
			root = common;
			base = withoutDirectionControls(folderPath(common, paths[0] ?? ''));
		}
	}
	const places = new Map<string, FilePlace>();
	for (const { parts, path } of placed) {
		const name = baseName(path);
		const directory =
			root === null || parts === null
				? path.slice(0, path.length - name.length)
				: parts
						.slice(root.length, -1)
						.map((part) => `${part}/`)
						.join('');
		places.set(path, {
			directory: withoutDirectionControls(directory),
			name: withoutDirectionControls(name),
		});
	}
	return { base, places };
}

/**
 * The names a turn's files show by: a file's own name, with as many folders before it as tell it
 * from another of the same name in the turn, and the whole path for one outside the workspace.
 */
function shownFileNames(paths: Iterable<string>, workspace: string | null): Map<string, string> {
	const root = workspace === null ? null : `${normalizedPath(workspace).replace(/\/+$/u, '')}/`;
	const byName = new Map<string, Set<string>>();
	for (const path of paths) {
		const name = baseName(path);
		let same = byName.get(name);
		if (same === undefined) {
			same = new Set();
			byName.set(name, same);
		}
		same.add(path);
	}
	const shown = new Map<string, string>();
	for (const [name, same] of byName) {
		for (const path of same) {
			const outside = isAbsolute(path) && (root === null || !normalizedPath(path).startsWith(root));
			if (outside) {
				shown.set(path, withoutDirectionControls(path));
				continue;
			}
			if (same.size === 1) {
				shown.set(path, withoutDirectionControls(name));
				continue;
			}
			const parts = pathParts(path);
			let depth = 2;
			const others = [...same].filter((other) => other !== path).map(pathParts);
			while (
				depth < parts.length &&
				others.some((other) => other.slice(-depth).join('/') === parts.slice(-depth).join('/'))
			) {
				depth += 1;
			}
			shown.set(path, withoutDirectionControls(parts.slice(-depth).join('/')));
		}
	}
	return shown;
}

/** What kind of step a step is, as its row says it. */
export function stepKind(step: ConversationToolStep): StepKind {
	switch (step.action) {
		case 'create':
		case 'delete':
		case 'edit':
			return 'change';
		case 'read':
			if (LIST_TOOLS.has(step.toolName)) return 'list';
			return step.images.length > 0 || (step.subject !== null && IMAGE_EXTENSION.test(step.subject))
				? 'image'
				: 'read';
		case 'search':
			return FIND_TOOLS.has(step.toolName) ? 'find' : 'search';
		case 'run':
			return step.status === 'background' ? 'background' : 'run';
		case 'web':
			if (WEB_SEARCH_TOOLS.has(step.toolName)) return 'web-search';
			return step.subject !== null && /^https?:\/\//iu.test(step.subject)
				? 'web-open'
				: 'web-search';
		case 'plan':
			return 'plan';
		case 'subagent':
			return 'subagent';
		case 'image':
			return 'generate';
		case 'message':
			return 'message';
		case 'monitor':
			return 'monitor';
		case 'schedule':
			return 'schedule';
		case 'skill':
			return 'skill';
		case 'stop':
			return 'stop';
		case 'wait':
			return 'wait';
		case 'ask':
			return 'ask';
		case 'mcp':
		case 'other':
			return 'tool';
	}
}

function foldCategory(kind: StepKind): FoldCategory | null {
	switch (kind) {
		case 'subagent':
			return 'subagent';
		case 'change':
			return 'change';
		case 'background':
		case 'run':
			return 'run';
		case 'image':
		case 'list':
		case 'read':
			return 'read';
		case 'find':
		case 'search':
			return 'search';
		case 'web-open':
		case 'web-search':
			return 'web';
		case 'ask':
		case 'tool':
			return 'tool';
		case 'message':
			return 'message';
		case 'wait':
			return 'wait';
		case 'generate':
		case 'monitor':
		case 'plan':
		case 'schedule':
		case 'skill':
		case 'stop':
			return null;
	}
}

/** How a step ended, as far as its record tells. A command's exit code counts apart from a failure. */
export function stepOutcome(step: ConversationToolStep): StepOutcome {
	const exitCode = step.command?.exitCode ?? null;
	switch (step.status) {
		case 'succeeded':
		case 'failed':
			if (exitCode !== null && exitCode !== 0) {
				// An exit code the Agent explained, as a search that found nothing, is no failure.
				return (step.command?.exitNote ?? null) === null
					? { code: exitCode, kind: 'exit-code' }
					: { kind: 'done' };
			}
			return step.status === 'failed'
				? {
						httpStatus: step.failure?.httpStatus ?? null,
						kind: 'failed',
						reason: step.failure?.reason ?? null,
					}
				: { kind: 'done' };
		case 'blocked':
			return { kind: 'blocked', reason: step.failure?.text ?? null };
		case 'timed-out':
			return { kind: 'timed-out' };
		case 'denied':
			return { kind: 'declined' };
		case 'cancelled':
		case 'interrupted':
			return { kind: 'interrupted' };
		case 'background':
			return { kind: 'background' };
		case 'awaiting-approval':
			return { kind: 'awaiting' };
		// A record that ends before a step's result tells nothing of how it went.
		case 'running':
		case 'unknown':
			return { kind: 'unknown' };
	}
}

function failed(outcome: StepOutcome): boolean {
	switch (outcome.kind) {
		case 'blocked':
		case 'exit-code':
		case 'failed':
		case 'timed-out':
			return true;
		case 'awaiting':
		case 'background':
		case 'declined':
		case 'done':
		case 'interrupted':
		case 'running':
		case 'unknown':
			return false;
	}
}

/**
 * A file's shown name in the parts it gives way between, for a whole path, which only a file outside
 * the workspace shows. Null for a name from the workspace, and for a path with no folder between its
 * start and the folder the file is in.
 */
function wholePathParts(shown: string): PathParts | null {
	if (!isAbsolute(shown)) return null;
	const separators = [...shown.matchAll(/[\\/]/gu)].map((separator) => separator.index);
	const folder = separators.at(-2);
	const name = separators.at(-1);
	if (folder === undefined || folder === 0 || name === undefined) return null;
	return {
		folder: shown.slice(folder, name),
		name: shown.slice(name),
		start: shown.slice(0, folder),
	};
}

/** Where a search looked, from the workspace where it is inside it. */
function scopeName(scope: string, workspace: string | null): string {
	if (workspace !== null && isAbsolute(scope)) {
		const root = `${normalizedPath(workspace).replace(/\/+$/u, '')}/`;
		if (normalizedPath(scope).startsWith(root)) {
			return withoutDirectionControls(scope.replaceAll('\\', '/').slice(root.length));
		}
	}
	return withoutDirectionControls(scope);
}

function sum(one: number | null, other: number | null): number | null {
	if (one === null) return other;
	return other === null ? one : one + other;
}

function stepPresentation(
	step: ConversationToolStep,
	names: ReadonlyMap<string, string>,
	workspace: string | null,
	live: boolean,
): StepPresentation {
	const kind = stepKind(step);
	// A step without its result in a turn under way is on its way, where a record would not tell.
	const outcome: StepOutcome =
		live && step.status === 'running' ? { kind: 'running', since: step.time } : stepOutcome(step);
	// A step the person declined changed nothing, and lasted only as long as it waited for them.
	const declined = outcome.kind === 'declined';
	const linesTold = !declined && outcome.kind !== 'unknown';
	// A wait's title says how long it lasted.
	const durationMs =
		kind !== 'wait' &&
		!declined &&
		step.durationMs !== null &&
		step.durationMs > CONVERSATION_LIMITS.stepDurationMs
			? step.durationMs
			: null;
	let subject = step.subject === null ? null : withoutDirectionControls(step.subject);
	let fullSubject: string | null = null;
	let subjectPath: PathParts | null = null;
	let commandLines = 0;
	let description: string | null = null;
	let added: number | null = null;
	let removed: number | null = null;
	let movedTo: string | null = null;
	let movedToPath: string | null = null;
	if (kind === 'run' || kind === 'background') {
		const command = step.command?.commandLine ?? step.subject ?? '';
		const lines = command.split('\n');
		commandLines = lines.length;
		subject = withoutDirectionControls(lines[0] ?? '');
		fullSubject = commandLines > 1 ? command : null;
		const described = step.command?.description ?? null;
		description = described === null ? null : withoutDirectionControls(firstLineOf(described));
	} else if (kind === 'change') {
		for (const change of step.changes) {
			added = sum(added, change.added);
			removed = sum(removed, change.removed);
		}
		const only = step.changes.length === 1 ? step.changes[0] : undefined;
		const path = only?.path ?? step.subject;
		if (path !== null && path !== undefined) {
			subject = names.get(path) ?? withoutDirectionControls(baseName(path));
			fullSubject = path;
			// A title names the file only where the step changed one.
			subjectPath = step.changes.length > 1 ? null : wholePathParts(subject);
		}
		if (only?.movedTo !== null && only?.movedTo !== undefined) {
			movedTo = names.get(only.movedTo) ?? withoutDirectionControls(baseName(only.movedTo));
			movedToPath = only.movedTo;
		}
	} else if ((kind === 'read' || kind === 'image' || kind === 'list') && step.subject !== null) {
		subject = names.get(step.subject) ?? withoutDirectionControls(baseName(step.subject));
		fullSubject = step.subject;
		subjectPath = wholePathParts(subject);
	}
	const undone =
		(kind === 'ask' && failed(outcome)) ||
		((kind === 'change' || kind === 'image' || kind === 'list' || kind === 'read') &&
			((subject !== null && subject !== '') || step.changes.length > 1) &&
			(failed(outcome) || outcome.kind === 'interrupted'));
	const plan =
		step.plan === null
			? null
			: {
					done: step.plan.filter((entry) => entry.status === 'completed').length,
					total: step.plan.length,
				};
	const target =
		step.target === null
			? null
			: {
					...step.target,
					name: step.target.name === null ? null : withoutDirectionControls(step.target.name),
				};
	return {
		added: linesTold && !undone ? added : null,
		change:
			kind === 'change' && step.changes.length === 1 ? (step.changes[0]?.change ?? null) : null,
		commandLines,
		description,
		durationMs,
		files: step.changes.length,
		followUp: step.message?.task ?? false,
		fullSubject,
		kind,
		matches: step.matches,
		movedTo,
		movedToPath,
		outcome,
		plan,
		readRange: kind === 'read' ? step.readRange : null,
		removed: linesTold && !undone ? removed : null,
		schedule: step.schedule,
		scope:
			(kind === 'search' || kind === 'find') && step.scope !== null
				? scopeName(step.scope, workspace)
				: null,
		server: step.server,
		subject,
		subjectPath,
		target,
		tool: withoutDirectionControls(step.toolName),
		undone,
		waitedMs: kind === 'wait' ? step.durationMs : null,
	};
}

/**
 * The types that are the usual and need no tag: the one Claude Code gives a subagent started without
 * one, and Antigravity's for a subagent like the Agent itself.
 */
const USUAL_AGENT_TYPES: ReadonlySet<string> = new Set(['general-purpose', 'self']);

/** The subagent a step started, as its card shows it. */
function subagentPresentation(
	step: ConversationToolStep,
	subagent: ConversationSubagent,
	siblings: readonly SubagentSibling[],
): SubagentPresentation {
	const result = subagent.result === null ? '' : firstLineOf(textAtHand(subagent.result));
	let now: string | null = null;
	if (subagent.state === 'finished' || subagent.state === 'idle') {
		now = result === '' ? null : result;
	} else if (subagent.state === 'failed') {
		const reason =
			result === ''
				? firstLineOf(step.failure?.text ?? (step.output === null ? '' : textAtHand(step.output)))
				: result;
		now = reason === '' ? null : reason;
	}
	const name = subagent.name ?? (step.subject === null ? null : firstLineOf(step.subject));
	const works = subagent.state === 'running' || subagent.state === 'starting';
	return {
		agentType:
			subagent.agentType === null || USUAL_AGENT_TYPES.has(subagent.agentType)
				? null
				: withoutDirectionControls(subagent.agentType),
		durationMs: works ? null : step.durationMs,
		effort: subagent.effort,
		model: subagent.model,
		name: name === null || name === '' ? null : withoutDirectionControls(name),
		now: now === null ? null : withoutDirectionControls(now),
		siblings,
		since: works ? subagent.since : null,
		state: subagent.state,
	};
}

/** The subagents started together, by the step that started each. */
function siblingsOf(steps: readonly ConversationToolStep[]): SubagentSibling[] {
	return steps.flatMap((step) => {
		const { subagent } = step;
		if (subagent === null) return [];
		const name = subagent.name ?? step.subject;
		return [
			{
				link: subagent.conversation,
				name: name === null ? null : withoutDirectionControls(firstLineOf(name)),
				state: subagent.state,
				stepId: step.id,
			},
		];
	});
}

/** How many subagents are in each state, the most first. */
function stateCounts(
	steps: readonly ConversationToolStep[],
): { readonly state: ConversationSubagentState; readonly count: number }[] {
	const counts = new Map<ConversationSubagentState, number>();
	for (const step of steps) {
		const told = step.subagent?.state ?? 'unknown';
		// One that reported has finished, though the Agent could give it more work.
		const state = told === 'idle' ? 'finished' : told;
		counts.set(state, (counts.get(state) ?? 0) + 1);
	}
	return [...counts]
		.map(([state, count]) => ({ count, state }))
		.sort((one, other) => other.count - one.count);
}

/** Whether a part of the Agent's thinking has words to show. */
function hasWords({ text }: ConversationThinking): boolean {
	return text !== null && (text.kind === 'deferred' || text.text.trim() !== '');
}

/** The steps of a kind as a line sums them up. */
interface StepTally {
	failed: number;
	/** The files that steps read or changed, and those that steps were to and did not. */
	readonly files: Set<string>;
	readonly missed: Set<string>;
	steps: number;
	/** How many steps did what they were to do, as far as anyone knows. */
	went: number;
}

/**
 * How a line sums steps up: by kind, in the order the kinds first came, each with how many of its
 * steps failed; past a few kinds, the rest only as a number of steps. A file counts as read or
 * changed only where a step did.
 */
function stepCounts(steps: readonly ConversationToolStep[]): StepCounts {
	const tallies = new Map<FoldCategory, StepTally>();
	let otherSteps = 0;
	for (const step of steps) {
		const category = foldCategory(stepKind(step));
		if (category === null) {
			otherSteps += 1;
			continue;
		}
		let tally = tallies.get(category);
		if (tally === undefined) {
			tally = { failed: 0, files: new Set(), missed: new Set(), steps: 0, went: 0 };
			tallies.set(category, tally);
		}
		const outcome = stepOutcome(step);
		const missed = failed(outcome) || outcome.kind === 'declined' || outcome.kind === 'interrupted';
		tally.steps += 1;
		if (failed(outcome)) tally.failed += 1;
		if (!missed) tally.went += 1;
		const files = missed ? tally.missed : tally.files;
		if (category === 'change') {
			for (const change of step.changes) files.add(normalizedPath(change.path));
		} else if (category === 'read') {
			files.add(normalizedPath(step.subject ?? step.id));
		}
	}
	const counts: FoldCount[] = [];
	for (const [category, tally] of tallies) {
		const ofFiles = category === 'change' || category === 'read';
		const undone = ofFiles && tally.went === 0;
		const files = undone ? tally.missed : tally.files;
		const count = ofFiles ? Math.max(files.size, 1) : tally.steps;
		if (counts.length < CONVERSATION_LIMITS.foldCounts) {
			counts.push({ category, count, failed: undone ? 0 : tally.failed, undone });
		} else {
			otherSteps += tally.steps;
		}
	}
	return { counts, otherSteps };
}

/**
 * Where a long answer splits into rows: at a blank line outside a code block before a line that
 * starts a block of its own, about every `answerPieceLength` characters. An answer that grows keeps
 * the rows it has, and only ever begins another at its end.
 */
function answerPieces(text: string): readonly TextPiece[] | null {
	if (text.length <= CONVERSATION_LIMITS.answerPieceLength) return null;
	const pieces: TextPiece[] = [];
	let start = 0;
	let fence: string | null = null;
	let lineStart = 0;
	let previousBlank = false;
	while (lineStart < text.length) {
		const found = text.indexOf('\n', lineStart);
		const lineEnd = found < 0 ? text.length : found;
		const line = text.slice(lineStart, lineEnd);
		const marker = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
		if (fence === null && marker !== undefined) {
			if (previousBlank && lineStart - start >= CONVERSATION_LIMITS.answerPieceLength) {
				pieces.push({ end: lineStart, start });
				start = lineStart;
			}
			fence = marker;
		} else if (fence !== null) {
			if (marker !== undefined && marker[0] === fence[0] && marker.length >= fence.length) {
				fence = null;
			}
		} else if (
			previousBlank &&
			line !== '' &&
			!/^\s/u.test(line) &&
			lineStart - start >= CONVERSATION_LIMITS.answerPieceLength
		) {
			pieces.push({ end: lineStart, start });
			start = lineStart;
		}
		previousBlank = fence === null && line.trim() === '';
		lineStart = lineEnd + 1;
	}
	if (pieces.length === 0) return null;
	pieces.push({ end: text.length, start });
	return pieces;
}

/** The rows of a turn that a person did not start: the notice the Agent took up. */
function turnTrigger(
	turn: ConversationTurn,
	first: ConversationItem | undefined,
): TurnTrigger | null {
	if (turn.prompt !== null || first?.kind !== 'notice') return null;
	if (first.topic !== 'task' && first.topic !== 'message' && first.topic !== 'schedule')
		return null;
	return { notice: first, task: taskNotice(first) };
}

/** Which of a turn's messages are its answer: as the Agent marked them, or the text after its last step. */
function answerMessages(items: readonly ConversationItem[]): ReadonlySet<string> {
	const answers = new Set<string>();
	const marked = items.some(
		(item) => item.kind === 'assistant-message' && item.role !== null && item.role !== 'note',
	);
	if (marked) {
		for (const item of items) {
			if (item.kind === 'assistant-message' && item.role === 'answer') answers.add(item.id);
		}
		return answers;
	}
	let lastPlan = -1;
	let lastStep = -1;
	items.forEach((item, index) => {
		if (item.kind === 'plan') lastPlan = index;
		// A plan with more said after it is a step on the way there; one at the end is answered with.
		if (item.kind === 'tool') lastStep = index;
		else if (item.kind === 'assistant-message') lastStep = Math.max(lastStep, lastPlan);
	});
	for (const item of items.slice(lastStep + 1)) {
		if (item.kind === 'assistant-message' && item.role !== 'note') answers.add(item.id);
	}
	return answers;
}

/** The messages of the Agent's last answer, in order; none before its first, or while it writes one. */
export function lastAnswer({
	entries,
}: AgentConversation): readonly ConversationAssistantMessage[] {
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (entry?.kind !== 'turn') continue;
		const answers = answerMessages(entry.items);
		const messages = entry.items.flatMap((item) =>
			item.kind === 'assistant-message' && answers.has(item.id) && !item.writing ? [item] : [],
		);
		if (messages.length > 0) return messages;
	}
	return [];
}

/** Whether an error is of a request that failed, which the Agent can make again. */
function failedRequest(item: ConversationItem | undefined): item is ConversationError {
	return item?.kind === 'error' && item.cause !== 'cut-off' && item.cause !== 'refused';
}

/**
 * The error the items end with, after those of the tries at the same request before it, between which
 * the Agent did no more than think; none where they do not end with one.
 */
function lastErrors(items: readonly ConversationItem[]): readonly ConversationError[] {
	const last = items.at(-1);
	if (last?.kind !== 'error') return [];
	const errors = [last];
	if (!failedRequest(last)) return errors;
	for (let index = items.length - 2; index >= 0; index -= 1) {
		const item = items[index];
		if (failedRequest(item)) errors.unshift(item);
		else if (item?.kind !== 'thinking') break;
	}
	return errors;
}

/**
 * The items with each message of the person's that came between the tries at a request before those
 * tries: it says nothing of whether they went through, which what the Agent does next tells.
 */
function messagesBeforeTries(items: readonly ConversationItem[]): readonly ConversationItem[] {
	const ordered: ConversationItem[] = [];
	for (const item of items) {
		let place = ordered.length;
		if (item.kind === 'user-message') {
			for (let at = place - 1; at >= 0; at -= 1) {
				const before = ordered[at];
				if (failedRequest(before)) place = at;
				else if (before?.kind !== 'thinking') break;
			}
		}
		ordered.splice(place, 0, item);
	}
	return ordered;
}

/** Whether the next of the items from `index` on, but for the Agent's thinking, is a request that failed. */
function failsNext(items: readonly ConversationItem[], index: number): boolean {
	return failedRequest(items.slice(index).find((item) => item.kind !== 'thinking'));
}

/** Steps that ended one after another, or subagents started together, which one line sums up. */
interface ProcessGroup {
	readonly kind: 'group' | 'subagents';
	readonly key: string;
	readonly steps: readonly ConversationToolStep[];
}

/**
 * A process as its rows show it: steps that ended one after another summed up in one line, subagents
 * started together as one group, tries at a request until one went through in one line, and the rest
 * one by one.
 */
type ProcessEntry =
	| ProcessGroup
	| {
			readonly kind: 'retries';
			readonly key: string;
			readonly errors: readonly ConversationError[];
			readonly last: ConversationError;
	  }
	| { readonly kind: 'item'; readonly item: ConversationItem };

/** Whether a process shows an entry: not thinking of which the record holds no words. */
function shows(entry: ProcessEntry): boolean {
	return entry.kind !== 'item' || entry.item.kind !== 'thinking' || hasWords(entry.item);
}

/**
 * Whether a step keeps a line of its own among the steps around it: a change, which opens to what it
 * changed, a plan, and a step not done yet, in a turn that goes on or waiting for the person.
 */
function standsAlone(step: ConversationToolStep, kind: StepKind, live: boolean): boolean {
	return (
		kind === 'change' ||
		kind === 'plan' ||
		step.status === 'awaiting-approval' ||
		(live && step.status === 'running')
	);
}

/**
 * The entries of a process in the order they came. Steps that ended one after another sum up in one
 * line, a step alone in a line of its own; a step not done yet stands after the steps that ended
 * around it, so that it joins the line above once it ends. Thinking, text, a notice and a change end
 * the line. Two or more subagents started one after another are a group of their own. The Agent went
 * on after every error among them that failed a request, so those in a row stand for its tries.
 */
function processEntries(items: readonly ConversationItem[], live: boolean): ProcessEntry[] {
	const entries: ProcessEntry[] = [];
	let errors: ConversationError[] = [];
	let ended: ConversationToolStep[] = [];
	let underWay: ConversationToolStep[] = [];
	let subagents: ConversationToolStep[] = [];
	const flushSteps = (): void => {
		const [first] = ended;
		if (first !== undefined) {
			entries.push(
				ended.length === 1
					? { item: first, kind: 'item' }
					: { key: `g:${first.id}`, kind: 'group', steps: ended },
			);
		}
		for (const step of underWay) entries.push({ item: step, kind: 'item' });
		ended = [];
		underWay = [];
	};
	const flushSubagents = (): void => {
		const [first] = subagents;
		if (first !== undefined) {
			entries.push(
				subagents.length === 1
					? { item: first, kind: 'item' }
					: { key: `ag:${first.id}`, kind: 'subagents', steps: subagents },
			);
		}
		subagents = [];
	};
	const flushErrors = (): void => {
		const [first] = errors;
		const last = errors.at(-1);
		if (first !== undefined && last !== undefined) {
			entries.push({ errors, key: `rt:${first.id}`, kind: 'retries', last });
		}
		errors = [];
	};
	for (const [index, item] of items.entries()) {
		if (item.kind !== 'tool') {
			flushSteps();
			flushSubagents();
			if (failedRequest(item)) {
				errors.push(item);
				continue;
			}
			// What it thought between two tries does not part them.
			if (item.kind !== 'thinking' || !failsNext(items, index)) flushErrors();
			entries.push({ item, kind: 'item' });
			continue;
		}
		flushErrors();
		const kind = stepKind(item);
		if (kind === 'subagent') {
			flushSteps();
			subagents.push(item);
			continue;
		}
		flushSubagents();
		if (!standsAlone(item, kind, live)) ended.push(item);
		else if (kind === 'change' || kind === 'plan') {
			flushSteps();
			entries.push({ item, kind: 'item' });
		} else underWay.push(item);
	}
	flushSteps();
	flushSubagents();
	flushErrors();
	return entries;
}

/**
 * The subagents a turn's items started together with the one `stepId` started, itself among them, as
 * the turn's rows group them; none for one started alone.
 */
export function subagentSiblings(
	items: readonly ConversationItem[],
	stepId: string,
): readonly SubagentSibling[] {
	for (const entry of processEntries(items, false)) {
		if (entry.kind === 'subagents' && entry.steps.some(({ id }) => id === stepId)) {
			return siblingsOf(entry.steps);
		}
	}
	return [];
}

/** Rows open only by the policy's default: none. */
const NOT_AUTO_OPEN: readonly string[] = [];

/** Builds rows with the keys, nesting and open state the policy decided. */
class TurnRowWriter {
	readonly rows: ConversationRow[] = [];
	readonly #turn: string;
	readonly #disclosure: ConversationDisclosureView;
	readonly #names: ReadonlyMap<string, string>;
	readonly #workspace: string | null;
	/** Whether the turn goes on, whose steps without a result are on their way. */
	readonly #live: boolean;
	/** What the person can send to go on after the error this turn ended on; null for nothing. */
	readonly #resume: TurnResume | null;
	/** The item the conversation ends with, where it ends with this turn. */
	readonly #lastItem: ConversationItem | undefined;
	/** The rows open only by default that the rows written now show in. */
	#autoOpen: readonly string[] = NOT_AUTO_OPEN;

	constructor(
		turn: string,
		disclosure: ConversationDisclosureView,
		names: ReadonlyMap<string, string>,
		workspace: string | null,
		live: boolean,
		lastItem: ConversationItem | undefined,
		resume: TurnResume | null,
	) {
		this.#turn = turn;
		this.#disclosure = disclosure;
		this.#names = names;
		this.#workspace = workspace;
		this.#live = live;
		this.#lastItem = lastItem;
		this.#resume = resume;
	}

	/** The fields every row has, with its open state as the person left it or as `fallback` says. */
	base(
		key: string,
		fold: string | null,
		depth: 0 | 1 | 2,
		fallback = false,
	): {
		readonly autoOpen: readonly string[];
		readonly depth: 0 | 1 | 2;
		readonly fold: string | null;
		readonly key: string;
		readonly measureKey: string;
		readonly open: boolean;
		readonly parts: ReadonlySet<string>;
		readonly turn: string;
	} {
		const open = this.#disclosure.isOpen(key, fallback);
		const parts = this.#disclosure.parts(key);
		return {
			autoOpen: this.#autoOpen,
			depth,
			fold,
			key,
			measureKey: measureKeyOf(key, open, parts),
			open,
			parts,
			turn: this.#turn,
		};
	}

	text(
		message: ConversationAssistantMessage,
		role: 'answer' | 'note' | 'process',
		fold: string | null,
		depth: 0 | 1,
	): void {
		const key = `x:${message.id}`;
		const pieces =
			role === 'answer' && message.text.kind === 'inline' ? answerPieces(message.text.text) : null;
		const { writing } = message;
		const previous = this.rows.at(-1);
		const followsMessage = fold === null && previous?.kind === 'message' && previous.fold === null;
		if (pieces === null) {
			this.rows.push({
				...this.base(key, fold, depth),
				followsMessage,
				kind: 'text',
				message,
				piece: null,
				role,
				writing,
			});
			return;
		}
		pieces.forEach((piece, index) => {
			// The first keeps the row that the answer had before it grew longer than one.
			const pieceKey = index === 0 ? key : `${key}:${String(index)}`;
			this.rows.push({
				...this.base(pieceKey, fold, depth),
				followsMessage: followsMessage && index === 0,
				kind: 'text',
				message,
				piece,
				role,
				writing,
			});
		});
	}

	message(
		message: ConversationUserMessage,
		midTurn: boolean,
		task: boolean,
		fold: string | null,
	): void {
		this.rows.push({
			...this.base(`p:${message.id}`, fold, fold === null ? 0 : 1),
			aside: false,
			kind: 'message',
			message,
			// A command of the Agent's adds nothing to its turn.
			midTurn: midTurn && message.via !== 'command',
			task,
		});
	}

	error(error: ConversationError, fold: string | null, depth: 0 | 1, tries = 1): void {
		const last = error === this.#lastItem;
		this.rows.push({
			...this.base(`e:${error.id}`, fold, depth),
			error,
			kind: 'error',
			last,
			resume: last ? this.#resume : null,
			tries,
		});
	}

	retries(
		{ errors, key, last }: Extract<ProcessEntry, { kind: 'retries' }>,
		fold: string | null,
		depth: 0 | 1,
	): void {
		this.rows.push({ ...this.base(key, fold, depth), errors, kind: 'retries', last });
	}

	notice(notice: ConversationNotice, fold: string | null, depth: 0 | 1): void {
		this.rows.push({
			...this.base(`n:${notice.id}`, fold, depth),
			kind: 'notice',
			notice,
			task: taskNotice(notice),
		});
	}

	step(step: ConversationToolStep, fold: string | null, depth: 0 | 1 | 2, tail: boolean): void {
		this.rows.push(this.#stepRow(step, `s:${step.id}`, fold, depth, tail));
	}

	/**
	 * A step's row; `tail` shows only the last lines of its output, and the row is open until the person
	 * folds it where `opened` is, which it is by default where only the last lines show.
	 */
	#stepRow(
		step: ConversationToolStep,
		key: string,
		fold: string | null,
		depth: 0 | 1 | 2,
		tail: boolean,
		opened = tail,
	): StepRow {
		return {
			...this.base(key, fold, depth, opened),
			kind: 'step',
			presentation: stepPresentation(step, this.#names, this.#workspace, this.#live),
			step,
			tail,
		};
	}

	subagent(
		step: ConversationToolStep,
		fold: string | null,
		depth: 0 | 1 | 2,
		siblings: readonly SubagentSibling[],
	): void {
		const { subagent } = step;
		if (subagent === null) {
			this.step(step, fold, depth, false);
			return;
		}
		this.rows.push({
			...this.base(`a:${step.id}`, fold, depth),
			kind: 'subagent',
			presentation: subagentPresentation(step, subagent, siblings),
			step,
			subagent,
		});
	}

	/** What the Agent asked of the person and what came of it: a record, a plan, or questions it asked. */
	request(
		item: ConversationAskedQuestions | ConversationPlan | ConversationRequestRecord,
		fold: string | null,
		depth: 0 | 1,
	): void {
		switch (item.kind) {
			case 'request':
				this.rows.push({
					...this.base(`r:${item.id}`, fold, depth),
					kind: 'request',
					leads: this.rows.length === 0,
					record: item,
				});
				break;
			case 'plan':
				this.rows.push({ ...this.base(`pl:${item.id}`, fold, depth), kind: 'plan', plan: item });
				break;
			case 'asked':
				this.rows.push({ ...this.base(`q:${item.id}`, fold, depth), asked: item, kind: 'asked' });
				break;
		}
	}

	/** A row for each step or subagent of a group. */
	#members(entry: ProcessGroup, fold: string, depth: 1 | 2): void {
		if (entry.kind === 'group') {
			for (const step of entry.steps) this.step(step, fold, depth, false);
			return;
		}
		const siblings = siblingsOf(entry.steps);
		for (const step of entry.steps) this.subagent(step, fold, depth, siblings);
	}

	/**
	 * A process, a row for each step, group, thinking, text and notice in the order they happened:
	 * opened under its fold line at `depth` 1, or open as it happens at `depth` 0 in a turn under way.
	 * A group that is all a fold line holds has no line of its own there, which would say what that
	 * one does. Each row names the open rows it shows in, which a view keeps open while someone reads
	 * them.
	 */
	process(entries: readonly ProcessEntry[], fold: string, depth: 0 | 1): void {
		const inner = depth === 0 ? 1 : 2;
		const inFold = [fold];
		this.#autoOpen = inFold;
		const shown = entries.filter(shows);
		for (const entry of shown) {
			if (entry.kind === 'item') {
				this.#processItem(entry.item, fold, depth);
				continue;
			}
			if (entry.kind === 'retries') {
				this.retries(entry, fold, depth);
				continue;
			}
			if (depth === 1 && shown.length === 1) {
				this.#members(entry, fold, depth);
				continue;
			}
			const base = this.base(entry.key, fold, depth);
			const inside = base.open ? [fold, entry.key] : inFold;
			if (entry.kind === 'group') {
				this.rows.push({
					...base,
					autoOpen: inside,
					kind: 'group',
					summary: stepCounts(entry.steps),
				});
			} else {
				this.rows.push({
					...base,
					autoOpen: inside,
					count: entry.steps.length,
					kind: 'subagents',
					states: stateCounts(entry.steps),
				});
			}
			this.#autoOpen = inside;
			if (base.open) this.#members(entry, fold, inner);
			this.#autoOpen = inFold;
		}
		this.#autoOpen = NOT_AUTO_OPEN;
	}

	#processItem(item: ConversationItem, fold: string, depth: 0 | 1): void {
		switch (item.kind) {
			case 'tool':
				if (stepKind(item) === 'subagent') this.subagent(item, fold, depth, []);
				else this.step(item, fold, depth, false);
				break;
			case 'assistant-message':
				this.text(item, 'process', fold, depth);
				break;
			case 'notice':
				this.notice(item, fold, depth);
				break;
			case 'error':
				this.error(item, fold, depth);
				break;
			case 'user-message':
				this.message(item, true, false, fold);
				break;
			case 'asked':
			case 'plan':
			case 'request':
				this.request(item, fold, depth);
				break;
			case 'thinking':
				this.rows.push({
					...this.base(`k:${item.id}`, fold, depth),
					kind: 'thinking',
					thinking: item,
				});
				break;
		}
	}

	/**
	 * The process of a turn under way, open as it happens, then the line that says what the Agent is
	 * doing now and for how long the turn has gone on. The person's words, the notes and what the Agent
	 * asks stay outside it, as they do once it folds, and cut it into parts, each under the key of the
	 * fold line that folds it once the turn ends. An error it ends with is one the Agent tries again
	 * after, as the last line says, unless nothing tells that it goes on.
	 *
	 * While the Agent waits for the person, what it waits for shows by the input box, where they answer
	 * it, so the turn ends with what was done before: neither the step that waits nor a line that says
	 * so repeats it.
	 */
	liveProcess(
		items: readonly ConversationItem[],
		activity: ConversationActivity | null,
		startedAt: number | null,
	): void {
		const errors = lastErrors(items);
		const process =
			errors.length === 0 ? items : items.filter((item) => !errors.some((error) => error === item));
		const waits = turnState(activity)?.kind === 'waiting';
		const last = process.filter(({ kind }) => kind !== 'request').at(-1);
		// The step under way stands in the last line, in place of a line of its own above it, and after
		// what the person allowed for it to go on.
		const current =
			this.#live &&
			turnState(activity) === null &&
			last?.kind === 'tool' &&
			last.status === 'running' &&
			stepKind(last) !== 'subagent'
				? last
				: undefined;
		let shown = current === undefined ? process : process.filter((item) => item !== current);
		if (waits) shown = shown.filter((item) => item.kind !== 'tool' || !waitsForPerson(item));
		// What the Agent writes after its last step reads as its answer while it writes it, so that the
		// answer keeps its place and its face once the turn ends.
		const answers = answerMessages(shown);
		const outside = (item: ConversationItem): boolean =>
			outsideLiveProcess(item) || answers.has(item.id);
		let part: ConversationItem[] = [];
		const writePart = (): void => {
			const [first] = part;
			if (first === undefined) return;
			this.process(processEntries(part, this.#live), `f:${first.id}`, 0);
			part = [];
		};
		for (const item of shown) {
			if (!outside(item)) {
				part.push(item);
				continue;
			}
			writePart();
			if (item.kind === 'user-message') this.message(item, true, false, null);
			else if (item.kind === 'assistant-message') {
				this.text(item, answers.has(item.id) ? 'answer' : 'note', null, 0);
			} else if (item.kind === 'asked' || item.kind === 'plan' || item.kind === 'request') {
				this.request(item, null, 0);
			}
		}
		writePart();
		const stoppedOn = this.#live ? undefined : errors.at(-1);
		if (stoppedOn !== undefined) this.error(stoppedOn, null, 0, errors.length);
		const doing = activityPresentation(process, activity, errors.at(-1));
		if (doing === null) return;
		const key = `act:${this.#turn}`;
		this.rows.push({
			...this.base(key, null, 0),
			activity: doing,
			// A command under way opens on the person's click to its latest lines as they come.
			current: current === undefined ? null : this.#stepRow(current, key, null, 0, true, false),
			kind: 'activity',
			since: activity?.turnStartedAt ?? startedAt,
		});
	}
}

/** Whether a step waits for the person, to allow it or to answer what it asks. */
function waitsForPerson(step: ConversationToolStep): boolean {
	return (
		step.status === 'awaiting-approval' || (step.status === 'running' && stepKind(step) === 'ask')
	);
}

/** What stays outside the process of a turn under way: the person's words, notes, and requests. */
function outsideLiveProcess(item: ConversationItem): boolean {
	return (
		item.kind === 'user-message' ||
		(item.kind === 'assistant-message' && item.role === 'note') ||
		staysOutsideFold(item)
	);
}

/**
 * Whether nothing the Agent started can be said to go on: Orchbee lost touch with it, cannot tell its
 * state, or it exited. What it was doing then shows as unknown, never as still under way.
 */
function outOfTouch(activity: ConversationActivity | null): boolean {
	return (
		activity !== null &&
		(agentAway(activity.state) || activity.state === 'disconnected' || activity.state === 'unknown')
	);
}

/**
 * Where the Agent of a turn under way stands as a whole, which says more than any step it was on:
 * stopping, out of touch, retrying what ended with `lastError`, compacting, or waiting for the person;
 * null while it simply works.
 */
function turnState(
	activity: ConversationActivity | null,
	lastError?: ConversationError,
): ActivityPresentation | { readonly kind: 'waiting' } | null {
	if (activity === null) return null;
	if (activity.stopping) return { kind: 'stopping' };
	if (outOfTouch(activity)) return { kind: 'unknown' };
	if (activity.retry !== null) {
		return { kind: 'retrying', reached: lastError?.cause !== 'network', retry: activity.retry };
	}
	if (activity.compactingSince !== null) {
		return { kind: 'compacting', since: activity.compactingSince };
	}
	if (activity.state === 'waiting') return { kind: 'waiting' };
	return null;
}

/**
 * What the Agent of a turn under way is doing, where no step under way says it: where it stands as a
 * whole, what it says it is doing, text being written, the subagents it waits for, or thinking, under
 * the heading it gave its thinking where it gave one; null while it waits for the person.
 */
function activityPresentation(
	process: readonly ConversationItem[],
	activity: ConversationActivity | null,
	lastError: ConversationError | undefined,
): ActivityPresentation | null {
	const last = process.at(-1);
	const writing = last?.kind === 'assistant-message' && last.writing;
	const state = turnState(activity, lastError);
	if (state?.kind === 'waiting') return null;
	// Once it writes, a try got through, which its screen may show a moment later.
	if (state !== null && !(writing && state.kind === 'retrying')) return state;
	const label = activity?.label?.trim() ?? '';
	if (label !== '') return { kind: 'agent', label };
	if (writing) return { kind: 'writing' };
	if (last?.kind === 'thinking') {
		const heading =
			last.heading && last.text !== null ? firstLineOf(textAtHand(last.text)).trim() : '';
		return { heading: heading === '' ? null : heading, kind: 'thinking' };
	}
	let subagents = 0;
	for (const item of process) {
		if (item.kind === 'tool' && item.subagent !== null && item.status === 'running') subagents += 1;
	}
	return subagents > 0
		? { count: subagents, kind: 'subagents' }
		: { heading: null, kind: 'thinking' };
}

/** What the person can send for the Agent to go on after a turn that broke off; null for nothing. */
function resumeOf({ items, prompt }: ConversationTurn): TurnResume | null {
	const begun = items.some(({ kind }) => kind === 'tool' || kind === 'assistant-message');
	if (begun || prompt === null) return { kind: 'continue' };
	// A message with images, or one read only in part, would not go again as it was.
	return prompt.text.kind === 'inline' && prompt.images.length === 0
		? { kind: 'again', text: keptWords(prompt) }
		: null;
}

/** What a turn that broke off holds: nobody waits any longer for an answer to what it asked. */
function askedInVain(item: ConversationItem): ConversationItem {
	return item.kind === 'tool' ? (item.asks ?? item) : item;
}

/**
 * The rows that show a turn, with what is open in it: the policy's one place for what shows of a
 * turn and what folds away.
 *
 * A finished turn shows what started it, a fold line for each part of its process between the
 * person's words, its notes and answer, and the files it changed. A turn that did not end normally
 * keeps its last step outside the fold, its output's last lines in sight where the step failed. A
 * turn that only thought says so above its answer.
 */
export function turnRows({
	activity,
	disclosure,
	handoff,
	last: endsWithTurn,
	showInternalSteps,
	task,
	turn,
	workspace,
}: TurnRowsInput): ConversationRow[] {
	const items = messagesBeforeTries(
		withoutReplacedPlanUpdates(
			withoutToldApprovals(
				turn.ending === 'unfinished' ? turn.items.map(askedInVain) : turn.items,
			).filter(
				(item) => item.kind !== 'tool' || showInternalSteps || !INTERNAL_TOOLS.has(item.toolName),
			),
		),
	);
	const firstShown = items.find((item) => item.kind !== 'thinking');
	const trigger = turnTrigger(turn, firstShown);
	const process = trigger === null ? items : items.filter((item) => item !== firstShown);
	const steps = process.filter((item): item is ConversationToolStep => item.kind === 'tool');
	const paths: string[] = [];
	for (const step of steps) {
		for (const change of step.changes) {
			paths.push(change.path);
			if (change.movedTo !== null) paths.push(change.movedTo);
		}
		if (step.action === 'read' && step.subject !== null) paths.push(step.subject);
	}
	const names = shownFileNames(paths, workspace);
	const writer = new TurnRowWriter(
		turn.id,
		disclosure,
		names,
		workspace,
		turn.ending === null && !outOfTouch(activity),
		endsWithTurn ? items.at(-1) : undefined,
		resumeOf(turn),
	);
	if (turn.prompt !== null) writer.message(turn.prompt, false, task, null);
	else if (trigger !== null) {
		writer.rows.push({
			...writer.base(`t:${turn.id}`, null, 0),
			kind: 'trigger',
			trigger,
		});
	}
	if (turn.ending === null) {
		writer.liveProcess(process, activity, turn.startedAt);
		return writer.rows;
	}
	const answers = answerMessages(process);
	const isNote = (item: ConversationItem): boolean =>
		item.kind === 'assistant-message' && item.role === 'note';
	const ending = turn.ending === 'unfinished' ? 'truncated' : turn.ending;
	// What only reached the Agent, or what it noted by itself, has no end for the record to miss.
	const noted = turn.prompt === null && process.every((item) => item.kind === 'notice');
	const abnormal = ending !== 'completed' && !(ending === 'truncated' && noted);
	const worked = process.some(
		(item) =>
			item.kind === 'tool' ||
			(item.kind === 'assistant-message' && !answers.has(item.id) && !isNote(item)),
	);
	// A turn that ran no tool and wrote nothing, as a command of the Agent's own, has no answer to miss,
	// and one that a compaction cut may still have it after that.
	const noAnswer =
		ending === 'completed' &&
		turn.compacted !== true &&
		answers.size === 0 &&
		worked &&
		!process.some(({ kind }) => kind === 'plan');
	// A turn that did not end normally keeps its last step in sight, and an error that ended it, or
	// that the Agent was trying again after as the person stopped it.
	const lastStep = abnormal || noAnswer ? steps.at(-1) : undefined;
	// That step tells by itself that the person declined it, which is no interruption of theirs.
	const stoppedByRefusal = ending === 'interrupted' && endsAtRefusal(process);
	const errors = ending === 'completed' ? [] : lastErrors(process);
	const endingError = errors.at(-1);
	let answerLength = 0;
	for (const item of process) {
		if (item.kind === 'assistant-message' && answers.has(item.id)) {
			answerLength += textLength(item.text);
		}
	}

	// The process, cut into parts by what stays outside: the person's words, notes and the answer.
	type Part =
		| { readonly kind: 'outside'; readonly item: ConversationItem }
		| { readonly kind: 'process'; readonly items: ConversationItem[] };
	const parts: Part[] = [];
	for (const item of process) {
		// The tries before the last one are told with it.
		if (item !== endingError && errors.some((error) => error === item)) continue;
		const outside =
			item.kind === 'user-message' ||
			(item.kind === 'assistant-message' && answers.has(item.id)) ||
			isNote(item) ||
			staysOutsideFold(item) ||
			item === endingError ||
			item === lastStep;
		if (outside) {
			parts.push({ item, kind: 'outside' });
			continue;
		}
		const current = parts.at(-1);
		if (current?.kind === 'process') current.items.push(item);
		else parts.push({ items: [item], kind: 'process' });
	}
	// A part with neither a step nor a text, only notices or thinking, shows its notices as they are.
	const foldable = (part: Part): boolean =>
		part.kind === 'process' &&
		part.items.some((item) => item.kind === 'tool' || item.kind === 'assistant-message');
	const firstFoldable = parts.find(foldable);
	const lastFoldable = parts.filter(foldable).at(-1);
	// The turn's duration goes on its first fold, and its ending on its last; a turn without a process
	// still gets one where its ending needs saying.
	const needsEndingLine = abnormal || noAnswer;

	// A turn that only thought shows its thinking in a line above its answer.
	if (lastFoldable === undefined) {
		const thought = process.filter(
			(item): item is ConversationThinking => item.kind === 'thinking' && hasWords(item),
		);
		if (thought.length > 0) {
			let durationMs: number | null = null;
			for (const item of thought) durationMs = sum(durationMs, item.durationMs);
			writer.rows.push({
				...writer.base(`th:${turn.id}`, null, 0),
				durationMs,
				kind: 'thought',
				thinking: thought,
			});
		}
	}

	// What each foldable part holds.
	const entries = new Map<Part, readonly ProcessEntry[]>();
	for (const part of parts) {
		if (part.kind !== 'process' || !foldable(part)) continue;
		entries.set(part, processEntries(part.items, false));
	}

	const writeFold = (part: Part | null, first: boolean, last: boolean): void => {
		const partItems = part?.kind === 'process' ? part.items : [];
		const partSteps = partItems.filter(
			(item): item is ConversationToolStep => item.kind === 'tool',
		);
		if (last && lastStep !== undefined) partSteps.push(lastStep);
		const { counts, otherSteps } = stepCounts(partSteps);
		const firstId = partItems[0]?.id ?? lastStep?.id ?? turn.id;
		const foldKey = `f:${firstId}`;
		let longerExplanation: string | null = null;
		for (const item of partItems) {
			if (item.kind !== 'assistant-message') continue;
			const length = textLength(item.text);
			if (
				length >= CONVERSATION_LIMITS.longerExplanationLength &&
				length > answerLength * CONVERSATION_LIMITS.longerExplanationFactor
			) {
				longerExplanation = `x:${item.id}`;
				break;
			}
		}
		const summary: FoldSummary = {
			counts,
			// Nobody knows how long a turn went on that broke off.
			durationMs: first && ending !== 'truncated' ? turn.durationMs : null,
			ending: last && ending !== 'completed' && !stoppedByRefusal ? ending : null,
			expandable: partItems.some((item) => item.kind !== 'thinking'),
			longerExplanation,
			noAnswer: last && noAnswer,
			otherSteps,
		};
		const base = writer.base(foldKey, null, 0);
		const open = summary.expandable && base.open;
		writer.rows.push({
			...base,
			autoOpen: open ? [foldKey] : NOT_AUTO_OPEN,
			kind: 'fold',
			open,
			// An error the turn breaks off with offers it itself.
			resume:
				endsWithTurn && summary.ending === 'truncated' && endingError === undefined
					? resumeOf(turn)
					: null,
			summary,
		});
		if (open && part !== null) writer.process(entries.get(part) ?? [], foldKey, 1);
	};

	let wroteLastFold = false;
	let wroteHandoff = false;
	for (const part of parts) {
		if (part.kind === 'process') {
			if (foldable(part)) {
				const last = part === lastFoldable;
				writeFold(part, part === firstFoldable, last);
				if (last) wroteLastFold = true;
			} else {
				for (const entry of processEntries(part.items, false)) writeLoose(writer, entry);
			}
			continue;
		}
		const { item } = part;
		// Without a process to fold, the line that says how the turn ended comes before its last step.
		if (
			!wroteLastFold &&
			lastFoldable === undefined &&
			needsEndingLine &&
			(item === lastStep || item === endingError)
		) {
			writeFold(null, true, true);
			wroteLastFold = true;
		}
		switch (item.kind) {
			case 'user-message':
				writer.message(item, true, false, null);
				break;
			case 'assistant-message':
				if (isNote(item)) {
					writer.text(item, 'note', null, 0);
					break;
				}
				// What a subagent sent back starts with its last turn's answer.
				if (handoff && !wroteHandoff) {
					const key = `h:${turn.id}`;
					writer.rows.push({
						...writer.base(key, null, 0),
						divider: { kind: 'handoff' },
						kind: 'divider',
					});
					wroteHandoff = true;
				}
				writer.text(item, 'answer', null, 0);
				break;
			case 'error':
				writer.error(item, null, 0, errors.length);
				break;
			case 'tool': {
				if (stepKind(item) === 'subagent') {
					writer.subagent(item, null, 0, []);
					break;
				}
				const outcome = stepOutcome(item);
				writer.step(item, null, 0, failed(outcome) && stepKind(item) === 'run');
				break;
			}
			case 'asked':
			case 'plan':
			case 'request':
				writer.request(item, null, 0);
				break;
			case 'notice':
			case 'thinking':
				break;
		}
	}
	if (!wroteLastFold && needsEndingLine) writeFold(null, true, true);

	const changed = turnChanges(turn, workspace);
	if (changed.files.length > 0) {
		const previous = writer.rows.at(-1);
		writer.rows.push({
			...writer.base(`c:${turn.id}`, null, 0),
			...changed,
			followsAnswer:
				previous?.kind === 'text' && previous.role === 'answer' && previous.fold === null,
			kind: 'changes',
		});
	}
	for (const record of turn.unrecognized) {
		writer.rows.push({
			...writer.base(`u:${record.id}`, null, 0),
			kind: 'unrecognized',
			record,
		});
	}
	return writer.rows;
}

/**
 * A notice, an error or a request's record outside any fold, as a turn of an Agent's own command
 * shows its output, and the tries at a request before the answer that nothing else came before.
 */
function writeLoose(writer: TurnRowWriter, entry: ProcessEntry): void {
	if (entry.kind === 'retries') writer.retries(entry, null, 0);
	if (entry.kind !== 'item') return;
	const { item } = entry;
	if (item.kind === 'notice') writer.notice(item, null, 0);
	else if (item.kind === 'error') writer.error(item, null, 0);
	else if (item.kind === 'request' || item.kind === 'plan' || item.kind === 'asked') {
		writer.request(item, null, 0);
	}
}

/** The item a row shows, which a jump to that item looks for; null for a row of none or of several. */
function rowItemId(row: ConversationRow): string | null {
	switch (row.kind) {
		case 'asked':
			return row.asked.id;
		case 'error':
			return row.error.id;
		case 'message':
			return row.message.id;
		case 'plan':
			return row.plan.id;
		case 'request':
			return row.record.id;
		case 'notice':
			return row.notice.id;
		case 'step':
		case 'subagent':
			return row.step.id;
		case 'text':
			return row.message.id;
		case 'thinking':
			return row.thinking.id;
		case 'trigger':
			return row.trigger.notice.id;
		case 'unrecognized':
			return row.record.id;
		case 'activity':
			return row.current?.step.id ?? null;
		case 'changes':
		case 'divider':
		case 'fold':
		case 'group':
		case 'placeholder':
		case 'retries':
		case 'side-answer':
		case 'subagents':
		case 'thought':
			return null;
	}
}

function rowShows(row: ConversationRow, itemId: string): boolean {
	return row.kind === 'retries'
		? row.errors.some(({ id }) => id === itemId)
		: rowItemId(row) === itemId;
}

/** What a disclosure says where everything is open, which shows every row a turn has. */
export const EVERYTHING_OPEN: ConversationDisclosureView = {
	isOpen: () => true,
	parts: () => new Set(),
};

/** Where the row at `index` of a turn's rows, built with everything open, shows. */
export function placeOf(
	rows: readonly ConversationRow[],
	index: number,
	scope: string,
): ConversationPlace {
	const row = rows[index];
	const opens: string[] = [];
	if (row?.fold !== null && row?.fold !== undefined) opens.push(row.fold);
	// A step in a group shows one level deeper than the group's line, which comes before it.
	if (row !== undefined && row.depth > 0) {
		for (let at = index - 1; at >= 0; at -= 1) {
			const before = rows[at];
			if (before === undefined || before.depth >= row.depth) continue;
			if (before.kind === 'group' || before.kind === 'subagents') opens.push(before.key);
			break;
		}
	}
	return { key: row?.key ?? '', opens, scope };
}

/** Where an item of a turn shows; null where no row shows it. */
export function itemLocation(
	input: Omit<TurnRowsInput, 'disclosure' | 'last'>,
	itemId: string,
	offset: number | null = null,
): ConversationPlace | null {
	const rows = turnRows({ ...input, disclosure: EVERYTHING_OPEN, last: false });
	const index = rows.findIndex((row) => rowShows(row, itemId));
	if (index < 0) return null;
	// A long text shows in pieces of their own: the place at `offset` is in the piece that holds it.
	const piece =
		offset === null
			? -1
			: rows.findIndex(
					(row) =>
						row.kind === 'text' &&
						row.message.id === itemId &&
						row.piece !== null &&
						offset >= row.piece.start &&
						offset < row.piece.end,
				);
	return placeOf(rows, piece < 0 ? index : piece, input.turn.id);
}

/** Every step of a conversation that shows, the latest first. */
function* stepsBackwards(conversation: AgentConversation): Generator<ConversationToolStep> {
	for (let index = conversation.entries.length - 1; index >= 0; index -= 1) {
		const entry = conversation.entries[index];
		if (entry?.kind !== 'turn') continue;
		for (let at = entry.items.length - 1; at >= 0; at -= 1) {
			const item = entry.items[at];
			if (item?.kind === 'tool' && !INTERNAL_TOOLS.has(item.toolName)) yield item;
		}
	}
}

/**
 * The last steps a conversation took, as their rows show them while it goes on, the latest last; as
 * `leftStep` shows each once it no longer does.
 */
export function latestSteps(conversation: AgentConversation, count: number): StepPresentation[] {
	const steps: ConversationToolStep[] = [];
	for (const step of stepsBackwards(conversation)) {
		if (steps.length >= count) break;
		steps.push(step);
	}
	steps.reverse();
	const names = shownFileNames(
		steps.flatMap((step) => (step.subject === null ? [] : [step.subject])),
		conversation.workspace,
	);
	return steps.map((step) => stepPresentation(step, names, conversation.workspace, true));
}

/** A step of a conversation that no longer goes on: one without its result is not on its way. */
export function leftStep(step: StepPresentation): StepPresentation {
	return step.outcome.kind === 'running' ? { ...step, outcome: { kind: 'unknown' } } : step;
}

/** How many subagents a conversation started. */
export function startedSubagents(conversation: AgentConversation): number {
	let count = 0;
	for (const step of stepsBackwards(conversation)) if (step.subagent !== null) count += 1;
	return count;
}

/** What a turn changed with its editing tools, as far as it has gone. */
export function turnChanges(turn: ConversationTurn, workspace: string | null): TurnChanges {
	// A document the turn wrote for the person shows whole as one, and is none of their files.
	const documents = new Set(
		turn.items.flatMap((item) =>
			item.kind === 'plan' && item.path !== null ? [normalizedPath(item.path)] : [],
		),
	);
	const steps = turn.items.filter(
		(item): item is ConversationToolStep =>
			item.kind === 'tool' &&
			// What a turn that broke off was at may never have happened, as where it waited for the person.
			(turn.ending === 'completed' || stepOutcome(item).kind !== 'unknown') &&
			!item.changes.every(({ path }) => documents.has(normalizedPath(path))),
	);
	const { base, files } = changedFiles(steps, workspace);
	let added: number | null = null;
	let removed: number | null = null;
	for (const file of files) {
		added = sum(added, file.added);
		removed = sum(removed, file.removed);
	}
	return { added, base, files, removed };
}

/**
 * The files a turn changed with its editing tools, one entry a file however often it changed:
 * its changes in order, lines summed, and marked new, deleted or renamed as the turn left it.
 */
export function changedFiles(
	steps: readonly ConversationToolStep[],
	workspace: string | null,
): { readonly base: string | null; readonly files: ChangedFile[] } {
	const changes = new Map<string, ConversationFileChange[]>();
	for (const step of steps) {
		if (stepKind(step) !== 'change') continue;
		const outcome = stepOutcome(step);
		if (outcome.kind !== 'done' && outcome.kind !== 'unknown') continue;
		for (const change of step.changes) {
			const id = normalizedPath(change.path);
			const before = changes.get(id);
			if (before === undefined) changes.set(id, [change]);
			else before.push(change);
		}
	}
	const paths: string[] = [];
	for (const fileChanges of changes.values()) {
		const [first] = fileChanges;
		if (first !== undefined) paths.push(first.path);
		for (const change of fileChanges) if (change.movedTo !== null) paths.push(change.movedTo);
	}
	const { base, places } = filePlaces(paths, workspace);
	const files: ChangedFile[] = [];
	for (const fileChanges of changes.values()) {
		const [first] = fileChanges;
		const last = fileChanges.at(-1);
		if (first === undefined || last === undefined) continue;
		let added: number | null = null;
		let removed: number | null = null;
		let movedTo: string | null = null;
		for (const change of fileChanges) {
			added = sum(added, change.added);
			removed = sum(removed, change.removed);
			movedTo = change.movedTo ?? movedTo;
		}
		files.push({
			added,
			changes: fileChanges,
			created: fileChanges.some((change) => change.change === 'created'),
			deleted: last.change === 'deleted',
			movedTo: movedTo === null ? null : (places.get(movedTo) ?? null),
			path: first.path,
			place: places.get(first.path) ?? { directory: '', name: baseName(first.path) },
			removed,
		});
	}
	return { base, files };
}
