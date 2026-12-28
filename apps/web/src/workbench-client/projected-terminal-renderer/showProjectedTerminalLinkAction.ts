import type { IntlShape } from '@orchbee/i18n';
import type {
	ProjectedTerminalFileLinkTarget,
	ProjectedTerminalLinkAction,
} from '@orchbee/terminal';

import { linkedAddress, pathToCopy, showLinkBar, type LinkBarKind } from '../../link-bar';
import type { ProjectedTerminalWebLinks } from '../projected-terminal-actions';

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
	const bar = {
		anchor,
		dismiss,
		giveKeysBack: null,
		intl,
		link: null,
		modifier: macOS ? '⌘' : 'Ctrl',
		open,
		root,
		signal,
	} as const;
	if (target.kind === 'file') {
		const path = pathToCopy(target.path, wholePath?.(target) ?? Promise.resolve(null));
		showLinkBar({
			...bar,
			copy: async () => copy(await path(), 'file'),
			kind: 'file',
			otherWay: null,
		});
		return;
	}
	const { url } = target;
	const { kind, text } = linkedAddress(url);
	showLinkBar({
		...bar,
		copy: () => copy(text, kind),
		kind,
		otherWay:
			web !== undefined && /^https?:/iu.test(url)
				? { ...web.otherWay(url), open: web.openOtherWay }
				: null,
	});
}
