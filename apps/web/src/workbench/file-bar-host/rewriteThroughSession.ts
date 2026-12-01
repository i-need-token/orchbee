import type { CodeEditorSaveOptions } from '../../code-editor';
import { fileRequestId, type FileError, type FileSessionHold } from '../../file-session';

/**
 * Why the session of a Workspace that is gone writes a file it had open no longer: the backend that
 * had it open is gone too, as after a crash, a lost connection or a reload of the window.
 */
const REFUSED: ReadonlySet<FileError['code']> = new Set(['denied', 'outside-scope']);

/**
 * How a save writes a file whose Workspace is gone once its own session cannot: through another
 * Workspace's, on the same machine, which admits the file as it does a Save As's destination, since
 * the person asked for this save. `hold` answers null where no Workspace is left.
 */
export function rewriteThroughSession(
	path: string,
	hold: () => FileSessionHold | null,
): NonNullable<CodeEditorSaveOptions['rewrite']> {
	return async (request, refusal, signal) => {
		const held = REFUSED.has(refusal.code) ? hold() : null;
		if (held === null) return null;
		const { content, grants } = held.session;
		try {
			const granted = await grants.grant(path, 'save-as', signal);
			if (granted.kind === 'error') return granted;
			try {
				return await content.write({ ...request, path, requestId: fileRequestId() }, signal);
			} finally {
				grants.ungrant([path]);
			}
		} finally {
			held.release();
		}
	};
}
