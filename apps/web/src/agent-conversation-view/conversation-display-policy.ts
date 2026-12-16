import type {
	ConversationAssistantMessage,
	ConversationFileChange,
	ConversationItem,
	ConversationNotice,
	ConversationText,
	ConversationToolStep,
	ConversationTurn,
	ConversationUserMessage,
} from '../agent-conversation-model';
import type {
	ChangedFile,
	ConversationRow,
	FilePlace,
	FilePlaces,
	FoldCategory,
	FoldCount,
	FoldSummary,
	StepGroupKind,
	StepGroupSummary,
	StepKind,
	StepOutcome,
	StepPresentation,
	TaskNotice,
	TextPiece,
	TurnTrigger,
} from './conversation-rows';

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
	/** A step that changed more files than this shows each file's title line first. */
	stepFilesOpen: 3,
	/** The list of files a turn changed names this many before "more". */
	changedFiles: 5,
	/** A person's message, a notice or an error folds past this many lines. */
	messageLines: 12,
	/** A code block in an answer folds past this many lines, and a table past this many rows. */
	codeBlockLines: 60,
	tableRows: 30,
	/** A compaction's summary folds past this many lines. */
	summaryLines: 40,
	/** A step shows how long it took once that is past this. */
	stepDurationMs: 10_000,
	/** A process text this long, and longer than the answer by this factor, is linked from its fold. */
	longerExplanationLength: 800,
	longerExplanationFactor: 2,
	/** A fold line names this many kinds of step and sums up the rest. */
	foldCounts: 3,
	/** An answer longer than this shows as rows of about `answerPieceLength` each. */
	answerSplitLength: 12_000,
	answerPieceLength: 6_000,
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
const FOLD_ORDER: readonly FoldCategory[] = ['subagent', 'change', 'run', 'read', 'search', 'web'];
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
}

/** Removes the characters that change the direction of text, for a name or a command on a row. */
export function withoutDirectionControls(text: string): string {
	return text.replace(DIRECTION_CONTROLS, '');
}

/** The text a `ConversationText` holds at hand: all of it, or its start. */
export function textAtHand(text: ConversationText): string {
	return text.kind === 'inline' ? text.text : text.preview;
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
			command: match[1] ?? '',
			exitCode: Number(match[2]),
			kind: 'background',
			state: 'finished',
		}),
	],
	[
		/^Background command "(.*)" failed with exit code (\d+)\s*$/su,
		(match) => ({
			command: match[1] ?? '',
			exitCode: Number(match[2]),
			kind: 'background',
			state: 'failed',
		}),
	],
	[
		/^Background command "(.*)" was stopped\b/su,
		(match) => ({ command: match[1] ?? '', exitCode: null, kind: 'background', state: 'stopped' }),
	],
	[
		/^Agent "(.*)" finished\s*$/su,
		(match) => ({ kind: 'subagent', name: match[1] ?? '', state: 'finished' }),
	],
	[
		/^Agent "(.*)" failed\b/su,
		(match) => ({ kind: 'subagent', name: match[1] ?? '', state: 'failed' }),
	],
	[
		/^Agent "(.*)" was stopped\b/su,
		(match) => ({ kind: 'subagent', name: match[1] ?? '', state: 'stopped' }),
	],
];

/** What a notice about a background task says, where it says it in the Agent's usual words. */
function taskNotice(notice: ConversationNotice): TaskNotice | null {
	if (notice.topic !== 'task' || notice.text.kind !== 'inline') return null;
	for (const [pattern, read] of TASK_PATTERNS) {
		const match = pattern.exec(notice.text.text);
		if (match !== null) return read(match);
	}
	return null;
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
function stepKind(step: ConversationToolStep): StepKind {
	switch (step.action) {
		case 'create':
		case 'delete':
		case 'edit':
			return 'change';
		case 'read':
			if (LIST_TOOLS.has(step.toolName)) return 'list';
			return step.subject !== null && IMAGE_EXTENSION.test(step.subject) ? 'image' : 'read';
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
		case 'mcp':
		case 'other':
			return 'tool';
	}
}

function groupKind(kind: StepKind): StepGroupKind | null {
	switch (kind) {
		case 'change':
			return 'change';
		case 'image':
		case 'list':
		case 'read':
			return 'read';
		case 'find':
		case 'search':
			return 'search';
		case 'run':
			return 'run';
		case 'web-open':
		case 'web-search':
			return 'web';
		case 'tool':
			return 'tool';
		case 'background':
		case 'plan':
		case 'subagent':
			return null;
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
		case 'plan':
		case 'tool':
			return null;
	}
}

/** How a step ended, as far as its record tells. A command's exit code counts apart from a failure. */
function stepOutcome(step: ConversationToolStep): StepOutcome {
	const exitCode = step.command?.exitCode ?? null;
	switch (step.status) {
		case 'succeeded':
		case 'failed':
			if (exitCode !== null && exitCode !== 0) return { code: exitCode, kind: 'exit-code' };
			return step.status === 'failed' ? { kind: 'failed' } : { kind: 'done' };
		case 'denied':
			return { kind: 'declined' };
		case 'cancelled':
		case 'interrupted':
			return { kind: 'interrupted' };
		case 'background':
			return { kind: 'background' };
		// A record that ends before a step's result tells nothing of how it went.
		case 'running':
		case 'unknown':
			return { kind: 'unknown' };
	}
}

function failed(outcome: StepOutcome): boolean {
	return outcome.kind === 'exit-code' || outcome.kind === 'failed';
}

function sum(one: number | null, other: number | null): number | null {
	if (one === null) return other;
	return other === null ? one : one + other;
}

function stepPresentation(
	step: ConversationToolStep,
	names: ReadonlyMap<string, string>,
): StepPresentation {
	const kind = stepKind(step);
	const outcome = stepOutcome(step);
	const durationMs =
		step.durationMs !== null && step.durationMs > CONVERSATION_LIMITS.stepDurationMs
			? step.durationMs
			: null;
	let subject = step.subject === null ? null : withoutDirectionControls(step.subject);
	let fullSubject: string | null = null;
	let commandLines = 0;
	let added: number | null = null;
	let removed: number | null = null;
	let movedTo: string | null = null;
	if (kind === 'run' || kind === 'background') {
		const command = step.command?.commandLine ?? step.subject ?? '';
		const lines = command.split('\n');
		commandLines = lines.length;
		subject = withoutDirectionControls(lines[0] ?? '');
		fullSubject = commandLines > 1 ? command : null;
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
		}
		if (only?.movedTo !== null && only?.movedTo !== undefined) {
			movedTo = names.get(only.movedTo) ?? withoutDirectionControls(baseName(only.movedTo));
		}
	} else if ((kind === 'read' || kind === 'image' || kind === 'list') && step.subject !== null) {
		subject = names.get(step.subject) ?? withoutDirectionControls(baseName(step.subject));
		fullSubject = step.subject;
	}
	const plan =
		step.plan === null
			? null
			: {
					done: step.plan.filter((entry) => entry.status === 'completed').length,
					total: step.plan.length,
				};
	return {
		added,
		change:
			kind === 'change' && step.changes.length === 1 ? (step.changes[0]?.change ?? null) : null,
		commandLines,
		durationMs,
		files: step.changes.length,
		fullSubject,
		kind,
		matches: step.matches,
		movedTo,
		outcome,
		plan,
		removed,
		server: step.server,
		subject,
		tool: withoutDirectionControls(step.toolName),
	};
}

function groupSummary(
	kind: StepGroupKind,
	steps: readonly ConversationToolStep[],
): StepGroupSummary {
	let failedSteps = 0;
	let added: number | null = null;
	let removed: number | null = null;
	const files = new Set<string>();
	for (const step of steps) {
		if (failed(stepOutcome(step))) failedSteps += 1;
		if (kind === 'change') {
			for (const change of step.changes) {
				files.add(normalizedPath(change.path));
				added = sum(added, change.added);
				removed = sum(removed, change.removed);
			}
		} else if (kind === 'read') {
			files.add(normalizedPath(step.subject ?? step.id));
		}
	}
	const count = kind === 'change' || kind === 'read' ? Math.max(files.size, 1) : steps.length;
	return { added, count, failed: failedSteps, kind, removed };
}

function foldCounts(steps: readonly ConversationToolStep[]): {
	readonly counts: readonly FoldCount[];
	readonly otherSteps: number;
} {
	const tallies = new Map<FoldCategory, { files: Set<string>; steps: number; failed: number }>();
	let otherSteps = 0;
	for (const step of steps) {
		const category = foldCategory(stepKind(step));
		if (category === null) {
			otherSteps += 1;
			continue;
		}
		let tally = tallies.get(category);
		if (tally === undefined) {
			tally = { failed: 0, files: new Set(), steps: 0 };
			tallies.set(category, tally);
		}
		tally.steps += 1;
		if (failed(stepOutcome(step))) tally.failed += 1;
		if (category === 'change') {
			for (const change of step.changes) tally.files.add(normalizedPath(change.path));
		} else if (category === 'read') {
			tally.files.add(normalizedPath(step.subject ?? step.id));
		}
	}
	const counts: FoldCount[] = [];
	for (const category of FOLD_ORDER) {
		const tally = tallies.get(category);
		if (tally === undefined) continue;
		const count =
			category === 'change' || category === 'read' ? Math.max(tally.files.size, 1) : tally.steps;
		if (counts.length < CONVERSATION_LIMITS.foldCounts) {
			counts.push({ category, count, failed: tally.failed });
		} else {
			otherSteps += tally.steps;
		}
	}
	return { counts, otherSteps };
}

/**
 * Where a long answer splits into rows: at a blank line outside a code block before a line that
 * starts a block of its own, about every `answerPieceLength` characters.
 */
function answerPieces(text: string): readonly TextPiece[] | null {
	if (text.length <= CONVERSATION_LIMITS.answerSplitLength) return null;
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
	if (first.topic !== 'task' && first.topic !== 'message') return null;
	return { notice: first, task: taskNotice(first) };
}

/** Which of a turn's messages are its answer: as the Agent marked them, or the text after its last step. */
function answerMessages(items: readonly ConversationItem[]): ReadonlySet<string> {
	const answers = new Set<string>();
	const marked = items.some((item) => item.kind === 'assistant-message' && item.role !== null);
	if (marked) {
		for (const item of items) {
			if (item.kind === 'assistant-message' && item.role === 'answer') answers.add(item.id);
		}
		return answers;
	}
	let lastStep = -1;
	items.forEach((item, index) => {
		if (item.kind === 'tool') lastStep = index;
	});
	for (const item of items.slice(lastStep + 1)) {
		if (item.kind === 'assistant-message') answers.add(item.id);
	}
	return answers;
}

/** A process as its rows show it: steps of one kind in a row grouped, and the rest one by one. */
type ProcessEntry =
	| {
			readonly kind: 'group';
			readonly key: string;
			readonly group: StepGroupKind;
			readonly steps: readonly ConversationToolStep[];
	  }
	| { readonly kind: 'item'; readonly item: ConversationItem };

/**
 * Groups two or more steps of one kind that follow one another. Thinking leaves a group whole; a
 * text, a notice or a step of another kind ends it.
 */
function processEntries(items: readonly ConversationItem[]): ProcessEntry[] {
	const entries: ProcessEntry[] = [];
	let run: ConversationToolStep[] = [];
	let runKind: StepGroupKind | null = null;
	const flush = (): void => {
		const [first] = run;
		if (first !== undefined && runKind !== null) {
			entries.push(
				run.length === 1
					? { item: first, kind: 'item' }
					: { group: runKind, key: `g:${first.id}`, kind: 'group', steps: run },
			);
		}
		run = [];
		runKind = null;
	};
	for (const item of items) {
		if (item.kind === 'thinking') continue;
		if (item.kind === 'tool') {
			const kind = groupKind(stepKind(item));
			if (kind !== null && kind === runKind) {
				run.push(item);
				continue;
			}
			flush();
			if (kind === null) entries.push({ item, kind: 'item' });
			else {
				run = [item];
				runKind = kind;
			}
			continue;
		}
		flush();
		entries.push({ item, kind: 'item' });
	}
	flush();
	return entries;
}

/** Builds rows with the keys, nesting and open state the policy decided. */
class TurnRowWriter {
	readonly rows: ConversationRow[] = [];
	readonly #turn: string;
	readonly #disclosure: ConversationDisclosureView;

	constructor(turn: string, disclosure: ConversationDisclosureView) {
		this.#turn = turn;
		this.#disclosure = disclosure;
	}

	/** The fields every row has, with its open state as the person left it or as `fallback` says. */
	base(
		key: string,
		fold: string | null,
		depth: 0 | 1 | 2,
		fallback = false,
	): {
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
		role: 'answer' | 'process',
		fold: string | null,
		depth: 0 | 1,
	): void {
		const key = `x:${message.id}`;
		const pieces =
			role === 'answer' && message.text.kind === 'inline' ? answerPieces(message.text.text) : null;
		if (pieces === null) {
			this.rows.push({ ...this.base(key, fold, depth), kind: 'text', message, piece: null, role });
			return;
		}
		pieces.forEach((piece, index) => {
			const pieceKey = `${key}:${String(index)}`;
			this.rows.push({ ...this.base(pieceKey, fold, depth), kind: 'text', message, piece, role });
		});
	}
}

/**
 * The rows that show a turn, with what is open in it: the policy's one place for what shows of a
 * turn and what folds away.
 *
 * A finished turn shows what started it, a fold line for each part of its process between the
 * person's words, its answer and the files it changed. A turn that did not end normally keeps its
 * last step outside the fold, its output's last lines in sight where the step failed.
 */
export function turnRows({
	disclosure,
	showInternalSteps,
	turn,
	workspace,
}: TurnRowsInput): ConversationRow[] {
	const writer = new TurnRowWriter(turn.id, disclosure);
	const items = turn.items.filter(
		(item) =>
			item.kind !== 'thinking' &&
			(item.kind !== 'tool' || showInternalSteps || !INTERNAL_TOOLS.has(item.toolName)),
	);
	const trigger = turnTrigger(turn, items[0]);
	const process = trigger === null ? items : items.slice(1);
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
	const answers = answerMessages(process);
	const ending = turn.ending === 'unfinished' ? 'truncated' : turn.ending;
	const abnormal = ending !== 'completed';
	const worked = process.some(
		(item) => item.kind === 'tool' || (item.kind === 'assistant-message' && !answers.has(item.id)),
	);
	// A turn that ran no tool and wrote nothing, as a command of the Agent's own, has no answer to miss.
	const noAnswer = ending === 'completed' && answers.size === 0 && worked;
	// A turn that did not end normally keeps its last step in sight, and an error that ended it.
	const lastStep = abnormal || noAnswer ? steps.at(-1) : undefined;
	const lastItem = process.at(-1);
	const endingError = ending === 'failed' && lastItem?.kind === 'error' ? lastItem : undefined;
	let answerLength = 0;
	for (const item of process) {
		if (item.kind === 'assistant-message' && answers.has(item.id)) {
			answerLength += textLength(item.text);
		}
	}

	if (turn.prompt !== null) pushMessage(writer, turn.prompt, false);
	else if (trigger !== null) {
		writer.rows.push({
			...writer.base(`t:${turn.id}`, null, 0),
			kind: 'trigger',
			trigger,
		});
	}

	// The process, cut into parts by what stays outside: the person's words and the answer.
	type Part =
		| { readonly kind: 'outside'; readonly item: ConversationItem }
		| { readonly kind: 'process'; readonly items: ConversationItem[] };
	const parts: Part[] = [];
	for (const item of process) {
		const outside =
			item.kind === 'user-message' ||
			(item.kind === 'assistant-message' && answers.has(item.id)) ||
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
	// A part with neither a step nor a text, only notices, shows them as they are.
	const foldable = (part: Part): boolean =>
		part.kind === 'process' &&
		part.items.some((item) => item.kind === 'tool' || item.kind === 'assistant-message');
	const lastFoldable = parts.filter(foldable).at(-1);
	// The turn's duration and ending go on its last fold, which a turn without a process still gets
	// where its ending needs saying.
	const needsEndingLine = abnormal || noAnswer;

	// What each foldable part holds.
	const entries = new Map<Part, readonly ProcessEntry[]>();
	for (const part of parts) {
		if (part.kind !== 'process' || !foldable(part)) continue;
		entries.set(part, processEntries(part.items));
	}

	const writeFold = (part: Part | null, last: boolean): void => {
		const partItems = part?.kind === 'process' ? part.items : [];
		const partSteps = partItems.filter(
			(item): item is ConversationToolStep => item.kind === 'tool',
		);
		if (last && lastStep !== undefined) partSteps.push(lastStep);
		const { counts, otherSteps } = foldCounts(partSteps);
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
			durationMs: last ? turn.durationMs : null,
			ending: last && ending !== 'completed' ? ending : null,
			expandable: partItems.length > 0,
			longerExplanation,
			noAnswer: last && noAnswer,
			otherSteps,
		};
		const base = writer.base(foldKey, null, 0);
		const open = summary.expandable && base.open;
		writer.rows.push({ ...base, kind: 'fold', open, summary });
		if (open && part !== null) writeProcess(writer, entries.get(part) ?? [], foldKey, names);
	};

	let wroteLastFold = false;
	for (const part of parts) {
		if (part.kind === 'process') {
			if (foldable(part)) {
				const last = part === lastFoldable;
				writeFold(part, last);
				if (last) wroteLastFold = true;
			} else {
				for (const item of part.items) writeLoose(writer, item);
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
			writeFold(null, true);
			wroteLastFold = true;
		}
		switch (item.kind) {
			case 'user-message':
				pushMessage(writer, item, true);
				break;
			case 'assistant-message':
				writer.text(item, 'answer', null, 0);
				break;
			case 'error':
				writer.rows.push({ ...writer.base(`e:${item.id}`, null, 0), error: item, kind: 'error' });
				break;
			case 'tool': {
				const outcome = stepOutcome(item);
				const tail = failed(outcome) && stepKind(item) === 'run';
				writer.rows.push({
					...writer.base(`s:${item.id}`, null, 0, tail),
					kind: 'step',
					presentation: stepPresentation(item, names),
					step: item,
					tail,
				});
				break;
			}
			case 'notice':
			case 'thinking':
				break;
		}
	}
	if (!wroteLastFold && needsEndingLine) writeFold(null, true);

	const changed = changedFiles(steps, workspace);
	if (changed.files.length > 0) {
		let added: number | null = null;
		let removed: number | null = null;
		for (const file of changed.files) {
			added = sum(added, file.added);
			removed = sum(removed, file.removed);
		}
		writer.rows.push({
			...writer.base(`c:${turn.id}`, null, 0),
			added,
			base: changed.base,
			files: changed.files,
			kind: 'changes',
			removed,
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

function pushMessage(
	writer: TurnRowWriter,
	message: ConversationUserMessage,
	midTurn: boolean,
): void {
	writer.rows.push({
		...writer.base(`p:${message.id}`, null, 0),
		kind: 'message',
		message,
		midTurn,
	});
}

/** A notice or an error outside any fold, as a turn of an Agent's own command shows its output. */
function writeLoose(writer: TurnRowWriter, item: ConversationItem): void {
	if (item.kind === 'notice') {
		writer.rows.push({
			...writer.base(`n:${item.id}`, null, 0),
			kind: 'notice',
			notice: item,
			task: taskNotice(item),
		});
	} else if (item.kind === 'error') {
		writer.rows.push({ ...writer.base(`e:${item.id}`, null, 0), error: item, kind: 'error' });
	}
}

/** An opened process, a row for each step, group, text and notice in the order they happened. */
function writeProcess(
	writer: TurnRowWriter,
	entries: readonly ProcessEntry[],
	fold: string,
	names: ReadonlyMap<string, string>,
): void {
	for (const entry of entries) {
		if (entry.kind === 'group') {
			const base = writer.base(entry.key, fold, 1);
			writer.rows.push({ ...base, group: groupSummary(entry.group, entry.steps), kind: 'group' });
			if (base.open) for (const step of entry.steps) writeStep(writer, step, fold, 2, names);
			continue;
		}
		const { item } = entry;
		switch (item.kind) {
			case 'tool':
				writeStep(writer, item, fold, 1, names);
				break;
			case 'assistant-message':
				writer.text(item, 'process', fold, 1);
				break;
			case 'notice':
				writer.rows.push({
					...writer.base(`n:${item.id}`, fold, 1),
					kind: 'notice',
					notice: item,
					task: taskNotice(item),
				});
				break;
			case 'error':
				writer.rows.push({ ...writer.base(`e:${item.id}`, fold, 1), error: item, kind: 'error' });
				break;
			case 'user-message':
				pushMessage(writer, item, true);
				break;
			case 'thinking':
				break;
		}
	}
}

function writeStep(
	writer: TurnRowWriter,
	step: ConversationToolStep,
	fold: string,
	depth: 1 | 2,
	names: ReadonlyMap<string, string>,
): void {
	writer.rows.push({
		...writer.base(`s:${step.id}`, fold, depth),
		kind: 'step',
		presentation: stepPresentation(step, names),
		step,
		tail: false,
	});
}

/**
 * The files a turn changed with its editing tools, one entry a file however often it changed:
 * its changes in order, lines summed, and marked new, deleted or renamed as the turn left it.
 */
function changedFiles(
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
