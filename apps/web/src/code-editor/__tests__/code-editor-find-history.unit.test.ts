import { describe, expect, it } from 'vitest';

import type { FileRecordStorage } from '../../file-session';
import { CodeEditorFindHistory } from '../code-editor-find-history';
import {
	forgetCodeEditorFindHistory,
	readCodeEditorFindHistory,
	writeCodeEditorFindHistory,
} from '../code-editor-find-history-storage';
import { CodeEditorStorageService } from '../CodeEditorStorageService';

const KEY = 'orchbee:code-editor:find-history:v1';
const WORKSPACE_SCOPE = 1;

function workspaceId(index: number): string {
	return index.toString(16).padStart(32, '0');
}

function memoryStorage(initial: string | null = null): FileRecordStorage {
	let stored = initial;
	return {
		getItem: (key) => (key === KEY ? stored : null),
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => {
			if (key === KEY) stored = value;
		},
	};
}

/**
 * A page whose find box keeps its history as Monaco's does: read as the box shows, in memory between.
 * Its Match Case is read as an editor takes a text, which is all a change of Workspace waits for.
 */
class Page {
	readonly #service: CodeEditorStorageService;
	#held = new Set<string>();
	#shown: string | null = null;

	constructor(storage: FileRecordStorage) {
		const history = new CodeEditorFindHistory();
		history.follow({
			read: (id) => readCodeEditorFindHistory(storage, id),
			workspaceId: () => this.#shown,
			write: (id, record) => writeCodeEditorFindHistory(storage, id, record),
		});
		this.#service = new CodeEditorStorageService(history);
	}

	showWorkspace(id: string): void {
		this.#shown = id;
	}

	/** Shows a text, whose editor finds with the Match Case it returns. */
	showText(): boolean | undefined {
		return this.#service.getBoolean('editor.matchCase', WORKSPACE_SCOPE, false);
	}

	setMatchCase(on: boolean): void {
		this.#service.store('editor.matchCase', on, WORKSPACE_SCOPE);
	}

	/** Shows a find box, which offers what it returns. */
	showBox(): readonly string[] {
		this.#held = new Set(
			JSON.parse(
				this.#service.get('workbench.find.history', WORKSPACE_SCOPE, '[]') ?? '[]',
			) as string[],
		);
		return [...this.#held];
	}

	/** Finds a text in a box that shows already. */
	find(text: string): void {
		this.#held.delete(text);
		this.#save();
		this.showBox();
		this.#held.add(text);
		this.#save();
	}

	#save(): void {
		this.#service.store('workbench.find.history', JSON.stringify([...this.#held]), WORKSPACE_SCOPE);
	}
}

describe('Find history', () => {
	it('offers in each Workspace what was found in it, the latest last, in a later run too', () => {
		const storage = memoryStorage();
		const page = new Page(storage);
		page.showWorkspace(workspaceId(1));
		expect(page.showBox()).toEqual([]);
		page.find('one');
		page.find('two');
		page.find('one');
		page.showWorkspace(workspaceId(2));
		expect(page.showBox()).toEqual([]);

		const later = new Page(storage);
		later.showWorkspace(workspaceId(1));
		expect(later.showBox()).toEqual(['two', 'one']);

		forgetCodeEditorFindHistory(storage, [workspaceId(1)]);
		expect(readCodeEditorFindHistory(storage, workspaceId(1)).find).toEqual([]);
	});

	it('gives a Workspace only what was found in it from a box another left showing', () => {
		const storage = memoryStorage();
		const page = new Page(storage);
		page.showWorkspace(workspaceId(2));
		page.showBox();
		page.find('both');
		page.find('two');
		page.showWorkspace(workspaceId(1));
		page.showBox();
		page.find('both');
		page.find('one');

		page.showWorkspace(workspaceId(2));
		page.find('both');
		expect(readCodeEditorFindHistory(storage, workspaceId(1)).find).toEqual(['both', 'one']);
		expect(readCodeEditorFindHistory(storage, workspaceId(2)).find).toEqual(['two', 'both']);
	});

	it('finds in each Workspace with the options left in it, in a later run too', () => {
		const storage = memoryStorage();
		const page = new Page(storage);
		page.showWorkspace(workspaceId(1));
		expect(page.showText()).toBe(false);
		page.setMatchCase(true);
		page.showWorkspace(workspaceId(2));
		expect(page.showText()).toBe(false);
		page.showBox();
		page.find('two');
		page.showWorkspace(workspaceId(1));
		expect(page.showText()).toBe(true);

		const later = new Page(storage);
		later.showWorkspace(workspaceId(2));
		expect(later.showText()).toBe(false);
		later.showWorkspace(workspaceId(1));
		expect(later.showText()).toBe(true);
		later.setMatchCase(false);
		expect(readCodeEditorFindHistory(storage, workspaceId(1)).options).toEqual([]);
	});

	it('keeps the latest 100 texts, and none from a record outside its shape', () => {
		const storage = memoryStorage();
		const page = new Page(storage);
		page.showWorkspace(workspaceId(1));
		page.showBox();
		for (let index = 0; index <= 100; index += 1) page.find(`text ${String(index)}`);
		const { find } = readCodeEditorFindHistory(storage, workspaceId(1));
		expect([find.length, find[0], find.at(-1)]).toEqual([100, 'text 1', 'text 100']);

		for (const stored of [
			'not-json',
			`{"workspaces":[{"machine":"local","session":"default","workspaceId":"${workspaceId(1)}","find":["one"],"replace":[]}]}`,
			`{"workspaces":[{"machine":"local","session":"default","workspaceId":"${workspaceId(1)}","find":[""],"options":[],"replace":[]}]}`,
			`{"workspaces":[{"machine":"local","session":"default","workspaceId":"${workspaceId(1)}","find":["one"],"options":["fuzzy"],"replace":[]}]}`,
		]) {
			expect(readCodeEditorFindHistory(memoryStorage(stored), workspaceId(1)).find).toEqual([]);
		}
	});
});
