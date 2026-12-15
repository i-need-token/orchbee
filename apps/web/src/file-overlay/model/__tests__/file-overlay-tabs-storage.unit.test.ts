import { describe, expect, it, vi } from 'vitest';

import type { FileTabInput } from '../../file-tab-inputs';
import {
	createFileOverlayState,
	transitionFileOverlay,
	type FileOverlayEvent,
	type FileOverlayState,
} from '../file-overlay-state';
import {
	forgetFileOverlayTabs,
	keepFileOverlayOwnViews,
	readFileOverlayTabs,
	takeFileOverlayTabs,
	writeFileOverlayTabs,
} from '../file-overlay-tabs-storage';
import { fileTabPath } from '../file-tabs';

const KEY = 'orchbee:file-overlay:tabs:v1';
const SCOPE = { machine: 'local', session: 'default' };

function workspaceId(index: number): string {
	return index.toString(16).padStart(32, '0');
}

function memoryStorage(initial: string | null = null, scope = SCOPE) {
	let stored = initial;
	const setItem = vi.fn<(key: string, value: string) => void>((key, value) => {
		if (key === KEY) stored = value;
	});
	return {
		storage: {
			getItem: (key: string) => (key === KEY ? stored : null),
			scopeOf: () => scope,
			setItem,
		},
		value: () => stored,
	};
}

type Storage = ReturnType<typeof memoryStorage>['storage'];

function opened(path: string, preview = false): FileOverlayEvent {
	return {
		input: { kind: 'file', resource: { key: path.toLowerCase(), path } },
		preview,
		type: 'file-opened',
	};
}

/** Applies each event as a Workspace's overlay does, keeping every change the way the registry does. */
function changed(
	storage: Storage,
	id: string,
	events: readonly FileOverlayEvent[],
	from: FileOverlayState = createFileOverlayState(true),
): FileOverlayState {
	let state = from;
	for (const event of events) {
		const next = transitionFileOverlay(state, event).state;
		writeFileOverlayTabs(storage, id, next, state);
		state = next;
	}
	return state;
}

/** A record another run could have left: one Workspace's overlay with two tabs. */
const WELL_FORMED = {
	...SCOPE,
	activeIndex: 0,
	mode: 'open',
	previewIndex: null,
	restoreTier: 'default',
	stickyCount: 0,
	tabs: [
		{ kind: 'file', resource: { key: '/w/a.ts', path: '/w/A.ts' } },
		{ kind: 'file', resource: { key: '/w/b.ts', path: '/w/B.ts' } },
	],
	tier: 'full',
	workspaceId: workspaceId(1),
};

function recordWith(change: object): string {
	return JSON.stringify({ workspaces: [{ ...WELL_FORMED, ...change }] });
}

function tabIds(state: FileOverlayState | null): readonly string[] | undefined {
	return state?.tabs.tabs.map((tab) => tab.id);
}

describe('file overlay tabs storage', () => {
	it("keeps where Panels show files only the overlay's own views, which its migration leaves", () => {
		const records = new Map<string, string>();
		const storage = {
			getItem: (key: string) => records.get(key) ?? null,
			scopeOf: () => SCOPE,
			setItem: (key: string, value: string) => {
				records.set(key, value);
			},
		};
		const id = workspaceId(1);
		const panelFile: FileTabInput = {
			kind: 'file',
			resource: { key: '/w/panel.ts', path: '/w/Panel.ts' },
		};
		let state = createFileOverlayState(true);
		for (const event of [
			opened('/w/Own.ts'),
			{
				contents: [{ input: panelFile, machine: undefined, terminal: undefined }],
				type: 'tabs-synced',
			} satisfies FileOverlayEvent,
		]) {
			const next = transitionFileOverlay(state, event).state;
			writeFileOverlayTabs(storage, id, next, state, 'own-views');
			state = next;
		}

		expect(tabIds(readFileOverlayTabs(storage, id, true, 'own-views'))).toEqual(['file:/w/own.ts']);
		expect(takeFileOverlayTabs(storage, id)).toBeNull();
		expect(tabIds(readFileOverlayTabs(storage, id, true, 'own-views'))).toEqual(['file:/w/own.ts']);
	});

	it('keeps among the own views the views no Panel can show of the record from before Panels', () => {
		const records = new Map<string, string>();
		const storage = {
			getItem: (key: string) => records.get(key) ?? null,
			scopeOf: () => SCOPE,
			setItem: (key: string, value: string) => {
				records.set(key, value);
			},
		};
		const id = workspaceId(1);
		// Its path names it twice in a content's text, longer than a content holds.
		const long = `/w/${'a'.repeat(4090)}`;
		let state = createFileOverlayState(true);
		for (const event of [opened('/w/A.ts'), opened(long)]) {
			const next = transitionFileOverlay(state, event).state;
			writeFileOverlayTabs(storage, id, next, state);
			state = next;
		}

		keepFileOverlayOwnViews(storage, id);
		keepFileOverlayOwnViews(storage, id);

		expect(tabIds(readFileOverlayTabs(storage, id, true, 'own-views'))).toEqual([
			`file:${long.toLowerCase()}`,
		]);
		expect(takeFileOverlayTabs(storage, id)?.tabs.tabs.map((tab) => tab.id)).toEqual([
			'file:/w/a.ts',
		]);
	});

	it("brings back each Workspace's row, active, preview and sticky tabs and tier, shrunk", () => {
		const { storage } = memoryStorage();
		const id = workspaceId(1);
		changed(storage, id, [
			opened('/w/A.ts'),
			opened('/w/B.ts'),
			{ id: 'file:/w/b.ts', type: 'tab-stuck' },
			opened('/w/C.ts', true),
			{ id: 'file:/w/a.ts', type: 'tab-activated' },
			{ id: 'file:/w/a.ts', type: 'unsaved-changed', unsaved: true },
			{ tier: 'left-expand', type: 'tier-chosen' },
			{ type: 'full-toggled' },
		]);
		changed(storage, workspaceId(2), [opened('/x/D.ts')]);

		const restored = readFileOverlayTabs(storage, id, true);

		// The preview opened next to B, the active tab then, as VS Code opens editors.
		expect(tabIds(restored)).toEqual(['file:/w/b.ts', 'file:/w/c.ts', 'file:/w/a.ts']);
		expect(restored?.tabs.tabs.map((tab) => fileTabPath(tab.input))).toEqual([
			'/w/B.ts',
			'/w/C.ts',
			'/w/A.ts',
		]);
		expect(restored?.tabs).toMatchObject({
			activeId: 'file:/w/a.ts',
			closed: [],
			pendingClose: null,
			previewId: 'file:/w/c.ts',
			stickyCount: 1,
		});
		// Content is not kept, so no tab comes back with unsaved edits.
		expect(restored?.tabs.tabs.some((tab) => tab.unsaved)).toBe(false);
		// The terminal takes the keys as a Workspace first shows, so an open overlay comes back shrunk.
		expect(restored?.mode).toEqual({
			kind: 'pip',
			leftExpandOffered: true,
			restoreTier: 'left-expand',
			tier: 'full',
		});
		expect(tabIds(readFileOverlayTabs(storage, workspaceId(2), true))).toEqual(['file:/x/d.ts']);
		expect(readFileOverlayTabs(storage, workspaceId(3), true)).toBeNull();
	});

	it('brings back the previews and the changes that a later run can show again', () => {
		const { storage } = memoryStorage();
		const id = workspaceId(1);
		const resource = { key: '/w/a.ts', path: '/w/A.ts' };
		const file = { kind: 'file', resource } as const;
		const index = { kind: 'git', ref: 'index', repository: '/w', resource } as const;
		const inputs: readonly FileTabInput[] = [
			{ kind: 'change', left: index, right: file, title: 'A.ts (Working Tree)' },
			{ kind: 'change', left: null, right: index, title: 'A.ts (Index)' },
			{
				group: 'workingTree',
				kind: 'multi-diff',
				repository: '/w',
				reveal: '/w/A.ts',
				title: 'Git: Changes',
			},
			{
				kind: 'change',
				left: { kind: 'disk', purpose: 'conflict', resource },
				right: file,
				title: 'A.ts (in file) ↔ A.ts',
			},
			{ kind: 'change', left: file, right: { kind: 'replace', resource }, title: 'A.ts' },
			{ kind: 'markdown-preview', locked: false, resource },
			{ kind: 'markdown-preview', locked: true, resource },
		];
		changed(
			storage,
			id,
			inputs.map((input) => ({ input, preview: false, type: 'file-opened' })),
		);

		const restored = readFileOverlayTabs(storage, id, true)?.tabs.tabs.map(({ input }) => input);

		expect(restored).toEqual([
			inputs[0],
			inputs[1],
			// Its list starts where it was left, at the top.
			{ ...inputs[2], reveal: null },
			inputs[5],
			inputs[6],
		]);
	});

	it('brings back the editors chosen for files', () => {
		const { storage } = memoryStorage();
		const id = workspaceId(1);
		changed(storage, id, [
			opened('/w/a.md'),
			{ editor: 'markdown-preview', id: 'file:/w/a.md', type: 'editor-chosen' },
			opened('/w/b.svg'),
			{ editor: 'text-editor', id: 'file:/w/b.svg', type: 'editor-chosen' },
			opened('/w/c.svg'),
		]);

		const restored = readFileOverlayTabs(storage, id, true)?.tabs.tabs;

		expect(restored?.map((tab) => tab.editor)).toEqual([
			'markdown-preview',
			'text-editor',
			undefined,
		]);
	});

	it('restores a left-expand tier at the default tier in a window that does not offer it', () => {
		const { storage } = memoryStorage();
		const id = workspaceId(1);
		changed(storage, id, [opened('/w/A.ts'), { tier: 'left-expand', type: 'tier-chosen' }]);

		expect(readFileOverlayTabs(storage, id, false)?.mode).toMatchObject({
			kind: 'pip',
			tier: 'default',
		});
		expect(readFileOverlayTabs(storage, id, true)?.mode).toMatchObject({ tier: 'left-expand' });
	});

	it('brings shrunk overlays back shrunk and lets closed ones leave the record', () => {
		const { storage, value } = memoryStorage();
		const id = workspaceId(1);
		const shown = changed(storage, id, [opened('/w/A.ts'), { type: 'terminal-replaced' }]);
		expect(readFileOverlayTabs(storage, id, true)?.mode.kind).toBe('pip');

		changed(storage, id, [{ target: { kind: 'overlay' }, type: 'close-requested' }], shown);

		expect(readFileOverlayTabs(storage, id, true)).toBeNull();
		expect(value()).toBe('{"workspaces":[]}');
	});

	it('writes nothing for a change it does not keep', () => {
		const { storage } = memoryStorage();
		const id = workspaceId(1);
		const shown = changed(storage, id, [opened('/w/A.ts')]);
		storage.setItem.mockClear();

		changed(
			storage,
			id,
			[
				{ id: 'file:/w/a.ts', type: 'unsaved-changed', unsaved: true },
				{ id: 'file:/w/a.ts', type: 'unsaved-changed', unsaved: false },
				{ id: 'file:/w/a.ts', type: 'tab-activated' },
			],
			shown,
		);

		expect(storage.setItem).not.toHaveBeenCalled();
	});

	it('keeps the most recently active tabs and the most recently changed Workspaces within bounds', () => {
		const { storage, value } = memoryStorage();
		const paths = Array.from({ length: 201 }, (_, index) => `/w/${index}.ts`);
		changed(
			storage,
			workspaceId(0),
			paths.map((path) => opened(path)),
		);

		const restored = readFileOverlayTabs(storage, workspaceId(0), true);
		expect(restored?.tabs.tabs).toHaveLength(200);
		expect(restored?.tabs.tabs.map((tab) => fileTabPath(tab.input))[0]).toBe('/w/1.ts');
		expect(restored?.tabs.activeId).toBe('file:/w/200.ts');

		for (let index = 1; index <= 50; index += 1) {
			changed(storage, workspaceId(index), [opened('/w/A.ts')]);
		}
		expect(readFileOverlayTabs(storage, workspaceId(0), true)).toBeNull();
		expect(readFileOverlayTabs(storage, workspaceId(1), true)).not.toBeNull();
		expect(readFileOverlayTabs(storage, workspaceId(50), true)).not.toBeNull();

		// One Workspace too long for the record on its own leaves the others where they were.
		const long = `/w/${'x'.repeat(3000)}`;
		changed(
			storage,
			workspaceId(51),
			paths.slice(0, 100).map((path) => opened(`${long}${path}`)),
		);
		expect(readFileOverlayTabs(storage, workspaceId(51), true)).toBeNull();
		expect(readFileOverlayTabs(storage, workspaceId(50), true)).not.toBeNull();
		expect(value()?.length).toBeLessThanOrEqual(500_000);
	});

	it('keeps a Workspace id apart in other Sessions and on other machines, and forgets it on all of its', () => {
		const { storage, value } = memoryStorage();
		const id = workspaceId(1);
		const scopes = [
			SCOPE,
			{ ...SCOPE, session: 'work' },
			{ ...SCOPE, machine: '0123456789abcdef0123456789abcdef' },
		];
		const storages = scopes.map((scope) => ({ ...storage, scopeOf: () => scope }));
		storages.forEach((scoped, index) => changed(scoped, id, [opened(`/${index}.ts`)]));

		expect(storages.map((scoped) => tabIds(readFileOverlayTabs(scoped, id, true)))).toEqual([
			['file:/0.ts'],
			['file:/1.ts'],
			['file:/2.ts'],
		]);

		// A Workspace that is gone takes what each of its machines kept, and leaves another Session's.
		forgetFileOverlayTabs(storage, [id]);
		expect(storages.map((scoped) => readFileOverlayTabs(scoped, id, true) === null)).toEqual([
			true,
			false,
			true,
		]);
		expect(value()).not.toContain('/0.ts');
		expect(value()).not.toContain('/2.ts');
	});

	it('forgets the Workspaces it is told no longer exist', () => {
		const { storage } = memoryStorage();
		changed(storage, workspaceId(1), [opened('/w/A.ts')]);
		changed(storage, workspaceId(2), [opened('/x/B.ts')]);

		forgetFileOverlayTabs(storage, [workspaceId(1)]);

		expect(readFileOverlayTabs(storage, workspaceId(1), true)).toBeNull();
		expect(tabIds(readFileOverlayTabs(storage, workspaceId(2), true))).toEqual(['file:/x/b.ts']);
	});

	it.each([
		['text that is not JSON', 'not-json'],
		['null', 'null'],
		['an extra field', JSON.stringify({ extra: true, workspaces: [WELL_FORMED] })],
		['an extra field in a Workspace', recordWith({ extra: true })],
		['a Workspace id outside its shape', recordWith({ workspaceId: 'W1' })],
		['a Workspace without its Session', recordWith({ session: undefined })],
		['no tabs', recordWith({ tabs: [] })],
		['an active tab past the row', recordWith({ activeIndex: 2 })],
		['a preview among the sticky tabs', recordWith({ previewIndex: 0, stickyCount: 1 })],
		['more sticky tabs than tabs', recordWith({ stickyCount: 3 })],
		['a closed mode', recordWith({ mode: 'closed' })],
		['an empty path', recordWith({ tabs: [{ kind: 'file', resource: { key: '', path: '' } }] })],
		[
			'one file twice',
			recordWith({
				tabs: [
					{ kind: 'file', resource: { key: '/w/a.ts', path: '/w/A.ts' } },
					{ kind: 'file', resource: { key: '/w/a.ts', path: '/w/a.ts' } },
				],
			}),
		],
		[
			'a path past the longest the backend sends',
			recordWith({ tabs: [{ kind: 'file', resource: { key: 'a', path: 'a'.repeat(4097) } }] }),
		],
		[
			'a change of a kind it does not keep',
			recordWith({
				tabs: [
					{
						kind: 'change',
						left: {
							kind: 'disk',
							purpose: 'saved',
							resource: { key: '/w/a.ts', path: '/w/A.ts' },
						},
						right: { kind: 'file', resource: { key: '/w/a.ts', path: '/w/A.ts' } },
						title: 'A.ts',
					},
				],
			}),
		],
	])('starts the overlay closed from a record with %s', (_name, record) => {
		expect(readFileOverlayTabs(memoryStorage(record).storage, workspaceId(1), true)).toBeNull();
	});

	it('restores a well-formed record and survives storage that fails', () => {
		const id = workspaceId(1);
		const record = recordWith({ activeIndex: 1, mode: 'pip', previewIndex: 1, stickyCount: 1 });
		expect(readFileOverlayTabs(memoryStorage(record).storage, id, true)).toMatchObject({
			mode: { kind: 'pip', restoreTier: 'default', tier: 'full' },
			tabs: { activeId: 'file:/w/b.ts', previewId: 'file:/w/b.ts', stickyCount: 1 },
		});

		const failing = {
			getItem: (): string | null => {
				throw new Error('Storage is unavailable');
			},
			scopeOf: () => SCOPE,
			setItem: (): void => {
				throw new Error('Storage is full');
			},
		};
		expect(readFileOverlayTabs(failing, id, true)).toBeNull();
		const before = createFileOverlayState(true);
		const after = transitionFileOverlay(before, opened('/w/A.ts')).state;
		expect(() => writeFileOverlayTabs(failing, id, after, before)).not.toThrow();
		expect(() => forgetFileOverlayTabs(failing, [id])).not.toThrow();
	});
});
