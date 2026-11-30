import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type {
	FileImportItem,
	FileImportOutcome,
	FileWorkspaceSession,
} from '../../../../file-session';
import { ServerFileSessionPort } from '../ServerFileSessionPort';
import type { ServerFileConnection } from '../server-file-exchange';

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

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const REQUEST = 1;
const RESULT = 2;
const PUT = 4;
const FINAL = 1;
const WORKSPACE = '0123456789abcdef0123456789abcdef';

function result(json: unknown): Uint8Array {
	const body = encoder.encode(JSON.stringify(json));
	const record = new Uint8Array(12 + body.byteLength);
	const view = new DataView(record.buffer);
	record.set([0x4f, 0x42, 0x46, 0x42]);
	view.setUint16(4, 1);
	view.setUint16(6, RESULT);
	view.setUint32(8, body.byteLength);
	record.set(body, 12);
	return record;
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

function openSession(connection: ServerFileConnection): FileWorkspaceSession {
	return new ServerFileSessionPort({
		capabilities: ['files', 'files-edit'],
		connection,
		machine: 'local',
		remote: true,
	}).open(WORKSPACE);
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
});
