import type { ProjectedTerminalFileLinkTarget } from '@orchbee/terminal';

import { linkedAddress, pathToCopy, type LinkBarKind } from '../../link-bar';
import type { ProjectedTerminalLinkCopier } from '../projected-terminal-actions';

/** What a terminal's link names, and the text that copying it gives. */
interface TerminalLinkText {
	readonly kind: LinkBarKind;
	/** Reads the text, once the person asks for the copy. */
	readonly read: () => Promise<string>;
}

/**
 * What a link to `target` names: an address, or a file by its whole path, which `wholePath` starts
 * to look for here, so that it mostly is there once the text is read.
 */
export function terminalLinkText(
	target: Parameters<ProjectedTerminalLinkCopier>[0],
	wholePath: ((target: ProjectedTerminalFileLinkTarget) => Promise<string | null>) | undefined,
): TerminalLinkText {
	if (target.kind === 'file') {
		const { kind, path } = target;
		const finding = wholePath?.({ kind, path }) ?? Promise.resolve(null);
		return { kind, read: pathToCopy(path, finding) };
	}
	const { kind, text } = linkedAddress(target.url);
	return { kind, read: () => Promise.resolve(text) };
}
