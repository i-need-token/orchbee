import { defineMessages } from 'react-intl';

import { enUSFileBarMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSFileBarMessages);

/** The File Bar: the column of file views beside the terminal area, never the Sidebar. */
export const fileBarMessages = defineMessages({
	compactItem: message(
		'fileBar.tree.compactItem',
		'Accessible name of one folder in a compact row of a File Bar tree, which joins folders that each hold a single folder, as VS Code’s compact folders do. `name` is the folder’s name and `parents` lists the folders before it in the row, nearest first.',
	),
	explorer: message(
		'fileBar.views.explorer',
		'Name of the File Bar view that browses the active Workspace’s files, as VS Code names its Explorer.',
	),
	float: message(
		'fileBar.actions.float',
		'Item of the File Bar’s Area menu that floats the File Bar in a window over the layout of its Workspace, from where Put back in layout returns it to its side.',
	),
	findClose: message(
		'fileBar.tree.find.close',
		'Accessible name and tooltip of the button that closes the find above a File Bar tree, as VS Code’s tree find widget names it.',
	),
	findFilterMode: message(
		'fileBar.tree.find.filterMode',
		'Accessible name and tooltip of the toggle in a File Bar tree’s find that hides the rows that do not match instead of highlighting the ones that do, as VS Code names its Filter toggle.',
	),
	findFilterPlaceholder: message(
		'fileBar.tree.find.filterPlaceholder',
		'Placeholder of a File Bar tree’s find input while it filters the rows, as VS Code’s tree find widget shows it.',
	),
	findFuzzyMatch: message(
		'fileBar.tree.find.fuzzyMatch',
		'Accessible name and tooltip of the toggle in a File Bar tree’s find that matches the typed characters in order anywhere in a name instead of as one run, as VS Code names its Fuzzy Match toggle.',
	),
	findLabel: message(
		'fileBar.tree.find.label',
		'Accessible name of the find region above a File Bar tree, which finds its rows by name.',
	),
	findNotFound: message(
		'fileBar.tree.find.notFound',
		'Shown under a File Bar tree’s find input when no row matches what was typed, as VS Code’s tree find widget says it.',
	),
	findResults: message(
		'fileBar.tree.find.results',
		'Announced to screen readers after a File Bar tree’s find applies what was typed. `count` is how many items matched.',
	),
	findSearchPlaceholder: message(
		'fileBar.tree.find.searchPlaceholder',
		'Accessible name of a File Bar tree’s find input, and its placeholder while it highlights the matching rows, as VS Code’s tree find widget shows it.',
	),
	focus: message(
		'fileBar.actions.focus',
		'Action that shows the File Bar column and focuses its active view, as VS Code’s Focus into Primary Side Bar.',
	),
	focusOpenEditors: message(
		'fileBar.actions.focusOpenEditors',
		'Action that shows the Explorer’s Open Editors section and focuses its list, as VS Code’s Focus on Open Editors View.',
	),
	hideFileBar: message(
		'fileBar.actions.hide',
		'Label of the button that hides the File Bar column while it shows.',
	),
	hideView: message(
		'fileBar.views.hide',
		'Item of the menu of a File Bar section’s title, such as Open Editors in the Explorer, that hides the section, as VS Code’s Hide of a view. `name` is the section’s name.',
	),
	label: message(
		'fileBar.label',
		'Accessible name of the File Bar column, which holds the Explorer, Search and Source Control views.',
	),
	loadFailed: message(
		'fileBar.loadFailed',
		'Shown in the File Bar column when its views could not be loaded, so it stays empty.',
	),
	menu: message(
		'fileBar.menu',
		'Accessible name and tooltip of the button that ends the File Bar’s row of view toggles and opens its Area menu: Float File Bar or Put back in layout, the move to the other side, and Hide File Bar.',
	),
	machineDeleted: message(
		'fileBar.machineDeleted',
		'Shown in the File Bar column in place of its views when the machine the active Workspace runs on was deleted from the saved machines, so its files cannot be shown.',
	),
	machineDeletedMove: message(
		'fileBar.machineDeleted.move',
		'Button under the File Bar’s line that says the active Workspace’s machine was deleted. It opens the Workspace’s Change machine list, where the person picks the machine the Workspace moves to.',
	),
	moveLeft: message(
		'fileBar.actions.moveLeft',
		'Action and menu item that moves the File Bar to the left of the terminal area, between the Sidebar and the terminal area, as VS Code’s Move Primary Side Bar Left.',
	),
	moveRight: message(
		'fileBar.actions.moveRight',
		'Action and menu item that moves the File Bar to the right of the terminal area, as VS Code’s Move Primary Side Bar Right.',
	),
	openEditors: message(
		'fileBar.openEditors.label',
		'Title of the Explorer section that lists the file overlay’s tabs, and accessible name of its list, as VS Code’s Open Editors.',
	),
	openEditorsOpenUnsaved: message(
		'fileBar.openEditors.openUnsaved',
		'Tooltip of the count of unsaved files in the Open Editors section’s title, which opens the first of them, as VS Code says it.',
	),
	openEditorsSection: message(
		'fileBar.openEditors.section',
		'Accessible name of the Open Editors section’s title, as VS Code names it.',
	),
	openEditorsUnsaved: message(
		'fileBar.openEditors.unsaved',
		'Count of unsaved files in the Open Editors section’s title, as VS Code writes it. `count` is 1 or more.',
	),
	openEditorsUnsavedButton: message(
		'fileBar.openEditors.unsavedButton',
		'Accessible name of the count of unsaved files in the Open Editors section’s title, which opens the first of them. `count` is 1 or more.',
	),
	search: message(
		'fileBar.views.search',
		'Name of the File Bar view that searches the text of the active Workspace’s files, as VS Code names its Search.',
	),
	showExplorer: message(
		'fileBar.actions.showExplorer',
		'Action that shows the File Bar’s Explorer view and focuses it, or returns focus from the focused view to the open file overlay or the terminal.',
	),
	showFileBar: message(
		'fileBar.actions.show',
		'Label of the button that shows the File Bar column while it is hidden.',
	),
	showListHover: message(
		'fileBar.actions.showListHover',
		'Action that shows the hover of the row a list of the File Bar or the file overlay has focused, such as a file’s path in the Explorer, as resting the pointer on the row does.',
	),
	showSearch: message(
		'fileBar.actions.showSearch',
		'Action that shows the File Bar’s Search view and focuses its search box, or returns focus from the focused view to the open file overlay or the terminal.',
	),
	showSourceControl: message(
		'fileBar.actions.showSourceControl',
		'Action that shows the File Bar’s Source Control view and focuses it, or returns focus from the focused view to the open file overlay or the terminal.',
	),
	sourceControl: message(
		'fileBar.views.sourceControl',
		'Name of the File Bar view that shows the active Workspace’s Git changes, as VS Code names its Source Control.',
	),
	sourceControlChanges: message(
		'fileBar.views.sourceControl.changes',
		'Accessible name of the File Bar’s Source Control toggle while Source Control lists pending changes, which the toggle counts after its icon, as VS Code names a view with its badge. `count` is 1 or more.',
	),
	sourceControlChangesMore: message(
		'fileBar.views.sourceControl.changesMore',
		'Shown after the icon of the File Bar’s Source Control toggle for more pending changes than it writes out. `count` is the most it writes out, 99.',
	),
	toggle: message('fileBar.actions.toggle', 'Action that shows or hides the File Bar column.'),
	togglePosition: message(
		'fileBar.actions.togglePosition',
		'Action that moves the File Bar to the other side of the terminal area, as VS Code’s Toggle Primary Side Bar Position.',
	),
	viewSwitcher: message(
		'fileBar.viewSwitcher',
		'Accessible name of the row of toggles at the top of the File Bar that switches between its views.',
	),
	views: message(
		'fileBar.views.menu',
		'Submenu of the Explorer’s Views and More Actions that shows and hides its sections, as VS Code names it.',
	),
	viewsAndMoreActions: message(
		'fileBar.views.moreActions',
		'Accessible name and tooltip of the button of the Explorer’s title whose menu shows and hides its sections, as VS Code names it.',
	),
	watchDegraded: message(
		'fileBar.watch.degraded',
		'Warning notification when the operating system’s limit on watches keeps some folders of a Workspace on a Linux machine from being watched for changes, as VS Code warns of it; the setting’s name stays as written.',
	),
	watchDontShowAgain: message(
		'fileBar.watch.dontShowAgain',
		'Button of the warning that the limit on watches was reached: the Workspace does not show it again, as VS Code words it.',
	),
	watchReload: message(
		'fileBar.watch.reload',
		'Button of the warnings that files are not all watched for changes: starts watching them again, as VS Code words it.',
	),
	watchStopped: message(
		'fileBar.watch.stopped',
		'Warning notification when watching a Workspace’s files for changes failed again and again and stopped, as VS Code warns of it.',
	),
	workspaceRevealInFileBar: message(
		'fileBar.workspaceMenu.revealInFileBar',
		'Sidebar Workspace menu item: makes the Workspace current and focuses the File Bar’s Explorer.',
	),
	workspaceViewChanges: message(
		'fileBar.workspaceMenu.viewChanges',
		'Sidebar Workspace menu item: makes the Workspace current and focuses the File Bar’s Source Control.',
	),
});
