import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FileDesktopSessionRecord } from '../FileDesktopSessionRecord';

describe('FileDesktopSessionRecord', () => {
	it('opens the stored sample of the current record format', async () => {
		const samplePath = fileURLToPath(
			new URL('./record-samples/desktop-session-v1.json', import.meta.url),
		);

		expect(await new FileDesktopSessionRecord(samplePath).read()).toBe('work');
	});
});
