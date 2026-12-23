import type { FileWorkspaceSession } from '../../file-session';

/** What VS Code's Git takes a line for that a conflict left in a file. */
const MARKER = /^<{7}\s|^={7}$|^>{7}\s/u;
const LINE_BREAK = /\r\n|\r|\n/u;

/** A file past this size is taken to hold conflicts rather than read for their markers. */
const READ_LIMIT = 50 * 1024 * 1024;

/** Whether a file still has the lines a conflict left in it. */
export async function holdsConflictMarkers(
	{ content }: Pick<FileWorkspaceSession, 'content'>,
	path: string,
	signal: AbortSignal,
): Promise<boolean> {
	const read = await content.read(
		{ forceText: true, limit: READ_LIMIT, mode: 'text', path },
		signal,
	);
	// A file that cannot be read may hold markers, unless it is gone.
	if (read.kind === 'error') return read.error.code !== 'not-found';
	const { value } = read;
	return value.kind === 'text' && value.text.split(LINE_BREAK).some((line) => MARKER.test(line));
}
