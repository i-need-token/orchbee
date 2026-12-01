import { createOrchbeeIntl } from '@orchbee/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	FileSessionRegistry,
	filePathKey,
	MemoryFileSessionPort,
	type FilePathRules,
	type FileSessionPort,
} from '../../../file-session';
import { FileQuickOpen } from '../FileQuickOpen';
import type { QuickOpenUpdate } from '../quick-open-picks';

type QuickOpenOptions = ConstructorParameters<typeof FileQuickOpen>[0];
type PickRequest = Parameters<QuickOpenOptions['picker']['pick']>[0];
type PickOutcome = Awaited<ReturnType<QuickOpenOptions['picker']['pick']>>;

// Workspace identities are 32 hexadecimal digits, which the saved history holds to.
const WORKSPACE = '0123456789abcdef0123456789abcdef';
const RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
const intl = createOrchbeeIntl('en-US');

/** The quick input as Quick Open drives it: the text typed, the rows shown and the row chosen. */
class Picker {
	rows: QuickOpenUpdate | null = null;
	#request: PickRequest | null = null;
	#settle: ((outcome: PickOutcome) => void) | null = null;
	#text: AbortController | null = null;

	readonly pick = (request: PickRequest): Promise<PickOutcome> =>
		new Promise((resolve) => {
			this.#request = request;
			this.#settle = (outcome) => {
				this.#text?.abort();
				this.#request = null;
				resolve(outcome);
			};
			request.signal.addEventListener('abort', () => this.#settle?.({ kind: 'cancelled' }), {
				once: true,
			});
			this.type('');
		});

	get showing(): boolean {
		return this.#request !== null;
	}

	type(text: string): void {
		const request = this.#request;
		if (request === null) throw new Error('Quick Open is not showing.');
		this.#text?.abort();
		const typing = new AbortController();
		this.#text = typing;
		request.provide(
			text,
			(update) => {
				if (!typing.signal.aborted) this.rows = update;
			},
			typing.signal,
		);
	}

	choose(label: string): void {
		this.#settle?.({ kind: 'accepted', value: this.#item(label).value });
	}

	press(label: string, buttonId: string): void {
		this.#request?.onButton(this.#item(label).value, buttonId);
	}

	#item(label: string) {
		const item = this.rows?.entries.find((entry) => entry.kind === 'item' && entry.label === label);
		if (item?.kind !== 'item') throw new Error(`No row is labelled ${label}.`);
		return item;
	}
}

/** The rows shown, a separator as its label after a dash. */
function shown(picker: Picker): string[] {
	return (picker.rows?.entries ?? []).map((entry) =>
		entry.kind === 'separator' ? `- ${entry.label ?? ''}` : entry.label,
	);
}

function memoryStorage(): QuickOpenOptions['storage'] {
	const items = new Map<string, string>();
	return {
		getItem: (key) => items.get(key) ?? null,
		scope: { machine: 'local', session: 'default' },
		setItem: (key, value) => {
			items.set(key, value);
		},
	};
}

/**
 * A machine whose Workspace's root is `/repo`, with the paths its search lists and the paths typed
 * that it stated, one by one.
 */
function machine() {
	const port = new MemoryFileSessionPort({ capabilities: ['files', 'files-search'] });
	for (const path of ['/repo/src/alpha.ts', '/repo/lib/alphabet.ts', '/repo/src/beta.ts']) {
		port.writeFile(path, '');
	}
	port.writeFile('/outside/notes.txt', '');
	port.setRoot(WORKSPACE, '/repo');
	const listed: string[] = [];
	const stated: string[] = [];
	const watched: FileSessionPort = {
		capabilities: port.capabilities,
		scope: null,
		open: (workspaceId) => {
			const session = port.open(workspaceId);
			return {
				...session,
				search: {
					list: (query) => {
						listed.push(...query.folders);
						return session.search.list(query);
					},
					statTyped: (path, signal) => {
						stated.push(path);
						return session.search.statTyped(path, signal);
					},
					text: (query, onFiles, signal) => session.search.text(query, onFiles, signal),
				},
			};
		},
	};
	return { listed, port, sessions: new FileSessionRegistry(watched), stated };
}

function quickOpen(
	sessions: FileSessionRegistry,
	picker: Picker,
	overrides: Partial<QuickOpenOptions> = {},
): FileQuickOpen {
	return new FileQuickOpen({
		canGoToLine: () => false,
		goToLine: () => undefined,
		picker,
		searchActions: () => undefined,
		sessions,
		storage: undefined,
		unsaved: () => false,
		...overrides,
	});
}

function ignoreBackground(): void {
	// These tests open nothing in the background.
}

function resource(path: string) {
	return { key: filePathKey(path, RULES), path };
}

/** Lets the session report the root, the list load and the delays run out. */
async function settle(): Promise<void> {
	await vi.advanceTimersByTimeAsync(1_000);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('FileQuickOpen', () => {
	it('lists the recently opened files before the file results and grants what it found past the search', async () => {
		const { port, sessions } = machine();
		const picker = new Picker();
		const files = quickOpen(sessions, picker);
		files.record(WORKSPACE, resource('/outside/notes.txt'));
		files.record(WORKSPACE, resource('/repo/src/alpha.ts'));

		const fromHistory = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		expect(shown(picker)).toEqual(['- recently opened', 'alpha.ts', 'notes.txt']);
		expect(port.openWorkspaces()).toEqual([WORKSPACE]);

		// A file the history lists appears once, under the history.
		picker.type('alpha');
		await settle();
		expect(shown(picker)).toEqual([
			'- recently opened',
			'alpha.ts',
			'- file results',
			'alphabet.ts',
		]);

		picker.type('notes');
		await settle();
		expect(shown(picker)).toEqual(['- recently opened', 'notes.txt']);
		picker.choose('notes.txt');
		await expect(fromHistory).resolves.toEqual({
			granted: true,
			range: null,
			resource: resource('/outside/notes.txt'),
			workspaceId: WORKSPACE,
		});
		expect(port.openWorkspaces()).toEqual([]);

		const found = files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('alphabet:12:3');
		await settle();
		picker.choose('alphabet.ts');
		await expect(found).resolves.toEqual({
			granted: false,
			range: { endColumn: 3, endLineNumber: 12, startColumn: 3, startLineNumber: 12 },
			resource: resource('/repo/lib/alphabet.ts'),
			workspaceId: WORKSPACE,
		});
	});

	it('states a path typed past the root alone and lists nothing but the root', async () => {
		const { listed, sessions, stated } = machine();
		const picker = new Picker();
		const shownFile = quickOpen(sessions, picker).show(WORKSPACE, intl, ignoreBackground);
		await settle();

		picker.type('/outside/notes.txt');
		await settle();
		expect(shown(picker)).toEqual(['- file results', 'notes.txt']);
		expect(stated).toEqual(['/outside/notes.txt']);
		expect(listed).toEqual(['/repo']);

		picker.choose('notes.txt');
		await expect(shownFile).resolves.toMatchObject({
			granted: true,
			resource: resource('/outside/notes.txt'),
		});
	});

	it('hands a typed > to Action search and a typed : to Go to Line', async () => {
		const { sessions } = machine();
		const picker = new Picker();
		const searchActions = vi.fn<() => void>();
		const goToLine = vi.fn<() => void>();
		let editor = false;
		const files = quickOpen(sessions, picker, {
			canGoToLine: () => editor,
			goToLine,
			searchActions,
		});

		const actions = files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('>');
		await expect(actions).resolves.toBeNull();
		expect(searchActions).toHaveBeenCalledOnce();

		const line = files.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.type(':12');
		await settle();
		expect(picker.rows).toEqual({
			empty: 'Open a text editor first to go to a line.',
			entries: [],
			keepActive: false,
		});
		expect(picker.showing).toBe(true);
		editor = true;
		picker.type(':12');
		await expect(line).resolves.toBeNull();
		expect(goToLine).toHaveBeenCalledOnce();
	});

	it('keeps each history on the device until a file leaves it or its Workspace goes', async () => {
		const { sessions } = machine();
		const storage = memoryStorage();
		const picker = new Picker();
		const first = quickOpen(sessions, picker, { storage });
		first.retain(new Set([WORKSPACE]));
		first.record(WORKSPACE, resource('/outside/notes.txt'));
		first.record(WORKSPACE, resource('/repo/src/alpha.ts'));

		const removing = first.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		picker.press('notes.txt', 'remove');
		expect(shown(picker)).toEqual(['- recently opened', 'alpha.ts']);
		picker.type('notes');
		await settle();
		expect(shown(picker)).toEqual([]);
		picker.type('>');
		await removing;

		const next = quickOpen(sessions, picker, { storage });
		void next.show(WORKSPACE, intl, ignoreBackground);
		await settle();
		expect(shown(picker)).toEqual(['- recently opened', 'alpha.ts']);
		picker.type('>');
		await settle();

		first.retain(new Set());
		void quickOpen(sessions, picker, { storage }).show(WORKSPACE, intl, ignoreBackground);
		await settle();
		expect(shown(picker)).toEqual([]);
	});

	it('finds the rows again under a root that moves while it shows', async () => {
		const { port, sessions } = machine();
		port.writeFile('/worktree/src/alpha-two.ts', '');
		const picker = new Picker();
		const files = quickOpen(sessions, picker);
		files.record(WORKSPACE, resource('/repo/src/alpha.ts'));
		void files.show(WORKSPACE, intl, ignoreBackground);
		picker.type('alpha');
		await settle();
		expect(shown(picker)).toEqual([
			'- recently opened',
			'alpha.ts',
			'- file results',
			'alphabet.ts',
		]);

		// Another tree puts the files opened under the one before away.
		port.setRoot(WORKSPACE, '/worktree');
		await settle();
		expect(shown(picker)).toEqual(['- file results', 'alpha-two.ts']);
	});
});
