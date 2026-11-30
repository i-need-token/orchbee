import { afterEach, describe, expect, it, vi } from 'vitest';

import { explorerDropReaction } from '../explorer-drop';
import { createExplorerFiles, explorerItem, RULES } from './explorer-file-harness';

afterEach(() => {
	vi.useRealTimers();
});

describe('drops in the Explorer', () => {
	it('take and refuse what VS Code’s Explorer does', () => {
		const place = { root: '/w', rules: RULES };
		const take = (
			dragged: readonly string[],
			target: string | null,
			copies: boolean,
		): string | null => {
			const reaction = explorerDropReaction(
				dragged.map(explorerItem),
				target === null ? null : explorerItem(target),
				{ ...place, copies },
			);
			if (reaction === null) return null;
			return reaction.bubble === 'up' ? 'its folder' : 'here';
		};
		// Into a folder, and into a file's folder.
		expect(take(['/w/a.txt'], '/w/docs/', false)).toBe('here');
		expect(take(['/w/a.txt'], '/w/docs/d.md', false)).toBe('its folder');
		// Onto itself, or onto something inside itself, whether it would move or copy.
		for (const copies of [false, true]) {
			expect(take(['/w/a.txt'], '/w/a.txt', copies)).toBeNull();
			expect(take(['/w/docs/'], '/w/docs/', copies)).toBeNull();
			expect(take(['/w/docs/'], '/w/docs/d.md', copies)).toBeNull();
			expect(take(['/w/docs/', '/w/a.txt'], '/w/docs/sub/', copies)).toBeNull();
		}
		// Into the folder it is in already, which a copy may take and a move may not.
		expect(take(['/w/docs/d.md'], '/w/docs/', false)).toBeNull();
		expect(take(['/w/docs/d.md', '/w/a.txt'], '/w/docs/', false)).toBeNull();
		expect(take(['/w/docs/d.md'], '/w/docs/', true)).toBe('here');
		// Below the rows, unless everything it moves is there already.
		expect(take(['/w/a.txt'], null, false)).toBeNull();
		expect(take(['/w/a.txt', '/w/docs/d.md'], null, false)).toBe('here');
		expect(take(['/w/a.txt'], null, true)).toBe('here');
	});

	it('move what has its place free, merge and replace the rest, and undo all but the merge', async () => {
		const harness = await createExplorerFiles([
			'/w/a.txt',
			'/w/b.txt',
			'/w/lib/x.ts',
			'/w/into/b.txt',
			'/w/into/lib/x.ts',
			'/w/into/lib/y.ts',
		]);
		const done = harness.transfers.drop(
			[explorerItem('/w/a.txt'), explorerItem('/w/b.txt'), explorerItem('/w/lib/')],
			explorerItem('/w/into/'),
			false,
		);
		expect(await harness.answer('primary')).toBe(
			'Are you sure you want to move the following 3 files into “into”?',
		);
		await harness.flush();
		expect(await harness.answer('primary')).toBe(
			'The following 2 files and/or folders already exist in the destination folder. Do you want to merge or replace them?',
		);
		await harness.answered(done);
		expect(
			await harness.read(
				'/w/into/a.txt',
				'/w/into/b.txt',
				'/w/into/lib/x.ts',
				'/w/into/lib/y.ts',
				'/w/a.txt',
				'/w/b.txt',
				'/w/lib/x.ts',
			),
		).toEqual([
			'text of /w/a.txt',
			'text of /w/b.txt',
			'text of /w/lib/x.ts',
			'text of /w/into/lib/y.ts',
			null,
			null,
			null,
		]);
		expect(harness.moved).toEqual([
			{ from: '/w/a.txt', to: '/w/into/a.txt' },
			{ from: '/w/b.txt', replaced: 'replace', to: '/w/into/b.txt' },
			{ from: '/w/lib', replaced: 'merge', to: '/w/into/lib' },
		]);
		const [element] = harness.elements;
		expect(harness.elements).toHaveLength(1);
		await harness.answered(element?.undo(new AbortController().signal) ?? Promise.resolve(null));
		expect(await harness.read('/w/a.txt', '/w/b.txt', '/w/into/b.txt', '/w/into/lib/x.ts')).toEqual(
			['text of /w/a.txt', 'text of /w/b.txt', null, 'text of /w/lib/x.ts'],
		);
		expect(harness.cards).toEqual([]);
	});

	it('change nothing once a question is declined', async () => {
		const harness = await createExplorerFiles(['/w/a.txt', '/w/into/a.txt']);
		const drop = (): Promise<void> =>
			harness.transfers.drop([explorerItem('/w/a.txt')], explorerItem('/w/into/'), false);
		const declined = drop();
		await harness.answer('cancel');
		await harness.answered(declined);
		const kept = drop();
		await harness.answer('primary');
		await harness.flush();
		expect(await harness.answer('cancel')).toBe(
			'A file or folder with the name “a.txt” already exists in the destination folder. Do you want to replace it?',
		);
		await harness.answered(kept);
		expect(await harness.read('/w/a.txt', '/w/into/a.txt')).toEqual([
			'text of /w/a.txt',
			'text of /w/into/a.txt',
		]);
		expect(harness.elements).toEqual([]);
	});

	it('stop where they are called off, with what they moved to undo', async () => {
		const harness = await createExplorerFiles(['/w/a.txt', '/w/b.txt', '/w/c.txt', '/w/into/']);
		vi.useFakeTimers();
		const done = harness.transfers.drop(
			[explorerItem('/w/a.txt'), explorerItem('/w/b.txt'), explorerItem('/w/c.txt')],
			explorerItem('/w/into/'),
			false,
		);
		await harness.answer('primary');
		// What stands where they go, and then the first move, which takes its time.
		harness.port.flush();
		await vi.advanceTimersByTimeAsync(900);
		const [card] = harness.cards;
		expect(card).toMatchObject({ buttons: ['Cancel'], message: 'Moving 3 files' });
		card?.settle({ index: 0, kind: 'chosen' });
		await harness.answered(done);
		expect(card?.signal?.aborted).toBe(true);
		expect(harness.cards).toHaveLength(1);
		expect(await harness.read('/w/into/a.txt', '/w/b.txt', '/w/c.txt', '/w/into/b.txt')).toEqual([
			'text of /w/a.txt',
			'text of /w/b.txt',
			'text of /w/c.txt',
			null,
		]);
		expect(harness.elements.map((element) => element.label)).toEqual(['Move a.txt']);
	});

	it('go on past an item that is gone, and say so once', async () => {
		const harness = await createExplorerFiles(['/w/a.txt', '/w/b.txt', '/w/c.txt', '/w/into/']);
		const done = harness.transfers.drop(
			[explorerItem('/w/a.txt'), explorerItem('/w/b.txt'), explorerItem('/w/c.txt')],
			explorerItem('/w/into/'),
			false,
		);
		await harness.answer('primary');
		harness.port.remove('/w/b.txt');
		await harness.answered(done);
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'Unable to move “b.txt” (it does not exist)',
		]);
		expect(harness.moved.map(({ to }) => to)).toEqual(['/w/into/a.txt', '/w/into/c.txt']);
	});

	it('leave an item where the first of two drops took it', async () => {
		const harness = await createExplorerFiles(['/w/a.txt', '/w/one/', '/w/two/']);
		const first = harness.transfers.drop(
			[explorerItem('/w/a.txt')],
			explorerItem('/w/one/'),
			false,
		);
		const second = harness.transfers.drop(
			[explorerItem('/w/a.txt')],
			explorerItem('/w/two/'),
			false,
		);
		expect(await harness.answer('primary')).toBe(
			'Are you sure you want to move “a.txt” into “one”?',
		);
		expect(await harness.answer('primary')).toBe(
			'Are you sure you want to move “a.txt” into “two”?',
		);
		await harness.answered(Promise.all([first, second]));
		expect(await harness.read('/w/one/a.txt', '/w/two/a.txt')).toEqual(['text of /w/a.txt', null]);
		expect(harness.elements).toHaveLength(1);
		expect(harness.cards).toHaveLength(1);
	});

	it('copy under the next free name, open the files, and undo and redo the copy', async () => {
		const harness = await createExplorerFiles(['/w/a.txt', '/w/lib/x.ts']);
		await harness.answered(
			harness.transfers.drop([explorerItem('/w/a.txt'), explorerItem('/w/lib/')], null, true),
		);
		const copies = ['/w/a copy.txt', '/w/lib copy/x.ts'];
		expect(await harness.read(...copies)).toEqual(['text of /w/a.txt', 'text of /w/lib/x.ts']);
		expect(harness.opened).toEqual(['/w/a copy.txt']);
		const [element] = harness.elements;
		expect(element).toMatchObject({
			confirmBeforeUndo: true,
			label: 'Copy 2 files and folders',
		});
		const { signal } = new AbortController();
		await harness.answered(element?.undo(signal) ?? Promise.resolve(null));
		expect(await harness.read(...copies)).toEqual([null, null]);
		await harness.answered(element?.redo(signal) ?? Promise.resolve(null));
		expect(await harness.read('/w/a copy.txt')).toEqual(['text of /w/a.txt']);
	});
});
