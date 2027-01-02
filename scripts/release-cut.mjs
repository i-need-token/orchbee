// Cuts the next release: takes the number of the current UTC minute, or with `--beta` the one after the
// recorded beta (release-version.mjs), and writes it wherever a change before the release could only
// say `next`.
//
//   node scripts/release-cut.mjs [--beta]
//
// - The recorded product versions, as `release-version.mjs set` writes them.
// - packages/release-notes/versions/next becomes the version's folder, and its release.json gains the
//   version and the UTC day of the cut.
// - schemas/connection/v1/connections.json: every capability added in `next`, and the `sha256` that
//   seals each frozen fixture without one (schemas/connection/README.md).
//
// Writes nothing while the notes are missing, break a rule or lack a language of the window, or while
// the number would not rise above the recorded one. docs/RELEASING.md has the steps around it.
//
// Exit codes: 0 cut; 1 something is missing; 2 malformed arguments.
import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UPCOMING, notesFolder, readReleaseNotes } from './release-notes.mjs';
import {
	compareVersions,
	nextBeta,
	setVersion,
	versionAt,
	workspaceVersion,
} from './release-version.mjs';

const repository = fileURLToPath(new URL('..', import.meta.url));
const registryFile = 'schemas/connection/v1/connections.json';

/** The registry's text with `version` for `next` and a seal on every fixture that has none. */
function cutRegistry(text, version, root) {
	let cut = text.replaceAll(`"addedIn": "${UPCOMING}"`, `"addedIn": "${version}"`);
	for (const { path: fixture, sha256 } of JSON.parse(text).frozenFixtures) {
		if (sha256 !== undefined) continue;
		const digest = createHash('sha256')
			.update(readFileSync(path.join(root, fixture)))
			.digest('hex');
		cut = cut.replace(
			`"path": "${fixture}"`,
			(member) => `${member},\n\t\t\t"sha256": "${digest}"`,
		);
	}
	return cut;
}

/** Cuts the release of the tree under `root` at `moment`, as the next `beta` or not, and returns its version. */
export function cutRelease(moment, { beta = false, root = repository } = {}) {
	const recorded = workspaceVersion(root);
	const version = beta ? nextBeta(recorded) : versionAt(moment);
	if (compareVersions(version, recorded) <= 0)
		throw new Error(`${version} does not rise above ${recorded}, which the tree records`);
	const { problems } = readReleaseNotes({ root, release: UPCOMING });
	if (problems.length > 0) throw new Error(problems.join('\n'));

	const registry = path.join(root, registryFile);
	const cut = cutRegistry(readFileSync(registry, 'utf8'), version, root);
	const { status, lines } = setVersion(root, version);
	if (status !== 0) throw new Error(lines.join('\n'));
	writeFileSync(registry, cut);
	const folder = notesFolder(version, root);
	renameSync(notesFolder(UPCOMING, root), folder);
	const facts = path.join(folder, 'release.json');
	writeFileSync(
		facts,
		readFileSync(facts, 'utf8').replace(
			/^\{\s*/u,
			`{\n\t"version": "${version}",\n\t"date": "${moment.toISOString().slice(0, 10)}",\n\t`,
		),
	);
	return version;
}

if (
	process.argv[1] !== undefined &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const [option, ...rest] = process.argv.slice(2);
	if (rest.length > 0 || (option !== undefined && option !== '--beta')) {
		process.stderr.write('Usage: node scripts/release-cut.mjs [--beta]\n');
		process.exitCode = 2;
	} else {
		try {
			process.stdout.write(`Cut ${cutRelease(new Date(), { beta: option === '--beta' })}.\n`);
		} catch (error) {
			process.stderr.write(`${error.message}\n`);
			process.exitCode = 1;
		}
	}
}
