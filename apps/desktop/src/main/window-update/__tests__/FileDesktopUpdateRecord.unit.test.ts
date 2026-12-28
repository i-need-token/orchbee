import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FileDesktopUpdateRecord } from '../FileDesktopUpdateRecord';

describe('FileDesktopUpdateRecord', () => {
	it('opens the stored sample of the current record format', async () => {
		const samplePath = fileURLToPath(
			new URL('./record-samples/desktop-update-v1.json', import.meta.url),
		);

		expect(await new FileDesktopUpdateRecord(samplePath).readFailed()).toBe('0.3.0');
	});
});
