// Stages the rg program that every cohort carries beside the File Bar's process, `orchbee-files`.
// The program for one release platform comes from the npm archive that
// `apps/orchbee-files/ripgrep.json` pins, checked against its archive, program and notices digests,
// so a cohort carries only the reviewed bytes; the notices of everything compiled into rg travel
// with it. The checkout keeps the checked archive in its ignored `.tools` directory, so the network
// is needed only while no copy there matches the pinned digest.
import { createHash, randomUUID } from 'node:crypto';
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const owner = path.join(root, 'apps', 'orchbee-files');
const manifest = JSON.parse(readFileSync(path.join(owner, 'ripgrep.json'), 'utf8'));
// The archive keeps its registry name, which carries the pinned version.
const cachedArchive = path.join(
	root,
	'.tools',
	path.posix.basename(new URL(manifest.url).pathname),
);
const maximumArchiveBytes = 64 * 1024 * 1024;
const maximumUnpackedBytes = 128 * 1024 * 1024;

/** The path of rg's notices inside a cohort, and the digest that file has. */
export const RIPGREP_NOTICES = Object.freeze({
	path: `licenses/${manifest.notices.name}`,
	sha256: manifest.notices.sha256,
});

/** The file name rg has in a cohort of `platform`, a release platform token. */
export function ripgrepFileName(platform) {
	return platform.startsWith('windows-') ? 'rg.exe' : 'rg';
}

/** The digest `ripgrep.json` pins for the rg program of `platform`. */
export function ripgrepDigest(platform) {
	const target = manifest.targets[platform];
	if (target === undefined) throw new Error(`ripgrep.json pins no rg for ${platform}`);
	return target.sha256;
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** The kept archive when it matches the pin, else its bytes downloaded and kept. */
async function pinnedArchive() {
	let kept;
	try {
		kept = readFileSync(cachedArchive);
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
	}
	if (kept !== undefined && sha256(kept) === manifest.sha256) return kept;
	const name = `${manifest.package}@${manifest.version}`;
	const retry =
		`Run the same command again to retry. A checked archive is kept as ${cachedArchive}, so later ` +
		`runs need no network; a copy placed there by hand is used when its SHA-256 is ${manifest.sha256}.`;
	let archive;
	try {
		archive = await download(manifest.url);
	} catch (error) {
		const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
		const why = reason instanceof Error ? reason.message : String(reason);
		throw new Error(
			[`Could not download rg's archive ${name} from ${manifest.url}: ${why}.`, retry].join('\n'),
			{ cause: error },
		);
	}
	const digest = sha256(archive);
	if (digest !== manifest.sha256)
		throw new Error(
			[
				`The rg archive downloaded from ${manifest.url} has SHA-256 ${digest}, not the ` +
					`pinned ${manifest.sha256}, so it was not kept.`,
				retry,
			].join('\n'),
		);
	// A run that cannot keep the archive still stages it; the next run downloads it again.
	const partial = `${cachedArchive}.${randomUUID()}.download`;
	try {
		mkdirSync(path.dirname(cachedArchive), { recursive: true });
		writeFileSync(partial, archive, { flag: 'wx' });
		renameSync(partial, cachedArchive);
	} catch {
		rmSync(partial, { force: true });
	}
	return archive;
}

/** The bytes at `url`, within the archive's bound and two minutes. */
async function download(url) {
	const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
	if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status}`);
	const chunks = [];
	let size = 0;
	for await (const chunk of response.body) {
		size += chunk.byteLength;
		if (size > maximumArchiveBytes) throw new Error('the archive exceeds its bound');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks, size);
}

/** The bytes of the regular file `name` in the POSIX tar archive `tar`. */
function tarEntry(tar, name) {
	let offset = 0;
	while (offset + 512 <= tar.length) {
		const header = tar.subarray(offset, offset + 512);
		if (header.every((byte) => byte === 0)) break;
		const field = (start, length) => {
			const bytes = header.subarray(start, start + length);
			const end = bytes.indexOf(0);
			return bytes.subarray(0, end === -1 ? length : end).toString('latin1');
		};
		const size = Number.parseInt(field(124, 12).trim(), 8);
		if (!Number.isSafeInteger(size) || size < 0) throw new Error('The rg archive is malformed');
		const prefix = field(257, 6) === 'ustar' ? field(345, 155) : '';
		const entry = prefix === '' ? field(0, 100) : `${prefix}/${field(0, 100)}`;
		const type = field(156, 1);
		const start = offset + 512;
		if (start + size > tar.length) throw new Error('The rg archive is truncated');
		if (entry === name && (type === '0' || type === '')) return tar.subarray(start, start + size);
		offset = start + Math.ceil(size / 512) * 512;
	}
	throw new Error(`The rg archive holds no ${name}`);
}

/**
 * Writes the rg program of `platform` and its notices into the existing cohort directory `output`,
 * as `rg[.exe]` and `licenses/<notices>`, after checking every pinned digest.
 */
export async function stageRipgrep(platform, output) {
	const target = manifest.targets[platform];
	if (target === undefined) throw new Error(`ripgrep.json pins no rg for ${platform}`);
	if (!path.isAbsolute(output) || !lstatSync(output).isDirectory())
		throw new Error('The rg output must be an existing absolute directory');
	const program = path.join(output, ripgrepFileName(platform));
	const notices = path.join(output, ...RIPGREP_NOTICES.path.split('/'));
	if (existsSync(program) || existsSync(notices))
		throw new Error('Refusing to replace a staged rg');
	const text = readFileSync(path.join(owner, 'licenses', manifest.notices.name));
	if (sha256(text) !== RIPGREP_NOTICES.sha256) throw new Error('The rg notices digest differs');
	const archive = await pinnedArchive();
	const binary = tarEntry(
		gunzipSync(archive, { maxOutputLength: maximumUnpackedBytes }),
		target.source,
	);
	if (sha256(binary) !== target.sha256) throw new Error(`The rg digest differs for ${platform}`);
	writeFileSync(program, binary, { flag: 'wx', mode: 0o700 });
	mkdirSync(path.dirname(notices), { recursive: true });
	writeFileSync(notices, text, { flag: 'wx', mode: 0o600 });
}

if (
	process.argv[1] !== undefined &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const [platformFlag, platform, outputFlag, output] = process.argv.slice(2);
	if (process.argv.length !== 6 || platformFlag !== '--platform' || outputFlag !== '--output')
		throw new Error('Usage: ripgrep.mjs --platform PLATFORM --output EXISTING_ABSOLUTE_DIRECTORY');
	try {
		await stageRipgrep(platform, output);
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 1;
	}
}
