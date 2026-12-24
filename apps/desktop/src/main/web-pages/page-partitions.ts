import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, parse } from 'node:path';

import { app, session, type DownloadItem, type Session, type WebContents } from 'electron';

import { admitsFileName } from '../file-host';

/** The logins a page keeps, as the Workbench names its profile. */
export type DesktopWebPageProfile =
	| { readonly kind: 'default' }
	| { readonly kind: 'named'; readonly profileId: string }
	| { readonly kind: 'temporary'; readonly temporaryId: string };

/** What a page asks the person to allow, as the document's permission bar names it. */
export type DesktopWebPagePermission =
	| 'camera'
	| 'camera-microphone'
	| 'clipboard-read'
	| 'geolocation'
	| 'microphone'
	| 'notifications';

/** One permission the person decides for a page and a site; a page may ask for two at once. */
export type DesktopWebPageGrant =
	| 'camera'
	| 'clipboard-read'
	| 'geolocation'
	| 'microphone'
	| 'notifications';

/** What answers for one page in its session. */
export interface DesktopWebPageSessionClient {
	/** Whether the person sees the page, which it must for anything to be asked or granted. */
	shown(): boolean;
	/** Asks the person, answering at once when they decided before. */
	askPermission(
		grants: readonly DesktopWebPageGrant[],
		origin: string,
		answer: (granted: boolean) => void,
	): void;
	/** Whether the person allowed `grant` for `origin` on this page. */
	allows(grant: DesktopWebPageGrant, origin: string): boolean;
	/** A download of the page started into `path`. */
	downloadStarted(item: DownloadItem, path: string): void;
}

/** The page each of the pages' `WebContents` belongs to, by its id. */
const clients = new Map<number, DesktopWebPageSessionClient>();
/** The sessions whose handlers are in place; Electron keeps a session for the life of the process. */
const prepared = new WeakSet<Session>();
/** The paths of downloads still running, which a new download's name avoids as it avoids files. */
const runningDownloads = new Set<string>();
/**
 * The certificates the person accepted, each for one partition, one host and one error, as Chrome
 * keeps them: until Desktop quits.
 */
const acceptedCertificates = new Set<string>();

/** How Electron's name for a partition it keeps on disk starts. */
const KEPT = 'persist:';

function digest(value: string): string {
	return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function loginsOf(profile: DesktopWebPageProfile): string {
	switch (profile.kind) {
		case 'default':
			return 'default';
		case 'named':
			return `named\n${profile.profileId}`;
		case 'temporary':
			return `temporary\n${profile.temporaryId}`;
	}
}

/**
 * The partition of a page: one for each Session, profile and machine, so the same site keeps separate
 * logins for each of them, and a Temporary instance's only in memory. A Session's name is compared
 * without regard to case. Its parts are digests, so the folder Electron keeps for it stays short,
 * and every partition of one Session, or of one of its profiles, shares the beginning of its name.
 */
export function pagePartition(
	sessionName: string,
	profile: DesktopWebPageProfile,
	machine: string,
): string {
	const name = `${profileName(sessionName, profile)}${digest(`machine\n${machine}`)}`;
	return profile.kind === 'temporary' ? name : `${KEPT}${name}`;
}

/** The beginning of the name of every machine's partition of `profile` in Session `sessionName`. */
function profileName(sessionName: string, profile: DesktopWebPageProfile): string {
	return `page-${digest(`session\n${sessionName.toLowerCase()}`)}-${digest(loginsOf(profile))}-`;
}

/**
 * Chromium's own user agent: Electron's default adds the application's name and Electron's, which
 * tell every site the person uses Orchbee and lead some sites to refuse to sign them in.
 */
function chromeUserAgent(): string {
	return app.userAgentFallback
		.replace(/\(KHTML, like Gecko\) .*?Chrome\//u, '(KHTML, like Gecko) Chrome/')
		.replace(/ Electron\/\S+/u, '');
}

/**
 * Whether a page may be given this computer's location. On macOS it is refused: Electron never asks
 * the system for Orchbee's own permission, and a page allowed one would wait without an answer
 * instead of asking for a place.
 */
const GIVES_LOCATION = process.platform !== 'darwin';

function originOf(address: string | undefined): string | null {
	if (address === undefined) return null;
	try {
		const { origin, protocol } = new URL(address);
		return protocol === 'http:' || protocol === 'https:' ? origin : null;
	} catch {
		return null;
	}
}

/** What a request for `permission` asks the person, or null for what no page is given. */
function grantsOf(
	permission: string,
	mediaTypes: readonly string[] | undefined,
): readonly DesktopWebPageGrant[] | 'shown' | null {
	switch (permission) {
		case 'media': {
			const grants: DesktopWebPageGrant[] = [];
			if (mediaTypes?.includes('video') === true) grants.push('camera');
			if (mediaTypes?.includes('audio') === true) grants.push('microphone');
			return grants.length === 0 ? null : grants;
		}
		case 'geolocation':
			return GIVES_LOCATION ? [permission] : null;
		case 'clipboard-read':
		case 'notifications':
			return [permission];
		// Chrome lets a page the person uses write to the clipboard without asking.
		case 'clipboard-sanitized-write':
			return 'shown';
		default:
			return null;
	}
}

/** The grant a permission check asks about, or null for what no page is given. */
function checkedGrant(
	permission: string,
	mediaType: string | undefined,
): DesktopWebPageGrant | 'shown' | null {
	switch (permission) {
		case 'media':
			if (mediaType === 'video') return 'camera';
			return mediaType === 'audio' ? 'microphone' : null;
		case 'geolocation':
			return GIVES_LOCATION ? permission : null;
		case 'clipboard-read':
		case 'notifications':
			return permission;
		case 'clipboard-sanitized-write':
			return 'shown';
		default:
			return null;
	}
}

/**
 * This computer's Downloads folder, made again when it is gone, which the system then names no path
 * for. A Linux without one of its own names the home folder instead, where, as in Chrome, a file goes
 * to `Downloads` in it. One that cannot be made fails the download, which the page's line says.
 */
function downloadsFolder(): string {
	const home = app.getPath('home');
	let folder = home;
	try {
		folder = app.getPath('downloads');
	} catch {
		// It is gone, so it is made where a system has it.
	}
	if (folder === home) folder = join(home, 'Downloads');
	try {
		mkdirSync(folder, { recursive: true });
	} catch {
		// The download then finds no folder to go to.
	}
	return folder;
}

/**
 * Where a download goes: this computer's Downloads folder, under the page's name for it, numbered
 * as Chrome numbers one whose name a file or another running download already takes.
 */
function downloadPath(suggested: string): string {
	const folder = downloadsFolder();
	const name = admitsFileName(basename(suggested)) ? basename(suggested) : 'download';
	const { ext, name: stem } = parse(name);
	for (let number = 0; number < 10_000; number += 1) {
		const candidate = join(folder, number === 0 ? name : `${stem} (${number})${ext}`);
		if (!runningDownloads.has(candidate) && !existsSync(candidate)) return candidate;
	}
	return join(folder, `${stem} (${Date.now()})${ext}`);
}

/**
 * Puts the pages' rules in place on a partition's session once: nothing is granted but what the
 * person allows for a page that shows, no device is chosen, no spellchecker dictionary is
 * downloaded, every download goes to this computer's Downloads folder, and sites see Chromium's own
 * user agent.
 */
function prepare(pages: Session): void {
	pages.setSpellCheckerEnabled(false);
	pages.setUserAgent(chromeUserAgent());
	pages.setPermissionRequestHandler((contents, permission, answer, details) => {
		const client = clients.get(contents.id);
		const origin = originOf(details.requestingUrl);
		const grants = grantsOf(permission, 'mediaTypes' in details ? details.mediaTypes : undefined);
		if (client === undefined || origin === null || grants === null) answer(false);
		else if (grants === 'shown') answer(client.shown());
		else client.askPermission(grants, origin, answer);
	});
	pages.setPermissionCheckHandler((contents, permission, requestingOrigin, details) => {
		const client = contents === null ? undefined : clients.get(contents.id);
		const origin = originOf(requestingOrigin);
		const grant = checkedGrant(permission, details.mediaType);
		if (client === undefined || origin === null || grant === null) return false;
		return grant === 'shown' ? client.shown() : client.allows(grant, origin);
	});
	pages.setDevicePermissionHandler(() => false);
	pages.on('select-hid-device', (event, _details, answer) => {
		event.preventDefault();
		answer();
	});
	pages.on('select-serial-port', (event, _ports, _contents, answer) => {
		event.preventDefault();
		answer('');
	});
	pages.on('select-usb-device', (event, _details, answer) => {
		event.preventDefault();
		answer();
	});
	pages.on('will-download', (_event, item, contents) => {
		const path = downloadPath(item.getFilename());
		item.setSavePath(path);
		runningDownloads.add(path);
		item.once('done', () => runningDownloads.delete(path));
		clients.get(contents.id)?.downloadStarted(item, path);
	});
}

/** The session of a partition, with the pages' rules in place. */
export function pageSession(partition: string): Session {
	const pages = session.fromPartition(partition);
	if (!prepared.has(pages)) {
		// A new Session of the same name counts its profiles from the start again, so a deleted one's
		// partition can be another's now.
		if (isKept(partition)) rmSync(discardMark(partition), { force: true });
		prepare(pages);
		prepared.add(pages);
	}
	return pages;
}

/** Lets `client` answer for `contents` in its session until what this returns runs. */
export function answerForPage(
	contents: WebContents,
	client: DesktopWebPageSessionClient,
): () => void {
	const id = contents.id;
	clients.set(id, client);
	return () => {
		if (clients.get(id) === client) clients.delete(id);
	};
}

/** Whether the person accepted this certificate, with this error, for this host in this partition. */
export function acceptsCertificate(
	partition: string,
	host: string,
	fingerprint: string,
	error: string,
): boolean {
	return acceptedCertificates.has(`${partition}\n${host}\n${fingerprint}\n${error}`);
}

export function acceptCertificate(
	partition: string,
	host: string,
	fingerprint: string,
	error: string,
): void {
	acceptedCertificates.add(`${partition}\n${host}\n${fingerprint}\n${error}`);
}

/** Leaves nothing of a partition's logins: its cookies, its sites' storage, its cache. */
export async function clearPartition(partition: string): Promise<void> {
	const pages = pageSession(partition);
	for (const key of acceptedCertificates) {
		if (key.startsWith(`${partition}\n`)) acceptedCertificates.delete(key);
	}
	await Promise.all([pages.clearStorageData(), pages.clearCache(), pages.clearAuthCache()]);
}

/** Where Electron keeps the partitions that are not only in memory, each in a folder of its name. */
function partitionsFolder(): string {
	return join(app.getPath('userData'), 'Partitions');
}

/** Whether Electron keeps a partition on disk. */
function isKept(partition: string): boolean {
	return partition.startsWith(KEPT);
}

/** The file that says the next start removes a partition's folder. */
function discardMark(partition: string): string {
	return join(partitionsFolder(), partition.slice(KEPT.length), 'orchbee-discarded');
}

/**
 * Clears the logins of `profile` in Session `sessionName` on every machine: the partitions Electron
 * keeps on disk, which hold the machines its pages used before, and the ones open now. It answers
 * them.
 */
export async function clearProfilePartitions(
	sessionName: string,
	profile: Exclude<DesktopWebPageProfile, { readonly kind: 'temporary' }>,
	open: Iterable<string>,
): Promise<readonly string[]> {
	const prefix = profileName(sessionName, profile);
	const partitions = new Set(
		[...open].filter((partition) => partition.startsWith(`${KEPT}${prefix}`)),
	);
	const kept = await readdir(partitionsFolder()).catch(() => []);
	for (const name of kept) if (name.startsWith(prefix)) partitions.add(`${KEPT}${name}`);
	await Promise.all([...partitions].map((partition) => clearPartition(partition)));
	return [...partitions];
}

/**
 * Clears the logins of a deleted profile and has the next start remove its folders, which Electron
 * holds open until Desktop ends.
 */
export async function discardProfilePartitions(
	...profile: Parameters<typeof clearProfilePartitions>
): Promise<void> {
	const partitions = await clearProfilePartitions(...profile);
	await Promise.all(partitions.map((partition) => discard(partition)));
}

/** A folder that cannot be marked stays, with no logins in it. */
async function discard(partition: string): Promise<void> {
	await writeFile(discardMark(partition), '').catch(() => undefined);
}

/** Removes the folders deleted profiles left, before any page opens a partition. */
export async function removeDiscardedPartitions(): Promise<void> {
	const kept = await readdir(partitionsFolder()).catch(() => []);
	await Promise.all(
		kept
			.map((name) => `${KEPT}${name}`)
			.filter((partition) => existsSync(discardMark(partition)))
			.map((partition) =>
				// One that cannot be removed whole is tried again at the next start.
				rm(dirname(discardMark(partition)), { recursive: true }).catch(() => discard(partition)),
			),
	);
}
