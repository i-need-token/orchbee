import { describe, expect, it } from 'vitest';

import { readUpdateNotes } from '../readUpdateNotes';

const VERSIONS = ['0.1.0-beta.9', '0.1.0-beta.10', '0.1.0-beta.11', '0.1.0-beta.12'];

/** The document a release publishes, with one entry for each of `VERSIONS`. */
const PUBLISHED = JSON.stringify({
	schemaVersion: 1,
	versions: VERSIONS.map((version) => ({
		date: '2026-12-27',
		entries: [{ id: 'change', kind: 'new' }],
		version,
	})),
	words: {
		'en-US': Object.fromEntries(
			VERSIONS.map((version) => [version, { change: { text: `What ${version} changed.` } }]),
		),
	},
});

describe('readUpdateNotes', () => {
	it('holds every version after the one that runs up to the offered one, newest first', () => {
		const versionsOf = (running: string, offered: string) =>
			readUpdateNotes(PUBLISHED, { offered, running }, 'zh-CN').map(({ version }) => version);
		expect(versionsOf('0.1.0-beta.9', '0.1.0-beta.11')).toEqual(['0.1.0-beta.11', '0.1.0-beta.10']);
		// A document kept from before the offered version was published still says what it knows.
		expect(versionsOf('0.1.0-beta.11', '0.1.0-beta.13')).toEqual(['0.1.0-beta.12']);
		// A fallback to an older version brings nothing.
		expect(versionsOf('0.1.0-beta.12', '0.1.0-beta.11')).toEqual([]);
	});

	it('holds nothing where the text cannot be read', () => {
		const range = { offered: '0.1.0-beta.12', running: '0.1.0-beta.9' };
		for (const text of ['', '{', '[]', '{"schemaVersion":2,"versions":[],"words":{}}']) {
			expect(readUpdateNotes(text, range, 'en-US')).toEqual([]);
		}
	});
});
