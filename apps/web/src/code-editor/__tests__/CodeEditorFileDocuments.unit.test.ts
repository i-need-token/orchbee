import { describe, expect, it } from 'vitest';

import {
	FileSessionRegistry,
	MemoryFileSessionPort,
	type FileResource,
	type FileWorkspaceSession,
	type GitRepositorySummary,
	type GitSummaryEvent,
} from '../../file-session';
import { CodeEditorFileDocuments } from '../CodeEditorFileDocuments';

class FakeModel {
	private readonly listeners = new Set<() => void>();
	private version = 1;

	public getAlternativeVersionId(): number {
		return this.version;
	}

	public getEOL(): string {
		return '\n';
	}

	public getValue(): string {
		return this.text;
	}

	public getVersionId(): number {
		return this.version;
	}

	public onDidChangeContent(listener: () => void): { dispose(): void } {
		this.listeners.add(listener);
		return { dispose: () => this.listeners.delete(listener) };
	}

	public disposals = 0;
	public text: string;

	public constructor(text: string) {
		this.text = text;
	}

	public dispose(): void {
		this.disposals += 1;
	}

	public edit(text: string): void {
		this.text = text;
		this.version += 1;
		for (const listener of this.listeners) listener();
	}
}

const WORKSPACE = 'workspace';
const FILE = { key: '/root/a.txt', path: '/root/a.txt' };
const OTHER = { key: '/root/b.txt', path: '/root/b.txt' };

const MODELS: ConstructorParameters<typeof CodeEditorFileDocuments<FakeModel, never>>[0]['models'] =
	{
		create: (content) => new FakeModel(content.text),
		fileName: (_model, name) => name,
		highlight: () => undefined,
		mark: () => undefined,
		marked: () => [],
		update: (model, content) => model.edit(content.text),
	};

async function settle(): Promise<void> {
	for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}

/** Opens a file as text; `model` gives the model it shows. */
function openText(documents: CodeEditorFileDocuments<FakeModel, never>, resource: typeof FILE) {
	const hold = documents.open(resource, { source: 'restored', text: true });
	if (hold.kind !== 'text') throw new Error('Expected a text document.');
	const { document } = hold;
	return {
		document,
		model: (): FakeModel => {
			const state = document.getState();
			if (state.kind !== 'text') throw new Error(`Expected text, got ${state.kind}.`);
			return state.model;
		},
	};
}

const OUTSIDE: FileResource = { key: '/outside/a.txt', path: '/outside/a.txt' };
const PARENT = 'a'.repeat(40);
const COMMIT = 'c'.repeat(40);

function listing(revision: number): GitRepositorySummary {
	return {
		busy: null,
		commonDirectory: null,
		counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
		head: { branch: 'main', commit: COMMIT, detached: false, unborn: false },
		kind: 'root',
		operation: 'none',
		repository: '/outside',
		revision,
		stale: false,
		submodules: null,
		truncated: false,
		upstream: null,
		warm: true,
	};
}

/**
 * Documents of a session whose Git reads the versions of a file outside its root while it shows the
 * file's repository, and otherwise only while the file is granted.
 */
function servingOutside() {
	const port = new MemoryFileSessionPort();
	port.setRoot(WORKSPACE, '/root');
	const { path } = OUTSIDE;
	port.writeFile(path, 'new\n');
	for (const ref of ['HEAD', PARENT, COMMIT]) port.git.setShow('/outside', ref, path, ref);
	const granted = new Set<string>();
	const service = { grants: true, shows: false };
	const listeners = new Set<(event: GitSummaryEvent) => void>();
	const session = port.open(WORKSPACE);
	const serving: FileWorkspaceSession = {
		...session,
		git: {
			...session.git,
			show: (request, signal) =>
				service.shows || granted.has(request.path)
					? session.git.show(request, signal)
					: Promise.resolve({ error: { code: 'not-found' }, kind: 'error' }),
			subscribe: (listener) => {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
		},
		grants: {
			...session.grants,
			grant: (asked, source, signal) => {
				if (!service.grants) {
					return Promise.resolve({ error: { code: 'is-directory' }, kind: 'error' });
				}
				granted.add(asked);
				return session.grants.grant(asked, source, signal);
			},
			ungrant: (paths) => {
				for (const each of paths) granted.delete(each);
				session.grants.ungrant(paths);
			},
		},
	};
	const documents = new CodeEditorFileDocuments<FakeModel, never>({
		lease: () => ({ release: () => undefined, session: serving }),
		models: MODELS,
	});
	return {
		granted,
		/** Opens the version; the returned call gives its text, or the code of what it failed with. */
		open: (ref: string): (() => string) => {
			const { document } = documents.openVersion({
				ref,
				repository: '/outside',
				resource: OUTSIDE,
			});
			return () => {
				const state = document.getState();
				if (state.kind === 'error') return state.error.code;
				return state.kind === 'text' ? state.model.text : state.kind;
			};
		},
		service,
		tell: async (event: GitRepositorySummary | 'gap' | null): Promise<void> => {
			const repositories = event === null || event === 'gap' ? [] : [event];
			const told: GitSummaryEvent =
				event === 'gap'
					? { kind: 'gap' }
					: {
							kind: 'summary',
							sequence: 1,
							summary: {
								candidates: [],
								git: { state: 'ok', version: '2.47.1' },
								repositories,
								repositoriesTruncated: false,
								unsafe: [],
							},
						};
			for (const listener of listeners) listener(told);
			await settle();
		},
	};
}

describe('CodeEditorFileDocuments', () => {
	it('grants a file once for its documents, reads it again as it changes, and lets go with the last', async () => {
		const port = new MemoryFileSessionPort();
		port.setRoot(WORKSPACE, '/root');
		port.writeFile(FILE.path, 'one\n');
		const sessions = new FileSessionRegistry(port);
		const documents = new CodeEditorFileDocuments<FakeModel, never>({
			lease: () => sessions.hold(WORKSPACE),
			models: MODELS,
		});

		const first = documents.open(FILE, { source: 'tree', text: false });
		const second = documents.open(FILE, { source: 'tree', text: false });
		expect(second.document).toBe(first.document);
		await settle();
		expect(port.grants()).toHaveLength(1);
		const shown = first.kind === 'text' ? first.document.getState() : null;
		if (shown?.kind !== 'text') throw new Error('Expected the file as text.');
		expect(shown.model.text).toBe('one\n');

		port.writeFile(FILE.path, 'two\n');
		await settle();
		const reloaded = first.kind === 'text' ? first.document.getState() : null;
		expect(reloaded?.kind === 'text' ? reloaded.model : null).toBe(shown.model);
		expect(shown.model.text).toBe('two\n');

		first.release();
		first.release();
		expect(port.openWorkspaces()).toEqual([WORKSPACE]);
		second.release();
		expect(shown.model.disposals).toBe(1);
		expect(port.openWorkspaces()).toEqual([]);
	});

	it('goes on in the session that takes the place of its own, with unsaved text and a save that runs', async () => {
		const port = new MemoryFileSessionPort({
			answering: 'manual',
			capabilities: ['files', 'files-edit'],
		});
		const answer = async (): Promise<void> => {
			do await settle();
			while (port.flush() > 0);
		};
		port.setRoot(WORKSPACE, '/root');
		for (const { path } of [FILE, OTHER]) port.writeFile(path, 'one\n');
		const sessions = new FileSessionRegistry(port);
		let terminal: string | null = 'terminal';
		const documents = new CodeEditorFileDocuments<FakeModel, never>({
			lease: () => sessions.hold(WORKSPACE, terminal),
			models: MODELS,
		});
		const saved = openText(documents, FILE);
		const edited = openText(documents, OTHER);
		await answer();
		const models = [saved.model(), edited.model()];
		saved.model().edit('saved\n');
		edited.model().edit('edited\n');
		const saving = saved.document.save();
		await settle();

		terminal = null;
		documents.move();
		await settle();
		// The save that runs keeps the session it began in.
		expect(port.openWorkspaces()).toEqual([WORKSPACE, WORKSPACE]);
		await answer();
		expect((await saving).kind).toBe('saved');
		expect(port.openWorkspaces()).toEqual([WORKSPACE]);
		expect([saved.model(), edited.model()]).toEqual(models);
		expect(models.map(({ text }) => text)).toEqual(['saved\n', 'edited\n']);

		const later = edited.document.save();
		await answer();
		expect((await later).kind).toBe('saved');
		port.writeFile(FILE.path, 'two\n');
		await answer();
		expect(saved.model().text).toBe('two\n');
	});

	it("reads a version of a repository its session's Git does not list while the file is granted", async () => {
		const { granted, open } = servingOutside();
		const shown = open('HEAD');
		await settle();
		expect(shown()).toBe('HEAD');
		expect(granted.size).toBe(0);
	});

	it.each([
		['its process starts again', 'gap'],
		['no terminal is in it', null],
	] as const)(
		"reads a commit's versions again as Git stops listing their repository, since %s, and as it lists it again",
		async (_reason, left) => {
			const { open, service, tell } = servingOutside();
			service.shows = true;
			open('HEAD');
			await tell(listing(3));
			// Git's answer may come before the word that it no longer lists the repository.
			service.shows = false;
			const commit = open(COMMIT);
			await settle();
			expect(commit()).toBe('not-found');
			await tell(left);
			expect(commit()).toBe(COMMIT);

			service.grants = false;
			const parent = open(PARENT);
			await settle();
			expect(parent()).toBe('repository-closed');
			service.shows = true;
			await tell(listing(0));
			expect(parent()).toBe(PARENT);
		},
	);
});
