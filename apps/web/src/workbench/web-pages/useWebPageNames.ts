import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';

import {
	panelContentTitle,
	webPageAddress,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';

/** A question names this many pages and counts the rest, as a Tab close's question names Tabs. */
const NAMED_PAGES = 3;

/**
 * How a question names the web pages it asks about, as those that ask before they are left: each by
 * its Tab's name where the window shows it, else by the title or address Desktop runs it at, the
 * first three and how many more; pages it can name none of, it counts.
 */
export function useWebPageNames(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	webPages: WorkbenchWebPages | undefined,
): (contentIds: readonly string[]) => string {
	const intl = useOrchbeeIntl();
	return useMemoizedFn((contentIds: readonly string[]): string => {
		const names = contentIds.flatMap((contentId) => {
			const place = findWorkbenchWebPage(projectWorkspaceRuntime, contentId);
			if (place !== null) return [panelContentTitle(place.content)];
			const running = webPages?.getSnapshot().pages.get(contentId);
			if (running === undefined) return [];
			if (running.title !== '') return [running.title];
			return running.url === null ? [] : [webPageAddress(running.url)];
		});
		if (names.length === 0) {
			return intl.formatMessage(webPageMessages.leaveUnnamed, { count: contentIds.length });
		}
		const named = names.slice(0, NAMED_PAGES);
		return intl.formatMessage(webPageMessages.leavePages, {
			more: contentIds.length - named.length,
			names: intl.formatList(named, { style: 'narrow', type: 'conjunction' }),
		});
	});
}
