import type { ReactNode, RefObject } from 'react';

import {
	automaticNavigationIconColor,
	type NavigationIconChoice,
} from '../../../../../navigation-icon';
import {
	NavigationIconPicker,
	type NavigationIconPickerMessages,
} from '../../../../../navigation-icon-picker';
import type { ProjectWorkspaceState } from '../../../../../project-workspace';
import type { WorkbenchNavigationIconTarget } from '../../../../types/workbench-navigation-icons';
import type { SidebarNavigationIcons } from '../../types/workbench-sidebar-types';

/**
 * How far the chooser stands from its row: past the row's 8px to the Sidebar's edge and the sheet's
 * 2px inset, then 8px into the sheet, so that its edge and the sheet's read as two.
 */
const ROW_GAP = 18;

/** The list item of a Project or a Workspace in the sidebar, by the identifier it is marked with. */
function listItem(root: HTMLElement | null, attribute: string, id: string): Element | null {
	const items = root?.querySelectorAll(`[${attribute}]`) ?? [];
	return [...items].find((item) => item.getAttribute(attribute) === id) ?? null;
}

interface SidebarNavigationIconChooserProps {
	readonly choose: (
		target: WorkbenchNavigationIconTarget,
		choice: NavigationIconChoice | null,
	) => void;
	readonly icons: SidebarNavigationIcons;
	readonly messages: NavigationIconPickerMessages;
	/** The sidebar, in which the chooser finds the row it opens beside. */
	readonly root: RefObject<HTMLElement | null>;
	readonly state: ProjectWorkspaceState;
	readonly target: WorkbenchNavigationIconTarget;
}

/**
 * The chooser of one Project's or Workspace's icon, beside its row in the sidebar. Until it has a
 * picture, a Workspace in a Project shows the letters of its name, one outside a Project the folder,
 * and a Project no icon. Nothing shows once the Project or Workspace is gone.
 */
export function SidebarNavigationIconChooser({
	choose,
	icons,
	messages,
	root,
	state,
	target,
}: SidebarNavigationIconChooserProps): ReactNode {
	const { choices, closeChooser } = icons;
	if (target.kind === 'project') {
		const project = state.projects.find((each) => each.id === target.projectId);
		if (project === undefined) return null;
		const item = (): Element | null => listItem(root.current, 'data-project-id', project.id);
		return (
			<NavigationIconPicker
				anchor={() => item()?.querySelector(':scope > [data-navigation-icon-row]') ?? null}
				anchorGap={ROW_GAP}
				automaticColor={automaticNavigationIconColor(project.id)}
				choice={choices.projects[project.id]}
				messages={messages}
				name={project.name}
				returnFocus={() => item()?.querySelector<HTMLElement>('[data-sidebar-nav]') ?? null}
				unchosen='none'
				onChoose={(choice) => choose(target, choice)}
				onClose={closeChooser}
			/>
		);
	}
	const workspace = state.workspaces.find((each) => each.id === target.workspaceId);
	if (workspace === undefined) return null;
	const item = (): Element | null => listItem(root.current, 'data-workspace-id', workspace.id);
	return (
		<NavigationIconPicker
			anchor={() => item()?.querySelector('[data-navigation-icon-row]') ?? null}
			anchorGap={ROW_GAP}
			automaticColor={automaticNavigationIconColor(workspace.id)}
			choice={choices.workspaces[workspace.id]}
			messages={messages}
			name={workspace.name}
			returnFocus={() => item()?.querySelector<HTMLElement>('[data-sidebar-nav]') ?? null}
			unchosen={workspace.projectId === null ? 'folder' : 'letters'}
			onChoose={(choice) => choose(target, choice)}
			onClose={closeChooser}
		/>
	);
}
