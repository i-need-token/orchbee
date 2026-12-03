import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { DesktopNotificationClaims } from '../DesktopNotificationClaims';

const temporaryDirectories: string[] = [];

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { force: true, recursive: true });
	}
});

describe('DesktopNotificationClaims', () => {
	it('lets the first claim on an Agent state raise it, under the name the TUI claims it by', async () => {
		const directory = path.join(temporaryDirectory(), 'notified');
		const window = new DesktopNotificationClaims(directory);
		const another = new DesktopNotificationClaims(directory);
		const state = ['p', 'g:e:t', '7'].join('\0');

		await expect(window.claim(state)).resolves.toBe(true);
		await expect(another.claim(state)).resolves.toBe(false);
		// `orchbee-local-runtime` names the TUI's claim on the same state alike.
		expect(readdirSync(directory)).toEqual(['cbe8ec65f465d3abcbcd9d6d9e8f5de7']);
	});
});

function temporaryDirectory(): string {
	const directory = mkdtempSync(path.join(tmpdir(), 'orchbee-notified-'));
	temporaryDirectories.push(directory);
	return directory;
}
