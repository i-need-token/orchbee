// Lists what the locales translated before a release still lack against the English catalog. A
// change ships its messages in en-US and zh-CN, and the other locales show English until then.
//
//   node scripts/check-locale-catalogs.mjs [--since <ref>] [--list]
//
// `--since` also counts the messages whose English changed after that commit while the translation
// did not. `--list` prints every message as `<locale> <file> <id>`. Uses only Node built-ins and
// reads the TypeScript catalogs through Node's type stripping.
//
// Exit codes: 0 every locale is complete; 1 a translation is missing or outdated; 2 malformed
// arguments.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = 'packages/i18n/src/locales';
const SOURCE = 'en-US';
/** The files beside the message domains: two that only join them, and Monaco's own table. */
const NOT_DOMAINS = new Set(['index.ts', 'messages.ts', 'monaco-editor.ts']);
/**
 * The domains no release window shows in these locales, so a release needs no translation of them:
 * those of the conversation view, which no release window offers yet, of its preview, a page of the
 * development server, and of the website, which ships its pages in en-US and zh-CN only. The change
 * that offers the view in release windows (`conversationsServed` in
 * `startDesktopServerWorkbench.ts`) removes its domains, all but the preview, from this list.
 */
const NOT_IN_RELEASES = new Set([
	'agent-conversation-composer.ts',
	'agent-conversation-navigation.ts',
	'agent-conversation-preview.ts',
	'agent-conversation-requests.ts',
	'agent-conversation.ts',
	'website-demo.ts',
	'website-home.ts',
	'website-shell.ts',
]);

const isDomain = (path) => path.endsWith('.ts') && !NOT_DOMAINS.has(basename(path));

/** One catalog as message ID to its file and text. */
async function readCatalog(files) {
	const messages = new Map();
	const modules = await Promise.all(files.map((file) => import(pathToFileURL(file).href)));
	for (const [index, module] of modules.entries()) {
		const file = basename(files[index]).replace(/\.mts$/u, '.ts');
		for (const domain of Object.values(module)) {
			for (const [id, text] of Object.entries(domain)) messages.set(id, { file, text });
		}
	}
	return messages;
}

function catalogNow(locale) {
	const folder = join(REPOSITORY_ROOT, LOCALES, locale);
	return readCatalog(
		readdirSync(folder)
			.filter(isDomain)
			.map((name) => join(folder, name)),
	);
}

async function catalogAt(ref, locale, scratch) {
	const git = (...arguments_) =>
		execFileSync('git', arguments_, {
			cwd: REPOSITORY_ROOT,
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024,
		});
	const folder = join(scratch, locale);
	mkdirSync(folder);
	const paths = git('ls-tree', '--name-only', ref, `${LOCALES}/${locale}/`).split('\n');
	const files = paths.filter(isDomain).map((path) => {
		// Outside the package, only the extension says that the file is a module.
		const file = join(folder, basename(path).replace(/\.ts$/u, '.mts'));
		writeFileSync(file, git('show', `${ref}:${path}`));
		return file;
	});
	return readCatalog(files);
}

/** The messages whose English changed since `ref` while the locale's text stayed as it was. */
async function outdatedSince(ref, source, catalogs) {
	const scratch = mkdtempSync(join(tmpdir(), 'orchbee-locales-'));
	try {
		const oldSource = await catalogAt(ref, SOURCE, scratch);
		const changed = [...source].filter(
			([id, { text }]) => oldSource.has(id) && oldSource.get(id).text !== text,
		);
		const outdated = new Map();
		for (const [locale, catalog] of catalogs) {
			const old = await catalogAt(ref, locale, scratch);
			outdated.set(
				locale,
				changed.filter(([id]) => catalog.has(id) && catalog.get(id).text === old.get(id)?.text),
			);
		}
		return outdated;
	} finally {
		rmSync(scratch, { force: true, recursive: true });
	}
}

let options;
try {
	options = parseArgs({
		options: { list: { type: 'boolean', default: false }, since: { type: 'string' } },
	}).values;
} catch (error) {
	console.error(error.message);
	process.exit(2);
}

const source = new Map(
	[...(await catalogNow(SOURCE))].filter(([, { file }]) => !NOT_IN_RELEASES.has(file)),
);
const locales = readdirSync(join(REPOSITORY_ROOT, LOCALES), { withFileTypes: true })
	.filter((entry) => entry.isDirectory() && entry.name !== SOURCE)
	.map((entry) => entry.name);
const catalogs = new Map(
	await Promise.all(locales.map(async (locale) => [locale, await catalogNow(locale)])),
);
const outdated =
	options.since === undefined ? new Map() : await outdatedSince(options.since, source, catalogs);

for (const [locale, catalog] of catalogs) {
	const missing = [...source].filter(([id]) => !catalog.has(id));
	const stale = outdated.get(locale) ?? [];
	if (missing.length + stale.length === 0) continue;
	process.exitCode = 1;
	console.error(
		`${locale}: ${missing.length} of ${source.size} messages missing, ${stale.length} outdated`,
	);
	if (options.list) {
		for (const [id, { file }] of [...missing, ...stale]) console.log(`${locale} ${file} ${id}`);
	}
}
if (process.exitCode === undefined) {
	console.log(`Every locale has all ${source.size} messages.`);
}
