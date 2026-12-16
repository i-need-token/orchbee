import { describe, expect, it, vi } from 'vitest';

import type { CodeEditorLineChange } from '../../../code-editor';
import type { FileChangeSide, FileOverlayBlamedEditor } from '../../../file-overlay';
import { MemoryFileSessionPort, type GitBlameCommit, type GitSummary } from '../../../file-session';
import { ScmBlameModel } from '../ScmBlameModel';

const WORKSPACE = 'workspace-1';
const REPOSITORY = '/w';
const PATH = '/w/a.ts';
const FIRST = 'a'.repeat(40);
const SECOND = 'b'.repeat(40);

const FILE: FileChangeSide = { kind: 'file', resource: { key: PATH, path: PATH } };

function gitSide(ref: string): FileChangeSide {
	return { kind: 'git', ref, repository: REPOSITORY, resource: { key: PATH, path: PATH } };
}

function summary(head: string): GitSummary {
	return {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [
			{
				busy: null,
				commonDirectory: null,
				counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
				head: { branch: 'main', commit: head, detached: false, unborn: false },
				kind: 'root',
				operation: 'none',
				repository: REPOSITORY,
				revision: 1,
				stale: false,
				submodules: null,
				truncated: false,
				upstream: null,
				warm: true,
			},
		],
		repositoriesTruncated: false,
		unsafe: [],
	};
}

function by(authorName: string, commit: string): GitBlameCommit {
	return { authorEmail: '', authorName, authorTimeMs: 0, commit, summary: '' };
}

/** A change by the lines it covers on each side, as an editor reports it. */
function change(original: [number, number], modified: [number, number]): CodeEditorLineChange {
	return {
		modifiedEndLineNumber: modified[1],
		modifiedStartLineNumber: modified[0],
		originalEndLineNumber: original[1],
		originalStartLineNumber: original[0],
	};
}

/** A repository whose file's lines 1 to 3 come from Ada's commit and the rest from Bo's. */
function machine() {
	const port = new MemoryFileSessionPort({ capabilities: ['files', 'files-history'] });
	port.makeDirectory(REPOSITORY);
	port.setRoot(WORKSPACE, REPOSITORY);
	port.git.setSummary(WORKSPACE, summary(FIRST));
	port.git.setBlame(REPOSITORY, FIRST, PATH, {
		commits: [by('Ada', SECOND), by('Bo', FIRST)],
		ranges: [
			{ commit: SECOND, end: 3, start: 1 },
			{ commit: FIRST, end: 10, start: 4 },
		],
	});
	return { port, session: port.open(WORKSPACE) };
}

/** An editor with its cursor at the start of its text, unchanged until the test says how it differs. */
function editorOn(side: FileChangeSide) {
	let place = { column: 1, line: 1 };
	let changes: Record<'primary' | 'secondary', readonly CodeEditorLineChange[] | null> = {
		primary: [],
		secondary: null,
	};
	const statusListeners = new Set<() => void>();
	const changeListeners = new Set<() => void>();
	const follow = (listeners: Set<() => void>) => (listener: () => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	};
	const editor: FileOverlayBlamedEditor = {
		handle: {
			lineChanges: {
				against: (kind) => Promise.resolve(changes[kind]),
				subscribe: follow(changeListeners),
			},
			status: () => ({
				charactersSelected: 0,
				columnSelection: false,
				indentSize: 2,
				insertSpaces: true,
				languageId: 'typescript',
				languageName: 'TypeScript',
				lineEnding: 'lf',
				longLines: null,
				selections: 1,
				tabMovesFocus: false,
				tabSize: 2,
				wraps: false,
				...place,
			}),
			subscribeStatus: follow(statusListeners),
		},
		side,
	};
	return {
		differ: (
			primary: readonly CodeEditorLineChange[] | null,
			secondary: readonly CodeEditorLineChange[] | null = null,
		) => {
			changes = { primary, secondary };
			for (const listener of changeListeners) listener();
		},
		editor,
		moveTo: (line: number, column = 1) => {
			place = { column, line };
			for (const listener of statusListeners) listener();
		},
	};
}

/** What the editor's blame says, once everything asked was answered. */
async function said(model: ScmBlameModel): Promise<string | null> {
	await new Promise((resolve) => {
		setTimeout(resolve);
	});
	const line = model.line();
	if (line === null) return null;
	if (line.kind === 'uncommitted') return line.staged ? 'staged' : 'uncommitted';
	return line.commit.authorName;
}

describe('the blame of an editor’s current line', () => {
	it('says nothing in a text just opened until the cursor moves', async () => {
		const { session } = machine();
		const { editor, moveTo } = editorOn(FILE);
		const model = new ScmBlameModel({ editor, session });
		const stop = model.start();
		expect(await said(model)).toBeNull();

		moveTo(5);
		expect(await said(model)).toBe('Bo');
		moveTo(1);
		expect(await said(model)).toBe('Ada');
		stop();
	});

	it('finds a working file’s line through the staged and the unstaged changes', async () => {
		const { session } = machine();
		const { differ, editor, moveTo } = editorOn(FILE);
		const model = new ScmBlameModel({ editor, session });
		const stop = model.start();
		// Two lines came first, unstaged; the third line was deleted, and the fifth replaced, staged.
		differ(
			[change([0, 0], [1, 2])],
			[change([0, 0], [1, 2]), change([3, 3], [4, 0]), change([5, 5], [6, 6])],
		);

		moveTo(4);
		expect(await said(model)).toBe('Ada');
		moveTo(5);
		expect(await said(model)).toBe('Bo');
		moveTo(6);
		expect(await said(model)).toBe('staged');
		moveTo(2);
		expect(await said(model)).toBe('uncommitted');
		stop();
	});

	it('says that a line is not committed only where the cursor moved to it', async () => {
		const { session } = machine();
		const { differ, editor, moveTo } = editorOn(FILE);
		const model = new ScmBlameModel({ editor, session });
		const stop = model.start();
		moveTo(5);
		expect(await said(model)).toBe('Bo');

		differ([change([5, 5], [5, 5])]);
		expect(await said(model)).toBeNull();
		moveTo(5, 2);
		expect(await said(model)).toBe('uncommitted');
		stop();
	});

	it('says nothing of a file without a version in Git', async () => {
		const { session } = machine();
		const { differ, editor, moveTo } = editorOn(FILE);
		const model = new ScmBlameModel({ editor, session });
		const stop = model.start();
		differ(null);

		moveTo(5);
		expect(await said(model)).toBeNull();
		stop();
	});

	it('follows the last commit in a working file, and keeps to the commit of a version', async () => {
		const { port, session } = machine();
		port.git.setBlame(REPOSITORY, SECOND, PATH, {
			commits: [by('Cy', SECOND)],
			ranges: [{ commit: SECOND, end: 10, start: 1 }],
		});
		const working = editorOn(FILE);
		const version = editorOn(gitSide(FIRST));
		const models = [working, version].map(({ editor }) => new ScmBlameModel({ editor, session }));
		const stops = models.map((model) => model.start());
		working.moveTo(5);
		version.moveTo(5);
		expect(await Promise.all(models.map(said))).toEqual(['Bo', 'Bo']);

		port.git.setSummary(WORKSPACE, summary(SECOND));
		expect(await Promise.all(models.map(said))).toEqual(['Cy', 'Bo']);
		for (const stop of stops) stop();
	});

	it('reads a commit’s version once, and again only where it could not be read', async () => {
		const { session } = machine();
		const read = vi
			.spyOn(session.git, 'blame')
			.mockResolvedValueOnce({ error: { code: 'remote-disconnected' }, kind: 'error' });
		const { editor, moveTo } = editorOn(FILE);
		const model = new ScmBlameModel({ editor, session });
		const stop = model.start();
		moveTo(5);
		expect(await said(model)).toBeNull();
		moveTo(6);
		expect(await said(model)).toBe('Bo');
		moveTo(7);
		expect(await said(model)).toBe('Bo');

		const another = editorOn(FILE);
		const anotherModel = new ScmBlameModel({ editor: another.editor, session });
		const stopAnother = anotherModel.start();
		another.moveTo(2);
		expect(await said(anotherModel)).toBe('Ada');
		expect(read).toHaveBeenCalledTimes(2);
		stop();
		stopAnother();
	});

	it('does not ask again for a path that a commit does not hold', async () => {
		const { session } = machine();
		const read = vi.spyOn(session.git, 'blame').mockResolvedValue({
			error: { code: 'git-failed', gitErrorCode: 'no-path-found' },
			kind: 'error',
		});
		const { editor, moveTo } = editorOn(FILE);
		const model = new ScmBlameModel({ editor, session });
		const stop = model.start();
		moveTo(5);
		expect(await said(model)).toBeNull();
		moveTo(6);
		expect(await said(model)).toBeNull();
		expect(read).toHaveBeenCalledTimes(1);
		stop();
	});
});
