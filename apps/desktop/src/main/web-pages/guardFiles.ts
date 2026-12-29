import type { Session } from 'electron';

import { electronGrantsFilePrivileges, electronProgramPath } from '../../distribution';
import type { DesktopDiagnosticRecorder } from '../diagnostics';
import { mayReadFile } from './mayReadFile';

let contained: Promise<boolean> | undefined;

/** Whether the script of a file's page can read no other file in the program Desktop runs as. */
function containsFiles(recordEvent: DesktopDiagnosticRecorder): Promise<boolean> {
	contained ??= electronGrantsFilePrivileges(
		electronProgramPath(process.execPath, process.platform),
	).then(
		(grants) => {
			if (grants) recordEvent('warning', 'web-page-files-privileged');
			return !grants;
		},
		() => {
			recordEvent('warning', 'web-page-files-unchecked');
			return false;
		},
	);
	return contained;
}

const guarded = new WeakMap<Session, Promise<void>>();

/**
 * Makes the session of a partition's pages ready for one that shows a file, before the first loads:
 * from then on every request for a file, of a page, a frame, a worker or what they load, passes
 * `mayReadFile`, and none does where Desktop's own program would let a file's page read other files.
 * The session of a remote machine's pages (`here` false) reads no file of this computer. A session
 * that shows only the web gets no such listener, which would take each of its requests through Main.
 */
export function guardFiles(
	pages: Session,
	here: boolean,
	recordEvent: DesktopDiagnosticRecorder,
): Promise<void> {
	let ready = guarded.get(pages);
	if (ready === undefined) {
		ready = containsFiles(recordEvent).then((contains) => {
			const reads = here && contains;
			// The pattern takes addresses with a host too.
			pages.webRequest.onBeforeRequest({ urls: ['file:///*'] }, (details, answer) => {
				answer({ cancel: !reads || !mayReadFile(details) });
			});
		});
		guarded.set(pages, ready);
	}
	return ready;
}
