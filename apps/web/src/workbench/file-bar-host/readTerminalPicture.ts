import { fileDataUrl, imagePreviewMimeType } from '../../code-editor';
import { readFileSnapshot, type FileSessionRegistry } from '../../file-session';
import { findLinkFile } from './findLinkFile';
import { isRelativeLinkPath, machineHome, terminalLinkPaths } from './terminal-link-paths';
import type { TerminalFileLinkPlace } from './TerminalFileLinkProbe';

/** The largest picture a conversation shows by itself; a larger one opens as any other file. */
const MOST_BYTES = 32 * 1024 * 1024;
/** How long a picture may take to read before its name shows in its place. */
const READ_MS = 30_000;

/**
 * A picture the conversation of a terminal's Agent names, as a `data:` URL; null where it cannot be
 * read or is no picture. Its path names it as a link in the terminal would. One past the Workspace's
 * boundary is read only where `granted`, by the grant that following a link gives, which ends with
 * the read.
 */
export async function readTerminalPicture(
	sessions: FileSessionRegistry,
	place: TerminalFileLinkPlace,
	path: string,
	granted: boolean,
): Promise<string | null> {
	const mimeType = imagePreviewMimeType(path);
	if (mimeType === undefined) return null;
	const signal = AbortSignal.timeout(READ_MS);
	const standing = isRelativeLinkPath(path)
		? place.terminalDirectory().catch(() => null)
		: Promise.resolve(null);
	const hold = sessions.hold(place.workspaceId, place.terminal);
	const { session } = hold;
	// The picture past the boundary that the lookup granted, which it holds until it is read.
	let lookedUp: string | null = null;
	try {
		const snapshot = await readFileSnapshot(session, signal);
		if (snapshot === null) return null;
		const { root, rules } = snapshot;
		const paths = await terminalLinkPaths(path.replaceAll('\\', '/'), {
			home: () => machineHome(session, signal),
			root: root.state === 'present' ? root.path : null,
			rules,
			standing,
		});
		if (paths === null || paths.length === 0) return null;
		const found = await findLinkFile(session, paths, signal, granted);
		if (found.kind === 'missed') return null;
		if (found.granted) lookedUp = found.path;
		const read = await session.content.read(
			{ limit: MOST_BYTES, mode: 'bytes', path: found.path },
			signal,
		);
		if (read.kind === 'error' || read.value.kind !== 'bytes') return null;
		return await fileDataUrl(read.value.bytes, mimeType);
	} finally {
		if (lookedUp !== null) session.grants.ungrant([lookedUp]);
		hold.release();
	}
}
