import { afterEach, describe, expect, it, vi } from 'vitest';

import { pathToCopy } from '../pathToCopy';

describe('pathToCopy', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('copies what is written where a slow machine or a failure tells no whole path', async () => {
		vi.useFakeTimers();
		const found = pathToCopy('docs/guide.md', Promise.resolve('/w/app/docs/guide.md'));
		const late = pathToCopy('docs/guide.md', new Promise(() => undefined));
		const failed = pathToCopy('C:/w/app/guide.md', Promise.reject(new Error('gone')));
		const copies = Promise.all([found(), late(), failed()]);

		await vi.advanceTimersByTimeAsync(1_000);

		await expect(copies).resolves.toEqual([
			'/w/app/docs/guide.md',
			'docs/guide.md',
			String.raw`C:\w\app\guide.md`,
		]);
	});
});
