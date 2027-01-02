import type { IntlShape } from '@orchbee/i18n';
import type {
	ProjectedTerminalFileLinkTarget,
	ProjectedTerminalLinkAction,
} from '@orchbee/terminal';

import { showLinkBar, type LinkBarKind } from '../../link-bar';
import type { ProjectedTerminalWebLinks } from '../projected-terminal-actions';
import { terminalLinkText } from './terminalLinkText';

/** What the bar of a terminal's link has the window do. */
interface ProjectedTerminalLinkEffects {
	/** Copies what a link names; false where it could not, which the terminal says. */
	readonly copy: (text: string, kind: LinkBarKind) => Promise<boolean>;
	/** The other way a web address opens; absent in a window that shows no pages, which has one way. */
	readonly web?:
		| {
				readonly openOtherWay: () => void;
				readonly otherWay: ProjectedTerminalWebLinks['otherWay'];
		  }
		| undefined;
	/** The whole path of the file a link names; null where it cannot be told, and absent where nothing can. */
	readonly wholePath?:
		| ((target: ProjectedTerminalFileLinkTarget) => Promise<string | null>)
		| undefined;
}

/**
 * Shows the bar of the terminal's link a click chose. The keys stay with the terminal, which the
 * bar's items are pressed beside.
 */
export function showProjectedTerminalLinkAction(
	{ anchor, dismiss, macOS, open, root, signal, target }: ProjectedTerminalLinkAction,
	intl: IntlShape,
	{ copy, web, wholePath }: ProjectedTerminalLinkEffects,
): void {
	const { kind, read } = terminalLinkText(target, wholePath);
	showLinkBar({
		anchor,
		copy: async () => copy(await read(), kind),
		dismiss,
		giveKeysBack: null,
		intl,
		kind,
		link: null,
		modifier: macOS ? '⌘' : 'Ctrl',
		open,
		otherWay:
			web !== undefined && target.kind === 'url' && /^https?:/iu.test(target.url)
				? { ...web.otherWay(target.url), open: web.openOtherWay }
				: null,
		root,
		signal,
	});
}
