import { describe, expect, it } from 'vitest';

import type { FileError, FileUndoElement } from '../../../file-session';
import { WorkbenchFileUndo } from '../WorkbenchFileUndo';

const SOURCE = 'explorer';
const FAILED: FileError = { code: 'failed' };

interface ChangeOptions {
	readonly confirmBeforeUndo?: boolean;
	/** What each undo comes to; done by default. */
	readonly undo?: () => Promise<FileError | null>;
	readonly source?: string;
}

/** A change over the files it names, which records each undo and redo it runs in `runs`. */
function change(
	runs: string[],
	label: string,
	resources: readonly string[],
	options: ChangeOptions = {},
): FileUndoElement {
	return {
		confirmBeforeUndo: options.confirmBeforeUndo ?? false,
		label,
		redo: () => {
			runs.push(`redo ${label}`);
			return Promise.resolve(null);
		},
		resources,
		source: options.source ?? SOURCE,
		undo: () => {
			runs.push(`undo ${label}`);
			return options.undo?.() ?? Promise.resolve(null);
		},
	};
}

const yes = (): Promise<boolean> => Promise.resolve(true);

describe('WorkbenchFileUndo', () => {
	it('undoes the source’s newest change first and redoes the latest one undone first', async () => {
		const stack = new WorkbenchFileUndo();
		const runs: string[] = [];
		stack.push(change(runs, 'a', ['/a']));
		stack.push(change(runs, 'b', ['/b']));
		stack.push(change(runs, 'other', ['/c'], { source: 'search' }));
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'done', label: 'b' });
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'done', label: 'a' });
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'none' });
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'done', label: 'a' });
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'done', label: 'b' });
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'none' });
		expect(runs).toEqual(['undo b', 'undo a', 'redo a', 'redo b']);
		expect(stack.canUndo('search')).toBe(true);
	});

	it('asks before an undo only for a change that asks for it, and keeps a declined one', async () => {
		const stack = new WorkbenchFileUndo();
		const runs: string[] = [];
		const asked: string[] = [];
		stack.push(change(runs, 'quiet', ['/q']));
		stack.push(change(runs, 'asks', ['/a'], { confirmBeforeUndo: true }));
		const no = (label: string): Promise<boolean> => {
			asked.push(label);
			return Promise.resolve(false);
		};
		expect(await stack.undo(SOURCE, no)).toEqual({ kind: 'declined' });
		expect(runs).toEqual([]);
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'done', label: 'asks' });
		expect(await stack.undo(SOURCE, no)).toEqual({ kind: 'done', label: 'quiet' });
		expect(asked).toEqual(['asks']);
	});

	it('drops the undone changes a new change shares a file with, and keeps the others', async () => {
		const stack = new WorkbenchFileUndo();
		const runs: string[] = [];
		stack.push(change(runs, 'a', ['/a']));
		stack.push(change(runs, 'b', ['/b']));
		await stack.undo(SOURCE, yes);
		await stack.undo(SOURCE, yes);
		stack.push(change(runs, 'a again', ['/a', '/x']));
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'done', label: 'b' });
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'none' });
	});

	it('drops every change a failed undo shares a file with, done or undone', async () => {
		const stack = new WorkbenchFileUndo();
		const runs: string[] = [];
		stack.push(change(runs, 'older on a', ['/a']));
		stack.push(change(runs, 'b', ['/b']));
		stack.push(change(runs, 'fails', ['/a', '/b', '/c'], { undo: () => Promise.resolve(FAILED) }));
		stack.push(change(runs, 'd', ['/d']));
		stack.push(change(runs, 'undone on c', ['/c']));
		await stack.undo(SOURCE, yes);
		await stack.undo(SOURCE, yes);
		expect(await stack.undo(SOURCE, yes)).toEqual({
			error: FAILED,
			kind: 'failed',
			label: 'fails',
		});
		expect(stack.canRedo(SOURCE)).toBe(true);
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'done', label: 'd' });
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'done', label: 'd' });
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'none' });
	});

	it('runs one undo or redo at a time and turns away another meanwhile', async () => {
		const stack = new WorkbenchFileUndo();
		const runs: string[] = [];
		let finish: (error: FileError | null) => void = () => undefined;
		stack.push(change(runs, 'a', ['/a']));
		stack.push(
			change(runs, 'slow', ['/s'], {
				undo: () =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			}),
		);
		const first = stack.undo(SOURCE, yes);
		expect(stack.canUndo(SOURCE)).toBe(false);
		expect(await stack.undo(SOURCE, yes)).toEqual({ kind: 'none' });
		expect(await stack.redo(SOURCE)).toEqual({ kind: 'none' });
		finish(null);
		expect(await first).toEqual({ kind: 'done', label: 'slow' });
		expect(runs).toEqual(['undo slow']);
		expect(stack.canUndo(SOURCE)).toBe(true);
	});

	it('forgets its changes and calls off a running one once its Workspace goes', async () => {
		const stack = new WorkbenchFileUndo();
		const runs: string[] = [];
		let finish: (error: FileError | null) => void = () => undefined;
		stack.push(
			change(runs, 'slow', ['/s'], {
				undo: () =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			}),
		);
		const running = stack.undo(SOURCE, yes);
		stack.dispose();
		finish(null);
		expect(await running).toEqual({ kind: 'none' });
		stack.push(change(runs, 'late', ['/l']));
		expect(stack.canUndo(SOURCE)).toBe(false);
		expect(stack.canRedo(SOURCE)).toBe(false);
	});
});
