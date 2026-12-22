import { describe, expect, it, vi } from 'vitest';

import type { FileContent, FileResult, FileWriteRequest, FileWritten } from '../../file-session';
import {
	CodeEditorTextDocument,
	type CodeEditorSaveOptions,
	type CodeEditorTextDocumentOptions,
} from '../CodeEditorTextDocument';

class FakeModel {
	public disposals = 0;
	public text: string;
	/** As Monaco's: the version an undo returns to is the one the edit left. */
	private alternative = 1;
	private readonly listeners = new Set<() => void>();
	private version = 1;

	public constructor(content: { readonly text: string }) {
		this.text = content.text;
	}

	public dispose(): void {
		this.disposals += 1;
	}

	public getAlternativeVersionId(): number {
		return this.alternative;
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

	/** Changes the text, as typing, a disk update or an undo to `alternative` does. */
	public edit(text: string, alternative?: number): void {
		this.text = text;
		this.version += 1;
		this.alternative = alternative ?? this.version;
		for (const listener of this.listeners) listener();
	}
}

const VERSION = { mtimeMs: 1, size: 5 };
const TEXT_VERSION = { ...VERSION, sha256: null };
function textResult(text: string): FileResult<FileContent> {
	return {
		kind: 'ok',
		value: {
			bom: false,
			changed: false,
			encoding: 'utf8',
			kind: 'text',
			lineEnding: 'lf',
			text,
			version: TEXT_VERSION,
		},
	};
}

const TEXT = textResult('hello');
const BINARY: FileResult<FileContent> = { kind: 'ok', value: { kind: 'binary', version: VERSION } };
const MISSING: FileResult<FileContent> = { error: { code: 'not-found' }, kind: 'error' };
const TOO_LARGE: FileResult<FileContent> = { error: { code: 'too-large' }, kind: 'error' };

interface PendingRead {
	readonly options: { readonly forceText: boolean; readonly limit: number };
	readonly resolve: (result: FileResult<FileContent>) => void;
	readonly signal: AbortSignal;
}

/** A document over a read whose answers the test gives, one pending read at a time. */
function harness(own?: Pick<CodeEditorTextDocumentOptions<FakeModel>, 'createFile'>) {
	const reads: PendingRead[] = [];
	const createModel = vi.fn<(content: { readonly text: string }) => FakeModel>(
		(content) => new FakeModel(content),
	);
	const updateModel = vi.fn<(model: FakeModel, content: { readonly text: string }) => void>(
		(model, content) => model.edit(content.text),
	);
	const document = new CodeEditorTextDocument<FakeModel>({
		createModel,
		limit: 10,
		read: (options, signal) =>
			new Promise((resolve) => {
				reads.push({ options, resolve, signal });
			}),
		updateModel,
		...own,
	});
	return {
		async answer(result: FileResult<FileContent>): Promise<PendingRead> {
			const read = reads.at(-1);
			if (read === undefined) throw new Error('No read is pending.');
			read.resolve(result);
			// The document settles in the microtask after the answer.
			await Promise.resolve();
			return read;
		},
		createModel,
		document,
		reads,
		updateModel,
	};
}

describe('CodeEditorTextDocument', () => {
	it('abandons a read on disposal and creates no model from its late answer', async () => {
		const { answer, createModel, document, reads } = harness();
		document.dispose();
		expect(reads[0]?.signal.aborted).toBe(true);

		await answer(TEXT);
		expect(createModel).not.toHaveBeenCalled();
	});

	it('disposes of the model it created when it is disposed', async () => {
		const { answer, document } = harness();
		await answer(TEXT);
		const state = document.getState();
		if (state.kind !== 'text') throw new Error(`Expected text, got ${state.kind}.`);

		document.dispose();
		document.dispose();
		expect(state.model.disposals).toBe(1);
	});

	it('lifts a refusal only through Open Anyway, and the ceiling only once', async () => {
		const { answer, document, reads } = harness();
		await answer(BINARY);
		expect(document.getState()).toEqual({ kind: 'binary' });

		document.openAnyway();
		expect(reads.at(-1)?.options).toEqual({ forceText: true, limit: 10 });
		await answer(TOO_LARGE);
		expect(document.getState()).toMatchObject({ kind: 'too-large', lifted: false });

		document.openAnyway();
		expect(reads.at(-1)?.options.limit).toBeGreaterThan(10);
		await answer(TOO_LARGE);
		expect(document.getState()).toMatchObject({ kind: 'too-large', lifted: true });

		document.openAnyway();
		expect(reads).toHaveLength(3);
	});

	it('creates a missing file once, and reads it unless a change on disk already did', async () => {
		const created: ((result: FileResult<unknown>) => void)[] = [];
		const { answer, document, reads } = harness({
			createFile: () => new Promise((resolve) => created.push(resolve)),
		});
		await answer(MISSING);
		expect(document.creatable).toBe(true);

		const there = document.createFile();
		expect(await document.createFile()).toBe(false);
		expect(created).toHaveLength(1);
		document.reload();
		await answer(textResult(''));
		created[0]?.({ kind: 'ok', value: null });
		expect(await there).toBe(true);
		expect(reads).toHaveLength(2);
		expect(document.getState().kind).toBe('text');
	});

	it('takes a reload into the shown model past every refusal, and keeps the text when it fails', async () => {
		const { answer, createModel, document, reads, updateModel } = harness();
		await answer(TEXT);
		const shown = document.getState();
		if (shown.kind !== 'text') throw new Error(`Expected text, got ${shown.kind}.`);

		document.reload();
		expect(document.getState()).toBe(shown);
		expect(reads.at(-1)?.options.forceText).toBe(true);
		expect(reads.at(-1)?.options.limit).toBeGreaterThan(10);
		await answer(textResult('world'));
		const reloaded = document.getState();
		expect(reloaded.kind === 'text' ? reloaded.model : null).toBe(shown.model);
		expect(updateModel).toHaveBeenCalledOnce();
		expect(shown.model.text).toBe('world');
		expect(createModel).toHaveBeenCalledOnce();

		document.reload();
		await answer({ error: { code: 'not-found' }, kind: 'error' });
		const kept = document.getState();
		expect(kept.kind === 'text' ? kept.model : null).toBe(shown.model);
		expect(shown.model.text).toBe('world');
	});
});

const DIGEST = 'a'.repeat(64);
const READ_VERSION = { mtimeMs: 1, sha256: DIGEST, size: 5 };
const WRITTEN = {
	kind: 'ok',
	value: { replaced: 0, version: { mtimeMs: 2, sha256: 'b'.repeat(64), size: 6 } },
} as const;

function diskText(text: string): FileResult<FileContent> {
	const result = textResult(text);
	return result.kind === 'ok' && result.value.kind === 'text'
		? { kind: 'ok', value: { ...result.value, version: READ_VERSION } }
		: result;
}

/** A document that saves, over a read and a write whose answers the test gives. */
async function writable(exists?: (signal: AbortSignal) => Promise<boolean | null>) {
	const readEncodings: (string | undefined)[] = [];
	const reads: ((result: FileResult<FileContent>) => void)[] = [];
	const writes: {
		readonly request: Omit<FileWriteRequest, 'path'>;
		readonly resolve: (result: FileResult<FileWritten>) => void;
	}[] = [];
	let model: FakeModel | null = null;
	const document = new CodeEditorTextDocument<FakeModel>({
		createModel: (content) => {
			model = new FakeModel(content);
			return model;
		},
		exists,
		limit: 10,
		read: ({ encoding }) => {
			readEncodings.push(encoding);
			return new Promise((resolve) => reads.push(resolve));
		},
		updateModel: (shown, content) => shown.edit(content.text),
		write: (request) => new Promise((resolve) => writes.push({ request, resolve })),
	});
	reads.shift()?.(diskText('hello'));
	await Promise.resolve();
	if (model === null) throw new Error('The document created no model.');
	const unsaved = (): boolean => {
		const state = document.getState();
		return state.kind === 'text' && state.unsaved;
	};
	return { document, model: model as FakeModel, readEncodings, reads, unsaved, writes };
}

describe('CodeEditorTextDocument saves', () => {
	it('keeps unsaved edits over a change on disk, and an undo to the saved text leaves none', async () => {
		const { document, model, reads, unsaved } = await writable();
		model.edit('edited');
		expect(unsaved()).toBe(true);

		document.reload();
		reads.shift()?.(diskText('agent'));
		await Promise.resolve();
		expect(model.text).toBe('edited');
		expect(unsaved()).toBe(true);

		model.edit('hello', 1);
		expect(unsaved()).toBe(false);
	});

	it('names the version it read, and keeps the edits unsaved when the file is newer', async () => {
		const { document, model, unsaved, writes } = await writable();
		model.edit('edited');
		const refused = document.save();
		expect(writes[0]?.request).toMatchObject({ precondition: READ_VERSION, text: 'edited' });
		writes[0]?.resolve({ error: { code: 'content-newer' }, kind: 'error' });
		expect(await refused).toEqual({ error: { code: 'content-newer' }, kind: 'failed' });
		expect(model.text).toBe('edited');
		expect(unsaved()).toBe(true);

		const overwritten = document.save({ overwrite: true });
		expect(writes[1]?.request.precondition).toBe('none');
		writes[1]?.resolve(WRITTEN);
		expect(await overwritten).toEqual({ kind: 'saved', version: WRITTEN.value.version });
		expect(unsaved()).toBe(false);
	});

	it('writes another way once its own write is refused, and stays unsaved where there is none', async () => {
		const { document, model, unsaved, writes } = await writable();
		const denied = { error: { code: 'denied' }, kind: 'error' } as const;
		const rewrite = vi.fn<NonNullable<CodeEditorSaveOptions['rewrite']>>();
		model.edit('edited');
		rewrite.mockResolvedValueOnce(null);
		const refused = document.save({ rewrite });
		writes[0]?.resolve(denied);
		expect(await refused).toEqual({ error: denied.error, kind: 'failed' });
		expect(unsaved()).toBe(true);

		rewrite.mockResolvedValueOnce(WRITTEN);
		const saved = document.save({ rewrite });
		writes[1]?.resolve(denied);
		expect(await saved).toEqual({ kind: 'saved', version: WRITTEN.value.version });
		// The other way refuses a file changed since as its own write would have.
		expect(rewrite).toHaveBeenLastCalledWith(
			expect.objectContaining({ precondition: READ_VERSION, text: 'edited' }),
			denied.error,
			expect.anything(),
		);
		expect(unsaved()).toBe(false);
	});

	it('reads a change that arrives during a save once the save ends', async () => {
		const { document, model, reads, unsaved, writes } = await writable();
		model.edit('edited');
		const saved = document.save();
		document.reload();
		writes[0]?.resolve(WRITTEN);
		await saved;
		reads.shift()?.(diskText('agent'));
		await Promise.resolve();
		expect(model.text).toBe('agent');
		expect(unsaved()).toBe(false);
	});

	it('marks the text deleted while its file is gone, unsaved or not, until a save writes it', async () => {
		const found: ((exists: boolean) => void)[] = [];
		const { document, model, reads, writes } = await writable(
			() => new Promise((resolve) => found.push(resolve)),
		);
		const deleted = (): boolean => {
			const state = document.getState();
			return state.kind === 'text' && state.deleted;
		};
		document.reload();
		reads.shift()?.({ error: { code: 'not-found' }, kind: 'error' });
		await Promise.resolve();
		expect(model.text).toBe('hello');
		expect(deleted()).toBe(true);

		model.edit('edited');
		document.reload();
		found.shift()?.(true);
		await Promise.resolve();
		expect(deleted()).toBe(false);
		document.reload();
		found.shift()?.(false);
		await Promise.resolve();
		expect(deleted()).toBe(true);

		const saved = document.save();
		writes[0]?.resolve(WRITTEN);
		await saved;
		expect(deleted()).toBe(false);
	});

	it('keeps edits typed during a save unsaved once it ends', async () => {
		const { document, model, unsaved, writes } = await writable();
		model.edit('edited');
		const saved = document.save();
		model.edit('edited more');
		writes[0]?.resolve(WRITTEN);
		await saved;
		expect(unsaved()).toBe(true);
	});

	it('saves in another encoding without edits, and reads the file in it from then on', async () => {
		const { document, readEncodings, unsaved, writes } = await writable();
		document.changeEncoding('shiftjis', false);
		expect(unsaved()).toBe(true);
		const saved = document.save();
		document.changeEncoding('utf16le', true);
		const savedAgain = document.save();
		expect(writes[0]?.request).toMatchObject({ bom: false, encoding: 'shiftjis', text: 'hello' });
		writes[0]?.resolve(WRITTEN);
		await saved;
		expect(unsaved()).toBe(true);
		expect(writes[1]?.request).toMatchObject({ bom: true, encoding: 'utf16le', text: 'hello' });
		writes[1]?.resolve(WRITTEN);
		await savedAgain;
		expect(unsaved()).toBe(false);

		document.reload();
		expect(readEncodings).toEqual([undefined, 'utf16le']);
	});

	it('reverts to the encoding the file has when a save in another one fails', async () => {
		const { document, readEncodings, reads, unsaved, writes } = await writable();
		document.changeEncoding('shiftjis', false);
		const refused = document.save();
		writes[0]?.resolve({ error: { code: 'content-newer' }, kind: 'error' });
		await refused;
		expect(unsaved()).toBe(true);

		const reverted = document.revert();
		reads.shift()?.(diskText('hello'));
		await reverted;
		expect(unsaved()).toBe(false);
		expect(readEncodings).toEqual([undefined, undefined]);
	});

	it('keeps the text of a new file whose encoding changes', async () => {
		const write = vi.fn<() => Promise<FileResult<FileWritten>>>(() => Promise.resolve(WRITTEN));
		const read = vi.fn<() => Promise<FileResult<FileContent>>>(() => Promise.resolve(diskText('')));
		const document = new CodeEditorTextDocument<FakeModel>({
			createModel: (content) => new FakeModel(content),
			limit: 10,
			read,
			untitled: true,
			updateModel: (shown, content) => shown.edit(content.text),
			write,
		});
		await Promise.resolve();
		await Promise.resolve();
		const shown = document.getState();
		if (shown.kind !== 'text') throw new Error('The new file shows no text.');
		shown.model.edit('typed');

		document.changeEncoding('utf16le', true);
		expect(document.reopenWithEncoding('shiftjis', true)).toBe(false);
		expect(document.getState()).toMatchObject({
			content: { bom: true, encoding: 'utf16le' },
			unsaved: true,
		});
		expect(shown.model.text).toBe('typed');
		expect(read).toHaveBeenCalledOnce();
	});
});

describe('CodeEditorTextDocument held edits', () => {
	it('takes held text over a read still running, unsaved, and saves it by the version it was edited from', async () => {
		const reads: ((result: FileResult<FileContent>) => void)[] = [];
		const writes: Omit<FileWriteRequest, 'path'>[] = [];
		const document = new CodeEditorTextDocument<FakeModel>({
			createModel: (content) => new FakeModel(content),
			limit: 10,
			read: () => new Promise((resolve) => reads.push(resolve)),
			updateModel: (shown, content) => shown.edit(content.text),
			write: (request) => {
				writes.push(request);
				return Promise.resolve(WRITTEN);
			},
		});
		const held = {
			bom: true,
			chosenEncoding: null,
			deleted: false,
			encoding: 'utf16le',
			lineBreak: 'lf',
			text: 'edited',
			version: { mtimeMs: 7, sha256: 'edited-from', size: 5 },
		} as const;
		document.restore(held);
		reads.shift()?.(diskText('agent'));
		await Promise.resolve();
		expect(document.held()).toEqual(held);

		await document.save();
		expect(writes).toMatchObject([
			{ bom: true, encoding: 'utf16le', precondition: held.version, text: 'edited' },
		]);
		expect(document.held()).toBeNull();
	});

	it('gives its text up once no terminal serves the file, unless nothing else keeps that text', async () => {
		const CLOSED = { error: { code: 'terminal-closed' }, kind: 'error' } as const;
		const { document, model, reads, unsaved, writes } = await writable();
		model.edit('edited');
		document.reload();
		reads.shift()?.(CLOSED);
		await Promise.resolve();
		expect(model.text).toBe('edited');
		expect(unsaved()).toBe(true);

		// The text of a save still running is no one else's before the save ends.
		const saving = document.save();
		document.reload();
		reads.shift()?.(CLOSED);
		await Promise.resolve();
		expect(document.getState().kind).toBe('text');
		writes.shift()?.resolve(WRITTEN);
		expect((await saving).kind).toBe('saved');
		reads.shift()?.(CLOSED);
		await Promise.resolve();
		expect(document.getState()).toEqual(CLOSED);
	});

	it('was let go of until the next edit', async () => {
		const { document, model } = await writable();
		model.edit('edited');
		document.letGo();
		expect(document.wasLetGo).toBe(true);
		model.edit('edited more');
		expect(document.wasLetGo).toBe(false);
	});
});
