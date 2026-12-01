import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import {
	ViewSectionHeader,
	ViewSectionTool,
	ViewSectionViewsTool,
	type ViewSectionDisclosure,
	type ViewSectionViews,
} from '../../../view-section';

interface ExplorerHeaderProps {
	/** Whether a folder is expanded for Collapse Folders in Explorer to collapse. */
	readonly canCollapse: boolean;
	/** Whether New File and New Folder can add an item, as a session that may change files can. */
	readonly canCreate: boolean;
	/** Whether Refresh Explorer can list the tree again, which it cannot while a find filters it. */
	readonly canRefresh: boolean;
	/** Null while the Explorer is the view's only section, as VS Code merges the only view's header. */
	readonly disclosure: ViewSectionDisclosure | null;
	/** What VS Code titles the root: its folder's name, as the machine spells it, or its view's. */
	readonly name: string;
	readonly onCollapse: () => void;
	readonly onNewFile: () => void;
	readonly onNewFolder: () => void;
	readonly onRefresh: () => void;
	/** The root's whole path, which the title's tooltip shows; none while there is no root. */
	readonly path: string | undefined;
	/** The container's views, which the header's menus show and hide. */
	readonly views: ViewSectionViews;
}

/**
 * The Explorer's section header, VS Code's pane title with the root's name, and its title Actions,
 * which show while the pointer or focus is in the Explorer, the container's own last.
 */
export function ExplorerHeader({
	canCollapse,
	canCreate,
	canRefresh,
	disclosure,
	name,
	onCollapse,
	onNewFile,
	onNewFolder,
	onRefresh,
	path,
	views,
}: ExplorerHeaderProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ViewSectionHeader
			disclosure={disclosure}
			label={intl.formatMessage(fileExplorerMessages.section, { name })}
			title={name}
			tooltip={path}
			views={views}
		>
			<ViewSectionTool
				disabled={!canCreate}
				icon='new-file'
				label={intl.formatMessage(fileExplorerMessages.newFile)}
				onPress={onNewFile}
			/>
			<ViewSectionTool
				disabled={!canCreate}
				icon='new-folder'
				label={intl.formatMessage(fileExplorerMessages.newFolder)}
				onPress={onNewFolder}
			/>
			<ViewSectionTool
				disabled={!canRefresh}
				icon='refresh'
				label={intl.formatMessage(fileExplorerMessages.refresh)}
				onPress={onRefresh}
			/>
			<ViewSectionTool
				disabled={!canCollapse}
				icon='collapse-all'
				label={intl.formatMessage(fileExplorerMessages.collapse)}
				onPress={onCollapse}
			/>
			<ViewSectionViewsTool toggles={views.toggles} />
		</ViewSectionHeader>
	);
}
