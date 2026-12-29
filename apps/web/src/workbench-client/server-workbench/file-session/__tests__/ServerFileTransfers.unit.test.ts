import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type {
	FileError,
	FileImportItem,
	FileImportOutcome,
	FileTransferPort,
	FileWorkspaceSession,
} from '../../../../file-session';
import { ServerFileSessionPort, type ServerFilePlaces } from '../ServerFileSessionPort';
import type { ServerFileConnection } from '../server-file-exchange';

type ExportTarget = Parameters<FileTransferPort['export']>[0]['target'];

const validateRequest = new Ajv2020({ strict: false, validateFormats: false }).compile(
	z
		.record(z.string(), z.unknown())
		.parse(
			JSON.parse(
				await readFile(
					new URL('../../../../../../../schemas/files/v1/files.schema.json', import.meta.url),
					'utf8',
				),
			),
		),
);
const declaredItem = z.object({
	conflict: z.string(),
	path: z.string(),
	size: z.number().optional(),
	type: z.enum(['directory', 'file']),
});
const importRequest = z.discriminatedUnion('op', [
	z.object({ items: z.array(declaredItem), op: z.literal('fs.import-begin') }),
	z.object({ items: z.array(declaredItem), op: z.literal('fs.import-items') }),
	z.object({ index: z.number(), op: z.literal('fs.import-file'), transfer: z.string() }),
	z.object({ op: z.literal('fs.import-end') }),
]);

const exportRequest = z.discriminatedUnion('op', [
	z.object({ op: z.literal('fs.export-begin'), paths: z.array(z.string()) }),
	z.object({ cursor: z.string().optional(), op: z.literal('fs.export-entries') }),
	z.object({ op: z.literal('fs.read'), path: z.string(), transfer: z.string() }),
	z.object({
		length: z.number(),
		offset: z.string(),
		op: z.literal('fs.read-chunk'),
		transfer: z.string(),
	}),
]);

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const REQUEST = 1;
const RESULT = 2;
const PUT = 4;
const CHUNK = 5;
const FINAL = 1;
const WORKSPACE = '0123456789abcdef0123456789abcdef';

function frame(kind: number, body: Uint8Array): Uint8Array {
	const record = new Uint8Array(12 + body.byteLength);
	const view = new DataView(record.buffer);
	record.set([0x4f, 0x42, 0x46, 0x42]);
	view.setUint16(4, 1);
	view.setUint16(6, kind);
	view.setUint32(8, body.byteLength);
	record.set(body, 12);
	return record;
}

function result(json: unknown): Uint8Array {
	return frame(RESULT, encoder.encode(JSON.stringify(json)));
}

function chunk(transfer: string, offset: number, data: Uint8Array, last: boolean): Uint8Array {
	const body = new Uint8Array(18 + data.byteLength);
	const view = new DataView(body.buffer);
	view.setBigUint64(0, BigInt(transfer));
	view.setBigUint64(8, BigInt(offset));
	view.setUint8(16, last ? 1 : 0);
	view.setUint8(17, last ? 1 : 0);
	body.set(data, 18);
	return frame(CHUNK, body);
}

interface Arriving {
	readonly answer: (record: Uint8Array) => void;
	readonly laneId: bigint | undefined;
	readonly path: string;
	text: string;
}

/**
 * A Server that takes imports: a folder `refuses` names answers that it exists, as does every folder
 * below it, and a file's Puts wait while `holds` has it.
 */
class ImportServer implements ServerFileConnection {
	readonly closedLanes = new Set<bigint>();
	readonly declared: z.output<typeof declaredItem>[] = [];
	readonly files = new Map<string, string>();
	ended = 0;
	readonly holds = new Set<string>();
	readonly refuses = new Set<string>();
	readonly #arriving = new Map<bigint, Arriving>();
	#lane = 0n;

	/** The files whose content is on its way. */
	get arriving(): readonly string[] {
		return [...this.#arriving.values()].map(({ path }) => path);
	}

	exchange(record: Uint8Array, options: { readonly laneId?: bigint } = {}): Promise<Uint8Array> {
		const view = new DataView(record.buffer, record.byteOffset, record.byteLength);
		return view.getUint16(6) === REQUEST
			? this.#request(JSON.parse(decoder.decode(record.subarray(12))), options.laneId)
			: this.#put(view, record);
	}

	subscribe(): ReturnType<ServerFileConnection['subscribe']> {
		return { close: () => undefined, resnapshot: () => undefined };
	}

	openLane(): bigint {
		this.#lane += 1n;
		return this.#lane;
	}

	closeLane(laneId: bigint): void {
		this.closedLanes.add(laneId);
		for (const [transfer, { answer, laneId: lane }] of this.#arriving) {
			if (lane !== laneId) continue;
			this.#arriving.delete(transfer);
			answer(result({ error: { code: 'cancelled' } }));
		}
	}

	onEnded(): () => void {
		return () => undefined;
	}

	#request(json: unknown, laneId: bigint | undefined): Promise<Uint8Array> {
		if (!validateRequest(json)) throw new Error(`Invalid request: ${JSON.stringify(json)}`);
		const request = importRequest.parse(json);
		switch (request.op) {
			case 'fs.import-begin':
			case 'fs.import-items': {
				const first = this.declared.length;
				this.declared.push(...request.items);
				const items = request.items.flatMap(({ path, type }, offset) => {
					if (type !== 'directory') return [];
					const index = first + offset;
					const refused = [...this.refuses].some(
						(each) => path === each || path.startsWith(`${each}/`),
					);
					return [refused ? { error: { code: 'exists' }, index } : { index, path }];
				});
				return Promise.resolve(result({ items }));
			}
			case 'fs.import-file': {
				const path = this.declared[request.index]?.path ?? '';
				return new Promise((answer) => {
					this.#arriving.set(BigInt(request.transfer), { answer, laneId, path, text: '' });
				});
			}
			case 'fs.import-end':
				this.ended += 1;
				return Promise.resolve(result({}));
		}
	}

	#put(view: DataView, record: Uint8Array): Promise<Uint8Array> {
		if (view.getUint16(6) !== PUT) throw new Error('A record of a kind no import sends.');
		const transfer = view.getBigUint64(12);
		const arriving = this.#arriving.get(transfer);
		if (arriving === undefined) return Promise.resolve(result({ error: { code: 'cancelled' } }));
		if (this.holds.has(arriving.path)) return new Promise(() => undefined);
		arriving.text += decoder.decode(record.subarray(12 + 17));
		if ((view.getUint8(12 + 16) & FINAL) !== 0) {
			this.#arriving.delete(transfer);
			this.files.set(arriving.path, arriving.text);
			arriving.answer(result({ path: arriving.path }));
		}
		return Promise.resolve(result({}));
	}
}

interface Exported {
	readonly content: string;
	/** How long the file is when its read opens; its content's length without one. */
	readonly size?: number;
}

/** A Server that exports `/w/lib`, whose files `files` holds by their paths below it. */
class ExportServer implements ServerFileConnection {
	readonly closedLanes = new Set<bigint>();
	readonly files = new Map<string, Exported>();
	readonly folders = new Set<string>(['']);
	readonly gone = new Set<string>();
	readonly skipped = new Set<string>();
	lanes = 0n;
	readonly #reads = new Map<string, Uint8Array>();

	exchange(record: Uint8Array): Promise<Uint8Array> {
		const json: unknown = JSON.parse(decoder.decode(record.subarray(12)));
		if (!validateRequest(json)) throw new Error(`Invalid request: ${JSON.stringify(json)}`);
		return Promise.resolve(this.#answer(exportRequest.parse(json)));
	}

	subscribe(): ReturnType<ServerFileConnection['subscribe']> {
		return { close: () => undefined, resnapshot: () => undefined };
	}

	openLane(): bigint {
		this.lanes += 1n;
		return this.lanes;
	}

	closeLane(laneId: bigint): void {
		this.closedLanes.add(laneId);
	}

	onEnded(): () => void {
		return () => undefined;
	}

	#answer(request: z.output<typeof exportRequest>): Uint8Array {
		switch (request.op) {
			case 'fs.export-begin':
				return result(request.paths[0] === '/w/lib' ? {} : { error: { code: 'not-found' } });
			case 'fs.export-entries': {
				const start = request.cursor === undefined ? 0 : Number.parseInt(request.cursor, 16);
				const entries = this.#entries();
				const end = start + 1000;
				return result({
					...(end < entries.length ? { cursor: end.toString(16).padStart(32, '0') } : {}),
					entries: entries.slice(start, end),
				});
			}
			case 'fs.read': {
				const below = request.path.slice('/w/lib/'.length);
				const exported = this.files.get(below);
				if (exported === undefined || this.gone.has(below)) {
					return result({ error: { code: 'not-found' } });
				}
				const content = encoder.encode(exported.content);
				this.#reads.set(request.transfer, content);
				const size = exported.size ?? content.byteLength;
				return result({ binary: false, bom: false, encoding: null, mtimeMs: 1, size });
			}
			case 'fs.read-chunk': {
				const content = this.#reads.get(request.transfer);
				if (content === undefined) return result({ error: { code: 'invalid-request' } });
				const offset = Number(request.offset);
				const end = offset + request.length;
				const last = end >= content.byteLength;
				return chunk(request.transfer, offset, content.subarray(offset, end), last);
			}
		}
	}

	#entries(): readonly unknown[] {
		const folders = [...this.folders].map((path) => ({ path, type: 'directory' }));
		const files = [...this.files.keys()].map((path) => ({ path, type: 'file' }));
		return [...folders, ...files].map(({ path, type }, index) => ({
			index,
			path: path === '' ? 'lib' : `lib/${path}`,
			type,
			...(this.skipped.has(path) ? { skipped: true } : { mtimeMs: 1, size: 1 }),
		}));
	}
}

/** A target that keeps what it takes, and refuses the folders and the content `refuses` names. */
class KeptTarget implements ExportTarget {
	readonly files = new Map<string, string>();
	readonly folders: string[] = [];
	readonly refuses = new Map<string, FileError['code']>();
	open = 0;

	file(names: readonly string[]): ReturnType<ExportTarget['file']> {
		const path = names.join('/');
		const content: Uint8Array[] = [];
		this.open += 1;
		return Promise.resolve({
			kind: 'ok',
			value: {
				close: async () => {
					this.open -= 1;
					this.files.set(path, await new Blob(content.map((each) => each.slice())).text());
					return null;
				},
				drop: () => {
					this.open -= 1;
				},
				write: (data) => {
					const code = this.refuses.get(path);
					if (code === undefined) content.push(data);
					return Promise.resolve(code === undefined ? null : { code });
				},
			},
		});
	}

	folder(names: readonly string[]): Promise<FileError | null> {
		const path = names.join('/');
		const code = this.refuses.get(path);
		if (code === undefined) this.folders.push(path);
		return Promise.resolve(code === undefined ? null : { code });
	}
}

function exporting(
	server: ExportServer,
	target: KeptTarget,
	signal = new AbortController().signal,
) {
	const leftOut = new Map<string, string | null>();
	const done = openSession(server).transfers.export(
		{
			leftOut: (name, error) => leftOut.set(name, error?.code ?? null),
			path: '/w/lib',
			rules: { caseSensitive: true, os: 'linux', separator: '/' },
			target,
		},
		signal,
	);
	return { done, leftOut };
}

/** The Workspace's files stay on this computer. */
const HERE: ServerFilePlaces = {
	folderOf: () => null,
	machineOf: () => 'local',
	returnsOf: () => 0,
	subscribe: () => () => undefined,
};

function openSession(connection: ServerFileConnection): FileWorkspaceSession {
	return new ServerFileSessionPort({
		capabilities: ['files', 'files-edit'],
		connection,
		places: HERE,
		remote: true,
		session: null,
	}).open(WORKSPACE, null);
}

function folder(path: string): FileImportItem {
	return { conflict: 'fail', content: null, path };
}

function file(path: string, content: string | Blob): FileImportItem {
	return {
		conflict: 'fail',
		content: typeof content === 'string' ? new Blob([content]) : content,
		path,
	};
}

/** A file that went once it was picked, so that nothing of it can be read. */
function goneFile(path: string): FileImportItem {
	const content = new Blob(['gone']);
	content.slice = () => {
		throw new Error('The file went.');
	};
	return file(path, content);
}

async function* inOrder(items: readonly FileImportItem[]): AsyncGenerator<FileImportItem> {
	yield* items;
}

function importing(
	server: ImportServer,
	items: readonly FileImportItem[],
	signal = new AbortController().signal,
) {
	const outcomes: FileImportOutcome[] = [];
	const done = openSession(server).transfers.import(
		{
			items: inOrder(items),
			settled: (outcome) => outcomes.push(outcome),
			targetDirectory: '/w',
		},
		signal,
	);
	return { done, outcomes };
}

function endings(outcomes: readonly FileImportOutcome[]): Readonly<Record<string, string>> {
	return Object.fromEntries(
		outcomes.map((outcome) => [
			outcome.item.path,
			outcome.kind === 'failed' ? outcome.error.code : outcome.kind,
		]),
	);
}

async function until(condition: () => boolean): Promise<void> {
	for (let turn = 0; turn < 200 && !condition(); turn += 1) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	expect(condition()).toBe(true);
}

describe('ServerFileTransfers', () => {
	it('brings every file whole, whatever its size, and ends the import', async () => {
		const server = new ImportServer();
		// A remote Server takes 32 KiB in a piece and 256 KiB at once.
		const long = 'x'.repeat(700_000);
		const many = Array.from({ length: 2500 }, (_, index) => file(`lib/many/${index}`, `${index}`));
		const items = [
			folder('lib'),
			file('lib/empty', ''),
			file('lib/long', long),
			folder('lib/many'),
			...many,
		];
		const { done, outcomes } = importing(server, items);
		expect(await done).toEqual({ kind: 'ok', value: null });
		expect(server.declared.map(({ path }) => path)).toEqual(items.map(({ path }) => path));
		expect(server.files.get('lib/empty')).toBe('');
		expect(server.files.get('lib/long')).toBe(long);
		expect(many.every(({ path }) => server.files.get(path) === path.slice(9))).toBe(true);
		expect(outcomes).toHaveLength(items.length);
		expect(outcomes.every(({ kind }) => kind === 'imported')).toBe(true);
		expect(server.ended).toBe(1);
		expect(server.closedLanes.size).toBe(items.length - 2);
	});

	it('goes on past a folder the Server refuses and a file that went', async () => {
		const server = new ImportServer();
		server.refuses.add('taken');
		const { done, outcomes } = importing(server, [
			folder('taken'),
			file('taken/a', 'a'),
			folder('taken/below'),
			file('taken/below/b', 'b'),
			goneFile('gone'),
			file('bad\0name', 'bad'),
			file('c', 'c'),
		]);
		expect(await done).toEqual({ kind: 'ok', value: null });
		expect(endings(outcomes)).toEqual({
			'bad\0name': 'invalid-name',
			c: 'imported',
			gone: 'unreadable',
			taken: 'exists',
			'taken/a': 'exists',
			'taken/below': 'exists',
			'taken/below/b': 'exists',
		});
		expect([...server.files]).toEqual([['c', 'c']]);
	});

	it('drops what was on its way once it is called off, and settles nothing more', async () => {
		const server = new ImportServer();
		server.holds.add('b');
		const controller = new AbortController();
		const { done, outcomes } = importing(
			server,
			[file('a', 'a'), file('b', 'b'), file('c', 'c')],
			controller.signal,
		);
		await until(() => server.files.has('c') && server.arriving.includes('b'));
		controller.abort();
		expect(await done).toEqual({ error: { code: 'cancelled' }, kind: 'error' });
		await until(() => server.ended === 1);
		expect(server.arriving).toEqual([]);
		expect(endings(outcomes)).toEqual({ a: 'imported', c: 'imported' });
	});

	it('hands over every file whole, a growing one as long as it was', async () => {
		const server = new ExportServer();
		const target = new KeptTarget();
		const long = 'x'.repeat(700_000);
		const many = Array.from({ length: 2500 }, (_, index) => `many/${index}`);
		server.folders.add('many');
		server.files.set('empty', { content: '' });
		server.files.set('long', { content: long });
		server.files.set('log', { content: long, size: 40_000 });
		for (const path of many) server.files.set(path, { content: path });
		const { done, leftOut } = exporting(server, target);
		expect(await done).toEqual({ kind: 'ok', value: null });
		expect(target.folders).toEqual(['', 'many']);
		expect(target.files.get('empty')).toBe('');
		expect(target.files.get('long')).toBe(long);
		expect(target.files.get('log')).toBe(long.slice(0, 40_000));
		expect(many.every((path) => target.files.get(path) === path)).toBe(true);
		expect(leftOut.size).toBe(0);
		expect({ closed: BigInt(server.closedLanes.size), open: target.open }).toEqual({
			closed: server.lanes,
			open: 0,
		});
	});

	it('goes on past what cannot be read or written, without what a folder of it holds', async () => {
		const server = new ExportServer();
		const target = new KeptTarget();
		for (const path of ['linked', 'taken', 'taken/below']) server.folders.add(path);
		for (const path of ['linked/a', 'taken/a', 'taken/below/b', 'gone', 'kept']) {
			server.files.set(path, { content: path });
		}
		server.skipped.add('linked');
		server.gone.add('gone');
		target.refuses.set('taken', 'exists');
		const { done, leftOut } = exporting(server, target);
		expect(await done).toEqual({ kind: 'ok', value: null });
		expect(Object.fromEntries(leftOut)).toEqual({
			gone: 'not-found',
			linked: null,
			taken: 'exists',
		});
		expect(target.folders).toEqual(['']);
		expect([...target.files]).toEqual([['kept', 'kept']]);
	});

	it('ends with what meets every item, and once it is called off', async () => {
		const full = new ExportServer();
		const target = new KeptTarget();
		for (let index = 0; index < 200; index += 1) full.files.set(`${index}`, { content: 'x' });
		target.refuses.set('3', 'disk-full');
		const ended = exporting(full, target);
		expect(await ended.done).toEqual({ error: { code: 'disk-full' }, kind: 'error' });
		expect(target.files.size).toBeLessThan(50);
		expect({ left: ended.leftOut.size, open: target.open }).toEqual({ left: 0, open: 0 });

		const controller = new AbortController();
		const server = new ExportServer();
		server.files.set('a', { content: 'a' });
		const calledOff = exporting(server, new KeptTarget(), controller.signal);
		controller.abort();
		expect(await calledOff.done).toEqual({ error: { code: 'cancelled' }, kind: 'error' });
	});
});
