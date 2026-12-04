import { describe, expect, it } from 'vitest';

import { MemoryFileSessionPort, type FileRecordStorage } from '../../../file-session';
import { WorkbenchQuickInputSessions } from '../../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { pickSaveAsPath } from '../pickSaveAsPath';
import { readDotFilesHidden, writeDotFilesHidden } from '../save-as-dot-files-storage';

const WORKSPACE = 'a'.repeat(32);
const OTHER_WORKSPACE = 'b'.repeat(32);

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

function memoryStorage(values = new Map<string, string>()): FileRecordStorage {
	return {
		getItem: (key) => values.get(key) ?? null,
		scopeOf: () => ({ machine: 'local', session: 'default' }),
		setItem: (key, value) => {
			values.set(key, value);
		},
	};
}

function current(quickInput: WorkbenchQuickInputSessions) {
	const session = quickInput.getSnapshot();
	if (session?.kind !== 'pick') throw new Error('No pick is current.');
	return session;
}

function labels(quickInput: WorkbenchQuickInputSessions): readonly string[] {
	return current(quickInput).rows.flatMap((row) => (row.kind === 'item' ? [row.label] : []));
}

/**
 * Save As of `/repo/notes.txt`, beside `.env`, `a.txt`, the folder `docs`, which holds `guide.md`, and
 * what else a test adds, on a machine whose answers wait for `flush` where they are held.
 */
async function saveAs({
	files = [],
	held = false,
	storage = memoryStorage(),
	workspaceId = WORKSPACE,
}: {
	readonly files?: readonly string[];
	readonly held?: boolean;
	readonly storage?: FileRecordStorage;
	readonly workspaceId?: string;
} = {}) {
	const port = new MemoryFileSessionPort({
		answering: held ? 'manual' : 'immediate',
		capabilities: ['files', 'files-edit'],
	});
	port.setRoot(workspaceId, '/repo');
	port.writeFile('/repo/notes.txt', 'notes');
	port.writeFile('/repo/.env', 'env');
	port.writeFile('/repo/a.txt', 'a');
	port.writeFile('/repo/docs/guide.md', 'guide');
	for (const path of files) port.writeFile(path, '');
	const quickInput = new WorkbenchQuickInputSessions();
	const picked = pickSaveAsPath(
		{
			dotFilesHidden: readDotFilesHidden(storage, workspaceId),
			onDotFilesHidden: (hidden) => writeDotFilesHidden(storage, workspaceId, hidden),
			path: '/repo/notes.txt',
			quickInput,
			session: port.open(workspaceId),
			text: TEXT,
		},
		new AbortController().signal,
	);
	const flush = async (): Promise<void> => {
		port.flush();
		await settled();
	};
	await settled();
	return { flush, picked, quickInput };
}

/** Gives the field new text, as typing does. */
async function type(quickInput: WorkbenchQuickInputSessions, text: string): Promise<void> {
	quickInput.changeFilter(current(quickInput).id, text);
	await settled();
}

async function enter(quickInput: WorkbenchQuickInputSessions): Promise<void> {
	quickInput.accept(current(quickInput).id);
	await settled();
}

/** The label of the field's button, pressed once it is read. */
function pressFieldButton(quickInput: WorkbenchQuickInputSessions): string {
	const session = current(quickInput);
	const [button] = session.fieldButtons;
	if (button === undefined) throw new Error('The field has no button.');
	quickInput.pressFieldButton(session.id, button.id);
	return button.label;
}

describe('pickSaveAsPath', () => {
	it('opens at the file with its name selected and saves the name typed there', async () => {
		const { picked, quickInput } = await saveAs();
		expect(current(quickInput)).toMatchObject({
			activeId: null,
			filter: '/repo/notes.txt',
			selection: [6, 11],
		});
		expect(labels(quickInput)).toEqual(['..', 'docs', '.env', 'a.txt', 'notes.txt']);
		await type(quickInput, '/repo/plan.md');
		await enter(quickInput);
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/plan.md' });
	});

	it('goes into the folder a typed name starts with the name kept, and asks before replacing', async () => {
		const { picked, quickInput } = await saveAs();
		await type(quickInput, '/repo/d');
		expect(current(quickInput)).toMatchObject({ activeId: 'docs', filter: '/repo/d' });
		await enter(quickInput);
		expect(current(quickInput)).toMatchObject({
			activeId: null,
			filter: '/repo/docs/notes.txt',
			selection: [11, 11],
		});
		expect(labels(quickInput)).toEqual(['..', 'guide.md']);
		// A name that starts a file's makes no row active: Enter saves what the field says.
		await type(quickInput, '/repo/docs/guide');
		expect(current(quickInput)).toMatchObject({ activeId: null, filter: '/repo/docs/guide' });
		await type(quickInput, '/repo/docs/guide.md');
		await enter(quickInput);
		const question = current(quickInput);
		expect(question).toMatchObject({
			cancelButton: true,
			empty: 'fileOverlay.saveAs.overwrite:guide.md',
			filter: '/repo/docs/guide.md',
			okButton: true,
		});
		// Escape on the question goes back to the picker, and so does typing.
		quickInput.cancel(question.id);
		await settled();
		expect(current(quickInput)).toMatchObject({ activeId: null, filter: '/repo/docs/guide.md' });
		await enter(quickInput);
		await type(quickInput, '/repo/docs/guide.mdx');
		expect(current(quickInput).filter).toBe('/repo/docs/guide.md');
		await enter(quickInput);
		await enter(quickInput);
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/docs/guide.md' });
	});

	it('asks before a missing folder is created for the file', async () => {
		const { picked, quickInput } = await saveAs();
		await type(quickInput, '/repo/new/deep/x.txt');
		await enter(quickInput);
		const question = current(quickInput);
		expect(question.empty).toBe('fileOverlay.saveAs.createFolder:deep');
		quickInput.cancel(question.id);
		await settled();
		expect(current(quickInput)).toMatchObject({ empty: undefined, filter: '/repo/new/deep/x.txt' });
		// The rows that show are still of the folder listed last, whose names the keys put in the field.
		quickInput.moveActive(current(quickInput).id, 'last');
		expect(current(quickInput).filter).toBe('/repo/notes.txt');
		await type(quickInput, '/repo/new/deep/x.txt');
		await enter(quickInput);
		await enter(quickInput);
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/new/deep/x.txt' });
	});

	it('comes back from a question without the row its text starts active', async () => {
		const { quickInput } = await saveAs({ files: ['/repo/LICENSE', '/repo/LICENSES/MIT.txt'] });
		await type(quickInput, '/repo/LICENSE');
		expect(current(quickInput).activeId).toBe('LICENSES');
		quickInput.accept(current(quickInput).id, 'LICENSE');
		await settled();
		quickInput.cancel(current(quickInput).id);
		await settled();
		expect(current(quickInput)).toMatchObject({ activeId: null, filter: '/repo/LICENSE' });
		await enter(quickInput);
		expect(current(quickInput).empty).toBe('fileOverlay.saveAs.overwrite:LICENSE');
	});

	it('puts the names of the rows the keys go to in the field', async () => {
		const { picked, quickInput } = await saveAs();
		const { id } = current(quickInput);
		await type(quickInput, 'nowhere');
		await enter(quickInput);
		expect(current(quickInput).validation).not.toBeNull();
		quickInput.moveActive(id, 'next');
		expect(current(quickInput)).toMatchObject({
			activeId: '..',
			filter: '/repo/',
			selection: [6, 6],
			validation: null,
		});
		quickInput.moveActive(id, 'next');
		expect(current(quickInput)).toMatchObject({
			activeId: 'docs',
			filter: '/repo/docs',
			selection: [6, 10],
		});
		// Typing takes the name's place, and goes on from the folder whose rows show.
		await type(quickInput, '/repo/plan.md');
		expect(current(quickInput).activeId).toBeNull();
		quickInput.moveActive(id, 'next');
		quickInput.moveActive(id, 'next');
		await enter(quickInput);
		expect(current(quickInput)).toMatchObject({
			activeId: null,
			filter: '/repo/docs/plan.md',
			selection: [11, 11],
		});
		quickInput.moveActive(id, 'last');
		expect(current(quickInput)).toMatchObject({
			activeId: 'guide.md',
			filter: '/repo/docs/guide.md',
			selection: [11, 19],
		});
		await enter(quickInput);
		expect(current(quickInput).empty).toBe('fileOverlay.saveAs.overwrite:guide.md');
		await enter(quickInput);
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/docs/guide.md' });
	});

	it("leaves out names that start with a dot in the Workspace's pickers until it lists them again", async () => {
		const values = new Map<string, string>();
		const storage = memoryStorage(values);
		const { quickInput } = await saveAs({ storage });
		await type(quickInput, '/repo/d');
		expect(pressFieldButton(quickInput)).toBe('fileOverlay.saveAs.hideDotFiles');
		expect(labels(quickInput)).toEqual(['..', 'docs', 'a.txt', 'notes.txt']);
		expect(current(quickInput)).toMatchObject({ activeId: 'docs', filter: '/repo/d' });
		// What a typed path names is found all the same.
		await type(quickInput, '/repo/.env');
		await enter(quickInput);
		expect(current(quickInput).empty).toBe('fileOverlay.saveAs.overwrite:.env');

		const other = await saveAs({ storage, workspaceId: OTHER_WORKSPACE });
		expect(labels(other.quickInput)).toContain('.env');
		const again = await saveAs({ storage });
		expect(labels(again.quickInput)).not.toContain('.env');
		expect(pressFieldButton(again.quickInput)).toBe('fileOverlay.saveAs.showDotFiles');
		expect(labels(again.quickInput)).toContain('.env');
		expect(readDotFilesHidden(storage, WORKSPACE)).toBe(false);

		writeDotFilesHidden(storage, WORKSPACE, true);
		for (const [key, value] of values) values.set(key, `${value}}`);
		expect(readDotFilesHidden(storage, WORKSPACE)).toBe(false);
	});

	it('takes Enter once the rows of its text came', async () => {
		const { flush, picked, quickInput } = await saveAs({ held: true });
		await flush();
		await flush();
		await flush();
		expect(labels(quickInput)).toContain('docs');
		await type(quickInput, '/repo/d');
		expect(current(quickInput).activeId).toBe('docs');
		await type(quickInput, '/repo/docs/x.txt');
		await enter(quickInput);
		expect(current(quickInput).frame.busy).toBe(true);
		await flush();
		await expect(picked).resolves.toEqual({ kind: 'ok', value: '/repo/docs/x.txt' });
	});

	it('says why a path cannot be saved as, and stays open', async () => {
		const { quickInput } = await saveAs();
		await type(quickInput, '/repo/missing/');
		expect(current(quickInput).validation).toEqual({
			message: 'fileOverlay.saveAs.pathNotFound',
			severity: 'error',
		});
		for (const [text, message] of [
			['/repo/docs/', 'fileOverlay.saveAs.folderExists'],
			// Text that goes to another folder at once makes no row active, as VS Code's does.
			['/repo/docs', 'fileOverlay.saveAs.folderExists'],
			['/repo/a.txt/x.txt', 'fileOverlay.saveAs.pathMissing'],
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
