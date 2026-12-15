import type { CodeEditorLineChange, CodeEditorTextStatus } from '../../code-editor';
import type { FileOverlayBlamedEditor } from '../../file-overlay';
import {
	readFilePathRules,
	type FilePathRules,
	type FileWorkspaceSession,
	type GitBlameCommit,
	type GitRepositorySummary,
} from '../../file-session';
import { scmRepositoryOf } from '../model/scmRepositoryOf';
import type { ScmWorkspace } from '../model/ScmWorkspace';
import { scmWorkspaceOf } from '../model/scmWorkspaceOf';
import { scmBlamesOf } from './scmBlamesOf';
import { scmChangesHoldLine, scmOriginalLine } from './scm-blame-lines';

/** A line that a commit last changed. */
export interface ScmCommittedLine {
	readonly commit: GitBlameCommit;
	readonly kind: 'committed';
	/** The line's file. */
	readonly path: string;
	readonly repository: string;
}

/** What blame says of a line: the commit that last changed it, or that its change is in none yet. */
export type ScmBlamedLine =
	| ScmCommittedLine
	| { readonly kind: 'uncommitted'; readonly staged: boolean };

interface ScmBlameModelOptions {
	readonly editor: FileOverlayBlamedEditor;
	readonly session: FileWorkspaceSession;
}

/** How an editor's text differs from the version of its file that a commit holds. */
interface BlamedChanges {
	/** The changes that lead from a line of the text to the commit's. */
	readonly all: readonly CodeEditorLineChange[];
	readonly staged: readonly CodeEditorLineChange[];
	readonly unstaged: readonly CodeEditorLineChange[];
}

const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const NONE: readonly CodeEditorLineChange[] = [];
const UNCHANGED: BlamedChanges = { all: NONE, staged: NONE, unstaged: NONE };
const STAGED: ScmBlamedLine = { kind: 'uncommitted', staged: true };
const UNSTAGED: ScmBlamedLine = { kind: 'uncommitted', staged: false };

/** Where the cursor and the selections stand, by what an editor's status tells of them. */
function placeOf(status: CodeEditorTextStatus | null): string | null {
	if (status === null) return null;
	const { charactersSelected, column, line, selections } = status;
	return [line, column, selections, charactersSelected].join(' ');
}

/**
 * The editors whose cursor moved while a model followed them. A model built again for one, as a
 * Panel's item is when its view's data or session is rebuilt, says at once what the move let the
 * first say, rather than going quiet until the cursor moves again.
 */
const MOVED = new WeakSet<FileOverlayBlamedEditor['handle']>();

/** Whether nothing but a cursor stands at the text's start, as in an editor just opened. */
function standsAtStart(status: CodeEditorTextStatus | null): boolean {
	return placeOf(status) === '1 1 1 0';
}

/**
 * VS Code's blame of the line an editor's cursor is on. It follows the cursor, how the text differs
 * from its file's versions, and the repository's last commit. Nothing is said at the start of a text
 * the cursor never moved in, and of an uncommitted line only once the cursor moves to it, in this
 * model or an earlier one of the same editor.
 */
export class ScmBlameModel {
	readonly #editor: FileOverlayBlamedEditor;
	/** The last commit of the file's repository. */
	#head: string | null = null;
	#line: ScmBlamedLine | null = null;
	readonly #listeners = new Set<() => void>();
	#place: string | null = null;
	#rules: FilePathRules | null = null;
	#run = 0;
	readonly #session: FileWorkspaceSession;
	readonly #workspace: ScmWorkspace;

	constructor({ editor, session }: ScmBlameModelOptions) {
		this.#editor = editor;
		this.#session = session;
		this.#workspace = scmWorkspaceOf(session.git);
	}

	readonly line = (): ScmBlamedLine | null => this.#line;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Follows the editor until the function returned runs. */
	start(): () => void {
		const { handle } = this.#editor;
		if (!this.#session.capabilities.has('files-history')) return () => undefined;
		const controller = new AbortController();
		this.#place = placeOf(handle.status());
		const stops = [
			handle.subscribeStatus(() => this.#followCursor()),
			handle.lineChanges?.subscribe(() => void this.#update(false)),
			this.#workspace.observe(() => this.#followHead(), { status: false }),
		];
		void this.#begin(controller.signal);
		return () => {
			controller.abort();
			this.#run += 1;
			for (const stop of stops) stop?.();
		};
	}

	async #begin(signal: AbortSignal): Promise<void> {
		const rules = await readFilePathRules(this.#session, signal);
		if (signal.aborted) return;
		this.#rules = rules;
		this.#head = this.#repository()?.head.commit ?? null;
		void this.#update(MOVED.has(this.#editor.handle));
	}

	#followCursor(): void {
		const place = placeOf(this.#editor.handle.status());
		if (place === this.#place) return;
		this.#place = place;
		MOVED.add(this.#editor.handle);
		void this.#update(true);
	}

	#followHead(): void {
		const head = this.#repository()?.head.commit ?? null;
		if (head === this.#head) return;
		this.#head = head;
		void this.#update(false);
	}

	/** The repository of the editor's file, while it is listed. */
	#repository(): GitRepositorySummary | null {
		const { side } = this.#editor;
		const { state } = this.#workspace;
		if (side.kind === 'git') {
			const listed = state.repositories.find(
				({ summary }) => summary.repository === side.repository,
			);
			return listed?.summary ?? null;
		}
		const rules = this.#rules;
		if (rules === null || side.kind !== 'file') return null;
		return scmRepositoryOf(state, side.resource.path, rules)?.summary ?? null;
	}

	/** Blames the line the cursor is on, whose last answer stays until the newest call has its own. */
	async #update(moved: boolean): Promise<void> {
		this.#run += 1;
		const run = this.#run;
		const line = await this.#read(moved);
		if (run !== this.#run || line === this.#line) return;
		this.#line = line;
		for (const listener of this.#listeners) listener();
	}

	async #read(moved: boolean): Promise<ScmBlamedLine | null> {
		const { handle, side } = this.#editor;
		const summary = this.#repository();
		const head = summary?.head.commit ?? null;
		if (summary === null || head === null) return null;
		if (!moved && standsAtStart(handle.status())) return null;
		const changes = await this.#changes();
		if (changes === null) return null;
		const { path } = side.resource;
		const { repository } = summary;
		const commit = side.kind === 'git' && COMMIT.test(side.ref) ? side.ref : head;
		const blame = await scmBlamesOf(this.#session.git).read({ commit, path, repository });
		const line = handle.status()?.line;
		if (line === undefined) return null;
		if (scmChangesHoldLine(changes.unstaged, line)) return moved ? UNSTAGED : null;
		if (scmChangesHoldLine(changes.staged, line)) return STAGED;
		const original = scmOriginalLine(changes.all, line);
		const range = blame?.ranges.find(({ end, start }) => start <= original && original <= end);
		const found = range === undefined ? undefined : blame?.commits.get(range.commit);
		if (found === undefined) return null;
		const known = this.#line;
		return known?.kind === 'committed' && known.commit === found
			? known
			: { commit: found, kind: 'committed', path, repository };
	}

	/** Null where what differs is not known, so that no line of the text stands for a commit's. */
	async #changes(): Promise<BlamedChanges | null> {
		const { handle, side } = this.#editor;
		const against = async (
			kind: 'primary' | 'secondary',
		): Promise<readonly CodeEditorLineChange[] | null> =>
			(await handle.lineChanges?.against(kind)) ?? null;
		if (side.kind === 'file') {
			const [unstaged, staged] = await Promise.all([against('primary'), against('secondary')]);
			return unstaged === null
				? null
				: { all: staged ?? unstaged, staged: staged ?? NONE, unstaged };
		}
		if (side.kind !== 'git') return null;
		if (side.ref !== 'index') return UNCHANGED;
		const staged = await against('secondary');
		return staged === null ? null : { all: staged, staged, unstaged: NONE };
	}
}
