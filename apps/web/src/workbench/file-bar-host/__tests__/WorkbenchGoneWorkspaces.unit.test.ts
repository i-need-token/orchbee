import { describe, expect, it, vi } from 'vitest';

import type { WorkbenchNotificationQueue } from '../../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchFileSaveTarget } from '../file-save-targets';
import type { WorkbenchUnsavedFile } from '../listUnsavedFiles';
import { WorkbenchGoneWorkspaces } from '../WorkbenchGoneWorkspaces';

type Notification = Parameters<WorkbenchNotificationQueue['notify']>[0];
type Outcome = Awaited<ReturnType<WorkbenchNotificationQueue['notify']>>;

const A = { id: 'a', name: 'Alpha' };
const B = { id: 'b', name: 'Beta' };
const SAVE = { index: 0, kind: 'chosen' } as Outcome;
const DISCARD = { index: 1, kind: 'chosen' } as Outcome;
const CLOSE = { kind: 'dismissed' } as Outcome;

/** Gone Workspaces over files the test leaves unsaved, with the cards that show now. */
function harness() {
	const files = new Map<string, WorkbenchUnsavedFile>();
	const failing = new Set<string>();
	const shown: { readonly message: string; readonly settle: (outcome: Outcome) => void }[] = [];
	const drop = vi.fn<(workspaceId: string) => void>((workspaceId) => {
		for (const [id, { target }] of files) {
			if (target.workspaceId === workspaceId) files.delete(id);
		}
	});
	const gone = new WorkbenchGoneWorkspaces({
		describe: (name, unsaved) => ({
			buttons: ['Save', 'Discard'],
			message: `${name}: ${unsaved.map((file) => file.name).join(' ')}`,
		}),
		drop,
		notify: (({ message, signal }: Notification) =>
			new Promise<Outcome>((resolve) => {
				const card = {
					message,
					settle: (outcome: Outcome) => {
						shown.splice(shown.indexOf(card), 1);
						resolve(outcome);
					},
				};
				shown.push(card);
				signal?.addEventListener('abort', () => card.settle(CLOSE));
			})) as WorkbenchNotificationQueue['notify'],
		save: async ({ resource }) => {
			await Promise.resolve();
			if (failing.has(resource.key)) return false;
			files.delete(resource.key);
			gone.tabsChanged();
			return true;
		},
		unsavedFiles: () => [...files.values()],
		unsavedWorkspaces: () => [...files.values()].map(({ target }) => target.workspaceId),
		went: () => undefined,
	});
	return {
		cards: () => shown.map(({ message }) => message),
		drop,
		edit: (workspaceId: string, name: string, letGo = false) => {
			const document = { wasLetGo: letGo } as WorkbenchFileSaveTarget['document'];
			const target = { document, resource: { key: name, path: name }, workspaceId };
			files.set(name, { id: `${workspaceId}:${name}`, name, target });
			gone.tabsChanged();
		},
		failing,
		gone,
		press: async (outcome: Outcome) => {
			shown[0]?.settle(outcome);
			// The answer, the saves and the tabs that change each take a microtask or two.
			await new Promise((resolve) => {
				setTimeout(resolve, 0);
			});
		},
	};
}

describe('WorkbenchGoneWorkspaces', () => {
	it('asks about a Workspace that went with unsaved files, and lets it go once they are saved', async () => {
		const { cards, drop, edit, gone, press } = harness();
		gone.follow([A, B]);
		edit('a', 'one');
		edit('a', 'two');
		edit('b', 'three');
		await Promise.resolve();
		expect(cards()).toEqual([]);
		gone.follow([B]);
		expect(cards()).toEqual(['Alpha: one two']);
		expect(gone.isGone('a')).toBe(true);
		expect(drop).not.toHaveBeenCalled();

		await press(SAVE);
		expect(cards()).toEqual([]);
		expect(drop.mock.calls).toEqual([['a']]);
	});

	it('asks again about what failed to save, until the person discards it', async () => {
		const { cards, drop, edit, failing, gone, press } = harness();
		gone.follow([A]);
		edit('a', 'one');
		edit('a', 'two');
		failing.add('two');
		gone.follow([]);
		await press(SAVE);
		expect(cards()).toEqual(['Alpha: two']);
		expect(drop).not.toHaveBeenCalled();

		await press(DISCARD);
		expect(cards()).toEqual([]);
		expect(drop.mock.calls).toEqual([['a']]);
	});

	it('keeps the files of a card the person closes, and tells of them again once they change', async () => {
		const { cards, drop, edit, gone, press } = harness();
		gone.follow([A]);
		edit('a', 'one');
		gone.follow([]);
		await press(CLOSE);
		gone.follow([B]);
		expect(cards()).toEqual([]);
		expect(drop).not.toHaveBeenCalled();

		edit('a', 'two');
		await Promise.resolve();
		expect(cards()).toEqual(['Alpha: one two']);
	});

	it('drops a Workspace whose edits the person let go before it went', () => {
		const { cards, drop, edit, gone } = harness();
		gone.follow([A]);
		edit('a', 'one', true);
		gone.follow([]);
		expect(cards()).toEqual([]);
		expect(drop.mock.calls).toEqual([['a']]);
	});

	it('withdraws the card of a Workspace that is back, whose tabs show its files again', () => {
		const { cards, drop, edit, gone } = harness();
		gone.follow([A]);
		edit('a', 'one');
		gone.follow([]);
		gone.follow([A]);
		expect(cards()).toEqual([]);
		expect(gone.isGone('a')).toBe(false);
		expect(drop).not.toHaveBeenCalled();
	});

	it('names a Workspace that went before its edits came back', async () => {
		const { cards, edit, gone } = harness();
		gone.follow([B]);
		gone.noteName('a', 'Alpha');
		edit('a', 'one');
		await Promise.resolve();
		expect(cards()).toEqual(['Alpha: one']);
	});
});
