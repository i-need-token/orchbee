// The release notes, kept as data in packages/release-notes/versions: what every version added,
// improved and fixed, in the window's languages. That package's README says what the files hold and
// how to write them; this module holds them to it and writes what a release takes from them. The
// notes of the release still being made stand in the folder `next`, without a version or a day, until
// scripts/release-cut.mjs gives them both.
//
//   node scripts/release-notes.mjs check [--release <version>]
//   node scripts/release-notes.mjs message <version>
//   node scripts/release-notes.mjs document <version> <new file>
//
// - check: the files of every version follow the README and are complete in en-US and zh-CN. With
//   `--release`, <version>, or `next`, also has notes, complete in every language of the window.
// - message: prints the message of the tag v<version>, which GitHub shows as the release's notes: the
//   version's own in English, then what every version says about the platforms and about updating.
// - document: writes what <version> publishes as `<stem>-<version>.notes.json`, for the clients that
//   run an older version: `{schemaVersion, versions, words}`, the release.json of <version> and of
//   the versions before it, newest first, and their words by language and version. It holds a dozen
//   versions, or as many of the newest as the feed's bound for it admits. The same files give the
//   same bytes on every platform.
//
// message and document stop at anything `check` finds. Uses only Node built-ins and reads the
// packages' TypeScript modules through Node's type stripping, so a release job installs nothing.
//
// Exit codes: 0 done; 1 the notes are missing or break a rule; 2 malformed arguments.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ORCHBEE_LOCALES } from '../packages/i18n/src/locale/locale.ts';
import { parseReleaseNoteText } from '../packages/release-notes/src/parseReleaseNoteText.ts';
import {
	RELEASE_NOTE_KINDS,
	RELEASE_NOTES_SCHEMA_VERSION,
	RELEASE_NOTES_SOURCE_LANGUAGE,
} from '../packages/release-notes/src/release-note-format.ts';
import { NOTES_LIMIT, closed, validVersion } from './release-feed.mjs';
import { compareVersions, cutDay } from './release-version.mjs';

const repository = fileURLToPath(new URL('..', import.meta.url));
const packageFolder = 'packages/release-notes';
const versionsFolder = `${packageFolder}/versions`;
const factsFile = 'release.json';
/** The folder of the notes whose release has no number yet. */
export const UPCOMING = 'next';
// The versions before it were published in English alone.
const firstInChinese = '0.1.0-beta.29';
const documentVersions = 12;
// What a version's files keep to. A text is one to three sentences.
const limits = { entries: 60, idCharacters: 48, textCharacters: 600, titleCharacters: 120 };
const messageHeadings = { new: 'New', improved: 'Changes', fixed: 'Fixes' };
const usage =
	'Usage: node scripts/release-notes.mjs check [--release <version>]\n' +
	'       node scripts/release-notes.mjs message <version>\n' +
	'       node scripts/release-notes.mjs document <version> <new file>';

class UsageError extends Error {}

/** The folder of the notes of `version`, or of UPCOMING. */
export function notesFolder(version, root = repository) {
	return path.join(root, ...versionsFolder.split('/'), version);
}

/** The release asset name of the notes a version publishes, one for all its platforms. */
export function notesName(stem, version) {
	return `${stem}-${version}.notes.json`;
}

function isObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDay(value) {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
	const day = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

/** The value of the JSON file `name` in `directory`, or the problem that keeps it from being read. */
function readJson(directory, name) {
	try {
		return { value: JSON.parse(readFileSync(path.join(directory, name), 'utf8')), problems: [] };
	} catch (error) {
		if (error.code === 'ENOENT') return { problems: ['is missing'] };
		if (error instanceof SyntaxError) return { problems: [`is not JSON: ${error.message}`] };
		throw error;
	}
}

/** The rules the release.json of the folder `version` breaks. */
function factsProblems(facts, version) {
	const problems = [];
	if (version === UPCOMING) {
		if (!closed(facts, ['entries']))
			return ['must have the member entries alone; its version and date come with the release'];
	} else {
		if (!closed(facts, ['version', 'date', 'entries']))
			return ['must have exactly the members version, date and entries'];
		if (facts.version !== version)
			problems.push(`is of version ${facts.version}, not its folder's`);
		if (!isDay(facts.date)) problems.push('has a date that is not a day such as 2026-01-31');
		else if (facts.date !== (cutDay(version) ?? facts.date))
			problems.push(`is dated ${facts.date}, but its number says ${cutDay(version)}`);
	}
	const { entries } = facts;
	if (!Array.isArray(entries) || entries.length < 1 || entries.length > limits.entries)
		return [...problems, `must list 1 to ${limits.entries} entries`];
	const ids = new Set();
	let group = 0;
	for (const entry of entries) {
		if (!closed(entry, ['id', 'kind']) || typeof entry.id !== 'string') {
			problems.push(
				`holds the entry ${JSON.stringify(entry)}, which is not exactly an id and a kind`,
			);
			continue;
		}
		const { id, kind } = entry;
		if (!/^[a-z][a-z\d]*(?:-[a-z\d]+)*$/u.test(id) || id.length > limits.idCharacters)
			problems.push(
				`has the id ${id}, which is not kebab-case of at most ${limits.idCharacters} characters`,
			);
		if (ids.has(id)) problems.push(`has the id ${id} twice`);
		ids.add(id);
		const place = RELEASE_NOTE_KINDS.indexOf(kind);
		if (place === -1)
			problems.push(`has ${id} of the kind ${kind}, not ${RELEASE_NOTE_KINDS.join(', ')}`);
		else if (place < group)
			problems.push(`has ${id} (${kind}) after an entry of the kind ${RELEASE_NOTE_KINDS[group]}`);
		else group = place;
	}
	return problems;
}

/**
 * The rules the words `text` break: a length, one line, and no markup but what
 * parseReleaseNoteText reads, of which a title takes only `code`. The rest would show as it stands
 * in a window, and as something else on GitHub, where `@name` also notifies whoever has that name.
 */
function textProblems(text, limit, title) {
	if (typeof text !== 'string' || text === '') return ['is not a text'];
	const problems = [];
	if (text.length > limit) problems.push(`has ${text.length} characters, more than ${limit}`);
	if (text !== text.trim()) problems.push('begins or ends with a space');
	if (/\p{Cc}/u.test(text)) problems.push('has a line break or another control character');
	if (/^(?:[#>|]|[-+] |\d+[.)] )/u.test(text))
		problems.push('begins like a heading, a quote or a list');
	const spans = parseReleaseNoteText(text);
	const plain = spans.filter(({ kind }) => kind === 'text').map((span) => span.text);
	if (plain.some((part) => /[`*<\\]|\]\(|https?:\/\/|@\p{L}/u.test(part)))
		problems.push(
			'has a `, *, <, \\, @name or address outside `code`, **emphasis** and [links](https://…)',
		);
	if (title && spans.some(({ kind }) => kind === 'emphasis' || kind === 'link'))
		problems.push('has another mark than `code`');
	if (title && /[.。]$/u.test(text)) problems.push('ends with a period');
	return problems;
}

/** The rules one language's `words` of the entries `ids` break, whether or not every entry has them. */
function wordsProblems(words, ids) {
	if (!isObject(words)) return ['is not an object of words by entry ID'];
	const problems = [];
	const named = Object.keys(words);
	for (const id of named)
		if (!ids.includes(id)) problems.push(`has words for ${id}, which ${factsFile} does not list`);
	const known = named.filter((id) => ids.includes(id));
	if (known.join() !== ids.filter((id) => known.includes(id)).join())
		problems.push(`does not keep the order of ${factsFile}`);
	for (const id of known) {
		const own = words[id];
		if (!closed(own, ['text'], ['title'])) {
			problems.push(`must give ${id} a text, maybe a title, and nothing else`);
			continue;
		}
		for (const problem of textProblems(own.text, limits.textCharacters, false))
			problems.push(`has a text of ${id} that ${problem}`);
		if (own.title === undefined) continue;
		for (const problem of textProblems(own.title, limits.titleCharacters, true))
			problems.push(`has a title of ${id} that ${problem}`);
	}
	return problems;
}

/** The languages `version` needs words in for every entry: all of them once it is `release`d. */
function requiredLanguages(version, release) {
	if (version === release) return ORCHBEE_LOCALES;
	return version !== UPCOMING && compareVersions(version, firstInChinese) < 0
		? [RELEASE_NOTES_SOURCE_LANGUAGE]
		: [RELEASE_NOTES_SOURCE_LANGUAGE, 'zh-CN'];
}

/** The notes in the folder of `version`: its `facts`, its `words` by language, and their problems. */
function readVersion(directory, version, release) {
	const found = readJson(directory, factsFile);
	const facts = found.value;
	if (found.problems.length === 0) found.problems.push(...factsProblems(facts, version));
	const label = `${versionsFolder}/${version}`;
	if (found.problems.length > 0)
		return {
			version,
			problems: found.problems.map((problem) => `${label}/${factsFile} ${problem}`),
		};
	const problems = [];
	const ids = facts.entries.map(({ id }) => id);
	const words = {};
	for (const name of readdirSync(directory)) {
		const language = path.basename(name, '.json');
		if (name === factsFile) continue;
		if (name === `${language}.json` && ORCHBEE_LOCALES.includes(language)) continue;
		problems.push(
			`${label}/${name} is neither ${factsFile} nor a language's words, such as zh-CN.json`,
		);
	}
	const required = requiredLanguages(version, release);
	for (const language of ORCHBEE_LOCALES) {
		const name = `${language}.json`;
		if (!required.includes(language) && !existsSync(path.join(directory, name))) continue;
		const own = readJson(directory, name);
		if (own.problems.length === 0) own.problems.push(...wordsProblems(own.value, ids));
		if (own.problems.length === 0) {
			words[language] = own.value;
			const lacking = ids.filter((id) => !Object.hasOwn(own.value, id));
			if (required.includes(language) && lacking.length > 0)
				own.problems.push(`lacks ${lacking.join(', ')}`);
			const source = words[RELEASE_NOTES_SOURCE_LANGUAGE] ?? {};
			for (const [id, { title }] of Object.entries(own.value))
				if (Object.hasOwn(source, id) && (title === undefined) !== (source[id].title === undefined))
					own.problems.push(
						`${title === undefined ? 'lacks the title' : 'has a title'} of ${id}, unlike ${RELEASE_NOTES_SOURCE_LANGUAGE}`,
					);
		}
		problems.push(...own.problems.map((problem) => `${label}/${name} ${problem}`));
	}
	return { version, facts, words, problems };
}

/**
 * Every version with notes under `root`, oldest first, the `upcoming` one if there is any, and every
 * rule they break; with `release`, also what keeps that one from being released.
 */
export function readReleaseNotes({ root = repository, release } = {}) {
	const folder = path.join(root, ...versionsFolder.split('/'));
	const problems = [];
	const names = readdirSync(folder, { withFileTypes: true })
		.filter((entry) => {
			const valid = entry.isDirectory() && (entry.name === UPCOMING || validVersion(entry.name));
			if (!valid) problems.push(`${versionsFolder}/${entry.name} is not the folder of a version`);
			return valid;
		})
		.map(({ name }) => name);
	const read = (version) => readVersion(path.join(folder, version), version, release);
	const versions = names
		.filter((name) => name !== UPCOMING)
		.toSorted(compareVersions)
		.map(read);
	const upcoming = names.includes(UPCOMING) ? read(UPCOMING) : undefined;
	problems.push(...versions.flatMap((version) => version.problems), ...(upcoming?.problems ?? []));
	const dated = versions.filter(({ facts }) => facts !== undefined);
	for (const [index, { facts, version }] of dated.entries())
		if (index > 0 && facts.date < dated[index - 1].facts.date)
			problems.push(
				`${versionsFolder}/${version}/${factsFile} is dated ${facts.date}, before ${dated[index - 1].version}`,
			);
	if (release !== undefined && !names.includes(release)) problems.push(missingNotes(release));
	return { versions, upcoming, problems };
}

/** The sentence a version without notes stops with. */
export function missingNotes(version) {
	return `${version} has no release notes. Write them in ${versionsFolder}/${version}: ${factsFile} and one file per language, ${ORCHBEE_LOCALES.map((language) => `${language}.json`).join(', ')}, as ${packageFolder}/README.md says.`;
}

/** Whether `version` has release notes at all. */
export function hasReleaseNotes(version, root = repository) {
	return existsSync(path.join(notesFolder(version, root), factsFile));
}

/** `version` and the versions before it, newest first. Throws when it has no notes or any break a rule. */
function notesUpTo(version, root) {
	if (!hasReleaseNotes(version, root)) throw new Error(missingNotes(version));
	const { versions, problems } = readReleaseNotes({ root });
	if (problems.length > 0) throw new Error(problems.join('\n'));
	return versions.filter((each) => compareVersions(each.version, version) <= 0).toReversed();
}

/** What the message of every version ends with. */
function closingSections(version) {
	return [
		'## Platform notes',
		'',
		'- Installers are available for Windows x64, for macOS 13 or later on Apple silicon and Intel, and for Linux x86_64 and ARM64. A remote machine needs an SSH server and one of these systems.',
		'- The Windows installer is not code-signed yet, so Windows SmartScreen may ask you to confirm.',
		"- On Linux, GNOME shows Orchbee's panel icon only with the AppIndicator extension, which Ubuntu includes. Passwords of remote machines are remembered in a Secret Service keyring, such as GNOME Keyring or KWallet; without one, Orchbee asks each time.",
		'',
		'## Updating',
		'',
		'Update with `orchbee update`. Running terminals and Agents keep running; open Orchbee again to use the new one.',
		'',
		...(compareVersions(version, '0.1.0') < 0
			? [
					'0.1.0-beta.1 has no update command. Coming from it, install this version once by hand: run the installer again, or `npm install -g orchbee`. Close the terminals you opened from the Orchbee window before you run the installer.',
					'',
				]
			: []),
	];
}

/** The message of the tag of `version`, in GitHub's Markdown. */
export function tagMessage(version, root = repository) {
	const [{ facts, words }] = notesUpTo(version, root);
	const english = words[RELEASE_NOTES_SOURCE_LANGUAGE];
	const line = ({ id }) => {
		const { text, title } = english[id];
		if (title === undefined) return `- ${text}`;
		return `- **${title}${/[!?…]$/u.test(title) ? '' : '.'}** ${text}`;
	};
	const sections = RELEASE_NOTE_KINDS.flatMap((kind) => {
		const entries = facts.entries.filter((entry) => entry.kind === kind);
		return entries.length === 0
			? []
			: [`## ${messageHeadings[kind]}`, '', ...entries.map(line), ''];
	});
	return [...sections, ...closingSections(version)].join('\n');
}

/** The exact bytes of the document `version` publishes. */
export function notesDocument(version, root = repository) {
	const versions = notesUpTo(version, root).slice(0, documentVersions);
	for (; versions.length > 0; versions.pop()) {
		const words = Object.fromEntries(
			ORCHBEE_LOCALES.map((language) => [
				language,
				Object.fromEntries(
					versions.flatMap((each) =>
						each.words[language] === undefined ? [] : [[each.version, each.words[language]]],
					),
				),
			]).filter(([, own]) => Object.keys(own).length > 0),
		);
		const document = {
			schemaVersion: RELEASE_NOTES_SCHEMA_VERSION,
			versions: versions.map(({ facts }) => facts),
			words,
		};
		const bytes = Buffer.from(`${JSON.stringify(document)}\n`, 'utf8');
		if (bytes.length <= NOTES_LIMIT) return bytes;
	}
	throw new Error(`The notes of ${version} alone exceed ${NOTES_LIMIT} bytes`);
}

/** What keeps `bytes` from being the document `version` publishes. */
export function documentProblems(bytes, version) {
	if (bytes.length > NOTES_LIMIT) return [`exceeds ${NOTES_LIMIT} bytes`];
	let document;
	try {
		document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	} catch {
		return ['is not UTF-8 JSON'];
	}
	if (
		!closed(document, ['schemaVersion', 'versions', 'words']) ||
		document.schemaVersion !== RELEASE_NOTES_SCHEMA_VERSION ||
		!Array.isArray(document.versions)
	)
		return [`is not a document of release notes of the schema ${RELEASE_NOTES_SCHEMA_VERSION}`];
	const newest = document.versions[0]?.version;
	if (newest !== version) return [`begins with ${newest}, not ${version}`];
	if (!isObject(document.words?.[RELEASE_NOTES_SOURCE_LANGUAGE]?.[version]))
		return [`has no words of ${version} in ${RELEASE_NOTES_SOURCE_LANGUAGE}`];
	return [];
}

function main(argv) {
	const [command, version, file, ...rest] = argv;
	const versioned = version !== undefined && validVersion(version);
	if (command === 'message' && versioned && file === undefined) {
		process.stdout.write(tagMessage(version));
	} else if (command === 'document' && versioned && file !== undefined && rest.length === 0) {
		const bytes = notesDocument(version);
		writeFileSync(file, bytes, { flag: 'wx' });
		process.stdout.write(`${file}: ${bytes.length} bytes\n`);
	} else if (
		command === 'check' &&
		(argv.length === 1 ||
			(argv.length === 3 && version === '--release' && (file === UPCOMING || validVersion(file))))
	) {
		const { versions, upcoming, problems } = readReleaseNotes({ release: file });
		if (problems.length > 0) throw new Error(problems.join('\n'));
		const newest = upcoming ?? versions.at(-1);
		const shown = versions.find((each) => each.version === file) ?? newest;
		process.stdout.write(
			`Release notes of ${versions.length} versions are in order; ${shown.version} has ${shown.facts.entries.length} entries${file === undefined ? '' : ' in every language'}.\n`,
		);
	} else throw new UsageError(usage);
}

if (
	process.argv[1] !== undefined &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	try {
		main(process.argv.slice(2));
	} catch (error) {
		process.stderr.write(`${error.message}\n`);
		process.exitCode = error instanceof UsageError ? 2 : 1;
	}
}
