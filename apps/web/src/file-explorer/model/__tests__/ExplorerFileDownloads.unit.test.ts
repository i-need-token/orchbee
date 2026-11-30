import { describe, expect, it } from 'vitest';

import type { DesktopFileDownload, DesktopFileDownloads, FileError } from '../../../file-session';
import { createExplorerFiles } from './explorer-file-harness';

/** A computer whose save dialogs the test answers, and what came of each download. */
class Computer implements DesktopFileDownloads {
	readonly asked: string[] = [];
	readonly ended = new Map<string, 'cancelled' | 'finished'>();
	readonly files = new Map<string, string>();
	/** The items whose dialog is cancelled. */
	readonly refused = new Set<string>();
	/** The items that cannot be written. */
	readonly unwritable = new Map<string, FileError['code']>();

	choose({ name }: { readonly name: string }): Promise<DesktopFileDownload | null> {
		this.asked.push(name);
		if (this.refused.has(name)) return Promise.resolve(null);
		const code = this.unwritable.get(name);
		const error = code === undefined ? null : { code };
		const written = new Map<string, string>();
		return Promise.resolve({
			cancel: () => {
				this.ended.set(name, 'cancelled');
			},
			file: (names) =>
				Promise.resolve(
					error !== null
						? { error, kind: 'error' }
						: {
								kind: 'ok',
								value: {
									close: () => Promise.resolve(null),
									drop: () => undefined,
									write: (data) => {
										written.set([name, ...names].join('/'), new TextDecoder().decode(data));
										return Promise.resolve(null);
									},
								},
							},
				),
			finish: () => {
				this.ended.set(name, 'finished');
				for (const [path, text] of written) this.files.set(path, text);
				return Promise.resolve(null);
			},
			folder: () => Promise.resolve(error),
		});
	}
}

const FILES = ['/w/a.txt', '/w/b.txt', '/w/c.txt', '/w/lib/x.ts', '/w/lib/sub/y.ts'];

describe('ExplorerFileDownloads', () => {
	it('brings each selected item whole, a folder with all it holds', async () => {
		const harness = await createExplorerFiles(FILES);
		const computer = new Computer();
		await harness.select('/w/lib', '/w/a.txt');
		await harness.download(computer);
		expect(computer.asked).toEqual(['lib', 'a.txt']);
		expect(Object.fromEntries(computer.files)).toEqual({
			'a.txt': 'text of /w/a.txt',
			'lib/sub/y.ts': 'text of /w/lib/sub/y.ts',
			'lib/x.ts': 'text of /w/lib/x.ts',
		});
		expect(harness.cards).toEqual([]);
	});

	it('leaves the rest once one is cancelled or fails, and nothing of that one', async () => {
		const harness = await createExplorerFiles(FILES);
		const computer = new Computer();
		computer.refused.add('b.txt');
		await harness.select('/w/a.txt', '/w/b.txt', '/w/c.txt');
		await harness.download(computer);
		expect(computer.asked).toEqual(['a.txt', 'b.txt']);
		expect([...computer.files.keys()]).toEqual(['a.txt']);
		expect(harness.cards).toEqual([]);

		const full = new Computer();
		full.unwritable.set('b.txt', 'disk-full');
		await harness.download(full);
		expect(full.asked).toEqual(['a.txt', 'b.txt']);
		expect(Object.fromEntries(full.ended)).toEqual({ 'a.txt': 'finished', 'b.txt': 'cancelled' });
		expect(harness.cards).toHaveLength(1);
	});
});
