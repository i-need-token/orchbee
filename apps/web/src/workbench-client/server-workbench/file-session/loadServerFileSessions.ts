import type { FileSessionPort } from '../../../file-session';
import type { ServerFileSessionOptions } from './ServerFileSessionPort';

/** File sessions over one Server connection; disposing them closes the sessions they opened. */
interface ServerFileSessions extends FileSessionPort {
	dispose(): void;
}

/** Opens file sessions over one Server connection. */
export type OpenServerFileSessions = (options: ServerFileSessionOptions) => ServerFileSessions;

/**
 * The Server file sessions' only entry. They and the files contract load as their own chunk where a
 * window offers the File Bar, so a release build never evaluates them.
 */
export function loadServerFileSessions(): Promise<OpenServerFileSessions> {
	return import('./ServerFileSessionPort').then(
		({ ServerFileSessionPort }) =>
			(options) =>
				new ServerFileSessionPort(options),
	);
}
