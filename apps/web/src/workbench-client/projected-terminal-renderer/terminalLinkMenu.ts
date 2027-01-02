import type { ProjectedTerminalLinkOpenRequest } from '@orchbee/terminal';
import type { ProductIconName } from '@orchbee/ui/components';

import { LINK_WORDS } from '../../link-bar';
import type { WorkbenchTerminalActionContextProvider } from '../../workbench';
import {
	PROJECTED_TERMINAL_ACTION_IDS,
	type ProjectedTerminalWebLinks,
} from '../projected-terminal-actions';
import { terminalLinkText } from './terminalLinkText';

interface TerminalLinkMenuOptions {
	readonly webLinks: ProjectedTerminalWebLinks | undefined;
	readonly wholePath: Parameters<typeof terminalLinkText>[1];
}

/**
 * What a menu on a terminal's link does with it: opens it the main way or copies it, each in the
 * link's own words, so that nobody takes the one for the other.
 */
export function terminalLinkMenu(
	link: ProjectedTerminalLinkOpenRequest,
	{ webLinks, wholePath }: TerminalLinkMenuOptions,
): Pick<
	Extract<
		ReturnType<WorkbenchTerminalActionContextProvider['capture']>,
		{ readonly kind: 'product' }
	>,
	'actionInputs' | 'actionLooks'
> {
	const { copyLink, openLink } = PROJECTED_TERMINAL_ACTION_IDS;
	const { target } = link;
	// Asked as the menu comes, as the bar asks, so that a file's whole path is mostly found by the press.
	const { kind } = terminalLinkText(target, wholePath);
	const { copy, open } = LINK_WORDS[kind];
	let icon: ProductIconName = 'link-external';
	if (target.kind === 'file') icon = 'go-to-file';
	else if (kind === 'web' && webLinks?.otherWay(target.url).kind === 'system-browser') {
		icon = 'globe';
	}
	return {
		actionInputs: { [copyLink]: link, [openLink]: link },
		actionLooks: {
			[copyLink]: { icon: 'copy', title: copy },
			[openLink]: { icon, title: open },
		},
	};
}
