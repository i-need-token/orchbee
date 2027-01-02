import { revealSidebarRow } from './revealSidebarRow';

/**
 * Brings a Project without Workspaces into view and gives its New Workspace the keyboard; whether the
 * Sidebar shows it.
 */
export function focusSidebarProject(projectId: string): boolean {
	const list = document.querySelector<HTMLElement>('[data-slot="workbench-sidebar-list"]');
	const row = list?.querySelector<HTMLElement>(
		`[data-project-id="${CSS.escape(projectId)}"] [data-sidebar-nav="new-workspace"]`,
	);
	if (list === null || row === null || row === undefined) return false;
	row.focus({ preventScroll: true });
	revealSidebarRow(list, row);
	return true;
}
