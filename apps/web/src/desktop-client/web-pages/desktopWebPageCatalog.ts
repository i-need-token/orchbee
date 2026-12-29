import {
	panelContent,
	type WorkbenchPanelNode,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import type { DesktopWebPageCatalogEntry } from './DesktopWebPagesClient';

function collectPages(node: WorkbenchPanelNode, pages: DesktopWebPageCatalogEntry[]): void {
	if (node.kind === 'split') {
		for (const { node: child } of node.children) collectPages(child, pages);
		return;
	}
	const content = panelContent(node);
	if (content.kind !== 'web') return;
	const { contentId, machine, profile } = content;
	const url = content.url ?? content.fileUrl;
	pages.push({
		contentId,
		machine,
		profile: profile.kind === 'default' ? { kind: 'default' } : { ...profile },
		...(url === undefined ? {} : { url }),
	});
}

/** Every web content of the Session, as Main runs it: in every Area, docked or floating. */
export function desktopWebPageCatalog(snapshot: WorkbenchSnapshot): DesktopWebPageCatalogEntry[] {
	const pages: DesktopWebPageCatalogEntry[] = [];
	for (const terminalContext of snapshot.terminalContexts) {
		for (const tab of terminalContext.tabs) collectPages(tab.root, pages);
	}
	return pages;
}
