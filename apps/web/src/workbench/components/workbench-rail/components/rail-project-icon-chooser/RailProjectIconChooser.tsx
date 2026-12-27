import type * as React from 'react';

import { automaticNavigationIconColor } from '../../../../../navigation-icon';
import {
	NavigationIconPicker,
	type NavigationIconPickerMessages,
} from '../../../../../navigation-icon-picker';
import type { WorkbenchProject } from '../../../../../project-workspace';
import type {
	WorkbenchNavigationIconChoices,
	WorkbenchNavigationIcons,
} from '../../../../types/workbench-navigation-icons';

/**
 * How far the chooser stands from its tile: past the tile's 6px to the rail's edge and the sheet's
 * 2px inset, then 8px into the sheet, so that its edge and the sheet's read as two.
 */
const TILE_GAP = 16;

interface RailProjectIconChooserProps {
	readonly choices: WorkbenchNavigationIconChoices;
	readonly choose: WorkbenchNavigationIcons['choose'];
	readonly listReference: React.RefObject<HTMLElement | null>;
	readonly messages: NavigationIconPickerMessages;
	readonly onClose: () => void;
	readonly project: WorkbenchProject;
}

/** The chooser of a Project's icon beside its tile, as the one its heading in the Sidebar opens. */
export function RailProjectIconChooser({
	choices,
	choose,
	listReference,
	messages,
	onClose,
	project,
}: RailProjectIconChooserProps): React.ReactNode {
	const tile = (): HTMLElement | null => {
		const tiles = listReference.current?.querySelectorAll<HTMLElement>('[data-rail-project]') ?? [];
		return [...tiles].find((each) => each.getAttribute('data-rail-project') === project.id) ?? null;
	};
	return (
		<NavigationIconPicker
			anchor={tile}
			anchorGap={TILE_GAP}
			automaticColor={automaticNavigationIconColor(project.id)}
			choice={choices.projects[project.id]}
			messages={messages}
			name={project.name}
			returnFocus={tile}
			unchosen='none'
			onChoose={(choice) => choose({ kind: 'project', projectId: project.id }, choice)}
			onClose={onClose}
		/>
	);
}
