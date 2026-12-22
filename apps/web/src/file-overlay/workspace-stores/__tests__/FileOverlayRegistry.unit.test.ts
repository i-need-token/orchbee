import { describe, expect, it } from 'vitest';

import { FileOverlayRegistry } from '../FileOverlayRegistry';

function openFile(registry: FileOverlayRegistry, workspaceId: string, path: string): void {
	registry.store(workspaceId).dispatch({
		input: { kind: 'file', resource: { key: path, path } },
		preview: false,
		type: 'file-opened',
	});
}

describe('FileOverlayRegistry', () => {
	it('keeps one overlay per Workspace and creates none for an event alone', () => {
		const registry = new FileOverlayRegistry();
		expect(registry.notify('w1', { type: 'terminal-replaced' })).toEqual([]);
		openFile(registry, 'w1', '/a');

		expect(registry.store('w1')).toBe(registry.store('w1'));
		expect(registry.store('w1').state.getState().mode.kind).toBe('open');
		expect(registry.store('w2').state.getState().mode.kind).toBe('closed');

		registry.notify('w1', { type: 'terminal-replaced' });
		expect(registry.store('w1').state.getState().mode.kind).toBe('pip');
	});

	it('shrinks the overlay whose terminal another Tab or Workspace replaces', () => {
		const registry = new FileOverlayRegistry();
		openFile(registry, 'w1', '/a');
		openFile(registry, 'w2', '/b');
		const mode = (workspaceId: string): string =>
			registry.store(workspaceId).state.getState().mode.kind;

		registry.showTerminal({ tabId: null, terminalContextId: null, workspaceId: 'w1' });
		registry.showTerminal({ tabId: 't1', terminalContextId: 'c1', workspaceId: 'w1' });
		expect(mode('w1')).toBe('open');

		registry.showTerminal({ tabId: 't2', terminalContextId: 'c1', workspaceId: 'w1' });
		expect(mode('w1')).toBe('pip');

		registry.store('w1').dispatch({ type: 'pip-restored' });
		registry.showTerminal({ tabId: 't3', terminalContextId: 'c2', workspaceId: 'w2' });
		expect(mode('w1')).toBe('pip');
		expect(mode('w2')).toBe('open');
	});

	it('drops the overlays of vanished Workspaces but keeps one holding unsaved tabs', () => {
		const registry = new FileOverlayRegistry();
		openFile(registry, 'saved', '/a');
		openFile(registry, 'unsaved', '/b');
		registry.notify('unsaved', { id: 'file:/b', type: 'unsaved-changed', unsaved: true });
		const unsaved = registry.store('unsaved');

		registry.retain(new Set());
		expect(registry.store('saved').state.getState().mode.kind).toBe('closed');
		expect(registry.store('unsaved')).toBe(unsaved);
	});

	it('opens the next files of a kind in the view a person switched to, also after a restart', () => {
		const kept = new Map<string, string>();
		const storage = {
			getItem: (key: string) => kept.get(key) ?? null,
			scopeOf: () => ({ machine: 'local', session: 'default' }),
			setItem: (key: string, value: string) => void kept.set(key, value),
		};
		const editors = (registry: FileOverlayRegistry, workspaceId: string) =>
			registry
				.store(workspaceId)
				.state.getState()
				.tabs.tabs.map(({ editor }) => editor);
		const before = new FileOverlayRegistry(storage);
		openFile(before, 'w1', '/first.md');
		before.store('w1').views.switched('/first.md', 'code');
		openFile(before, 'w1', '/second.markdown');
		openFile(before, 'w1', '/page.html');
		expect(editors(before, 'w1')).toEqual([undefined, 'text-editor', undefined]);

		const after = new FileOverlayRegistry(storage);
		openFile(after, 'w2', '/third.md');
		after.store('w2').views.switched('/third.md', 'preview');
		openFile(after, 'w3', '/fourth.md');
		expect([editors(after, 'w2'), editors(after, 'w3')]).toEqual([['text-editor'], [undefined]]);
	});

	it("starts each Workspace's overlay as the device last kept it, until the Workspace vanishes", () => {
		let stored: string | null = null;
		const storage = {
			getItem: () => stored,
			scopeOf: () => ({ machine: 'local', session: 'default' }),
			setItem: (_key: string, value: string) => {
				stored = value;
			},
		};
		const kept = '0123456789abcdef0123456789abcdef';
		const gone = 'fedcba9876543210fedcba9876543210';
		const before = new FileOverlayRegistry(storage);
		before.retain(new Set([kept, gone]));
		openFile(before, kept, '/a');
		before.notify(kept, { type: 'terminal-replaced' });
		openFile(before, gone, '/b');

		const after = new FileOverlayRegistry(storage);
		expect(after.store(kept).state.getState()).toMatchObject({
			mode: { kind: 'pip' },
			tabs: { activeId: 'file:/a' },
		});

		before.retain(new Set([kept]));
		const later = new FileOverlayRegistry(storage);
		expect(later.store(gone).state.getState().mode.kind).toBe('closed');
		expect(later.store(kept).state.getState().mode.kind).toBe('pip');
	});

	it("reports a Panel's tab this window moved or closed, and nothing the contents changed", () => {
		const registry = new FileOverlayRegistry(undefined, true);
		const reports: unknown[] = [];
		registry.observePanelTabs((workspaceId, changes) => {
			reports.push(
				...changes.map((change) =>
					change.kind === 'closed'
						? [workspaceId, 'closed', change.tab.id]
						: [workspaceId, 'retargeted', change.from.id, change.to.id],
				),
			);
		});
		const file = (path: string) =>
			({
				input: { kind: 'file', resource: { key: path, path } },
				machine: undefined,
				terminal: undefined,
			}) as const;
		const store = registry.store('w1');
		store.dispatch({
			closed: [],
			contents: [file('/a'), file('/b'), file('/d')],
			type: 'tabs-synced',
		});
		openFile(registry, 'w1', '/c');

		store.dispatch({
			moves: [
				{ id: 'file:/a', input: { kind: 'file', resource: { key: '/z', path: '/z' } } },
				{ id: 'file:/c', input: { kind: 'file', resource: { key: '/y', path: '/y' } } },
			],
			type: 'tabs-retargeted',
		});
		store.dispatch({ ids: ['file:/b', 'file:/y'], type: 'tabs-discarded' });
		store.dispatch({ target: { ids: ['file:/d'], kind: 'tabs' }, type: 'close-requested' });
		store.dispatch({ closed: ['file:/z'], contents: [], type: 'tabs-synced' });

		expect(reports).toEqual([
			['w1', 'retargeted', 'file:/a', 'file:/z'],
			['w1', 'closed', 'file:/b'],
			['w1', 'closed', 'file:/d'],
		]);
	});

	it('reopens the files that closed in Panels as contents, and not one another file replaced', () => {
		const registry = new FileOverlayRegistry(undefined, true);
		const store = registry.store('w1');
		const file = (path: string) =>
			({
				input: { kind: 'file', resource: { key: path, path } },
				machine: undefined,
				terminal: undefined,
			}) as const;
		const sync = (paths: readonly string[], closed: readonly string[] = []): void => {
			store.dispatch({ closed, contents: paths.map(file), type: 'tabs-synced' });
		};
		const reopened = (): readonly string[] =>
			store
				.dispatch({ type: 'reopen-requested' })
				.flatMap((effect) => (effect.kind === 'open' ? effect.tabs.map((tab) => tab.id) : []));

		// The preview `/look` makes way for `/b`; `/a` and `/b` close together, as with their Tab.
		sync(['/a', '/look']);
		sync(['/a', '/b']);
		sync(['/c'], ['file:/a', 'file:/b']);
		sync([], ['file:/c']);
		openFile(registry, 'w1', '/own');

		expect(reopened()).toEqual(['file:/c']);
		expect(reopened()).toEqual(['file:/a', 'file:/b']);
		expect(reopened()).toEqual([]);
		expect(store.state.getState().tabs.tabs.map(({ id }) => id)).toEqual(['file:/own']);
	});
});
