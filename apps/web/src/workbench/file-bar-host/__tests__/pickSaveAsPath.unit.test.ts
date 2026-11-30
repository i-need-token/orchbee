import { describe, expect, it } from 'vitest';

import { MemoryFileSessionPort } from '../../../file-session';
import { WorkbenchQuickInputSessions } from '../../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { pickSaveAsPath } from '../pickSaveAsPath';

const WORKSPACE = 'workspace';

/** Messages by their IDs, so the rules read without a locale. */
const TEXT = {
	format: (descriptor: { readonly id?: string }, values: { readonly name: string }) =>
		`${descriptor.id ?? ''}:${values.name}`,
	formatLabel: (descriptor: { readonly id?: string }) => descriptor.id ?? '',
};

async function settled(): Promise<void> {
	for (let turn = 0; turn < 5; turn += 1) {
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
}

function current(quickInput: WorkbenchQuickInputSessions) {
	const session = quickInput.getSnapshot();
	if (session?.kind !== 'pick') throw new Error('No pick is current.');
	return session;
}

function labels(quickInput: WorkbenchQuickInputSessions): readonly string[] {
	return current(quickInput).rows.flatMap((row) => (row.kind === 'item' ? [row.label] : []));
}

/** Save As of `/repo/notes.txt`, beside `a.txt` and the folder `docs`, which holds `guide.md`. */
async function saveAs() {
	const port = new MemoryFileSessionPort({ capabilities: ['files', 'files-edit'] });
	port.setRoot(WORKSPACE, '/repo');
	port.writeFile('/repo/notes.txt', 'notes');
	port.writeFile('/repo/a.txt', 'a');
	port.writeFile('/repo/docs/guide.md', 'guide');
	const quickInput = new WorkbenchQuickInputSessions();
	const picked = pickSaveAsPath(
		quickInput,
		port.open(WORKSPACE),
		'/repo/notes.txt',
		TEXT,
		new AbortController().signal,
	);
	await settled();
	return { picked, quickInput };
}

/** Gives the field new text, as typing does, and presses Enter once its rows show. */
async function type(quickInput: WorkbenchQuickInputSessions, text: string): Promise<void> {
	quickInput.changeFilter(current(quickInput).id, text);
	await settled();
}

async function enter(quickInput: WorkbenchQuickInputSessions): Promise<void> {
	quickInput.accept(current(quickInput).id);
	await settled();
}

describe('pickSaveAsPath', () => {
	it('opens at the file with its name selected and saves the name typed there', async () => {
		const { picked, quickInput } = await saveAs();
		expect(current(quickInput)).toMatchObject({
			activeId: null,
			filter: '/repo/notes.txt',
			selection: [6, 11],
		});
		expect(labels(quickInput)).toEqual(['..', 'docs', 'a.txt', 'notes.txt']);
		await type(quickInput, '/repo/plan.md');
		await enter(quickInput);
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/plan.md' });
	});

	it('completes typed names, goes into a folder with the name kept, and asks before replacing', async () => {
		const { picked, quickInput } = await saveAs();
		await type(quickInput, '/repo/');
		await type(quickInput, '/repo/d');
		expect(current(quickInput)).toMatchObject({
			activeId: 'docs',
			filter: '/repo/docs',
			selection: [7, 10],
		});
		await enter(quickInput);
		expect(current(quickInput)).toMatchObject({
			activeId: null,
			filter: '/repo/docs/notes.txt',
			selection: [11, 11],
		});
		expect(labels(quickInput)).toEqual(['..', 'guide.md']);
		await type(quickInput, '/repo/docs/');
		await type(quickInput, '/repo/docs/g');
		// A file's name completes without the file going active: Enter saves what the field says.
		expect(current(quickInput)).toMatchObject({ activeId: null, filter: '/repo/docs/guide.md' });
		await enter(quickInput);
		const question = current(quickInput);
		expect(question).toMatchObject({
			empty: 'fileOverlay.saveAs.overwrite:guide.md',
			filter: '/repo/docs/guide.md',
		});
		// Escape on the question goes back to the picker, and so does typing.
		quickInput.cancel(question.id);
		await settled();
		expect(current(quickInput).filter).toBe('/repo/docs/guide.md');
		await enter(quickInput);
		await type(quickInput, '/repo/docs/guide.mdx');
		expect(current(quickInput).filter).toBe('/repo/docs/guide.md');
		await enter(quickInput);
		await enter(quickInput);
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/docs/guide.md' });
	});

	it('says why a path cannot be saved as, and stays open', async () => {
		const { quickInput } = await saveAs();
		await type(quickInput, '/repo/missing/');
		expect(current(quickInput).validation).toEqual({
			message: 'fileOverlay.saveAs.pathNotFound',
			severity: 'error',
		});
		for (const [text, message] of [
			['/repo/docs', 'fileOverlay.saveAs.folderExists'],
			['/repo/missing/x.txt', 'fileOverlay.saveAs.pathMissing'],
			['/repo/ ', 'fileOverlay.saveAs.invalidName'],
			['repo/x.txt', 'fileOverlay.saveAs.invalidPath'],
		] as const) {
			await type(quickInput, text);
			await enter(quickInput);
			expect(current(quickInput)).toMatchObject({
				filter: text,
				validation: { message, severity: 'error' },
			});
		}
	});
});
