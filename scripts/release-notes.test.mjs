import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { documentProblems, notesDocument, readReleaseNotes, tagMessage } from './release-notes.mjs';

const languages = [
	'en-US',
	'zh-CN',
	'zh-TW',
	'ja-JP',
	'ko-KR',
	'de-DE',
	'es-ES',
	'fr-FR',
	'pt-BR',
	'pt-PT',
];

/** A repository holding only release notes: each version's files by name, as JSON. */
function repository(t, versions) {
	const parent = realpathSync(tmpdir());
	const root = mkdtempSync(path.join(parent, 'orchbee-release-notes-test-'));
	t.after(() => {
		assert.equal(path.dirname(root), parent);
		rmSync(root, { recursive: true });
	});
	for (const [version, files] of Object.entries(versions)) {
		const folder = path.join(root, 'packages', 'release-notes', 'versions', version);
		mkdirSync(folder, { recursive: true });
		for (const [name, value] of Object.entries(files))
			writeFileSync(path.join(folder, name), JSON.stringify(value));
	}
	return root;
}

/** The files of one version with one entry of each kind, complete in `written`. */
function notes(version, date, { written = ['en-US', 'zh-CN'], text = 'Words.' } = {}) {
	const words = {
		added: { title: 'Runs `orchbee`', text },
		better: { title: 'Is it better?', text },
		repaired: { text },
	};
	return {
		'release.json': {
			version,
			date,
			entries: [
				{ id: 'added', kind: 'new' },
				{ id: 'better', kind: 'improved' },
				{ id: 'repaired', kind: 'fixed' },
			],
		},
		...Object.fromEntries(written.map((language) => [`${language}.json`, words])),
	};
}

test('notes that follow the rules pass, and each broken rule names its file', (t) => {
	const version = '0.2.0';
	const good = notes(version, '2026-10-01');
	const problemsOf = (changes, versions = {}) =>
		readReleaseNotes({ root: repository(t, { ...versions, [version]: { ...good, ...changes } }) })
			.problems;
	assert.deepEqual(problemsOf({}), []);
	const facts = good['release.json'];
	const words = good['en-US.json'];
	const spoken = (own) => ({ ...words, added: { ...words.added, ...own } });
	for (const [changes, problem] of [
		[{ 'release.json': { ...facts, version: '0.2.1' } }, /release\.json is of version 0\.2\.1/u],
		[{ 'release.json': { ...facts, date: '2026-02-30' } }, /release\.json has a date/u],
		[{ 'release.json': { ...facts, media: [] } }, /release\.json must have exactly/u],
		[
			{ 'release.json': { ...facts, entries: facts.entries.toReversed() } },
			/release\.json has better \(improved\) after an entry of the kind fixed/u,
		],
		[
			{ 'release.json': { ...facts, entries: [facts.entries[0], facts.entries[0]] } },
			/has the id added twice/u,
		],
		[{ 'zh-CN.json': { added: words.added } }, /zh-CN\.json lacks better, repaired/u],
		[{ 'zh-CN.json': { ...words, repaired: words.added } }, /zh-CN\.json has a title of repaired/u],
		[{ 'fr-FR.json': { other: words.added } }, /fr-FR\.json has words for other/u],
		[{ 'zh.json': words }, /zh\.json is neither/u],
		[{ 'en-US.json': spoken({ text: 'A <b>tag</b>' }) }, /a text of added that has a `/u],
		[{ 'en-US.json': spoken({ text: 'By @someone' }) }, /a text of added that has a `/u],
		[{ 'en-US.json': spoken({ text: '# Heading' }) }, /a text of added that begins like/u],
		[{ 'en-US.json': spoken({ text: 'A'.repeat(601) }) }, /a text of added that has 601/u],
		[{ 'en-US.json': spoken({ title: 'With a period.' }) }, /a title of added that ends with/u],
		[{ 'en-US.json': spoken({ title: 'So **loud**' }) }, /a title of added that has another/u],
	]) {
		const problems = problemsOf(changes);
		assert.ok(problems.length > 0, String(problem));
		assert.match(problems.join('\n'), problem);
	}
	assert.match(
		problemsOf({}, { '0.1.9': notes('0.1.9', '2026-10-02') }).join('\n'),
		/0\.2\.0\/release\.json is dated 2026-10-01, before 0\.1\.9/u,
	);
});

test('a version is released with notes in every language, and an older one may lack some', (t) => {
	const root = repository(t, {
		'0.2.0-beta.1': notes('0.2.0-beta.1', '2026-10-01'),
		'0.2.0-beta.2': notes('0.2.0-beta.2', '2026-10-02', { written: languages }),
	});
	assert.deepEqual(readReleaseNotes({ root, release: '0.2.0-beta.2' }).problems, []);
	const lacking = readReleaseNotes({ root, release: '0.2.0-beta.1' }).problems;
	assert.equal(lacking.length, languages.length - 2);
	const [none] = readReleaseNotes({ root, release: '0.2.0' }).problems;
	assert.match(none, /^0\.2\.0 has no release notes\. .*versions\/0\.2\.0: release\.json/u);
	for (const language of languages) assert.ok(none.includes(`${language}.json`), language);
	assert.throws(() => tagMessage('0.2.0', root), /has no release notes/u);
	assert.throws(() => notesDocument('0.2.0', root), /has no release notes/u);
});

test('the notes of the coming release have no number, and a number says the day', (t) => {
	const { 'release.json': facts, ...words } = notes('next', '2026-10-02');
	const released = notes('2026.10.20930', '2026-10-02');
	const root = repository(t, {
		'2026.10.20930': released,
		next: { ...words, 'release.json': { entries: facts.entries } },
	});
	const read = readReleaseNotes({ root });
	assert.deepEqual(read.problems, []);
	assert.deepEqual(
		read.versions.map(({ version }) => version),
		['2026.10.20930'],
	);
	assert.equal(read.upcoming.facts.entries.length, 3);
	assert.equal(readReleaseNotes({ root, release: 'next' }).problems.length, languages.length - 2);
	assert.equal(JSON.parse(notesDocument('2026.10.20930', root)).versions.length, 1);
	const wrong = repository(t, {
		'2026.10.20930': {
			...released,
			'release.json': { ...released['release.json'], date: '2026-10-03' },
		},
		next: { ...words, 'release.json': facts },
	});
	const problems = readReleaseNotes({ root: wrong }).problems.join('\n');
	assert.match(problems, /is dated 2026-10-03, but its number says 2026-10-02/u);
	assert.match(problems, /next\/release\.json must have the member entries alone/u);
});

test("a tag's message holds the English entries by kind, then what every version says", (t) => {
	const root = repository(t, {
		'0.1.0-beta.40': notes('0.1.0-beta.40', '2026-10-01'),
		'0.1.0': notes('0.1.0', '2026-10-02'),
	});
	const message = tagMessage('0.1.0-beta.40', root);
	assert.ok(
		message.startsWith(
			[
				'## New',
				'',
				'- **Runs `orchbee`.** Words.',
				'',
				'## Changes',
				'',
				'- **Is it better?** Words.',
				'',
				'## Fixes',
				'',
				'- Words.',
				'',
				'## ',
			].join('\n'),
		),
	);
	assert.match(message, /^Update with `orchbee update`\./mu);
	assert.match(message, /^0\.1\.0-beta\.1 has no update command\./mu);
	assert.doesNotMatch(tagMessage('0.1.0', root), /beta\.1/u);
});

test('the published document holds a dozen versions up to its own, or as many as fit', (t) => {
	const many = (text) =>
		repository(
			t,
			Object.fromEntries(
				Array.from({ length: 15 }, (_, index) => {
					const version = `0.2.0-beta.${index + 1}`;
					const date = `2026-10-${String(index + 1).padStart(2, '0')}`;
					return [version, notes(version, date, { written: languages, text })];
				}),
			),
		);
	const versionsOf = (bytes) => JSON.parse(bytes).versions.map(({ version }) => version);
	const root = many('Words.');
	const document = notesDocument('0.2.0-beta.14', root);
	assert.deepEqual(
		versionsOf(document),
		Array.from({ length: 12 }, (_, index) => `0.2.0-beta.${14 - index}`),
	);
	assert.deepEqual(Object.keys(JSON.parse(document).words), languages);
	assert.deepEqual(documentProblems(document, '0.2.0-beta.14'), []);
	assert.match(documentProblems(document, '0.2.0-beta.13').join(), /begins with/u);

	// Ten languages of long texts: 600 three-byte characters in each entry.
	const long = notesDocument('0.2.0-beta.14', many('字'.repeat(600)));
	assert.ok(long.length <= 512 * 1024);
	const kept = versionsOf(long);
	assert.ok(kept.length < 12);
	assert.equal(kept[0], '0.2.0-beta.14');
	assert.deepEqual(
		kept,
		Array.from({ length: kept.length }, (_, index) => `0.2.0-beta.${14 - index}`),
	);
});
