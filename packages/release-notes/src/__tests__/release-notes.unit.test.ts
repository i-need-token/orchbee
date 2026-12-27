import { describe, expect, it } from 'vitest';

import { parseReleaseNoteText } from '../parseReleaseNoteText';
import { readReleaseNotes } from '../readReleaseNotes';

const plain = (text: string) => [{ kind: 'text', text }];

function document(changes: Readonly<Record<string, unknown>> = {}): unknown {
	return {
		schemaVersion: 1,
		versions: [
			{
				version: '0.2.0-beta.2',
				date: '2026-03-01',
				entries: [
					{ id: 'first', kind: 'new' },
					{ id: 'second', kind: 'fixed' },
				],
			},
			{ version: '0.2.0', date: '2026-03-09', entries: [{ id: 'final', kind: 'improved' }] },
			{ version: '0.2.0-beta.10', date: '2026-03-05', entries: [{ id: 'tenth', kind: 'new' }] },
		],
		words: {
			'en-US': {
				'0.2.0-beta.2': {
					first: { title: 'First', text: 'The first entry.' },
					second: { text: 'A small fix.' },
				},
				'0.2.0-beta.10': { tenth: { title: 'Tenth', text: 'The tenth beta.' } },
				'0.2.0': { final: { title: 'Final', text: 'The finished version.' } },
			},
			'fr-FR': { '0.2.0-beta.2': { first: { title: 'Un', text: 'La première entrée.' } } },
		},
		...changes,
	};
}

// Clients already out read what later releases publish, so what the reader leaves out is a contract
// no later change can mend.
describe('readReleaseNotes', () => {
	it('gives the versions newest first, each entry in English where the language has none', () => {
		const versions = readReleaseNotes(document(), 'fr-FR');

		expect(versions.map(({ version }) => version)).toEqual([
			'0.2.0',
			'0.2.0-beta.10',
			'0.2.0-beta.2',
		]);
		expect(versions[2]?.entries).toEqual([
			{
				id: 'first',
				kind: 'new',
				language: 'fr-FR',
				text: plain('La première entrée.'),
				title: plain('Un'),
			},
			{
				id: 'second',
				kind: 'fixed',
				language: 'en-US',
				text: plain('A small fix.'),
				title: null,
			},
		]);
	});

	it('leaves out the members, kinds, entries and versions it cannot read, and nothing else', () => {
		const later = {
			version: '0.3.0',
			date: '2026-04-01',
			highlight: 'seen',
			entries: [
				{ id: 'known', kind: 'new', media: [{ file: 'known.webp', size: 1 }] },
				{ id: 'seen', kind: 'tour' },
				{ id: 'unnamed', kind: 'fixed' },
				'not an entry',
			],
		};
		const versions = readReleaseNotes(
			document({
				channel: 'stable',
				versions: [later, { version: '0.3.1', date: 'soon', entries: later.entries }, null],
				words: {
					'en-US': {
						'0.3.0': {
							known: { title: 'Known', text: 'Still shown.', alternative: 'A picture' },
							seen: { title: 'Seen', text: 'Of a later kind.' },
						},
					},
				},
			}),
			'en-US',
		);

		expect(versions).toEqual([
			{
				version: '0.3.0',
				date: '2026-04-01',
				entries: [
					{
						id: 'known',
						kind: 'new',
						language: 'en-US',
						text: plain('Still shown.'),
						title: plain('Known'),
					},
				],
			},
		]);
	});

	it('gives nothing for another schema or another kind of file', () => {
		for (const other of [document({ schemaVersion: 2 }), document({ words: [] }), [], '', null]) {
			expect(readReleaseNotes(other, 'en-US')).toEqual([]);
		}
	});
});

describe('parseReleaseNoteText', () => {
	it('reads code, emphasis and https links', () => {
		expect(
			parseReleaseNoteText(
				'Run `orchbee update` **once**; see [the site](https://orchbee.com/en).',
			),
		).toEqual([
			{ kind: 'text', text: 'Run ' },
			{ kind: 'code', text: 'orchbee update' },
			{ kind: 'text', text: ' ' },
			{ kind: 'emphasis', text: 'once' },
			{ kind: 'text', text: '; see ' },
			{ href: 'https://orchbee.com/en', kind: 'link', text: 'the site' },
			{ kind: 'text', text: '.' },
		]);
	});

	it('keeps everything else as the plain text it is', () => {
		for (const source of [
			'A lone ` mark and ** another',
			'<img src=x onerror=alert(1)>',
			'[a script](javascript:alert(1)) and [a page](http://orchbee.com)',
			'# Not a heading',
		]) {
			expect(parseReleaseNoteText(source)).toEqual(plain(source));
		}
	});
});
