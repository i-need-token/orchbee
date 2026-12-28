import type { OrchbeeLocale } from '@orchbee/i18n';

import { readFileLook, type FileLinkLines, type FileLook } from '../../file-hover';
import {
	filePathName,
	filePathParent,
	readFileSnapshot,
	relativeFilePath,
	type FileSessionRegistry,
} from '../../file-session';
import { findLinkFile } from './findLinkFile';
import type { TerminalFileLinkPlace } from './TerminalFileLinkProbe';

/** The file a link in a terminal names, as `TerminalFileLinkProbe` found it. */
interface LinkedFile {
	/** The lines the link names; null for none. */
	readonly lines: FileLinkLines | null;
	/** Its whole path, as its machine writes it. */
	readonly path: string;
}

/**
 * Looks into the file of a link the pointer or the keys rest on, from the files that following the
 * link opens it from. One past the Workspace's boundary is read by the grant that following the link
 * gives, which ends with the look. `show` gets what is in the file as soon as something of it is there
 * to see; a file that is gone or cannot be read gives nothing.
 *
 * The File Bar host loads this module as its own chunk the first time a link is rested on.
 */
export async function lookIntoTerminalFile(
	sessions: FileSessionRegistry,
	place: Pick<TerminalFileLinkPlace, 'terminal' | 'workspaceId'>,
	{ lines, path }: LinkedFile,
	locale: OrchbeeLocale,
	show: (look: FileLook) => void,
	signal: AbortSignal,
): Promise<void> {
	const hold = sessions.hold(place.workspaceId, place.terminal);
	const { session } = hold;
	// The file past the boundary that the lookup granted, which it holds until it has looked.
	let lookedUp: string | null = null;
	try {
		const snapshot = await readFileSnapshot(session, signal);
		if (snapshot === null) return;
		const { root, rules } = snapshot;
		const found = await findLinkFile(session, [path], signal);
		if (found.kind === 'missed') return;
		if (found.granted) lookedUp = found.path;
		if (signal.aborted) return;
		const parent = filePathParent(found.path, rules) ?? '';
		const file = {
			folder: root.state === 'present' ? relativeFilePath(parent, root.path, rules) : parent,
			name: filePathName(found.path, rules),
			path: found.path,
		};
		await readFileLook(
			{ content: session.content, lines, locale, path: found.path, size: found.size },
			(content) => show({ ...file, content }),
			signal,
		);
	} finally {
		if (lookedUp !== null) session.grants.ungrant([lookedUp]);
		hold.release();
	}
}
