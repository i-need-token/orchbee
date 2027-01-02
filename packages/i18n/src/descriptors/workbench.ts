import { defineMessages } from 'react-intl';

import { enUSWorkbenchMessages } from '../locales';

export const workbenchMessages = defineMessages({
	launchRequestTooLarge: {
		description:
			'A deterministic launch frame overflow; edit arguments or environment before retrying.',
		id: 'workbench.launch.requestTooLarge',
		defaultMessage: enUSWorkbenchMessages['workbench.launch.requestTooLarge'],
	},
	machineDisconnected: {
		description:
			'The Session refused a new terminal because a person disconnected the machine its Workspace runs on; the words say where to connect it, as the CLI does.',
		id: 'workbench.launch.machineDisconnected',
		defaultMessage: enUSWorkbenchMessages['workbench.launch.machineDisconnected'],
	},
	terminalLimitReached: {
		description:
			'The Session refused a new terminal because it already holds its bound of terminals; closing some frees room.',
		id: 'workbench.launch.terminalLimitReached',
		defaultMessage: enUSWorkbenchMessages['workbench.launch.terminalLimitReached'],
	},
	machineChange: {
		description:
			'Action that changes the machine a Workspace, a Tab or a terminal runs on, within the Session, where remote nodes run.',
		id: 'workbench.machines.change',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.change'],
	},
	machineChangeDisconnected: {
		description:
			"A terminal's Change machine chose a machine that is not connected, so nothing changed; the words say where to connect it, as the CLI does.",
		id: 'workbench.machines.changeDisconnected',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.changeDisconnected'],
	},
	machineChangeDisconnectedNoFolder: {
		description:
			"A Workspace's Change machine chose a machine that is not connected and where the Workspace never used a folder, so nothing changed; the words say why and where to connect it, as the TUI does.",
		id: 'workbench.machines.changeDisconnectedNoFolder',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.changeDisconnectedNoFolder'],
	},
	machineChangeDisconnectedNoFolderNamed: {
		description:
			"A Workspace's Change machine chose {machine}, a saved machine's name, which is not connected and where the Workspace never used a folder, so nothing changed; the words say why and where to connect it, as the TUI does.",
		id: 'workbench.machines.changeDisconnectedNoFolderNamed',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.changeDisconnectedNoFolderNamed'],
	},
	machineDisconnectedNamed: {
		description:
			"The Session refused a new Workspace, terminal or Change machine because {machine}, a saved machine's name, is not connected; the words say where to connect it, as the TUI and the CLI do.",
		id: 'workbench.machines.disconnectedNamed',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.disconnectedNamed'],
	},
	machineChangeFailed: {
		description: 'The Session refused a Change machine, so nothing changed.',
		id: 'workbench.machines.changeFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.changeFailed'],
	},
	machineMoveAlong: {
		description:
			'Checkbox, on at first, in the question before a Workspace goes to another machine: whether what is idle goes along, {terminals} terminals and {pages} web pages; {both} is true when there are some of each, and at least one of the two counts is not 0.',
		id: 'workbench.machines.moveAlong',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveAlong'],
	},
	machineMoveAlongUntold: {
		description:
			'The same checkbox while nobody has told which terminals are idle, with the {pages} web pages that go along, 0 for none.',
		id: 'workbench.machines.moveAlongUntold',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveAlongUntold'],
	},
	machineMoveConfirm: {
		description: 'Primary button of the question before a Workspace goes to another machine.',
		id: 'workbench.machines.moveConfirm',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveConfirm'],
	},
	machineMoveLeft: {
		description:
			'What did not go along with a Workspace to its new machine, said once after everything else has moved. {failedNames} names the {failed} terminals or web pages that could not be moved, for {reason}: {machine}, the new one, is not connected, the Session is full of terminals, or anything else. {runningNames} names the {running} terminals that started a program after the person was asked. Either count may be 0, and both sentences may show.',
		id: 'workbench.machines.moveLeft',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveLeft'],
	},
	machineMoveName: {
		description:
			'A terminal or web page by its name among those a Workspace leaves behind or takes along to another machine; {count} is how many share the name.',
		id: 'workbench.machines.moveName',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveName'],
	},
	machineMoveNamesMore: {
		description: 'The end of a list of three such names: {count} is how many more there are.',
		id: 'workbench.machines.moveNamesMore',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveNamesMore'],
	},
	machineMoveNewTerminals: {
		description:
			"What a Workspace's change to another machine always does; the title above names the machine.",
		id: 'workbench.machines.moveNewTerminals',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveNewTerminals'],
	},
	machineMovePages: {
		description:
			'What going along to another machine means for the {count} web pages {names} names.',
		id: 'workbench.machines.movePages',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.movePages'],
	},
	machineMoveReading: {
		description:
			'Progress in the question before a Workspace goes to another machine, until the Session has told which of its terminals are idle.',
		id: 'workbench.machines.moveReading',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveReading'],
	},
	machineMoveRunning: {
		description:
			'The {count} terminals {names} names run a program, so they stay on the machine their Workspace leaves and go on there.',
		id: 'workbench.machines.moveRunning',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveRunning'],
	},
	machineMoveTerminals: {
		description:
			'What going along to another machine means for the {count} idle terminals {names} names: a new shell in the same place, without what they show now.',
		id: 'workbench.machines.moveTerminals',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveTerminals'],
	},
	machineMoveTitle: {
		description:
			"Question before a Workspace goes to another machine: {workspace} is its name and {machine} the machine's.",
		id: 'workbench.machines.moveTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveTitle'],
	},
	machineMoveTitleHere: {
		description:
			'Question before a Workspace goes from another machine to this computer; {workspace} is its name.',
		id: 'workbench.machines.moveTitleHere',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveTitleHere'],
	},
	machineMoveUnknown: {
		description:
			'The Session could not tell whether the {count} terminals {names} names run a program, as on a machine it does not reach, so they stay on the machine their Workspace leaves.',
		id: 'workbench.machines.moveUnknown',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveUnknown'],
	},
	machineMoveUntold: {
		description:
			'What going along to another machine means for terminals while nobody has told which of them are idle; each is asked as its turn comes.',
		id: 'workbench.machines.moveUntold',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.moveUntold'],
	},
	machineRestart: {
		description:
			'Destructive button that restarts a terminal on the machine chosen in its Change machine list, stopping what it runs.',
		id: 'workbench.machines.restart',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.restart'],
	},
	machineRestartStops: {
		description:
			'What restarting a terminal on another machine stops: {program} is the name its Panel or row shows.',
		id: 'workbench.machines.restartStops',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.restartStops'],
	},
	machineRestartStopsProgram: {
		description:
			'What restarting a terminal on another machine stops, when nothing names the program it runs.',
		id: 'workbench.machines.restartStopsProgram',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.restartStopsProgram'],
	},
	machineRestartTitle: {
		description:
			"Question before a terminal that runs a program restarts on another machine; {machine} is that machine's name.",
		id: 'workbench.machines.restartTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.restartTitle'],
	},
	machineRestartTitleHere: {
		description:
			'Question before a terminal that runs a program restarts on this computer, from another machine.',
		id: 'workbench.machines.restartTitleHere',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.restartTitleHere'],
	},
	machineTerminals: {
		description:
			"How many of the Session's terminals run on a machine, after what it has free in a Change machine row.",
		id: 'workbench.machines.terminals',
		defaultMessage: enUSWorkbenchMessages['workbench.machines.terminals'],
	},
	workspaceMoveToProject: {
		description: 'Workspace grouping submenu.',
		id: 'workbench.workspaces.moveToProject',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.moveToProject'],
	},
	workspaceCreateProject: {
		description: 'Atomically create a group and move this Workspace.',
		id: 'workbench.workspaces.createProject',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.createProject'],
	},
	workspaceUngroup: {
		description: 'Keep the Workspace running without a group.',
		id: 'workbench.workspaces.ungroup',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.ungroup'],
	},
	workspaceMenuClose: {
		description: 'Workspace menu row that closes that Workspace; the menu title names it.',
		id: 'workbench.workspaces.menu.close',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.menu.close'],
	},
	workspaceMenuNewProject: {
		description:
			'Move to Project row that asks for a name, creates the Project and moves the Workspace.',
		id: 'workbench.workspaces.menu.newProject',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.menu.newProject'],
	},
	workspaceMenuRename: {
		description: 'Workspace menu row that renames that Workspace; the menu title names it.',
		id: 'workbench.workspaces.menu.rename',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.menu.rename'],
	},
	workspaceRenameTitle: {
		description: 'Title of the dialog that renames a Workspace; it also names its only field.',
		id: 'workbench.workspaces.rename.title',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.rename.title'],
	},
	projectMenuDissolve: {
		description: 'Project menu row that ungroups its Workspaces and removes only the Project.',
		id: 'workbench.projects.menu.dissolve',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.menu.dissolve'],
	},
	projectMenuRename: {
		description: 'Project menu row that renames that Project; the menu title names it.',
		id: 'workbench.projects.menu.rename',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.menu.rename'],
	},
	projectRenameTitle: {
		description: 'Title of the dialog that renames a Project; it also names its only field.',
		id: 'workbench.projects.rename.title',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.rename.title'],
	},
	nameRequired: {
		description: 'Field error when a Project or Workspace name has no visible character.',
		id: 'workbench.names.required',
		defaultMessage: enUSWorkbenchMessages['workbench.names.required'],
	},
	nameTooLong: {
		description:
			'Field error when a Project, Workspace or Tab group name is longer than the label limit.',
		id: 'workbench.names.tooLong',
		defaultMessage: enUSWorkbenchMessages['workbench.names.tooLong'],
	},
	renameSubmit: {
		description: 'Submit button of the Project, Workspace, Tab and Tab group rename dialogs.',
		id: 'workbench.names.renameSubmit',
		defaultMessage: enUSWorkbenchMessages['workbench.names.renameSubmit'],
	},
	panelRenameTitle: {
		description: 'Title and Action name for renaming the primary Presentation of a Panel.',
		id: 'workbench.panels.rename.title',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.rename.title'],
	},
	panelRenameMenu: {
		description: 'Rename verb in the menu of a Panel.',
		id: 'workbench.panels.rename.menu',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.rename.menu'],
	},
	panelRenameHelp: {
		description: 'Explains that blank clears the primary Presentation name override.',
		id: 'workbench.panels.rename.help',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.rename.help'],
	},
	projectCloseAll: {
		description: 'Explicitly close every Workspace currently in this Project.',
		id: 'workbench.projects.closeAll',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.closeAll'],
	},
	projectCloseAllDescription: {
		description: 'Confirmation for closing all current Project members.',
		id: 'workbench.projects.closeAll.description',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.closeAll.description'],
	},
	projectCloseAllTitle: {
		description: 'Title of the confirmation before closing the Workspaces of a Project.',
		id: 'workbench.projects.closeAll.title',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.closeAll.title'],
	},
	projectCloseClosing: {
		description: 'Status notice while the Workspaces of a Project close.',
		id: 'workbench.projects.close.closing',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.close.closing'],
	},
	sidebarNewWorkspace: {
		description: 'Fixed full-row sidebar action that creates an independent Workspace.',
		id: 'workbench.sidebar.items.newWorkspace',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.newWorkspace'],
	},

	projectNewFolderTitle: {
		description: 'Title of the native-parent and single-child-name creation dialog.',
		id: 'workbench.projects.newFolder.title',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.title'],
	},
	projectNewFolderDescription: {
		description:
			'What the New Project form makes, above the parent folder chosen before and the new name.',
		id: 'workbench.projects.newFolder.description',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.description'],
	},
	projectNewFolderParent: {
		description: 'Label for the native-selected parent path.',
		id: 'workbench.projects.newFolder.parent',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.parent'],
	},
	projectNewFolderName: {
		description: 'Label for the single new child folder name.',
		id: 'workbench.projects.newFolder.name',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.name'],
	},
	projectNewFolderNameHint: {
		description: 'Name boundary guidance before explicit filesystem creation.',
		id: 'workbench.projects.newFolder.nameHint',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.nameHint'],
	},
	projectNewFolderCreating: {
		description: 'Pending non-cancellable directory creation status.',
		id: 'workbench.projects.newFolder.creating',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.creating'],
	},
	projectNewFolderOpening: {
		description: 'Pending Project publication and exact Workspace activation status.',
		id: 'workbench.projects.newFolder.opening',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.opening'],
	},
	projectNewFolderRetained: {
		description:
			'Recovery after known directory creation without confirmed Project opening; also used by Main fallback.',
		id: 'workbench.projects.newFolder.retained',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.retained'],
	},
	projectNewFolderUnknown: {
		description:
			'Recovery when directory creation may have committed; never invite repeated creation.',
		id: 'workbench.projects.newFolder.unknown',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.newFolder.unknown'],
	},
	projectFolderAcquisitionAlreadyExists: {
		description: 'No-overwrite conflict; retain the chosen parent for name correction.',
		id: 'workbench.projects.folderAcquisition.failure.alreadyExists',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.alreadyExists'],
	},
	projectFolderAcquisitionInvalidName: {
		description: 'A new child name failed the bounded single-component validation.',
		id: 'workbench.projects.folderAcquisition.failure.invalidName',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.invalidName'],
	},
	projectFolderAcquisitionStaleParent: {
		description: 'The native parent selection no longer authorizes creation.',
		id: 'workbench.projects.folderAcquisition.failure.staleParent',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.staleParent'],
	},
	actionCategoryNavigation: {
		id: 'workbench.actions.categories.navigation',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.categories.navigation'],
		description: 'Action category for navigation commands.',
	},
	actionCategoryPanels: {
		id: 'workbench.actions.categories.panels',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.categories.panels'],
		description: 'Action category for Workbench panel commands.',
	},
	actionCategoryProjects: {
		id: 'workbench.actions.categories.projects',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.categories.projects'],
		description: 'Action category for Project and Workspace commands.',
	},
	actionCategorySearch: {
		id: 'workbench.actions.categories.search',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.categories.search'],
		description: 'Action category for commands that search the text of the Workspace’s files.',
	},
	actionCategoryTerminal: {
		id: 'workbench.actions.categories.terminal',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.categories.terminal'],
		description: 'Action category for terminal commands.',
	},
	actionCategoryView: {
		id: 'workbench.actions.categories.view',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.categories.view'],
		description: 'Action category for Workbench view commands.',
	},
	focusActiveTerminal: {
		id: 'workbench.focus.actions.activeTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.focus.actions.activeTerminal'],
		description: 'Action that focuses the displayed terminal in the active Workbench Panel.',
	},
	focusNextRegion: {
		id: 'workbench.focus.actions.nextRegion',
		defaultMessage: enUSWorkbenchMessages['workbench.focus.actions.nextRegion'],
		description: 'Action that focuses the next available ordinary Workbench region.',
	},
	focusPreviousRegion: {
		id: 'workbench.focus.actions.previousRegion',
		defaultMessage: enUSWorkbenchMessages['workbench.focus.actions.previousRegion'],
		description: 'Action that focuses the previous available ordinary Workbench region.',
	},
	focusSidebar: {
		id: 'workbench.focus.actions.sidebar',
		defaultMessage: enUSWorkbenchMessages['workbench.focus.actions.sidebar'],
		description: 'Action that focuses the active destination in the visible Workbench sidebar.',
	},
	focusTabStrip: {
		id: 'workbench.focus.actions.tabStrip',
		defaultMessage: enUSWorkbenchMessages['workbench.focus.actions.tabStrip'],
		description: 'Action that focuses the remembered item in the Workbench Tab Strip.',
	},
	hideSidebar: {
		id: 'workbench.sidebar.actions.hide',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.actions.hide'],
		description: 'Action that hides the Workbench sidebar.',
	},
	newTerminal: {
		id: 'workbench.sidebar.items.newTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.newTerminal'],
		description:
			'Title of the Action that opens a terminal, and its row in a window without any Workspace.',
	},
	terminalCloseActive: {
		id: 'workbench.terminal.actions.closeActive',
		defaultMessage: enUSWorkbenchMessages['workbench.terminal.actions.closeActive'],
		description: 'Action that closes the active child terminal, panel, or terminal Tab.',
	},
	terminalFontSizeDecrease: {
		id: 'workbench.terminal.actions.fontSize.decrease',
		defaultMessage: enUSWorkbenchMessages['workbench.terminal.actions.fontSize.decrease'],
		description: 'Action that decreases the application-wide terminal font size.',
	},
	terminalFontSizeIncrease: {
		id: 'workbench.terminal.actions.fontSize.increase',
		defaultMessage: enUSWorkbenchMessages['workbench.terminal.actions.fontSize.increase'],
		description: 'Action that increases the application-wide terminal font size.',
	},
	terminalFontSizeReset: {
		id: 'workbench.terminal.actions.fontSize.reset',
		defaultMessage: enUSWorkbenchMessages['workbench.terminal.actions.fontSize.reset'],
		description: 'Action that restores the application-wide terminal font size.',
	},
	panelCancel: {
		id: 'workbench.panels.actions.cancel',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.cancel'],
		description: 'Action that cancels closing a running Workbench terminal.',
	},
	panelActivateChild: {
		id: 'workbench.panels.actions.activateChild',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.activateChild'],
		description: 'Action that activates a child terminal in a Workbench panel.',
	},
	panelShowMainTerminal: {
		id: 'workbench.panels.actions.showMainTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.showMainTerminal'],
		description:
			"Action that shows a Panel's main terminal in place of the child terminal it shows.",
	},
	panelChildTerminalSelectNext: {
		id: 'workbench.panels.actions.selectNextChildTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.selectNextChildTerminal'],
		description:
			"Action that shows the focused Panel's next terminal in its bottom bar's order: the main terminal, then each child terminal, then the main terminal again.",
	},
	panelChildTerminalSelectPrevious: {
		id: 'workbench.panels.actions.selectPreviousChildTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.selectPreviousChildTerminal'],
		description:
			"Action that shows the focused Panel's previous terminal in its bottom bar's order, from the main terminal back to the last child terminal.",
	},
	panelChildTerminalToggle: {
		id: 'workbench.panels.actions.toggleChildTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.toggleChildTerminal'],
		description:
			"Action that collapses the focused Panel's child terminal, or opens the child terminal the Panel showed last.",
	},
	panelChildTerminalsLabel: {
		id: 'workbench.panels.childTerminals.label',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.label'],
		description:
			"Accessible label for a Workbench panel's bottom bar, which lists its child terminals.",
	},
	panelClose: {
		id: 'workbench.panels.actions.close',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.close'],
		description: 'Action that closes a Workbench panel and every terminal it holds.',
	},
	panelCloseLastPanel: {
		id: 'workbench.panels.close.lastPanel',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.close.lastPanel'],
		description: 'Close confirmation line saying that closing the last Panel also closes its Tab.',
	},
	panelCloseTab: {
		id: 'workbench.panels.close.tab',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.close.tab'],
		description: 'Close confirmation line naming the Tab that holds the Panel.',
	},
	panelCloseTitle: {
		id: 'workbench.panels.close.title',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.close.title'],
		description: 'Title for the confirmation before closing a Panel.',
	},
	terminalCloseWarning: {
		id: 'workbench.close.warning',
		defaultMessage: enUSWorkbenchMessages['workbench.close.warning'],
		description:
			'What a close does: ends the terminals still running, and discards the output of the ended ones.',
	},
	closeStopAsking: {
		id: 'workbench.close.stopAsking',
		defaultMessage: enUSWorkbenchMessages['workbench.close.stopAsking'],
		description:
			'Box in the confirmation before closing a Tab, a Panel, or a terminal; it turns off the setting "Ask before closing".',
	},
	closeStopAskingEffect: {
		id: 'workbench.close.stopAsking.effect',
		defaultMessage: enUSWorkbenchMessages['workbench.close.stopAsking.effect'],
		description: 'What that box does once it is ticked, and where to undo it.',
	},
	closeStopAskingNotSaved: {
		id: 'workbench.close.stopAsking.notSaved',
		defaultMessage: enUSWorkbenchMessages['workbench.close.stopAsking.notSaved'],
		description: 'Notice after a close with that box ticked whose setting could not be saved.',
	},
	panelsNotApplied: {
		id: 'workbench.panels.update.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.update.notApplied'],
		description:
			'Status notice when the Workbench authority refused creating, moving, or swapping a Panel.',
	},
	panelResizeFailed: {
		id: 'workbench.panels.resize.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.resize.failed'],
		description: 'Status notice when the Workbench authority refused a Panel resize.',
	},
	panelResizeOutcomeUnknown: {
		id: 'workbench.panels.resize.outcomeUnknown',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.resize.outcomeUnknown'],
		description: 'Status notice when a Panel resize may or may not have taken effect.',
	},
	tabCloseCancelled: {
		id: 'workbench.tabs.close.cancelled',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.cancelled'],
		description:
			'Status notice when an open close confirmation was withdrawn because its target changed.',
	},
	tabCloseClosing: {
		id: 'workbench.tabs.close.closing',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.closing'],
		description:
			'Status notice while the close of one Tab is still running a second after it began.',
	},
	tabCloseFailed: {
		id: 'workbench.tabs.close.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.failed'],
		description:
			'Status notice when a close of a Tab, Panel, Workspace or Project ended without removing it; it names what was closing and gives no reason.',
	},
	tabCloseDescription: {
		id: 'workbench.tabs.close.description',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.description'],
		description:
			'Confirmation text naming the Tabs that close, then, on a line of its own, what closing them does.',
	},
	tabCreateNotCreated: {
		id: 'workbench.tabs.create.notCreated',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.create.notCreated'],
		description: 'Status notice when the Workbench authority did not create a Tab.',
	},
	tabCreateProfileUnavailable: {
		id: 'workbench.tabs.create.profileUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.create.profileUnavailable'],
		description:
			'Status notice, worded as the terminal interface words it, when no Tab or terminal was created because the chosen launch profile changed, was removed, or cannot be started from this window.',
	},
	tabDuplicationNotCreated: {
		id: 'workbench.tabs.duplicate.notCreated',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.duplicate.notCreated'],
		description:
			'Status notice, worded as the terminal interface words it, when duplicating Tabs was refused, failed, or stopped before every copy was created.',
	},
	tabsNotApplied: {
		id: 'workbench.tabs.update.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.update.notApplied'],
		description: 'Status notice when the Workbench authority refused a change to Tabs.',
	},
	tabCloseNotApplied: {
		id: 'workbench.tabs.close.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.notApplied'],
		description: 'Status notice when closing a set of Tabs was not applied.',
	},
	tabCloseSetProgress: {
		id: 'workbench.tabs.close.setProgress',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.setProgress'],
		description: 'Status notice while a set of Tabs closes.',
	},
	tabCloseSetStopped: {
		id: 'workbench.tabs.close.setStopped',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.setStopped'],
		description: 'Status notice when closing a set of Tabs stopped before its end.',
	},
	tabCloseTitle: {
		id: 'workbench.tabs.close.title',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.close.title'],
		description: 'Title of the confirmation before closing one or several Tabs.',
	},
	panelMaximize: {
		id: 'workbench.panels.actions.maximize',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.maximize'],
		description: 'Action that expands one Workbench panel to the tab content area.',
	},
	panelEqualize: {
		id: 'workbench.panels.actions.equalize',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.equalize'],
		description: 'Action that redistributes Workbench panels into equal axis shares.',
	},
	panelFocus: {
		id: 'workbench.panels.actions.focus',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focus'],
		description: 'Action that focuses a Workbench panel.',
	},
	panelFocusDown: {
		id: 'workbench.panels.actions.focusDown',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusDown'],
		description: 'Action that focuses the neighboring Workbench panel below the active panel.',
	},
	panelFocusLeft: {
		id: 'workbench.panels.actions.focusLeft',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusLeft'],
		description: 'Action that focuses the neighboring Workbench panel to the left.',
	},
	panelFocusByPosition: {
		id: 'workbench.panels.actions.focusByPosition',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusByPosition'],
		description: 'Action that focuses one exact Workbench panel position.',
	},
	panelFocusNext: {
		id: 'workbench.panels.actions.focusNext',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusNext'],
		description: 'Action that focuses the next Workbench panel in canonical layout order.',
	},
	panelFocusPrevious: {
		id: 'workbench.panels.actions.focusPrevious',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusPrevious'],
		description: 'Action that focuses the previous Workbench panel in canonical layout order.',
	},
	panelFocusLast: {
		id: 'workbench.panels.actions.focusLast',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusLast'],
		description:
			'Action that returns to the most recently focused other panel, in any tab or workspace.',
	},
	panelFocusRight: {
		id: 'workbench.panels.actions.focusRight',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusRight'],
		description: 'Action that focuses the neighboring Workbench panel to the right.',
	},
	panelFocusUp: {
		id: 'workbench.panels.actions.focusUp',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusUp'],
		description: 'Action that focuses the neighboring Workbench panel above the active panel.',
	},
	panelFocusVisible: {
		id: 'workbench.panels.actions.focusVisible',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.focusVisible'],
		description: 'Action that visibly labels and focuses another Workbench panel.',
	},
	panelMenuMaximize: {
		id: 'workbench.panels.menu.maximize',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.menu.maximize'],
		description:
			"Panel menu row, the verb alone, that expands the menu's panel to the tab content area.",
	},
	panelMenuRestore: {
		id: 'workbench.panels.menu.restore',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.menu.restore'],
		description:
			"Panel menu row, the verb alone, that returns the menu's maximized panel to the split layout.",
	},
	panelMove: {
		id: 'workbench.panels.actions.move',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.move'],
		description: 'Action that moves a Workbench panel relative to another panel.',
	},
	panelMoveDown: {
		id: 'workbench.panels.actions.moveDown',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.moveDown'],
		description: 'Action that moves the active Workbench panel toward the panel below it.',
	},
	panelMoveLeft: {
		id: 'workbench.panels.actions.moveLeft',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.moveLeft'],
		description: 'Action that moves the active Workbench panel toward the panel to its left.',
	},
	panelMoveRight: {
		id: 'workbench.panels.actions.moveRight',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.moveRight'],
		description: 'Action that moves the active Workbench panel toward the panel to its right.',
	},
	panelMoveUp: {
		id: 'workbench.panels.actions.moveUp',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.moveUp'],
		description: 'Action that moves the active Workbench panel toward the panel above it.',
	},
	panelResize: {
		id: 'workbench.panels.actions.resize',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.resize'],
		description:
			'Lower Action that grows or shrinks one Workbench panel by one step; the divider Actions run it.',
	},
	panelChildTerminalResize: {
		id: 'workbench.panels.actions.resizeChild',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.resizeChild'],
		description:
			"Lower Action that moves the top edge of a Panel's child terminal drawer up or down by one 5% step; the divider Actions run it while the Panel shows a child terminal.",
	},
	panelResizeDown: {
		id: 'workbench.panels.actions.resizeDown',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.resizeDown'],
		description:
			'Action that moves the divider beside the active Workbench panel down by one 5% step, as the TUI does.',
	},
	panelResizeLeft: {
		id: 'workbench.panels.actions.resizeLeft',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.resizeLeft'],
		description:
			'Action that moves the divider beside the active Workbench panel left by one 5% step, as the TUI does.',
	},
	panelResizeRight: {
		id: 'workbench.panels.actions.resizeRight',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.resizeRight'],
		description:
			'Action that moves the divider beside the active Workbench panel right by one 5% step, as the TUI does.',
	},
	panelResizeUp: {
		id: 'workbench.panels.actions.resizeUp',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.resizeUp'],
		description:
			'Action that moves the divider beside the active Workbench panel up by one 5% step, as the TUI does.',
	},
	panelSwapVisible: {
		id: 'workbench.panels.actions.swapVisible',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.swapVisible'],
		description: 'Action that visibly labels and swaps the active Workbench panel.',
	},
	panelVisualSelectionFocusLabel: {
		id: 'workbench.panels.visualSelection.focusLabel',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.visualSelection.focusLabel'],
		description: 'Accessible instructions while choosing a Workbench panel to focus.',
	},
	panelVisualSelectionFocusTarget: {
		id: 'workbench.panels.visualSelection.focusTarget',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.visualSelection.focusTarget'],
		description: 'Accessible label for one visibly labeled Workbench panel focus target.',
	},
	panelVisualSelectionStart: {
		id: 'workbench.panels.visualSelection.start',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.visualSelection.start'],
		description: 'Internal action that starts visible Workbench panel selection.',
	},
	panelVisualSelectionSwapLabel: {
		id: 'workbench.panels.visualSelection.swapLabel',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.visualSelection.swapLabel'],
		description: 'Accessible instructions while choosing a Workbench panel to swap.',
	},
	panelVisualSelectionSwapTarget: {
		id: 'workbench.panels.visualSelection.swapTarget',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.visualSelection.swapTarget'],
		description: 'Accessible label for one visibly labeled Workbench panel swap target.',
	},
	panelMore: {
		id: 'workbench.panels.actions.more',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.more'],
		description: 'Accessible label for the Workbench panel options menu.',
	},
	panelSplitAbove: {
		id: 'workbench.panels.actions.splitAbove',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.splitAbove'],
		description: 'Action that creates a Workbench panel above the current panel.',
	},
	panelSplit: {
		id: 'workbench.panels.actions.split',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.split'],
		description: 'Action that splits a Workbench panel in a requested direction.',
	},
	panelSplitBelow: {
		id: 'workbench.panels.actions.splitBelow',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.splitBelow'],
		description: 'Action that creates a Workbench panel below the current panel.',
	},
	panelSplitLeft: {
		id: 'workbench.panels.actions.splitLeft',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.splitLeft'],
		description: 'Action that creates a Workbench panel to the left of the current panel.',
	},
	panelSplitRight: {
		id: 'workbench.panels.actions.splitRight',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.splitRight'],
		description: 'Action that creates a Workbench panel to the right of the current panel.',
	},
	panelToggleMaximization: {
		id: 'workbench.panels.actions.toggleMaximization',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.toggleMaximization'],
		description: 'Action that toggles maximization for the active Workbench panel.',
	},
	project: {
		id: 'workbench.sidebar.sections.project',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.sections.project'],
		description:
			'Accessible name of the Workspace list in the Workbench sidebar, which shows no heading of its own.',
	},
	projectCollapse: {
		id: 'workbench.projects.actions.collapse',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.collapse'],
		description: 'Action that collapses a Project in the Workbench sidebar.',
	},
	projectCreate: {
		id: 'workbench.projects.actions.create',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.create'],
		description: 'Action that creates a Project from one entered Folder path.',
	},
	projectNew: {
		id: 'workbench.projects.actions.new',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.new'],
		description:
			'Search Action that starts a new Project from a Folder that is selected or created for it.',
	},
	projectCreateDescription: {
		id: 'workbench.projects.create.description',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.create.description'],
		description: 'What happens with the Folder whose path is typed into the Open Folder form.',
	},
	projectCreatePath: {
		id: 'workbench.projects.create.path',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.create.path'],
		description: 'Label for the Folder path used to create a Project.',
	},
	projectCreatePathDescription: {
		id: 'workbench.projects.create.pathDescription',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.create.pathDescription'],
		description: 'Browser validation limitation shown below the Project Folder path field.',
	},
	projectCreatePathOnMachine: {
		id: 'workbench.projects.create.pathOnMachine',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.create.pathOnMachine'],
		description:
			'Help below the folder field when the new Workspace opens on another machine than this computer, beside a Workspace there; {machine} is that machine’s name; home is known when the machine named its home folder, which ~ stands for.',
	},
	projectCreatePathPlaceholder: {
		id: 'workbench.projects.create.pathPlaceholder',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.create.pathPlaceholder'],
		description: 'Example absolute path shown in the Project Folder path field.',
	},
	projectCreateTitle: {
		id: 'workbench.projects.create.title',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.create.title'],
		description: 'Title for selecting the first Folder used to create a Project.',
	},
	projectFolderAcquisitionBusy: {
		id: 'workbench.projects.folderAcquisition.failure.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.busy'],
		description: 'Failure shown when a second native Folder selection overlaps the first.',
	},
	projectFolderAcquisitionControlUnavailable: {
		id: 'workbench.projects.folderAcquisition.failure.controlUnavailable',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.controlUnavailable'],
		description: 'Failure shown when the Desktop Folder-selection control has retired.',
	},
	projectFolderAcquisitionDialogFailed: {
		id: 'workbench.projects.folderAcquisition.failure.dialogFailed',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.dialogFailed'],
		description: 'Failure shown when the operating-system Folder picker cannot be opened.',
	},
	projectFolderAcquisitionDismiss: {
		id: 'workbench.projects.folderAcquisition.failure.dismiss',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.dismiss'],
		description: 'Action that dismisses a native Folder-selection failure.',
	},
	projectFolderAcquisitionNotFound: {
		id: 'workbench.projects.folderAcquisition.failure.notFound',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.notFound'],
		description:
			'Failure shown when New Folder finds that the selected parent Folder no longer exists.',
	},
	projectFolderAcquisitionPermissionDenied: {
		id: 'workbench.projects.folderAcquisition.failure.permissionDenied',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.permissionDenied'],
		description:
			'Failure shown when New Folder may not create a Folder inside the selected parent Folder.',
	},
	projectFolderAcquisitionTitle: {
		id: 'workbench.projects.folderAcquisition.failure.title',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.title'],
		description: 'Title for a native Project Folder-selection failure.',
	},
	projectFolderAcquisitionValidationFailed: {
		id: 'workbench.projects.folderAcquisition.failure.validationFailed',
		defaultMessage:
			enUSWorkbenchMessages['workbench.projects.folderAcquisition.failure.validationFailed'],
		description: 'Failure shown when a selected Folder cannot be validated safely.',
	},
	projectCreateWorkspace: {
		id: 'workbench.projects.actions.createWorkspace',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.createWorkspace'],
		description: 'Action that creates a Workspace from one Project folder.',
	},
	projectExpand: {
		id: 'workbench.projects.actions.expand',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.expand'],
		description: 'Action that expands a Project in the Workbench sidebar.',
	},
	projectManage: {
		id: 'workbench.projects.actions.manage',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.manage'],
		description: 'Action that opens the Project management interface.',
	},
	projectNewFolder: {
		id: 'workbench.projects.actions.newFolder',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.newFolder'],
		description: 'Action that creates a new Folder for a Project.',
	},
	projectOptions: {
		id: 'workbench.projects.actions.options',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.options'],
		description: 'Accessible label for a Project options menu.',
	},
	projectRemove: {
		id: 'workbench.projects.actions.remove',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.remove'],
		description: 'Action that removes a Project from Orchbee.',
	},
	projectReorder: {
		id: 'workbench.projects.actions.reorder',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.reorder'],
		description: 'Action that reorders a Project in the Workbench sidebar.',
	},
	sidebarChooseScope: {
		id: 'workbench.sidebar.actions.chooseScope',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.actions.chooseScope'],
		description:
			'Action that has the sidebar list the Workspaces of one Project, or every Workspace.',
	},
	projectToggleExpansion: {
		id: 'workbench.projects.actions.toggleExpansion',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.actions.toggleExpansion'],
		description: 'Action that toggles Project disclosure in the Workbench sidebar.',
	},
	recents: {
		id: 'workbench.sidebar.sections.recents',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.sections.recents'],
		description:
			'Heading over the Workspaces outside any Project, always the last group in the Workbench sidebar.',
	},
	recentsCollapse: {
		id: 'workbench.recents.actions.collapse',
		defaultMessage: enUSWorkbenchMessages['workbench.recents.actions.collapse'],
		description: 'Action that collapses the Recents group in the Workbench sidebar.',
	},
	recentsExpand: {
		id: 'workbench.recents.actions.expand',
		defaultMessage: enUSWorkbenchMessages['workbench.recents.actions.expand'],
		description: 'Action that expands the Recents group in the Workbench sidebar.',
	},
	sidebarDropEndOfProjects: {
		id: 'workbench.sidebar.drop.endOfProjects',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.drop.endOfProjects'],
		description:
			'Drop area shown after the sidebar list while a Project is dragged; dropping there makes it the last Project.',
	},
	recentsToggleExpansion: {
		id: 'workbench.recents.actions.toggleExpansion',
		defaultMessage: enUSWorkbenchMessages['workbench.recents.actions.toggleExpansion'],
		description: 'Action that toggles disclosure of the Recents group in the Workbench sidebar.',
	},
	resourceCancel: {
		id: 'workbench.resource.actions.cancel',
		defaultMessage: enUSWorkbenchMessages['workbench.resource.actions.cancel'],
		description: 'Action that cancels a Project or Workspace edit, or the New Worktree form.',
	},
	resourceClose: {
		id: 'workbench.resource.actions.close',
		defaultMessage: enUSWorkbenchMessages['workbench.resource.actions.close'],
		description: 'Accessible label for closing a Project, Workspace or New Worktree dialog.',
	},
	resourceCreate: {
		id: 'workbench.resource.actions.create',
		defaultMessage: enUSWorkbenchMessages['workbench.resource.actions.create'],
		description: 'Action that creates a new Project, Tab group or Worktree.',
	},
	search: {
		id: 'workbench.sidebar.items.search',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.search'],
		description: 'Label for the search entry in the Workbench sidebar.',
	},
	workspaceActivate: {
		id: 'workbench.workspaces.actions.activate',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.activate'],
		description: 'Action that activates a Workspace terminal context.',
	},
	workspaceAgentCollapse: {
		id: 'workbench.workspaces.agents.actions.collapse',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.actions.collapse'],
		description: 'Accessible action that collapses the live Agent list for one Workspace.',
	},
	workspaceAgentCount: {
		id: 'workbench.workspaces.agents.count',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.count'],
		description: 'Number of terminals holding an Agent in one Workspace summary.',
	},
	workspaceAgentExpand: {
		id: 'workbench.workspaces.agents.actions.expand',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.actions.expand'],
		description: 'Accessible action that expands the live Agent list for one Workspace.',
	},
	workspaceAgentLocation: {
		id: 'workbench.workspaces.agents.location',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.location'],
		description: 'Compact Tab, Panel, and terminal location for a Workspace Agent row.',
	},
	workspaceAgentLocationChildTerminal: {
		id: 'workbench.workspaces.agents.location.childTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.location.childTerminal'],
		description: 'Position label for a child terminal that holds an Agent.',
	},
	workspaceAgentLocationPrimaryTerminal: {
		id: 'workbench.workspaces.agents.location.primaryTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.location.primaryTerminal'],
		description: 'Position label for a primary terminal that holds an Agent.',
	},
	workspaceAgentNavigate: {
		id: 'workbench.workspaces.agents.actions.navigate',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.actions.navigate'],
		description: 'Semantic action that opens the exact terminal holding an Agent.',
	},
	workspaceAgentNavigationLabel: {
		id: 'workbench.workspaces.agents.navigationLabel',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.navigationLabel'],
		description: 'Accessible label for a Workspace Agent row that opens its terminal.',
	},
	workspaceAgentNavigationUnavailable: {
		id: 'workbench.workspaces.agents.navigationUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.navigationUnavailable'],
		description:
			'Status notice when an Agent destination, such as a notification target, is gone, rebound to another terminal, or unavailable, so navigation moved nowhere.',
	},
	workspaceDefaultName: {
		id: 'workbench.workspaces.names.default',
		description: 'Default name for an independently created Workspace.',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.names.default'],
	},
	workspaceEmptyDirectory: {
		id: 'workbench.workspaces.empty.directory',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.empty.directory'],
		description: 'Where a new Tab of a Workspace without Tabs starts, shown in place of terminals.',
	},
	workspaceEmptyNoDirectory: {
		id: 'workbench.workspaces.empty.noDirectory',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.empty.noDirectory'],
		description: 'Shown in place of terminals when a Workspace without Tabs has no directory.',
	},
	workspaceEmptyStartAgent: {
		id: 'workbench.workspaces.empty.startAgent',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.empty.startAgent'],
		description:
			'Hint beside its shortcut, in place of terminals when a Workspace has no Tabs, that opens Start Agent.',
	},
	workspaceGitAdded: {
		id: 'workbench.workspaces.git.added',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.git.added'],
		description:
			"Accessible words for the plus count on a sidebar Workspace row: lines its uncommitted changes add, untracked files' lines included.",
	},
	workspaceGitRemoved: {
		id: 'workbench.workspaces.git.removed',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.git.removed'],
		description:
			'Accessible words for the minus count on a sidebar Workspace row: lines its uncommitted changes remove.',
	},
	workspaceMachineBlocked: {
		id: 'workbench.workspaces.machineBlocked',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.machineBlocked'],
		description:
			"The word at the end of a sidebar Workspace row's second line, in place of its changes, while an Orchbee running as administrator on this computer keeps the machine connections, so the other machine the Workspace runs on stays unreached until that Orchbee closes; Settings › Machines and the TUI say the same word. Short: it shares the line with the branch.",
	},
	workspaceMachineDisconnected: {
		id: 'workbench.workspaces.machineDisconnected',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.machineDisconnected'],
		description:
			"The word at the end of a sidebar Workspace row's second line, in place of its changes, while the other machine the Workspace runs on is disconnected. Short: it shares the line with the branch.",
	},
	workspaceSetupDirectoryRefusedInaccessible: {
		id: 'workbench.workspaces.setup.directoryRefused.inaccessible',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefused.inaccessible'],
		description:
			'Reason under the folder field of a new Workspace or Project when the Server could not read the folder, as when access is denied; the TUI shows the same words.',
	},
	workspaceSetupDirectoryRefusedMissing: {
		id: 'workbench.workspaces.setup.directoryRefused.missing',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefused.missing'],
		description:
			'Reason under the folder field of a new Workspace or Project when nothing exists at the path; the TUI shows the same words.',
	},
	workspaceSetupDirectoryRefusedNotADirectory: {
		id: 'workbench.workspaces.setup.directoryRefused.notADirectory',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefused.notADirectory'],
		description:
			'Reason under the folder field of a new Workspace or Project when the path names something other than a folder; the TUI shows the same words.',
	},
	workspaceSetupDirectoryRefusedUnavailable: {
		id: 'workbench.workspaces.setup.directoryRefused.unavailable',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefused.unavailable'],
		description:
			'Reason under the folder field of a new Workspace or Project when the Server refused the folder without naming why; the TUI shows the same words.',
	},
	workspaceSetupDirectoryRefusedNoticeInaccessible: {
		id: 'workbench.workspaces.setup.directoryRefusedNotice.inaccessible',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefusedNotice.inaccessible'],
		description:
			'Status notice when the Server could not read a folder picked for a new Workspace or Project. {path} is the folder.',
	},
	workspaceSetupDirectoryRefusedNoticeMissing: {
		id: 'workbench.workspaces.setup.directoryRefusedNotice.missing',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefusedNotice.missing'],
		description:
			'Status notice when nothing exists at a folder picked for a new Workspace or Project. {path} is the folder.',
	},
	workspaceSetupDirectoryRefusedNoticeNotADirectory: {
		id: 'workbench.workspaces.setup.directoryRefusedNotice.notADirectory',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefusedNotice.notADirectory'],
		description:
			'Status notice when a path picked for a new Workspace or Project is not a folder. {path} is the path.',
	},
	workspaceSetupDirectoryRefusedNoticeUnavailable: {
		id: 'workbench.workspaces.setup.directoryRefusedNotice.unavailable',
		defaultMessage:
			enUSWorkbenchMessages['workbench.workspaces.setup.directoryRefusedNotice.unavailable'],
		description:
			'Status notice when the Server refused a folder picked for a new Workspace or Project without naming why. {path} is the folder.',
	},
	workspaceSetupNotApplied: {
		id: 'workbench.workspaces.setup.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.setup.notApplied'],
		description: 'Status notice when the Workbench authority definitely refused a change.',
	},
	workspaceSetupOutcomeUnknown: {
		id: 'workbench.workspaces.setup.outcomeUnknown',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.setup.outcomeUnknown'],
		description: 'Status notice when a change may or may not have taken effect.',
	},
	workspaceSetupStale: {
		id: 'workbench.workspaces.setup.stale',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.setup.stale'],
		description: 'Status notice when a change was refused because the Workbench changed elsewhere.',
	},
	workspaceCloseChanged: {
		id: 'workbench.workspaces.close.changed',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.close.changed'],
		description: 'Status notice when a Workspace close stopped because its target changed.',
	},
	workspaceCloseClosing: {
		id: 'workbench.workspaces.close.closing',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.close.closing'],
		description: 'Status notice while a Workspace closes.',
	},
	workspaceDelete: {
		id: 'workbench.workspaces.actions.delete',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.delete'],
		description: 'Action that deletes a Workspace and its terminal context.',
	},
	workspaceDeleteDescription: {
		id: 'workbench.workspaces.confirmDelete.description',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.confirmDelete.description'],
		description: 'Explanation shown before deleting a Workspace.',
	},
	workspaceDeleteTitle: {
		id: 'workbench.workspaces.confirmDelete.title',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.confirmDelete.title'],
		description: 'Title shown before deleting a Workspace.',
	},
	workspaceManage: {
		id: 'workbench.workspaces.actions.manage',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.manage'],
		description: 'Action that opens the Workspace management interface.',
	},
	workspaceOptions: {
		id: 'workbench.workspaces.actions.options',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.options'],
		description: 'Accessible label for a Workspace options menu.',
	},
	workspaceReorder: {
		id: 'workbench.workspaces.actions.reorder',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.reorder'],
		description:
			'Action that moves a Workspace to a place in the sidebar: inside a Project, or among the Workspaces outside any Project.',
	},
	searchActionsNeedContext: {
		id: 'workbench.search.actions.needsContext',
		defaultMessage: enUSWorkbenchMessages['workbench.search.actions.needsContext'],
		description:
			'Explanation for a discovered action that needs a target not available in unified search.',
	},
	searchArgumentPlaceholder: {
		id: 'workbench.search.arguments.placeholder',
		defaultMessage: enUSWorkbenchMessages['workbench.search.arguments.placeholder'],
		description: 'Placeholder for a nested unified-search argument picker.',
	},
	searchArgumentPrompt: {
		id: 'workbench.search.arguments.prompt',
		defaultMessage: enUSWorkbenchMessages['workbench.search.arguments.prompt'],
		description: 'Prompt for a nested unified-search argument picker.',
	},
	searchDialogDescription: {
		id: 'workbench.search.dialog.description',
		defaultMessage: enUSWorkbenchMessages['workbench.search.dialog.description'],
		description: 'Accessible description for the unified search dialog.',
	},
	searchDialogTitle: {
		id: 'workbench.search.dialog.title',
		defaultMessage: enUSWorkbenchMessages['workbench.search.dialog.title'],
		description: 'Accessible title for the unified search dialog.',
	},
	searchEmptyActions: {
		id: 'workbench.search.empty.actions',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.actions'],
		description:
			'What the Actions filter of unified search says when it has none to list before anything is typed.',
	},
	searchEmptyAgents: {
		id: 'workbench.search.empty.agents',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.agents'],
		description: 'What the Agents filter of unified search says when it has none to list.',
	},
	searchEmptyAll: {
		id: 'workbench.search.empty.all',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.all'],
		description:
			'What the All filter of unified search says when it has nothing to offer before anything is typed.',
	},
	searchEmptyFiles: {
		id: 'workbench.search.empty.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.files'],
		description: 'What the Files filter of unified search says before a file name is typed.',
	},
	searchEmptyFilesIn: {
		id: 'workbench.search.empty.filesIn',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.filesIn'],
		description:
			'What the Files filter of unified search says before a file name is typed, when no file was opened in this run; {workspace} is the shown Workspace whose files it finds.',
	},
	searchEmptySettings: {
		id: 'workbench.search.empty.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.settings'],
		description: 'What the Settings filter of unified search says when it has none to list.',
	},
	searchEmptyWorkspaces: {
		id: 'workbench.search.empty.workspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.search.empty.workspaces'],
		description: 'What the Workspaces filter of unified search says when there are none to list.',
	},
	searchFilterActions: {
		id: 'workbench.search.filters.actions',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.actions'],
		description: 'Actions filter in unified search.',
	},
	searchFilterAgents: {
		id: 'workbench.search.filters.agents',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.agents'],
		description: 'Agents filter in unified search.',
	},
	searchFilterAll: {
		id: 'workbench.search.filters.all',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.all'],
		description: 'All-results filter in unified search.',
	},
	searchFilterFiles: {
		id: 'workbench.search.filters.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.files'],
		description: 'Unified-search filter that lists files.',
	},
	searchFiltersLabel: {
		id: 'workbench.search.filters.label',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.label'],
		description: 'Accessible name for the unified-search filter tablist.',
	},
	searchFilterSettings: {
		id: 'workbench.search.filters.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.settings'],
		description: 'Settings filter in unified search.',
	},
	searchFilterWorkspaces: {
		id: 'workbench.search.filters.workspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.search.filters.workspaces'],
		description: 'Unified-search filter that lists Workspaces.',
	},
	searchFooterBack: {
		id: 'workbench.search.footer.back',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.back'],
		description: 'Footer hint for returning from a nested unified-search picker.',
	},
	searchFooterClose: {
		id: 'workbench.search.footer.close',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.close'],
		description: 'Footer hint for closing unified search.',
	},
	searchFooterConfirm: {
		id: 'workbench.search.footer.confirm',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.confirm'],
		description: 'Footer hint for accepting the choice in a pick box, as Enter does.',
	},
	searchFooterFilter: {
		id: 'workbench.search.footer.filter',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.filter'],
		description: 'Footer hint: Tab moves to the next unified-search filter.',
	},
	searchFooterGoToAgent: {
		id: 'workbench.search.footer.goToAgent',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.goToAgent'],
		description: "Footer hint: Enter goes to the selected Agent's terminal.",
	},
	searchFooterOpenFile: {
		id: 'workbench.search.footer.openFile',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.openFile'],
		description: 'Footer hint: Enter opens the selected file in the editor over the terminal area.',
	},
	searchFooterOpenSetting: {
		id: 'workbench.search.footer.openSetting',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.openSetting'],
		description: 'Footer hint: Enter opens Settings at the selected setting.',
	},
	searchFooterRun: {
		id: 'workbench.search.footer.run',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.run'],
		description: 'Footer hint: Enter runs the selected action.',
	},
	searchFooterSearchAll: {
		id: 'workbench.search.footer.searchAll',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.searchAll'],
		description: 'Footer hint: Enter searches every kind of result for the typed text.',
	},
	searchFooterFind: {
		id: 'workbench.search.footer.find',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.find'],
		description:
			'Footer hint: Enter looks for the typed text, which matched nothing, in the terminal or in the files.',
	},
	searchFooterSelect: {
		id: 'workbench.search.footer.select',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.select'],
		description: 'Footer hint for moving the unified-search highlight.',
	},
	searchFooterShowAll: {
		id: 'workbench.search.footer.showAll',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.showAll'],
		description: 'Footer hint: Enter shows every result of the selected kind.',
	},
	searchFooterSwitchWorkspace: {
		id: 'workbench.search.footer.switchWorkspace',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.switchWorkspace'],
		description: 'Footer hint: Enter switches to the selected Workspace.',
	},
	searchFooterToggle: {
		id: 'workbench.search.footer.toggle',
		defaultMessage: enUSWorkbenchMessages['workbench.search.footer.toggle'],
		description:
			'Footer hint for checking or unchecking the selected item in a pick box of several.',
	},
	searchGroupRecent: {
		id: 'workbench.search.groups.recent',
		defaultMessage: enUSWorkbenchMessages['workbench.search.groups.recent'],
		description:
			'Section of unified search that lists what was chosen in it earlier in this run, before anything is typed.',
	},
	searchGroupSuggested: {
		id: 'workbench.search.groups.suggested',
		defaultMessage: enUSWorkbenchMessages['workbench.search.groups.suggested'],
		description:
			'Section of unified search that offers a few actions to someone new, before anything is typed.',
	},
	searchGroupTop: {
		id: 'workbench.search.groups.top',
		defaultMessage: enUSWorkbenchMessages['workbench.search.groups.top'],
		description:
			'Section of unified search that holds the one result that matches best, above every kind.',
	},
	searchGroupWaiting: {
		id: 'workbench.search.groups.waiting',
		defaultMessage: enUSWorkbenchMessages['workbench.search.groups.waiting'],
		description:
			'Section of unified search, before anything is typed, that lists the Agents stopped on a prompt, then those failed or done that the person has not seen.',
	},
	searchGoToLineWithoutEditor: {
		id: 'workbench.search.goToLine.noEditor',
		defaultMessage: enUSWorkbenchMessages['workbench.search.goToLine.noEditor'],
		description:
			'What unified search lists after a leading `:`, which goes to a line of a text editor, while no text editor shows.',
	},
	searchInputActions: {
		id: 'workbench.search.input.actions',
		defaultMessage: enUSWorkbenchMessages['workbench.search.input.actions'],
		description: 'Input placeholder while the Actions unified-search filter is selected.',
	},
	searchInputAgents: {
		id: 'workbench.search.input.agents',
		defaultMessage: enUSWorkbenchMessages['workbench.search.input.agents'],
		description: 'Input placeholder while the Agents unified-search filter is selected.',
	},
	searchInputAll: {
		id: 'workbench.search.input.all',
		defaultMessage: enUSWorkbenchMessages['workbench.search.input.all'],
		description: 'Input placeholder while the All unified-search filter is selected.',
	},
	searchInputFiles: {
		id: 'workbench.search.input.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.input.files'],
		description: 'Placeholder for the Files filter of unified search.',
	},
	searchInputSettings: {
		id: 'workbench.search.input.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.search.input.settings'],
		description: 'Input placeholder while the Settings unified-search filter is selected.',
	},
	searchInputWorkspaces: {
		id: 'workbench.search.input.workspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.search.input.workspaces'],
		description: 'Placeholder for the Workspaces filter of unified search.',
	},
	searchMachineNotConnected: {
		id: 'workbench.search.machine.notConnected',
		defaultMessage: enUSWorkbenchMessages['workbench.search.machine.notConnected'],
		description:
			'End of a unified search row for an Agent or Workspace whose machine is saved but not connected now.',
	},
	searchNoMatchActions: {
		id: 'workbench.search.noMatch.actions',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.actions'],
		description:
			'Line in unified search when the typed text matches no action; {query} is the text.',
	},
	searchNoMatchAgents: {
		id: 'workbench.search.noMatch.agents',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.agents'],
		description:
			'Line in unified search when the typed text matches no agent; {query} is the text.',
	},
	searchNoMatchAll: {
		id: 'workbench.search.noMatch.all',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.all'],
		description:
			'Line in unified search when the typed text matches nothing of any kind; {query} is the text.',
	},
	searchNoMatchFiles: {
		id: 'workbench.search.noMatch.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.files'],
		description: 'Line in unified search when the typed text matches no file; {query} is the text.',
	},
	searchNoMatchOptions: {
		id: 'workbench.search.noMatch.options',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.options'],
		description:
			'Line in the choice an action asks for in unified search when the typed text matches no option; {query} is the text.',
	},
	searchNoMatchSettings: {
		id: 'workbench.search.noMatch.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.settings'],
		description:
			'Line in unified search when the typed text matches no setting; {query} is the text.',
	},
	searchNoMatchWorkspaces: {
		id: 'workbench.search.noMatch.workspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.search.noMatch.workspaces'],
		description:
			'Line in unified search when the typed text matches no Workspace; {query} is the text.',
	},
	searchFilesLimited: {
		id: 'workbench.search.files.limited',
		defaultMessage: enUSWorkbenchMessages['workbench.search.files.limited'],
		description:
			'Last line of the Files filter of unified search when more files match than it lists; {count} is how many it lists.',
	},
	searchFilesOffline: {
		id: 'workbench.search.files.offline',
		defaultMessage: enUSWorkbenchMessages['workbench.search.files.offline'],
		description:
			"Line in unified search's Files group when the shown Workspace's machine is not connected; {machine} is that machine's name.",
	},
	searchProviderFailed: {
		id: 'workbench.search.providers.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.search.providers.failed'],
		description: 'Status shown when one unified-search provider fails.',
	},
	searchProviderFiles: {
		id: 'workbench.search.providers.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.providers.files'],
		description:
			'What unified search calls the files it searches, as its lines about searching them say {provider}.',
	},
	searchProviderLoading: {
		id: 'workbench.search.providers.loading',
		defaultMessage: enUSWorkbenchMessages['workbench.search.providers.loading'],
		description: 'Status shown while one unified-search provider is loading.',
	},
	searchProviderRetry: {
		id: 'workbench.search.providers.retry',
		defaultMessage: enUSWorkbenchMessages['workbench.search.providers.retry'],
		description: 'Button label for retrying one failed unified-search provider.',
	},
	notificationClose: {
		id: 'workbench.notifications.close',
		defaultMessage: enUSWorkbenchMessages['workbench.notifications.close'],
		description: 'Accessible name of the button that dismisses one notification card.',
	},
	quickInputBusy: {
		id: 'workbench.quickInput.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.busy'],
		description: 'Status shown while the feature that opened a quick input is still working.',
	},
	quickInputCancel: {
		id: 'workbench.quickInput.cancel',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.cancel'],
		description: 'Button that ends a quick pick that asks a question, which then counts as no.',
	},
	quickInputLabel: {
		id: 'workbench.quickInput.label',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.label'],
		description: 'Accessible name of a quick input that its feature gave no title.',
	},
	quickInputNoMatches: {
		id: 'workbench.quickInput.noMatches',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.noMatches'],
		description: 'Shown when the typed filter matches none of a quick pick’s items.',
	},
	quickInputOk: {
		id: 'workbench.quickInput.ok',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.ok'],
		description:
			'Button that does what Enter does in a quick pick: accepts the items checked in one of several, or the path in Save As’s picker.',
	},
	quickInputSelectedCount: {
		id: 'workbench.quickInput.selectedCount',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.selectedCount'],
		description: 'How many items are checked in a quick pick of several.',
	},
	quickInputStep: {
		id: 'workbench.quickInput.step',
		defaultMessage: enUSWorkbenchMessages['workbench.quickInput.step'],
		description: 'Progress through a quick input with several steps, as numbers.',
	},
	searchResultsCount: {
		id: 'workbench.search.results.count',
		defaultMessage: enUSWorkbenchMessages['workbench.search.results.count'],
		description: 'How many results the typed text found, at the end of the unified-search field.',
	},
	searchResultsLabel: {
		id: 'workbench.search.results.label',
		defaultMessage: enUSWorkbenchMessages['workbench.search.results.label'],
		description: 'Accessible name for the unified-search results list.',
	},
	searchFindInTerminal: {
		id: 'workbench.search.find.terminal',
		defaultMessage: enUSWorkbenchMessages['workbench.search.find.terminal'],
		description:
			'Row in unified search when the text {query} matched nothing: Enter opens the find of the terminal in focus with that text.',
	},
	searchFindInFiles: {
		id: 'workbench.search.find.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.find.files'],
		description:
			'Row in unified search when the text {query} matched nothing: Enter searches the text of the files in the Search view of the File Bar.',
	},
	searchSearchAll: {
		id: 'workbench.search.searchAll',
		defaultMessage: enUSWorkbenchMessages['workbench.search.searchAll'],
		description:
			'Row in a unified-search filter that matched nothing: Enter searches every kind for {query}, which finds {count} results; none says no count.',
	},
	searchSearching: {
		id: 'workbench.search.searching',
		defaultMessage: enUSWorkbenchMessages['workbench.search.searching'],
		description:
			'Shown at the end of the unified-search field while results are still being found.',
	},
	searchWorkspaceCurrent: {
		id: 'workbench.search.workspace.current',
		defaultMessage: enUSWorkbenchMessages['workbench.search.workspace.current'],
		description: 'End of the unified search row for the Workspace the window shows now.',
	},
	searchShowAllActions: {
		id: 'workbench.search.showAll.actions',
		defaultMessage: enUSWorkbenchMessages['workbench.search.showAll.actions'],
		description:
			'Row under the actions unified search lists: Enter shows all {count} of them in the Actions filter.',
	},
	searchShowAllAgents: {
		id: 'workbench.search.showAll.agents',
		defaultMessage: enUSWorkbenchMessages['workbench.search.showAll.agents'],
		description:
			'Row under the agents unified search lists: Enter shows all {count} of them in the Agents filter.',
	},
	searchShowAllFiles: {
		id: 'workbench.search.showAll.files',
		defaultMessage: enUSWorkbenchMessages['workbench.search.showAll.files'],
		description:
			'Row under the files unified search lists: Enter shows all {count} of them in the Files filter.',
	},
	searchShowAllSettings: {
		id: 'workbench.search.showAll.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.search.showAll.settings'],
		description:
			'Row under the settings unified search lists: Enter shows all {count} of them in the Settings filter.',
	},
	searchShowAllWorkspaces: {
		id: 'workbench.search.showAll.workspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.search.showAll.workspaces'],
		description:
			'Row under the Workspaces unified search lists: Enter shows all {count} of them in the Workspaces filter.',
	},
	settings: {
		id: 'workbench.sidebar.items.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.settings'],
		description: 'Label for the settings entry in the Workbench sidebar footer.',
	},
	settingsFileOpen: {
		id: 'workbench.settings.actions.openFile',
		defaultMessage: enUSWorkbenchMessages['workbench.settings.actions.openFile'],
		description:
			'Action, listed by Search, that opens the settings file, config.toml, in the window’s own editor.',
	},
	settingOpen: {
		id: 'workbench.settings.actions.openSetting',
		defaultMessage: enUSWorkbenchMessages['workbench.settings.actions.openSetting'],
		description:
			'Semantic action that opens Settings at one setting’s row, as choosing a setting in Search does.',
	},
	shortcuts: {
		id: 'workbench.sidebar.items.shortcuts',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.shortcuts'],
		description:
			'Command and sidebar footer button that opens the keyboard shortcut reference in Settings.',
	},
	update: {
		id: 'workbench.sidebar.items.update',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.update'],
		description:
			'Button in About and Action, shown only while a newer Orchbee version is offered, that downloads it if nothing has, installs it and reopens the window on that version.',
	},
	updateTooltip: {
		id: 'workbench.sidebar.items.updateTooltip',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.items.updateTooltip'],
		description:
			"Tooltip of the update sign at the foot of the window's narrow bar, and what About says beside Update, while a downloaded version is ready; version is the newer Orchbee version the window installs and switches to. Terminals keep running through the switch.",
	},
	updateDownloading: {
		id: 'workbench.update.downloading',
		defaultMessage: enUSWorkbenchMessages['workbench.update.downloading'],
		description:
			"What the update sign's tooltip and About say after Update while the version is downloaded and how much has arrived is not known yet.",
	},
	updateDownloadingProgress: {
		id: 'workbench.update.downloadingProgress',
		defaultMessage: enUSWorkbenchMessages['workbench.update.downloadingProgress'],
		description:
			'The same once it is known; progress is the part of the download that has arrived, from 0 to 1.',
	},
	updateKeepsRunning: {
		id: 'workbench.update.keepsRunning',
		defaultMessage: enUSWorkbenchMessages['workbench.update.keepsRunning'],
		description:
			'Quiet line beside Update at the foot of the card that shows what an update brings: updating ends no terminal and no Agent.',
	},
	updateNoticeSession: {
		id: 'workbench.update.notice.session',
		defaultMessage: enUSWorkbenchMessages['workbench.update.notice.session'],
		description:
			"Title of the notice at the sidebar's foot while the Session's Server runs an older Orchbee than the window and could not move by itself; why stands under it, and an Update button beside it.",
	},
	updateNoticeTitle: {
		id: 'workbench.update.notice.title',
		defaultMessage: enUSWorkbenchMessages['workbench.update.notice.title'],
		description:
			"Title of the notice at the sidebar's foot while a newer Orchbee is ready; the first new thing it brings stands under it, and an Update button beside it. The sidebar may be as narrow as 200 pixels.",
	},
	updateName: {
		id: 'workbench.update.name',
		defaultMessage: enUSWorkbenchMessages['workbench.update.name'],
		description:
			"Accessible name of the update sign at the foot of the window's narrow bar, a tile with an up arrow, and the first line of its tooltip while the update waits or failed; version is the Orchbee version a press updates to.",
	},
	updateNewVersionAt: {
		id: 'workbench.update.newVersionAt',
		defaultMessage: enUSWorkbenchMessages['workbench.update.newVersionAt'],
		description:
			'Name of a control that carries a small dot because a newer Orchbee version is out that nothing has downloaded: the Settings button of the narrow bar, and About in the list of Settings pages. place is the name that control has without the dot.',
	},
	updateStoppedBackgroundPrograms: {
		id: 'workbench.update.stopped.backgroundPrograms',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.backgroundPrograms'],
		description:
			"Second line of the update sign's tooltip, short for the notice shown when the update stopped: it waits because a configured command or plugin job runs in the Session.",
	},
	updateStoppedBusy: {
		id: 'workbench.update.stopped.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.busy'],
		description:
			'The same line while the update waits because another update of the Session is still under way.',
	},
	updateStoppedCheckFailed: {
		id: 'workbench.update.stopped.checkFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.checkFailed'],
		description:
			'The same line once reading the list of versions failed, before anything was downloaded.',
	},
	updateStoppedClients: {
		id: 'workbench.update.stopped.clients',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.clients'],
		description:
			'The same line while the update waits because an older Orchbee window or terminal interface that cannot reconnect by itself is connected to the Session.',
	},
	updateStoppedDownloadFailed: {
		id: 'workbench.update.stopped.downloadFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.downloadFailed'],
		description: 'The same line once the download failed.',
	},
	updateStoppedHostRequired: {
		id: 'workbench.update.stopped.hostRequired',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.hostRequired'],
		description:
			'The same line while the update waits for the person because it would restart every terminal; a press asks before it does.',
	},
	updateStoppedInstallFailed: {
		id: 'workbench.update.stopped.installFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.installFailed'],
		description: 'The same line once installing the downloaded version failed.',
	},
	updateStoppedLaunchFailed: {
		id: 'workbench.update.stopped.launchFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.launchFailed'],
		description:
			'The same line once the window could not open the newer Orchbee version it switches to.',
	},
	updateStoppedOther: {
		id: 'workbench.update.stopped.other',
		defaultMessage: enUSWorkbenchMessages['workbench.update.stopped.other'],
		description: 'The same line once the update of the Session failed.',
	},
	updateSwitching: {
		id: 'workbench.update.switching',
		defaultMessage: enUSWorkbenchMessages['workbench.update.switching'],
		description:
			"What the update sign's tooltip and About say after Update while the window prepares the switch to the installed version and makes it.",
	},
	starRepository: {
		id: 'workbench.repository.star',
		defaultMessage: enUSWorkbenchMessages['workbench.repository.star'],
		description:
			"Action, listed by Search, that opens Orchbee's repository on GitHub in the browser, where the person can give it a star.",
	},
	starRepositoryButton: {
		id: 'workbench.repository.starButton',
		defaultMessage: enUSWorkbenchMessages['workbench.repository.starButton'],
		description:
			'Button that runs the same Action beside text that already names GitHub, so it stays short.',
	},
	starHint: {
		id: 'workbench.repository.starHint',
		defaultMessage: enUSWorkbenchMessages['workbench.repository.starHint'],
		description:
			'Hint above the sidebar footer that shows once, after a week of use, with that button beneath it.',
	},
	updateSessionUpdating: {
		id: 'workbench.update.session.updating',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.updating'],
		description:
			"Status notice while Orchbee moves a Session that runs an older version onto this window's version by itself; version is this window's version. The window reloads once it is done.",
	},
	updateSessionBackgroundPrograms: {
		id: 'workbench.update.session.backgroundPrograms',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.backgroundPrograms'],
		description:
			"Notice when the Session, which runs the older sessionVersion, cannot move to this window's version yet because a configured command or plugin job runs in it; Update tries again.",
	},
	updateSessionBackgroundProgramsByItself: {
		id: 'workbench.update.session.backgroundProgramsByItself',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.backgroundProgramsByItself'],
		description:
			"Notice when the Session, which runs the older sessionVersion, cannot move to this window's version yet because a configured command or plugin job runs in it, and its Server moves it by itself once that ends; Update also tries again.",
	},
	updateSessionBusy: {
		id: 'workbench.update.session.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.busy'],
		description:
			"Notice when the Session, which runs the older sessionVersion, cannot move to this window's version yet because another update of it, such as its own Server's, is still under way after a long wait; Update tries again.",
	},
	updateSessionBusyByItself: {
		id: 'workbench.update.session.busyByItself',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.busyByItself'],
		description:
			"Notice when the Session, which runs the older sessionVersion, cannot move to this window's version yet because another update of it is still under way after a long wait, and its Server moves it by itself once that ends; Update also tries again.",
	},
	updateSessionClients: {
		id: 'workbench.update.session.clients',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.clients'],
		description:
			'Notice when the Session, which runs the older sessionVersion, cannot move yet because an older Orchbee window or terminal interface that cannot reconnect by itself is connected; Update tries again.',
	},
	updateSessionClientsByItself: {
		id: 'workbench.update.session.clientsByItself',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.clientsByItself'],
		description:
			'Notice when the Session, which runs the older sessionVersion, cannot move yet because an older Orchbee window or terminal interface that cannot reconnect by itself is connected, and its Server moves it by itself once that one quits; Update also tries again.',
	},
	updateSessionHostRequired: {
		id: 'workbench.update.session.hostRequired',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.hostRequired'],
		description:
			'Notice when moving the Session, which runs the older sessionVersion, would restart every terminal, so it waits for the person; Update asks before restarting.',
	},
	updateSessionOther: {
		id: 'workbench.update.session.other',
		defaultMessage: enUSWorkbenchMessages['workbench.update.session.other'],
		description:
			"Notice when the Session, which runs the older sessionVersion, could not move to this window's version because its update did not finish; Update tries again.",
	},
	updateTerminalsLeftNotice: {
		id: 'workbench.update.terminalsLeft.notice',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.notice'],
		description:
			"Persistent notice once the Session runs this window's version but {count} terminals could not move off an older Terminal Host. title is the first of them as the sidebar lists them, by the name its sidebar row shows, and workspace is its Workspace's name; with more than one, the English names how many more there are through the plural offset. They keep running there; nothing restarts until the person chooses it in the list.",
	},
	updateTerminalsLeftAction: {
		id: 'workbench.update.terminalsLeft.action',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.action'],
		description:
			'Button beside that notice, and in About › Updates, that opens the list of those {count} terminals; it restarts nothing itself.',
	},
	updateTerminalsLeftTitle: {
		id: 'workbench.update.terminalsLeft.title',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.title'],
		description:
			'Title of the list of the terminals that still run on an older Terminal Host, one row per terminal by the names the sidebar shows.',
	},
	updateTerminalsLeftDescription: {
		id: 'workbench.update.terminalsLeft.description',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.description'],
		description:
			"The lines under that title: the terminals keep running untouched; restarting one ends its program and starts a new terminal in its place and folder on this window's version; with the Restore terminals after restart setting on, a supported Agent resumes its conversation there and every other terminal shows its earlier output, as after a restart.",
	},
	updateTerminalsLeftGoTo: {
		id: 'workbench.update.terminalsLeft.goTo',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.goTo'],
		description:
			'Button on a row of that list that closes the list and shows that terminal, as its sidebar row does.',
	},
	updateTerminalsLeftRestart: {
		id: 'workbench.update.terminalsLeft.restart',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.restart'],
		description:
			"Button on a row of that list that restarts that terminal at once on this window's version, without asking again.",
	},
	updateTerminalsLeftRestarting: {
		id: 'workbench.update.terminalsLeft.restarting',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.restarting'],
		description:
			'What a row of that list says while its terminal restarts or waits for its turn to.',
	},
	updateTerminalsLeftRestartFailed: {
		id: 'workbench.update.terminalsLeft.restartFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.restartFailed'],
		description:
			'What a row of that list says once its terminal did not restart; it keeps running on the older Host, and the row stays.',
	},
	updateTerminalsLeftRestartAll: {
		id: 'workbench.update.terminalsLeft.restartAll',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.restartAll'],
		description:
			'Button in the footer of that list that restarts every terminal it lists, one at a time, without asking again.',
	},
	updateTerminalsLeftClose: {
		id: 'workbench.update.terminalsLeft.close',
		defaultMessage: enUSWorkbenchMessages['workbench.update.terminalsLeft.close'],
		description:
			'Button that closes that list; restarts it already started go on, and the terminals not restarted stay left.',
	},
	updateUnavailable: {
		id: 'workbench.update.unavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.update.unavailable'],
		description:
			'Notice after Update when there was nothing to update by the time it ran, as the TUI says it.',
	},
	updateInstalling: {
		id: 'workbench.update.installing',
		defaultMessage: enUSWorkbenchMessages['workbench.update.installing'],
		description:
			'Status notice after Update while the downloaded Orchbee version is installed; every window then switches to it by itself. Worded as the TUI says it.',
	},
	updateInstallFailed: {
		id: 'workbench.update.installFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.installFailed'],
		description:
			'Notice after Update when installing the downloaded version failed and nothing changed. orchbee update is a command, which is not translated. Worded as the TUI says it.',
	},
	updateFailed: {
		id: 'workbench.update.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.update.failed'],
		description:
			'Notice when the window could not open the newer Orchbee version it switches to; this window stays, and Update stays offered.',
	},
	updateFailedSessionStopped: {
		id: 'workbench.update.failedSessionStopped',
		defaultMessage: enUSWorkbenchMessages['workbench.update.failedSessionStopped'],
		description:
			'Notice when the person confirmed restarting every terminal, the Session stopped, and the window could not open the newer version; Reconnect is the button that starts the Session again.',
	},
	updateHostReplacementWithdrawn: {
		id: 'workbench.update.hostReplacementWithdrawn',
		defaultMessage: enUSWorkbenchMessages['workbench.update.hostReplacementWithdrawn'],
		description:
			'Notice when the question before restarting every terminal no longer applies, since another update already brought the Session to the version; it closes and nothing restarts. Worded as the TUI says it.',
	},
	updateWaitingBackgroundPrograms: {
		id: 'workbench.update.waiting.backgroundPrograms',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.backgroundPrograms'],
		description:
			'Notice when the window cannot switch to the newer version yet, because the Session must restart for it and a configured command or plugin job runs in it. Worded as the TUI says it.',
	},
	updateWaitingBackgroundProgramsByItself: {
		id: 'workbench.update.waiting.backgroundProgramsByItself',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.backgroundProgramsByItself'],
		description:
			"Notice when the window cannot switch to the newer version yet, because the Session must restart for it and a configured command or plugin job runs in it, and the Session's Server moves it by itself once that ends. Worded as the TUI says it.",
	},
	updateWaitingBusy: {
		id: 'workbench.update.waiting.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.busy'],
		description:
			'Notice when the window cannot switch to the newer version yet, because another update of the Session is still under way after a long wait. Worded as the TUI says it.',
	},
	updateWaitingBusyByItself: {
		id: 'workbench.update.waiting.busyByItself',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.busyByItself'],
		description:
			"Notice when the window cannot switch to the newer version yet, because another update of the Session is still under way after a long wait, and the Session's Server moves it by itself once that ends. Worded as the TUI says it.",
	},
	updateWaitingClients: {
		id: 'workbench.update.waiting.clients',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.clients'],
		description:
			'Notice when the window cannot switch to the newer version yet, because an older Orchbee window or terminal interface that cannot reconnect by itself is connected to the Session. Worded as the TUI says it.',
	},
	updateWaitingClientsByItself: {
		id: 'workbench.update.waiting.clientsByItself',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.clientsByItself'],
		description:
			"Notice when the window cannot switch to the newer version yet, because an older Orchbee window or terminal interface that cannot reconnect by itself is connected to the Session, and the Session's Server moves it by itself once that one quits. Worded as the TUI says it.",
	},
	updateWaitingHostRequired: {
		id: 'workbench.update.waiting.hostRequired',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.hostRequired'],
		description:
			'Notice when switching to the newer version would restart every terminal, so it waits for the person; Update asks before restarting. Worded as the TUI says it.',
	},
	updateWaitingOther: {
		id: 'workbench.update.waiting.other',
		defaultMessage: enUSWorkbenchMessages['workbench.update.waiting.other'],
		description:
			'Notice when the Session could not restart for the newer version, so the window did not switch; Update tries again. Worded as the TUI says it.',
	},
	actionUnavailable: {
		id: 'workbench.actions.unavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.actions.unavailable'],
		description:
			'Notice after an Action the person invoked from a control, menu, or shortcut could not run because it is not available right now, such as a disabled or unregistered Action.',
	},
	tabsRenameNotApplied: {
		id: 'workbench.tabs.rename.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.rename.notApplied'],
		description: 'Notice after renaming a Tab was refused or failed, worded as the TUI names it.',
	},
	tabsMoveNotApplied: {
		id: 'workbench.tabs.move.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.move.notApplied'],
		description: 'Notice after moving a Tab was refused or failed, worded as the TUI names it.',
	},
	tabsSwitchNotApplied: {
		id: 'workbench.tabs.switch.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.switch.notApplied'],
		description: 'Notice after switching Tabs was refused or failed, worded as the TUI names it.',
	},
	panelsMoveNotApplied: {
		id: 'workbench.panels.move.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.move.notApplied'],
		description: 'Notice after moving a Panel was refused or failed, worded as the TUI names it.',
	},
	panelsSplitNotApplied: {
		id: 'workbench.panels.split.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.split.notApplied'],
		description:
			'Notice after splitting a Panel was refused or failed, worded as the TUI names it.',
	},
	splitLimit: {
		id: 'workbench.panels.split.limit',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.split.limit'],
		description:
			'Notice after a split, or a move that puts something beside a Panel or an Area, was refused because that place is split too many times, worded as the TUI names it.',
	},
	terminalPathsNotInserted: {
		id: 'workbench.terminal.paths.notInserted',
		defaultMessage: enUSWorkbenchMessages['workbench.terminal.paths.notInserted'],
		description:
			'Notice after files and folders dropped on a terminal could not be typed into it as their paths.',
	},
	projectRenameNotApplied: {
		id: 'workbench.projects.rename.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.rename.notApplied'],
		description:
			'Notice after renaming a Project was refused or failed, worded as the TUI names it.',
	},
	workspaceRenameNotApplied: {
		id: 'workbench.workspaces.rename.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.rename.notApplied'],
		description:
			'Notice after renaming a Workspace was refused or failed, worded as the TUI names it.',
	},
	workspaceCreateNotApplied: {
		id: 'workbench.workspaces.create.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.create.notApplied'],
		description:
			'Notice after creating a Workspace was refused or failed, worded as the TUI names it.',
	},
	tabCloseSingleNotApplied: {
		id: 'workbench.tab.close.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.tab.close.notApplied'],
		description: 'Notice after closing a Tab was refused or failed, worded as the TUI names it.',
	},
	panelCloseNotApplied: {
		id: 'workbench.panel.close.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.panel.close.notApplied'],
		description: 'Notice after closing a Panel was refused or failed, worded as the TUI names it.',
	},
	updateMachines: {
		id: 'workbench.update.machines',
		defaultMessage: enUSWorkbenchMessages['workbench.update.machines'],
		description:
			"Status notice after Update while the Session first waits, up to five minutes, for {count} of its remote machines to install the new Orchbee version; the update goes on once they are done. The update sign's tooltip and About say it too.",
	},
	updateHostReplacementTitle: {
		id: 'workbench.update.hostReplacement.title',
		defaultMessage: enUSWorkbenchMessages['workbench.update.hostReplacement.title'],
		description:
			'Title of the confirmation after Update when the new version cannot keep the terminals running and must restart them; worded as the TUI asks it.',
	},
	updateHostReplacementDescription: {
		id: 'workbench.update.hostReplacement.description',
		defaultMessage: enUSWorkbenchMessages['workbench.update.hostReplacement.description'],
		description:
			'Body of that confirmation: every terminal restarts in its folder and the programs in them end.',
	},
	updateHostReplacementConfirm: {
		id: 'workbench.update.hostReplacement.confirm',
		defaultMessage: enUSWorkbenchMessages['workbench.update.hostReplacement.confirm'],
		description: 'Destructive button of that confirmation, which restarts every terminal.',
	},
	environmentDevelopment: {
		id: 'workbench.sidebar.environment.development',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.environment.development'],
		description:
			'Sidebar footer marker, a word or two, shown only in a development build of Orchbee.',
	},
	environmentDevelopmentCheckout: {
		id: 'workbench.sidebar.environment.developmentCheckout',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.environment.developmentCheckout'],
		description:
			'Tooltip of the development marker; checkout is the folder name of the source checkout the build came from.',
	},
	environmentTest: {
		id: 'workbench.sidebar.environment.test',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.environment.test'],
		description: 'Sidebar footer marker, a word or two, shown only in a test build of Orchbee.',
	},
	environmentTestCheckout: {
		id: 'workbench.sidebar.environment.testCheckout',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.environment.testCheckout'],
		description:
			'Tooltip of the test marker; checkout is the folder name of the source checkout the build came from.',
	},
	showSidebar: {
		id: 'workbench.sidebar.actions.show',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.actions.show'],
		description: 'Action that shows the Workbench sidebar.',
	},
	toggleSidebar: {
		id: 'workbench.sidebar.actions.toggle',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.actions.toggle'],
		description: 'Action that toggles Workbench sidebar visibility.',
	},
	mobileTabs: {
		id: 'workbench.tabs.mobile.all',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.mobile.all'],
		description:
			'Mobile layout bar button and Tab list title naming all Tabs of the Workspace; the count follows it.',
	},
	mobileTabsLabel: {
		id: 'workbench.tabs.mobile.allLabel',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.mobile.allLabel'],
		description: 'Accessible name of the mobile layout button that shows or hides the Tab list.',
	},
	mobileCurrentTab: {
		id: 'workbench.tabs.mobile.current',
		defaultMessage: enUSWorkbenchMessages['workbench.tabs.mobile.current'],
		description:
			'Accessible name of the current Tab centered on the mobile layout bar; choosing it shows the Tab list.',
	},
	railLabel: {
		id: 'workbench.rail.label',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.label'],
		description:
			"Accessible label of the narrow bar at the window's start, whose tiles choose which Project the sidebar lists.",
	},
	railAllWorkspaces: {
		id: 'workbench.rail.allWorkspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.allWorkspaces'],
		description:
			'Name and tooltip of the tile with the Orchbee mark, which has the sidebar list every Workspace.',
	},
	railRecents: {
		id: 'workbench.rail.recents',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.recents'],
		description:
			'Name of the tile that has the sidebar list only the Workspaces that are in no Project, and the title of its card.',
	},
	railScopeState: {
		id: 'workbench.rail.scopeState',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.scopeState'],
		description:
			"Accessible name of a tile that marks its most urgent Agent's state. scope is the Project's name, All Workspaces or Workspaces outside Projects, state the state in words, such as Needs attention.",
	},
	railMore: {
		id: 'workbench.rail.more',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.more'],
		description:
			"Name and tooltip of the gear at the narrow bar's foot, whose menu holds what belongs to the whole window: Usage, Ports & Processes, links to Orchbee's own pages, and Settings.",
	},
	railMoreInBrowser: {
		id: 'workbench.rail.more.inBrowser',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.more.inBrowser'],
		description:
			"Accessible name of a row of the gear's menu that ends with an arrow, because it opens a page outside Orchbee; {name} is what the row shows, such as GitHub.",
	},
	railMoreShortcuts: {
		id: 'workbench.rail.more.shortcuts',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.more.shortcuts'],
		description: "Row of the gear's menu that opens the list of keyboard shortcuts in Settings.",
	},
	railMoreWhatsNew: {
		id: 'workbench.rail.more.whatsNew',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.more.whatsNew'],
		description:
			"Row of the gear's menu that opens the page of what the running version added, improved and fixed.",
	},
	railMoreX: {
		id: 'workbench.rail.more.x',
		defaultMessage: enUSWorkbenchMessages['workbench.rail.more.x'],
		description:
			"Row of the gear's menu that opens Orchbee's account on the social network X in the browser. The former name in brackets tells it from a close button. Both names stay as they are.",
	},
	productName: {
		id: 'workbench.sidebar.productName',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.productName'],
		description: "The product's name after its mark, at the sidebar's top. Never translated.",
	},
	sidebarLabel: {
		id: 'workbench.sidebar.label',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.label'],
		description: 'Accessible label for the Workbench navigation sidebar.',
	},
	branchNew: {
		id: 'workbench.branches.new',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.new'],
		description:
			'Menu and Search command that opens the New Branch form, whose branch gets a folder of files of its own; nothing is created until the form is submitted.',
	},
	branchOpen: {
		id: 'workbench.branches.open',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.open'],
		description:
			'Submenu and Search command that lists the branches that exist and opens one in a Workspace.',
	},
	branchesOnDisk: {
		id: 'workbench.branches.onDisk',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.onDisk'],
		description: 'Heading of the branches whose files are on disk while no Workspace has them.',
	},
	branchesOthers: {
		id: 'workbench.branches.others',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.others'],
		description:
			'Heading of the branches that are open already or have no files on disk, under those on disk.',
	},
	branchOpened: {
		id: 'workbench.branches.opened',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.opened'],
		description: 'End of a branch’s row: a Workspace has it, and choosing it goes there.',
	},
	branchesSearch: {
		id: 'workbench.branches.search',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.search'],
		description: 'Placeholder and accessible name of the search field over the branches.',
	},
	branchesNoMatch: {
		id: 'workbench.branches.noMatch',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.noMatch'],
		description: 'Shown in place of the branches when none matches the search.',
	},
	branchesMore: {
		id: 'workbench.branches.more',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.more'],
		description: 'Last, disabled row of a list that leaves branches out.',
	},
	branchesReading: {
		id: 'workbench.branches.reading',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.reading'],
		description: 'Disabled row shown until Git has listed the branches.',
	},
	branchesNone: {
		id: 'workbench.branches.none',
		defaultMessage: enUSWorkbenchMessages['workbench.branches.none'],
		description: 'Disabled row where the repository has no branch to open.',
	},
	workspaceCreateInSameFolder: {
		id: 'workbench.workspaces.actions.createInSameFolder',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.createInSameFolder'],
		description: 'Command that makes another Workspace at once in the folder where one stands.',
	},
	workspaceFirstTitle: {
		id: 'workbench.workspaces.first.title',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.first.title'],
		description: 'Question above the ways to start in a window without any Workspace.',
	},
	workspaceFirstOpenFolder: {
		id: 'workbench.workspaces.first.openFolder',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.first.openFolder'],
		description: 'What a click on Open Folder… leads to, under its name while nothing is open.',
	},
	workspaceFirstNewProject: {
		id: 'workbench.workspaces.first.newProject',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.first.newProject'],
		description: 'What a click on New Project… leads to, under its name while nothing is open.',
	},
	workspaceFirstNewTerminal: {
		id: 'workbench.workspaces.first.newTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.first.newTerminal'],
		description: 'What a click on New Terminal leads to, under its name while nothing is open.',
	},
	workspaceOpenFolder: {
		id: 'workbench.workspaces.actions.openFolder',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.openFolder'],
		description: 'Command that asks for a folder and opens it in a new Workspace.',
	},
	workspaceAddRepository: {
		id: 'workbench.workspaces.actions.addRepository',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.actions.addRepository'],
		description:
			'Command of a Workspace whose folder holds the worktrees of several repositories, which adds one more.',
	},
	worktreeFormTitle: {
		id: 'workbench.worktrees.form.title',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.title'],
		description:
			'Title of the form that makes a new branch with its own files; `place` names the repository, or what holds several.',
	},
	worktreeFormTitleUnplaced: {
		id: 'workbench.worktrees.form.titleUnplaced',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.titleUnplaced'],
		description: 'Title of the New Branch form while Git has not named the repository.',
	},
	worktreeFormAddTitle: {
		id: 'workbench.worktrees.form.addTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.addTitle'],
		description:
			'Title of the form that adds the worktree of one more repository to the Workspace `name`.',
	},
	worktreeFormName: {
		id: 'workbench.worktrees.form.name',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.name'],
		description:
			'Label of the New Branch form field that names the branch, its folder and its Workspace.',
	},
	worktreeFormNameHelp: {
		id: 'workbench.worktrees.form.nameHelp',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.nameHelp'],
		description: 'Under the name field of the New Branch form: what takes the name.',
	},
	worktreeFormNameTakes: {
		id: 'workbench.worktrees.form.nameTakes',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.nameTakes'],
		description:
			'Under the name field of the New Branch form while the typed name holds spaces, which become dashes.',
	},
	worktreeFormBranchExists: {
		id: 'workbench.worktrees.form.branchExists',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.branchExists'],
		description:
			'Under the name field while the typed branch exists already, so that nothing new is made.',
	},
	worktreeFormRepositories: {
		id: 'workbench.worktrees.form.repositories',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.repositories'],
		description: 'Label of the list of repositories in which the New Branch form makes the branch.',
	},
	worktreeFormFrom: {
		id: 'workbench.worktrees.form.from',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.from'],
		description:
			'End of a repository’s row in the New Branch form: what its new branch starts at; a press changes it.',
	},
	worktreeFormHasBranch: {
		id: 'workbench.worktrees.form.hasBranch',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.hasBranch'],
		description:
			'End of a repository’s row in the New Branch form where the repository has the typed branch already.',
	},
	worktreeFormIncluded: {
		id: 'workbench.worktrees.form.included',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.included'],
		description:
			'End of a repository’s row in the Add a Repository form for one the Workspace has.',
	},
	worktreeFormAnotherRepository: {
		id: 'workbench.worktrees.form.anotherRepository',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.anotherRepository'],
		description:
			'Button of the New Branch form that asks for a folder and lists its repositories too.',
	},
	worktreeFormRepositoryFolder: {
		id: 'workbench.worktrees.form.repositoryFolder',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.repositoryFolder'],
		description:
			'Label of the field for the folder of another repository, where no folder picker is there.',
	},
	worktreeFormNoRepository: {
		id: 'workbench.worktrees.form.noRepository',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.noRepository'],
		description: 'Error where the chosen folder holds no repository to list.',
	},
	worktreeFormOpen: {
		id: 'workbench.worktrees.form.open',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.open'],
		description: 'Submits the New Branch form while the typed branch exists already.',
	},
	worktreeFormAdd: {
		id: 'workbench.worktrees.form.add',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.add'],
		description: 'Adds a folder’s repositories to the list, and submits the Add a Repository form.',
	},
	worktreeFormBranchInvalid: {
		id: 'workbench.worktrees.form.branchInvalid',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.branchInvalid'],
		description: 'Error under the Branch field when its text cannot name a Git branch.',
	},
	worktreeFormBase: {
		id: 'workbench.worktrees.form.base',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.base'],
		description:
			'Label of the New Worktree form field naming the branch, tag or commit the Worktree starts from.',
	},
	worktreeFormBaseDefault: {
		id: 'workbench.worktrees.form.baseDefault',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.baseDefault'],
		description:
			'Placeholder of a blank Base while the form cannot tell which default the repository has.',
	},
	worktreeFormBaseNamed: {
		id: 'workbench.worktrees.form.baseNamed',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.baseNamed'],
		description:
			'Placeholder of a blank Base: the default base from Settings, or HEAD in a repository without it.',
	},
	worktreeFormBaseInvalid: {
		id: 'workbench.worktrees.form.baseInvalid',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.baseInvalid'],
		description: 'Error under the Base field when its text cannot name a branch, tag or commit.',
	},
	worktreeFormOptions: {
		id: 'workbench.worktrees.form.options',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.options'],
		description: 'Disclosure for the optional settings of one Worktree.',
	},
	worktreeFormSummary: {
		id: 'workbench.worktrees.form.summary',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.summary'],
		description:
			'Under the closed Base and location disclosure: the base the checkout starts from and the folder it goes to, as typed or by default.',
	},
	worktreeFormPath: {
		id: 'workbench.worktrees.form.path',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.path'],
		description: 'Exact folder of the new checkout for this creation.',
	},
	worktreeFormPathDefault: {
		id: 'workbench.worktrees.form.pathDefault',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.pathDefault'],
		description:
			'Placeholder of a blank Location while the location setting gives no folder: an absolute path for this creation only.',
	},
	worktreeFormSettings: {
		id: 'workbench.worktrees.form.settings',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.settings'],
		description: 'Opens the Worktrees settings, where the default base and location are set.',
	},
	worktreeFormRepositorySettings: {
		id: 'workbench.worktrees.form.repositorySettings',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.repositorySettings'],
		description:
			'Link in the New Worktree form to the settings of its repository alone: location, base and setup commands.',
	},
	worktreeFormKeep: {
		id: 'workbench.worktrees.form.keep',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.keep'],
		description:
			'Box under Base and Location: ticked, what is typed there becomes the default of this repository.',
	},
	worktreeFormKeepTogether: {
		id: 'workbench.worktrees.form.keepTogether',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.keepTogether'],
		description:
			'Checkbox of the New Branch form that keeps the changed bases of several repositories.',
	},
	worktreeFormKeepLocation: {
		id: 'workbench.worktrees.form.keepLocation',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.keepLocation'],
		description:
			'Line under that box while a Location is typed: the folder rule it keeps, a path in which {branch} stands for each branch.',
	},
	worktreeDefaultsNotSaved: {
		id: 'workbench.worktrees.defaultsNotSaved',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.defaultsNotSaved'],
		description: 'Notice after a create with that box ticked whose default could not be saved.',
	},
	worktreeFormLocationUnavailable: {
		id: 'workbench.worktrees.form.locationUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.locationUnavailable'],
		description:
			'The Worktree location setting gives no folder for this repository, so creating would fail.',
	},
	worktreeFormPathInvalid: {
		id: 'workbench.worktrees.form.pathInvalid',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.pathInvalid'],
		description: 'Invalid checkout path in the New Worktree form.',
	},
	worktreeFormTooLong: {
		id: 'workbench.worktrees.form.tooLong',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.form.tooLong'],
		description:
			'Error under a New Worktree form field whose text is longer than 1024 UTF-8 bytes.',
	},
	worktreeRemove: {
		id: 'workbench.worktrees.remove',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.remove'],
		description:
			'Destructive Workspace menu command under Close that closes the Workspace and removes its own checkout.',
	},
	worktreeReading: {
		id: 'workbench.worktrees.reading',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.reading'],
		description: 'Disabled menu row while Git lists the checkouts of a Workspace repository.',
	},
	worktreeNotRepository: {
		id: 'workbench.worktrees.notRepository',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.notRepository'],
		description: 'Disabled menu row when the Workspace is not in a Git repository Git trusts.',
	},
	worktreeListingUnavailable: {
		id: 'workbench.worktrees.listingUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.listingUnavailable'],
		description:
			'Disabled row, and refusal, where the Session could not read the repository’s branches.',
	},
	worktreeBranchCheckedOut: {
		id: 'workbench.worktrees.failure.branchCheckedOut',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.branchCheckedOut'],
		description: 'Git checks a branch out only once, and the folder named has it.',
	},
	worktreeCreateRefusedIn: {
		id: 'workbench.worktrees.createRefusedIn',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.createRefusedIn'],
		description: 'Git refused the worktree of one of several repositories, so none was made.',
	},
	worktreeFolderTaken: {
		id: 'workbench.worktrees.failure.folderTaken',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.folderTaken'],
		description: 'The folder for new worktrees holds something else, so nothing was made.',
	},
	worktreeFolderKept: {
		id: 'workbench.worktrees.folderKept',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.folderKept'],
		description:
			'Notice after the worktrees of a Workspace were removed while their folder stayed.',
	},
	worktreeCheckingOutFilesOf: {
		id: 'workbench.worktrees.checkingOutFilesOf',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.checkingOutFilesOf'],
		description:
			'Progress of the worktree of one of several repositories while its files are written.',
	},
	worktreeDeletingFilesOf: {
		id: 'workbench.worktrees.deletingFilesOf',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deletingFilesOf'],
		description:
			'Progress of the worktree of one of several repositories while its files are deleted.',
	},
	worktreeRemoveTitle: {
		id: 'workbench.worktrees.removeTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeTitle'],
		description: 'Title of the confirmation before a Worktree is removed.',
	},
	worktreeRemoveTogether: {
		id: 'workbench.worktrees.removeTogether',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeTogether'],
		description:
			'What removing a Workspace with the worktrees of several repositories does; each is listed below.',
	},
	worktreeRemoveBranchKept: {
		id: 'workbench.worktrees.removeBranchKept',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeBranchKept'],
		description:
			'Under one of several worktrees to be removed whose branch the question does not offer to delete.',
	},
	worktreeRemoveDescription: {
		id: 'workbench.worktrees.removeDescription',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeDescription'],
		description:
			'What removing a Worktree closes and deletes: the Workspace label, its terminal count, the checkout path and the branch Git keeps.',
	},
	worktreeRemoveConfirm: {
		id: 'workbench.worktrees.removeConfirm',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeConfirm'],
		description: 'Destructive confirmation button that removes the Worktree.',
	},
	worktreeRemoveAnyway: {
		id: 'workbench.worktrees.removeAnyway',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeAnyway'],
		description:
			'Destructive confirmation button that removes the Worktree with its uncommitted changes after Git refused to.',
	},
	worktreeRemoveReading: {
		id: 'workbench.worktrees.removeReading',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeReading'],
		description:
			'Pending line in the removal confirmation while Git reads the uncommitted files and the branch.',
	},
	worktreeRemoveUncommitted: {
		id: 'workbench.worktrees.removeUncommitted',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeUncommitted'],
		description:
			'Warning in the removal confirmation naming the uncommitted files the removal deletes: changed and untracked counts, many past what Git counts, or some when Git did not count them.',
	},
	worktreeRemoveDeleteBranch: {
		id: 'workbench.worktrees.removeDeleteBranch',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeDeleteBranch'],
		description: 'Checkbox label in the removal confirmation that also deletes the local branch.',
	},
	worktreeRemoveBranchState: {
		id: 'workbench.worktrees.removeBranchState',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removeBranchState'],
		description:
			'Hint under the delete-branch checkbox: merged into the target branch, or how many commits only this branch has and that deleting it loses.',
	},
	worktreesLeft: {
		id: 'workbench.worktrees.left',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.left'],
		description:
			'Line after a Workspace closed whose worktrees stay on disk, for a few seconds, with the two answers below; {name} is the Workspace.',
	},
	worktreesLeftReopen: {
		id: 'workbench.worktrees.leftReopen',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.leftReopen'],
		description: 'Answer to that line that opens the files in a Workspace of the same name again.',
	},
	worktreesLeftDelete: {
		id: 'workbench.worktrees.leftDelete',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.leftDelete'],
		description: 'Answer to that line that asks before it deletes the files.',
	},
	worktreeDeleteTitle: {
		id: 'workbench.worktrees.deleteTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deleteTitle'],
		description: 'Title of the question before the worktrees of a closed Workspace are deleted.',
	},
	worktreeDeleteDescription: {
		id: 'workbench.worktrees.deleteDescription',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deleteDescription'],
		description:
			'What deleting the one worktree of a closed Workspace does: the checkout path and the branch Git keeps.',
	},
	worktreeDeleteTogether: {
		id: 'workbench.worktrees.deleteTogether',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deleteTogether'],
		description:
			'What deleting the worktrees of several repositories that a closed Workspace left does; each is listed below.',
	},
	worktreeDeleteConfirm: {
		id: 'workbench.worktrees.deleteConfirm',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deleteConfirm'],
		description:
			'Destructive confirmation button that deletes the worktrees of a closed Workspace.',
	},
	worktreeDeleteAnyway: {
		id: 'workbench.worktrees.deleteAnyway',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deleteAnyway'],
		description:
			'Destructive confirmation button that deletes them with their uncommitted changes after Git refused to.',
	},
	worktreeBranchMoved: {
		id: 'workbench.worktrees.branchMoved',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.branchMoved'],
		description:
			'Status line after a removal kept the branch it was asked to delete because the branch moved.',
	},
	worktreeBranchFailed: {
		id: 'workbench.worktrees.branchFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.branchFailed'],
		description: 'Status line after a removal whose branch Git did not delete.',
	},
	worktreeBranchUnknown: {
		id: 'workbench.worktrees.branchUnknown',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.branchUnknown'],
		description: 'Status line after a removal when whether its branch was deleted is unknown.',
	},
	workspaceCreating: {
		id: 'workbench.workspaces.creating',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.creating'],
		description: 'A new Workspace waiting for its first terminal.',
	},
	workspaceClosing: {
		id: 'workbench.workspaces.closing',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.closing'],
		description: 'A Workspace being closed in the sidebar.',
	},
	workspaceUpdating: {
		id: 'workbench.workspaces.updating',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.updating'],
		description: 'A Workspace changing its name, project or machine.',
	},
	projectUpdating: {
		id: 'workbench.projects.updating',
		defaultMessage: enUSWorkbenchMessages['workbench.projects.updating'],
		description: 'A Project change in progress in the sidebar.',
	},
	terminalStarting: {
		id: 'workbench.terminals.starting',
		defaultMessage: enUSWorkbenchMessages['workbench.terminals.starting'],
		description: 'A new terminal starting in a Tab, Panel or child terminal.',
	},
	worktreeCreating: {
		id: 'workbench.worktrees.creating',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.creating'],
		description: 'Status line while a Worktree is created.',
	},
	worktreeOpening: {
		id: 'workbench.worktrees.opening',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.opening'],
		description: 'Status line while a Worktree is opened.',
	},
	worktreeRemoving: {
		id: 'workbench.worktrees.removing',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.removing'],
		description: 'Status line while a Worktree is removed.',
	},
	worktreeDeleting: {
		id: 'workbench.worktrees.deleting',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deleting'],
		description: 'Status line while the worktrees of a closed Workspace are deleted.',
	},
	worktreeCheckingOutFiles: {
		id: 'workbench.worktrees.checkingOutFiles',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.checkingOutFiles'],
		description:
			'Second line of the sidebar row of a Worktree that opens, while Git writes its files.',
	},
	worktreeDeletingFiles: {
		id: 'workbench.worktrees.deletingFiles',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.deletingFiles'],
		description:
			'Second line of the sidebar row of a Workspace while the files of its Worktree are deleted.',
	},
	worktreeOutcomeUnknown: {
		id: 'workbench.worktrees.outcomeUnknown',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.outcomeUnknown'],
		description: 'Status line when a Worktree operation may have taken effect.',
	},
	worktreeCreateFailed: {
		id: 'workbench.worktrees.createFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.createFailed'],
		description: 'Status line when Git or the Worker stopped a Worktree creation.',
	},
	worktreeOpenFailed: {
		id: 'workbench.worktrees.openFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.openFailed'],
		description: 'Status line when Git or the Worker stopped opening a Worktree.',
	},
	worktreeCreateRefused: {
		id: 'workbench.worktrees.createRefused',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.createRefused'],
		description:
			"Notice when Git refused to create a Worktree; reason is Git's own line, in English and without a final stop, such as: not a valid object name: 'develop'.",
	},
	worktreeOpenRefused: {
		id: 'workbench.worktrees.openRefused',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.openRefused'],
		description:
			"Notice when Git refused to open a Worktree; reason is Git's own line, in English and without a final stop.",
	},
	worktreeFailureCheckoutInUse: {
		id: 'workbench.worktrees.failure.checkoutInUse',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.checkoutInUse'],
		description: 'Worktree removal stopped because another Workspace uses the checkout.',
	},
	worktreeFailureCheckoutNotFound: {
		id: 'workbench.worktrees.failure.checkoutNotFound',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.checkoutNotFound'],
		description: 'Worktree operation stopped because Git no longer lists the checkout.',
	},
	worktreeFailureCloseIncomplete: {
		id: 'workbench.worktrees.failure.closeIncomplete',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.closeIncomplete'],
		description: 'Worktree removal stopped because not every terminal closed.',
	},
	worktreeFailureConfigurationUnavailable: {
		id: 'workbench.worktrees.failure.configurationUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.configurationUnavailable'],
		description:
			'Worktree creation stopped because the configured Worktrees directory was unreadable.',
	},
	worktreeFailureDenied: {
		id: 'workbench.worktrees.failure.denied',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.denied'],
		description: 'Worktree operation refused for this window.',
	},
	worktreeFailureDirectoryInUse: {
		id: 'workbench.worktrees.failure.directoryInUse',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.directoryInUse'],
		description: 'Worktree removal stopped because the checkout directory could not be deleted.',
	},
	worktreeFailureFileInUse: {
		id: 'workbench.worktrees.failure.fileInUse',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.fileInUse'],
		description:
			'Worktree removal stopped because a program, named, has a file or folder of the checkout open.',
	},
	worktreeFailureFileInUseUnnamed: {
		id: 'workbench.worktrees.failure.fileInUseUnnamed',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.fileInUseUnnamed'],
		description:
			'Worktree removal stopped because a program has a file or folder of the checkout open.',
	},
	worktreeFailureFolderInUse: {
		id: 'workbench.worktrees.failure.folderInUse',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.folderInUse'],
		description: 'Worktree removal stopped because the folder of the checkout itself is in use.',
	},
	worktreeFailureFolderUnknown: {
		id: 'workbench.worktrees.failure.folderUnknown',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.folderUnknown'],
		description:
			'Worktree removal stopped because the folder at its path is not the worktree Git knows; nothing was deleted.',
	},
	worktreeFailureDirty: {
		id: 'workbench.worktrees.failure.dirty',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.dirty'],
		description: 'Worktree removal stopped because the checkout has changes.',
	},
	worktreeFailureGit: {
		id: 'workbench.worktrees.failure.git',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.git'],
		description: 'Worktree removal stopped by another Git failure.',
	},
	worktreeFailureGitFailed: {
		id: 'workbench.worktrees.failure.gitFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.gitFailed'],
		description: 'Worktree removal stopped because the Git command failed.',
	},
	worktreeFailureInternal: {
		id: 'workbench.worktrees.failure.internal',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.internal'],
		description: 'Worktree operation stopped for a reason the person cannot act on directly.',
	},
	worktreeFailureMainCheckout: {
		id: 'workbench.worktrees.failure.mainCheckout',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.mainCheckout'],
		description: "Worktree removal refused for the repository's main checkout.",
	},
	worktreeFailureNotSubmitted: {
		id: 'workbench.worktrees.failure.notSubmitted',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.notSubmitted'],
		description: 'Worktree operation that never reached the Server.',
	},
	worktreeFailureSessionStopping: {
		id: 'workbench.worktrees.failure.sessionStopping',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.sessionStopping'],
		description: 'Worktree operation stopped because the Session is stopping.',
	},
	worktreeFailureSourceChanged: {
		id: 'workbench.worktrees.failure.sourceChanged',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.sourceChanged'],
		description: 'Worktree operation stopped because the checkout or Workspace changed.',
	},
	worktreeFailureUnsupported: {
		id: 'workbench.worktrees.failure.unsupported',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.unsupported'],
		description: 'Worktree operation the Worker does not support.',
	},
	worktreeFailureWorkerUnavailable: {
		id: 'workbench.worktrees.failure.workerUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.worktrees.failure.workerUnavailable'],
		description: 'Worktree operation stopped because the Worker is unavailable or busy.',
	},
	configuredCommandsCategory: {
		id: 'workbench.configuredCommands.category',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.category'],
		description: 'Action category for the commands the configuration installs.',
	},
	configuredCommandTitle: {
		id: 'workbench.configuredCommands.title',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.title'],
		description: 'A configured command, named by its description or the command text it runs.',
	},
	configuredCommandUnnamed: {
		id: 'workbench.configuredCommands.unnamed',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.unnamed'],
		description: 'A configured command without a description, named by its place in the list.',
	},
	configuredCommandKeyTook: {
		id: 'workbench.configuredCommands.key.took',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.key.took'],
		description:
			'Search row note: this configured command runs on the chord of a default window shortcut, named by its action.',
	},
	configuredCommandKeyYielded: {
		id: 'workbench.configuredCommands.key.yielded',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.key.yielded'],
		description:
			"Search row note: the configured command's chord stays with a shortcut the person set for the named action.",
	},
	configuredCommandKeyTuiOnly: {
		id: 'workbench.configuredCommands.key.tuiOnly',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.key.tuiOnly'],
		description:
			'Search row note: the configured key, as the TUI labels it, such as a prefix key, cannot be bound in the window.',
	},
	configuredCommandFailed: {
		id: 'workbench.configuredCommands.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.failed'],
		description: 'Status notice when a configured command, or the focus on its new Panel, failed.',
	},
	configuredCommandUnknown: {
		id: 'workbench.configuredCommands.unknown',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.unknown'],
		description: 'Status notice when a configured command may or may not have run.',
	},
	configuredCommandBusy: {
		id: 'workbench.configuredCommands.refused.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.busy'],
		description: 'Status notice when a configured command was refused while another runs.',
	},
	configuredCommandConflict: {
		id: 'workbench.configuredCommands.refused.conflict',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.conflict'],
		description: 'Status notice when the configuration changed while a command was starting.',
	},
	configuredCommandDenied: {
		id: 'workbench.configuredCommands.refused.denied',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.denied'],
		description: 'Status notice when the Session does not permit a configured command.',
	},
	configuredCommandInvalidIntent: {
		id: 'workbench.configuredCommands.refused.invalidIntent',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.invalidIntent'],
		description: 'Status notice when the Server refused a configured command as invalid.',
	},
	configuredCommandNotFound: {
		id: 'workbench.configuredCommands.refused.notFound',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.notFound'],
		description: 'Status notice when the configuration no longer holds the chosen command.',
	},
	configuredCommandSessionMismatch: {
		id: 'workbench.configuredCommands.refused.sessionMismatch',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.sessionMismatch'],
		description: 'Status notice when the Session changed under a configured command.',
	},
	configuredCommandSourceExited: {
		id: 'workbench.configuredCommands.refused.sourceExited',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.sourceExited'],
		description:
			'Status notice when the Panel a configured command starts from has a terminal that already exited.',
	},
	configuredCommandStaleSource: {
		id: 'workbench.configuredCommands.refused.staleSource',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.staleSource'],
		description: 'Status notice when the Panel a command starts from changed before it ran.',
	},
	configuredCommandUnavailable: {
		id: 'workbench.configuredCommands.refused.unavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.configuredCommands.refused.unavailable'],
		description: 'Status notice when the Server could not run a configured command.',
	},
	heldRestoreDirectoryUnavailable: {
		id: 'workbench.heldRestore.directoryUnavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.heldRestore.directoryUnavailable'],
		description:
			'Status notice when Retry on a Panel a restore held found its saved directory still unavailable.',
	},
	heldRestoreAgentNotResumed: {
		id: 'workbench.heldRestore.agentNotResumed',
		defaultMessage: enUSWorkbenchMessages['workbench.heldRestore.agentNotResumed'],
		description:
			'Status notice when a held Panel started in the home folder, so its Agent conversation was not resumed.',
	},
	agentResumePromptUnconfirmed: {
		id: 'workbench.agentResume.promptUnconfirmed',
		defaultMessage: enUSWorkbenchMessages['workbench.agentResume.promptUnconfirmed'],
		description:
			'Status notice when the Server gave up resuming an Agent conversation after a restart because the Host never confirmed the shell at its prompt. {agent} is the Agent product name.',
	},
	agentResumeTerminalTooOld: {
		id: 'workbench.agentResume.terminalTooOld',
		defaultMessage: enUSWorkbenchMessages['workbench.agentResume.terminalTooOld'],
		description:
			'Status notice when the Server gave up resuming an Agent conversation after a restart because the terminal was started by an Orchbee that cannot confirm a prompt. {agent} is the Agent product name.',
	},
	agentStartNotFound: {
		id: 'workbench.agentStart.notFound',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.notFound'],
		description:
			'Status notice when the shell of a new terminal did not find the Agent it was to start. {product} is the Agent product name; {key} is the shortcut that opens Start Agent.',
	},
	agentStartNotFoundUnbound: {
		id: 'workbench.agentStart.notFoundUnbound',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.notFoundUnbound'],
		description:
			'Status notice when the shell of a new terminal did not find the Agent it was to start, while Start Agent has no shortcut. {product} is the Agent product name.',
	},
	agentStartExited: {
		id: 'workbench.agentStart.exited',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.exited'],
		description:
			'Status notice when an Agent started in a new terminal quit soon after it started. {product} is the Agent product name.',
	},
	agentStartUnsupportedShell: {
		id: 'workbench.agentStart.unsupportedShell',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.unsupportedShell'],
		description:
			'Status notice when the default launch profile of a new terminal runs a shell Orchbee cannot start an Agent in, so nothing was typed. "Run it" is the Agent; "launch profile" and "default" are the words of the Launch profiles settings. {product} is the Agent product name.',
	},
	agentStartNotAtPrompt: {
		id: 'workbench.agentStart.notAtPrompt',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.notAtPrompt'],
		description:
			'Status notice when an Agent start typed nothing because the shell of the new terminal never confirmed an empty prompt.',
	},
	agentStartTerminalTooOld: {
		id: 'workbench.agentStart.terminalTooOld',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.terminalTooOld'],
		description:
			'Status notice when an Agent start typed nothing because the new terminal was started by an Orchbee that cannot confirm a prompt.',
	},
	agentStartNotTaken: {
		id: 'workbench.agentStart.notTaken',
		defaultMessage: enUSWorkbenchMessages['workbench.agentStart.notTaken'],
		description:
			'Notice when the Session did not take a start of an Agent in a terminal that already runs, or its answer was lost, so nothing says whether the Agent starts. The TUI says the same after its own start in this Panel.',
	},
	heldRestoreNotStarted: {
		id: 'workbench.heldRestore.notStarted',
		defaultMessage: enUSWorkbenchMessages['workbench.heldRestore.notStarted'],
		description:
			'Status notice when starting a held Panel did not start its terminal, for example because the Panel changed.',
	},
	agentConfirmationOffer: {
		id: 'workbench.agentConfirmation.offer',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.offer'],
		description:
			"Status notice offering to answer an Agent's routine confirmations for the person. {agent} is the Agent product name. Three answers follow it.",
	},
	agentConfirmationRun: {
		id: 'workbench.agentConfirmation.run',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.run'],
		description:
			'Answer to the offer and single-choice menu item: Orchbee answers routine confirmations for this one running Agent until it exits.',
	},
	agentConfirmationAgentType: {
		id: 'workbench.agentConfirmation.agentType',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.agentType'],
		description:
			'Answer to the offer and single-choice menu item: Orchbee answers routine confirmations for every Agent of this product, saved as a setting. {agent} is the Agent product name.',
	},
	agentConfirmationNo: {
		id: 'workbench.agentConfirmation.no',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.no'],
		description: 'Answer to the offer: Orchbee never offers again.',
	},
	agentConfirmationMenu: {
		id: 'workbench.agentConfirmation.menu',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.menu'],
		description:
			'Agent row menu entry that opens the three single-choice items for answering routine confirmations.',
	},
	agentConfirmationOff: {
		id: 'workbench.agentConfirmation.off',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.off'],
		description: 'Single-choice menu item: Orchbee answers no confirmation for this Agent.',
	},
	agentConfirmationAllowedCommand: {
		id: 'workbench.agentConfirmation.allowedCommand',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.allowedCommand'],
		description:
			"Timed status notice after Orchbee answered an Agent's confirmation of a command. {command} is the command text.",
	},
	agentConfirmationAllowedCreate: {
		id: 'workbench.agentConfirmation.allowedCreate',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.allowedCreate'],
		description:
			"Timed status notice after Orchbee answered an Agent's confirmation to create a file. {path} is the file path.",
	},
	agentConfirmationAllowedEdit: {
		id: 'workbench.agentConfirmation.allowedEdit',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.allowedEdit'],
		description:
			"Timed status notice after Orchbee answered an Agent's confirmation to edit a file. {path} is the file path.",
	},
	agentConfirmationStopped: {
		id: 'workbench.agentConfirmation.stopped',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.stopped'],
		description:
			"Status notice when Orchbee stopped answering an Agent's confirmations because one confirmation came back after every answer.",
	},
	agentConfirmationNotChanged: {
		id: 'workbench.agentConfirmation.notChanged',
		defaultMessage: enUSWorkbenchMessages['workbench.agentConfirmation.notChanged'],
		description:
			'Status notice when a choice about answering Agent confirmations did not reach the Server or was refused, so nothing changed.',
	},
	panelStartAgentInTerminal: {
		id: 'workbench.panels.actions.startAgentInTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.startAgentInTerminal'],
		description:
			'Row of the Panel menu and of the terminal right-click menu, and name of its Action: it lists the Agents, and the one chosen starts in that terminal, which already runs, at the prompt of its shell.',
	},
	panelNewChildTerminal: {
		id: 'workbench.panels.actions.newChildTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.newChildTerminal'],
		description:
			'Panel menu row, button name and Action that add a child terminal to a Panel, after its main terminal and every child it holds.',
	},
	panelNewChildTerminalMenu: {
		id: 'workbench.panels.actions.newChildTerminalMenu',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.newChildTerminalMenu'],
		description:
			"Name of the arrow beside a Panel bottom bar's New child terminal button that opens every launch profile and Agent to start the child terminal with.",
	},
	panelChildTerminalCollapse: {
		id: 'workbench.panels.childTerminals.collapse',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.collapse'],
		description:
			"Tooltip and accessible name of the button at the top right of a Panel's child terminal drawer, which hides the drawer and shows the main terminal again; the child terminal keeps running.",
	},
	panelChildTerminalClose: {
		id: 'workbench.panels.childTerminals.close',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.close'],
		description:
			"Accessible name of a bottom bar item's close button; {name} is the child terminal's name.",
	},
	panelChildTerminalCloseTitle: {
		id: 'workbench.panels.childTerminals.closeTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.closeTitle'],
		description:
			"Title for the confirmation before closing one child terminal of a Panel. {name} is that terminal's name.",
	},
	panelChildTerminalCloseBusy: {
		id: 'workbench.panels.childTerminals.closeBusy',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.closeBusy'],
		description:
			'Notice when closing one child terminal waits because another terminal in the same Panel is still closing. {name} is that child terminal.',
	},
	panelChildTerminalNotClosed: {
		id: 'workbench.panels.childTerminals.notClosed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.notClosed'],
		description: 'Notice after closing one child terminal of a Panel was refused or failed.',
	},
	childTerminalNotCreated: {
		id: 'workbench.panels.childTerminals.notCreated',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.notCreated'],
		description: 'Notice after creating a child terminal was refused or failed.',
	},
	panelChildTerminalsOverflow: {
		id: 'workbench.panels.childTerminals.overflow',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.overflow'],
		description:
			'Visible text of the bottom bar item that lists the terminals that left the bar; {count} is how many.',
	},
	panelChildTerminalsOverflowLabel: {
		id: 'workbench.panels.childTerminals.overflowLabel',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.childTerminals.overflowLabel'],
		description:
			'Accessible name of the bottom bar item that lists the terminals that left the bar.',
	},
	floatingWindowLabel: {
		id: 'workbench.floating.label',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.label'],
		description:
			"Accessible name of a Workspace's floating window, the one window over its layout, which holds Tabs of the Workspace in its own Tab row.",
	},
	floatingWindowExpand: {
		id: 'workbench.floating.expand',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.expand'],
		description:
			'Button at the end of the Tab row of a window over the Workbench, the floating window or the file overlay, that widens it to the whole window.',
	},
	floatingWindowRestore: {
		id: 'workbench.floating.restore',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.restore'],
		description:
			'Button at the end of the Tab row of a widened floating window or file overlay that returns it to its size before.',
	},
	floatingWindowPictureInPicture: {
		id: 'workbench.floating.pictureInPicture',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.pictureInPicture'],
		description:
			'Button at the end of the Tab row of the floating window or the file overlay that shrinks it to picture in picture, the small card that a click shows again as the window, at the same place and size.',
	},
	floatingWindowClose: {
		id: 'workbench.floating.close',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.close'],
		description:
			"Button at the end of the floating window's Tab row that closes the window with all its Tabs.",
	},
	floatingWindowCloseTitle: {
		id: 'workbench.floating.close.title',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.close.title'],
		description:
			'Title of the confirmation before closing the floating window with all its Tabs, asked only where something may still run in one of them; it names the choice, as the TUI does.',
	},
	floatingWindowCloseCount: {
		id: 'workbench.floating.closeCount',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.closeCount'],
		description:
			'Close button of the floating window shrunk to picture in picture while it holds several contents, so a person sees that all of them close. count is how many it holds.',
	},
	floatingWindowPipCount: {
		id: 'workbench.floating.pipCount',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.pipCount'],
		description:
			'Follows the name of what the floating window shrunk to picture in picture shows, while the window holds several contents; it stays whole while the name shortens. count is how many contents the window holds.',
	},
	floatingWindowRestorePip: {
		id: 'workbench.floating.restorePip',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.restorePip'],
		description:
			'Accessible name of the floating window shrunk to picture-in-picture; activating it shows the window again. name is the title of its active Tab.',
	},
	panelContentCloseTitle: {
		id: 'workbench.panels.contents.closeTitle',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.contents.closeTitle'],
		description:
			"Title for the confirmation before closing one content of a Panel, a terminal with its child terminals. {name} is that content's name.",
	},
	panelContentNotClosed: {
		id: 'workbench.panels.contents.notClosed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.contents.notClosed'],
		description:
			'Notice after one content of a Panel, a terminal or a file, could not be closed from its tab, its row or the Close key.',
	},
	contentMoveNotApplied: {
		id: 'workbench.contents.move.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.notApplied'],
		description:
			'Notice after moving one content of a Panel, a terminal or a file, was refused or failed.',
	},
	floatingWindowMergeNotApplied: {
		id: 'workbench.areas.merge.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.merge.notApplied'],
		description:
			"Notice after merging an Area's Tabs, the floating window's or a docked Area's, into another Area was refused or failed.",
	},
	areasStale: {
		id: 'workbench.areas.stale',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.stale'],
		description:
			'Notice after a move of a content, a Panel, a Tab or an Area was refused because the layout changed elsewhere first.',
	},
	areasMoveNotApplied: {
		id: 'workbench.areas.move.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.move.notApplied'],
		description:
			'Notice after moving a whole Area, an Area of Tabs or the File Bar, within the layout, or the floating window back into it, was refused or failed.',
	},
	areasResizeNotApplied: {
		id: 'workbench.areas.resize.notApplied',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.resize.notApplied'],
		description:
			'Notice after dragging the divider between two Areas of the layout was refused or failed; the divider goes back to where it was.',
	},
	areasMenu: {
		id: 'workbench.areas.menu',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.menu'],
		description:
			"Accessible name of the ⋯ at the end of an Area's Tab row: what else can be done with the file its Tab shows, then with the whole Area.",
	},
	areasMaximize: {
		id: 'workbench.areas.maximize',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.maximize'],
		description:
			'Row of the menu at the end of an Area’s Tab row that shows the Area over the whole layout in this window only, the other Areas and the File Bar out of sight until restored. The menu acts on its Area, so the row is only the verb, as a Panel menu’s Maximize is.',
	},
	areasRestore: {
		id: 'workbench.areas.restore',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.restore'],
		description:
			'Row of a maximized Area’s menu, and name of the button beside it, that shows the whole layout again. Only the verb, as a Panel menu’s Restore is.',
	},
	areasMaximizeToggle: {
		id: 'workbench.areas.maximizeToggle',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.maximizeToggle'],
		description:
			'Action search title of the Action that maximizes the Area the keys act on over the whole layout in this window, or restores the layout.',
	},
	areasClose: {
		id: 'workbench.areas.close',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.close'],
		description:
			"Name, in Search, of the Action that closes every Tab of the docked Area, asking first as closing Tabs does, after which the Area leaves the layout; the layout's last Area of Tabs has none.",
	},
	areasMenuClose: {
		id: 'workbench.areas.menu.close',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.menu.close'],
		description:
			'Red row of the menu at the end of an Area’s Tab row that closes every Tab of that Area, asking first. Only the verb, as a Panel menu’s Close is.',
	},
	areasCloseTitle: {
		id: 'workbench.areas.close.title',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.close.title'],
		description:
			'Title of the confirmation before closing a docked Area with all its Tabs, asked only where something may still run in one of them; it names the choice, as the TUI does.',
	},
	areasRelocate: {
		id: 'workbench.areas.relocate',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.relocate'],
		description:
			'Title of the Action that moves a whole Area, an Area of Tabs or the File Bar, within the layout, or docks the floating window in it.',
	},
	areasMergeAction: {
		id: 'workbench.areas.mergeAction',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.mergeAction'],
		description:
			"Title of the Action that appends an Area's Tabs to another Area of Tabs, after which the first Area leaves.",
	},
	areasMergeInto: {
		id: 'workbench.areas.mergeInto',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.mergeInto'],
		description:
			"Area menu row that appends the Area's Tabs to the Area of Tabs beside it on that {side}: right, below, left or above, or layout for the floating window, whose Tabs go back into the layout. The row's trailing slot names the Tab that other Area shows.",
	},
	areasSplitResize: {
		id: 'workbench.areas.splitResize',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.splitResize'],
		description:
			'Title of the Action that sets the shares of two Areas of the layout, as dragging the divider between them does.',
	},
	contentMoveMenu: {
		id: 'workbench.contents.move.menu',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.menu'],
		description:
			"Name of the action that moves a Panel's content to one place of its Move to list, whose rows name each destination.",
	},
	contentMoveAction: {
		id: 'workbench.contents.move.action',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.action'],
		description:
			'Action that opens the menu of destinations for the content the focused Panel shows, from Search or its shortcut.',
	},
	contentMoveSide: {
		id: 'workbench.contents.move.side',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.side'],
		description:
			'Row of a Move to list that moves a Tab or a content to that {side} of its Area: right, below, left or above. It joins the Area of Tabs that stands there, whose shown Tab the trailing slot names, or makes a new one there, with an empty slot.',
	},
	contentMoveNewTab: {
		id: 'workbench.contents.move.newTab',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.newTab'],
		description: 'Row of the Move to menu that moves the content into a new Tab of its Area.',
	},
	contentMoveFloat: {
		id: 'workbench.contents.move.float',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.float'],
		description:
			"Row of a Move to list that moves a Tab or a content into its Workspace's floating window, which opens for it where the Workspace has none.",
	},
	contentMoveIntoTab: {
		id: 'workbench.contents.move.intoTab',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.intoTab'],
		description:
			'Label of the menu in a Move to list whose rows each name another Tab of the same Area, which what moves joins as a Panel right of all its Panels.',
	},
	contentMoveWorkspace: {
		id: 'workbench.contents.move.workspace',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.workspace'],
		description:
			"Label of the menu in a Move to list whose rows each name another Workspace, with its Project; what moves becomes a Tab of that Workspace's layout, keeping its machine and folder.",
	},
	contentCloseUnsavedElsewhere: {
		id: 'workbench.contents.close.unsavedElsewhere',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.close.unsavedElsewhere'],
		description:
			'Status notice after the Session refused a close because a file it would remove has unsaved changes in another window, which keeps that file until they are saved or discarded there.',
	},
	contentLeaveUnanswered: {
		id: 'workbench.contents.leave.unanswered',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.leave.unanswered'],
		description:
			'Status notice after a close, a move of a web page or a worktree removal stopped because a web page did not answer whether it may be left, so nobody could be asked about it and nothing changed.',
	},
	tabRowDropPinnedRefused: {
		id: 'workbench.areas.pinnedRefused',
		defaultMessage: enUSWorkbenchMessages['workbench.areas.pinnedRefused'],
		description:
			'Notice after a drop between pinned Tabs was refused because another window pinned a Tab there first.',
	},
	contentMoveLayout: {
		id: 'workbench.contents.move.layout',
		defaultMessage: enUSWorkbenchMessages['workbench.contents.move.layout'],
		description:
			"The layout of docked Areas: first row of a Move to list opened in the floating window, whose trailing slot names the Tab shown where it goes, and name of the layout's Area of Tabs beside the pointer while that Area holds no Tab.",
	},
	panelMoveToNewTab: {
		id: 'workbench.panels.actions.moveToNewTab',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.moveToNewTab'],
		description:
			"Name of the action that moves a whole Panel to a new Tab of an Area, as a drop on that Area's Tab row does.",
	},
	panelMoveToTab: {
		id: 'workbench.panels.actions.moveToTab',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.moveToTab'],
		description:
			'Name of the action that moves a whole Panel beside a Panel of another Tab, as a drop on the edge of that Panel does.',
	},
	floatingWindowMoveInto: {
		id: 'workbench.floating.moveInto',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.moveInto'],
		description:
			"Row of the menus of a Tab, a Tab Group, a Panel and a docked Area, and title of the Action, that moves the whole of it into its Workspace's floating window, which opens for it where the Workspace has none.",
	},
	floatingWindowMoveOut: {
		id: 'workbench.floating.moveOut',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.moveOut'],
		description:
			'The same row for a Tab, a Tab Group or a Panel of the floating window, which goes back into the layout under it.',
	},
	floatingWindowDockBack: {
		id: 'workbench.floating.dock.back',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.dock.back'],
		description:
			'Button of the floating window and row of its menu that dock all its Tabs back at the place in the layout where the Area they make up stood before it was moved to the window.',
	},
	floatingWindowDockRight: {
		id: 'workbench.floating.dock.right',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.dock.right'],
		description:
			"The same button and row for a window whose Tabs have no such place: they are docked as an Area of their own on the layout's right, beside what the person works in.",
	},
	floatingWindowDockTabStrip: {
		id: 'workbench.floating.dock.tabStrip',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.dock.tabStrip'],
		description:
			'Another button and row beside that one: all Tabs of the floating window are docked among the Tabs of the layout, in the row the person last worked in.',
	},
	floatingWindowDockLayout: {
		id: 'workbench.floating.dock.layout',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.dock.layout'],
		description:
			"The same button and row for a layout that holds no Tab, or shows a single Area as on a phone: all the window's Tabs are docked into it as it is. Also the title Search shows for the Action, so it names the window.",
	},
	floatingWindowNewTerminal: {
		id: 'workbench.floating.newTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.floating.newTerminal'],
		description:
			"Row of the floating window's menu that adds a new Tab with a terminal to the window.",
	},
	workspaceSubAgentsFold: {
		id: 'workbench.workspaces.agents.actions.foldSubAgents',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.actions.foldSubAgents'],
		description:
			"Accessible action that folds a main Agent row's sub-Agent rows; {agent} names the main Agent row.",
	},
	workspaceSubAgentsUnfold: {
		id: 'workbench.workspaces.agents.actions.unfoldSubAgents',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.actions.unfoldSubAgents'],
		description:
			"Accessible action that unfolds a main Agent row's sub-Agent rows; {agent} names the main Agent row.",
	},
	workspaceSubAgentSummary: {
		id: 'workbench.workspaces.agents.subAgentSummary',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.subAgentSummary'],
		description:
			"What a folded main Agent row's accessible name adds: how many sub-Agents it holds and their states in words.",
	},
	workspaceTerminalNavigationLabel: {
		id: 'workbench.workspaces.agents.terminalNavigationLabel',
		defaultMessage: enUSWorkbenchMessages['workbench.workspaces.agents.terminalNavigationLabel'],
		description:
			"Accessible name of a main Agent row whose main terminal runs no Agent: the terminal's name and where it is.",
	},
	sidebarCardAgent: {
		id: 'workbench.sidebar.card.agent',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.agent'],
		description: "Label in the card beside a Sidebar Agent row, before the Agent's product name.",
	},
	sidebarCardAgents: {
		id: 'workbench.sidebar.card.agents',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.agents'],
		description:
			"Label in the card beside a Workspace row or a Project's tile, before its Agents' states in words.",
	},
	sidebarCardWorkspaces: {
		id: 'workbench.sidebar.card.workspaces',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.workspaces'],
		description: "Label in the card beside a Project's tile, before how many Workspaces it has.",
	},
	sidebarCardAutoAllow: {
		id: 'workbench.sidebar.card.autoAllow',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.autoAllow'],
		description:
			"Short label in the card beside an Agent row, before the choice of the row menu's Allow confirmations: This Agent only or Always for the Agent's product. Keep it as short as the card's other labels.",
	},
	sidebarCardBranch: {
		id: 'workbench.sidebar.card.branch',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.branch'],
		description: 'Label in the card beside a Workspace row, before the checked-out Git branch.',
	},
	sidebarCardRepositories: {
		id: 'workbench.sidebar.card.repositories',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.repositories'],
		description:
			'Label in the card of a Workspace row before the repositories whose worktrees its folder holds.',
	},
	sidebarCardFolder: {
		id: 'workbench.sidebar.card.folder',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.folder'],
		description:
			'Label in the card beside a Sidebar row, before the folder the Agent or Workspace is in.',
	},
	sidebarCardMachine: {
		id: 'workbench.sidebar.card.machine',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.machine'],
		description:
			'Label in the card beside a Sidebar row, before the name of the other machine it runs on.',
	},
	sidebarCardServices: {
		id: 'workbench.sidebar.card.services',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.services'],
		description:
			'Label in the card beside a Workspace row, before the addresses its terminals serve, such as localhost:5173, each of which a press opens.',
	},
	sidebarCardSubAgents: {
		id: 'workbench.sidebar.card.subAgents',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.card.subAgents'],
		description:
			"Label in the card beside a main Agent row, before its sub-Agents' states in words.",
	},
	sidebarRowEnd: {
		id: 'workbench.sidebar.rowEnd.label',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.label'],
		description:
			"Submenu of the Sidebar's own menu, whose checks choose what the Agent rows and the Workspace rows show at their end.",
	},
	limitsAll: {
		id: 'workbench.limits.all',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.all'],
		description:
			'Name of the ring in the narrow bar that opens the list of all accounts and their limits, where the bar shows none of them itself; count is how many there are.',
	},
	limitsAsking: {
		id: 'workbench.limits.asking',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.asking'],
		description:
			"Tooltip of the refresh button on an account's limits while the Agent's own usage command runs, which takes some ten seconds. agent is its product name.",
	},
	limitsAsOf: {
		id: 'workbench.limits.asOf',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.asOf'],
		description:
			"Under an Agent's name, after its account, once what is known of its limits is older than an hour; when is a time of today or a day.",
	},
	limitsFailed: {
		id: 'workbench.limits.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.failed'],
		description:
			"Line under an account's limits after a refresh whose Agent command failed or said nothing of its limits.",
	},
	limitsHide: {
		id: 'workbench.limits.hide',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.hide'],
		description:
			"Tooltip of the eye on an account's limits while the narrow bar shows that account.",
	},
	limitsSeeAll: {
		id: 'workbench.limits.seeAll',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.seeAll'],
		description:
			"Button at the foot of the card of one account's limits that opens the list of all accounts; count is how many there are.",
	},
	limitsNoPlan: {
		id: 'workbench.limits.noPlan',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.noPlan'],
		description:
			'Line under an account after a refresh: its provider tells no limits, as for one that pays by use.',
	},
	limitsOpenUsage: {
		id: 'workbench.limits.openUsage',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.openUsage'],
		description:
			"Button at the foot of the list of all accounts' limits that opens the usage page.",
	},
	limitsOutdated: {
		id: 'workbench.limits.outdated',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.outdated'],
		description:
			"Line under an account after a refresh: the Agent's version there is too old for Orchbee to run its usage command.",
	},
	limitsPace: {
		id: 'workbench.limits.pace',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.pace'],
		description:
			'Under the meter of an allowance that is used faster than its time passes: when it will be used up. when is a time as in “in 2h 13m” or “Wed 4 PM”.',
	},
	limitsPastTime: {
		id: 'workbench.limits.pastTime',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.pastTime'],
		description:
			"Names the amber of the meters in the picture of the accounts' limits, beside “Used” for their blue and “Time gone” for the line across them: more is used than time has passed, so that the limit may be used up before it starts again.",
	},
	limitsRefresh: {
		id: 'workbench.limits.refresh',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.refresh'],
		description:
			"Tooltip of the button on an account's limits that has the Agent's own command ask the provider once. No model is asked, so it uses no tokens.",
	},
	limitsResets: {
		id: 'workbench.limits.resets',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.resets'],
		description:
			'Beside the name of an allowance: when it starts again. when is a time as in “in 2h 13m” or “Wed 4 PM”.',
	},
	limitsRingHalf: {
		id: 'workbench.limits.ringHalf',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.ringHalf'],
		description:
			"Last line of the tip on the meter of an allowance, beside a small ring: which half of its account's ring in the narrow bar shows the same.",
	},
	limitsScarce: {
		id: 'workbench.limits.scarce',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.scarce'],
		description:
			"Names the red of the meters in the picture of the accounts' limits, beside “Used” for their blue: less than a tenth is left.",
	},
	limitsShare: {
		id: 'workbench.limits.share',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.share'],
		description:
			"How much of an allowance is used, at the end of its line in an account's limits, and in the tip on its meter beside the meter's blue. share is a percentage.",
	},
	limitsShareAhead: {
		id: 'workbench.limits.shareAhead',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.shareAhead'],
		description:
			"In the tip on an allowance's meter, beside the meter's amber: more of it is used than time has passed, so that it may be used up before it starts again.",
	},
	limitsShareEstimated: {
		id: 'workbench.limits.shareEstimated',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.shareEstimated'],
		description:
			"In the tip on an allowance's meter, beside its color, where the Agent keeps a record only once all is used up: the share is worked out from the last time that happened.",
	},
	limitsShareScarce: {
		id: 'workbench.limits.shareScarce',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.shareScarce'],
		description:
			"In the tip on an allowance's meter, beside the meter's red: less than a tenth is left.",
	},
	limitsShow: {
		id: 'workbench.limits.show',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.show'],
		description:
			"Name of the eye on an account's limits, and its tooltip while the narrow bar does not show that account.",
	},
	limitsSignedOut: {
		id: 'workbench.limits.signedOut',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.signedOut'],
		description: 'Line under an account after a refresh whose Agent is not signed in to it.',
	},
	limitsTime: {
		id: 'workbench.limits.time',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.time'],
		description:
			"Names the short line across the meters in the picture of the accounts' limits, beside “Used” for the bar: how much of the allowance's time has passed.",
	},
	limitsTimeGone: {
		id: 'workbench.limits.timeGone',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.timeGone'],
		description:
			"In the tip on an allowance's meter, beside the short line that stands across it: how much of the allowance's time has passed. share is a percentage.",
	},
	limitsTooSoon: {
		id: 'workbench.limits.tooSoon',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.tooSoon'],
		description:
			"Line under an account's limits after a refresh that came too soon after the last one.",
	},
	limitsUntold: {
		id: 'workbench.limits.untold',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.untold'],
		description:
			"Stands in place of an account's limits while nobody was told of any yet, beside the refresh button.",
	},
	limitsUntoldAll: {
		id: 'workbench.limits.untoldAll',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.untoldAll'],
		description:
			"Title above the accounts whose limits nobody was told of, in the card of the one blank ring that stands for all of them in the narrow bar and at the end of the list of all accounts. Also a part of what a screen reader says of that ring, before the Agents' names, and of the ring of one such account, after its name.",
	},
	limitsUntoldHint: {
		id: 'workbench.limits.untoldHint',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.untoldHint'],
		description:
			"Line under “Limits not known yet”, above the accounts, each with a refresh button that has its Agent's own command ask once.",
	},
	limitsJustUpdated: {
		id: 'workbench.limits.justUpdated',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.justUpdated'],
		description:
			"Under an Agent's name, after its account: its limits were told less than a minute ago.",
	},
	limitsUpdated: {
		id: 'workbench.limits.updated',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.updated'],
		description:
			"Under an Agent's name, after its account: when its limits were last told, within the hour. when is as in “2m ago”.",
	},
	limitsUsed: {
		id: 'workbench.limits.used',
		defaultMessage: enUSWorkbenchMessages['workbench.limits.used'],
		description:
			"Part of what a screen reader says of an account's ring in the narrow bar. window is how long the allowance runs, as “5 hours” or “Week”.",
	},
	sidebarRowEndAgent: {
		id: 'workbench.sidebar.rowEnd.agent',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.agent'],
		description:
			"Check in that submenu: whether Agent rows end with the mark of the Agent's product, such as Codex's.",
	},
	sidebarRowEndAgentMachine: {
		id: 'workbench.sidebar.rowEnd.agentMachine',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.agentMachine'],
		description:
			'Check in that submenu: whether Agent rows end with the name of the other machine they run on.',
	},
	sidebarRowEndHideAgent: {
		id: 'workbench.sidebar.rowEnd.hideAgent',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.hideAgent'],
		description:
			"Tooltip of the eye beside the product in an Agent row's card while Agent rows show its mark.",
	},
	sidebarRowEndHideMachine: {
		id: 'workbench.sidebar.rowEnd.hideMachine',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.hideMachine'],
		description:
			"Tooltip of the eye beside the machine in a row's card, an Agent's or a Workspace's, while the rows of that kind show the machine.",
	},
	sidebarRowEndHideTime: {
		id: 'workbench.sidebar.rowEnd.hideTime',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.hideTime'],
		description:
			"Tooltip of the eye beside the state in an Agent row's card while Agent rows show how long the state has lasted.",
	},
	sidebarRowEndShowAgent: {
		id: 'workbench.sidebar.rowEnd.showAgent',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.showAgent'],
		description:
			"Name of the eye beside the product in an Agent row's card, and its tooltip while Agent rows do not show the product's mark.",
	},
	sidebarRowEndShowMachine: {
		id: 'workbench.sidebar.rowEnd.showMachine',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.showMachine'],
		description:
			"Name of the eye beside the machine in a row's card, an Agent's or a Workspace's, and its tooltip while the rows of that kind do not show the machine.",
	},
	sidebarRowEndShowTime: {
		id: 'workbench.sidebar.rowEnd.showTime',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.showTime'],
		description:
			"Name of the eye beside the state in an Agent row's card, and its tooltip while Agent rows do not show how long the state has lasted.",
	},
	sidebarRowEndTime: {
		id: 'workbench.sidebar.rowEnd.time',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.time'],
		description:
			"Check in that submenu: whether Agent rows end with how long the Agent's state has lasted, such as 5m.",
	},
	sidebarRowEndWorkspaceMachine: {
		id: 'workbench.sidebar.rowEnd.workspaceMachine',
		defaultMessage: enUSWorkbenchMessages['workbench.sidebar.rowEnd.workspaceMachine'],
		description:
			'Check in that submenu: whether Workspace rows end with the name of the other machine they run on.',
	},
	agentViewLabel: {
		description:
			"Accessible name of the Panel header's switch between the Agent's conversation and its terminal.",
		id: 'workbench.panels.agentView.label',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.agentView.label'],
	},
	agentViewConversation: {
		description:
			"The Panel header switch's option that shows the Agent's conversation in place of its terminal.",
		id: 'workbench.panels.agentView.conversation',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.agentView.conversation'],
	},
	agentViewTerminal: {
		description:
			"The Panel header switch's option that shows the Agent's terminal in place of its conversation.",
		id: 'workbench.panels.agentView.terminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.agentView.terminal'],
	},
	panelAgentView: {
		description:
			"Action title: the focused Panel shows its Agent's conversation in place of its terminal, or its terminal again.",
		id: 'workbench.panels.actions.agentView',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.actions.agentView'],
	},
	panelConversationLocating: {
		description:
			'Shown in a Panel while the Session finds the conversation of the Agent in its terminal.',
		id: 'workbench.panels.conversation.locating',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.locating'],
	},
	panelConversationOpening: {
		description:
			'Shown in a Panel while the conversation of the Agent in its terminal is first read.',
		id: 'workbench.panels.conversation.opening',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.opening'],
	},
	panelConversationNotStarted: {
		description:
			'Shown in a Panel whose Agent has not been sent a message yet, so it has no conversation to show.',
		id: 'workbench.panels.conversation.notStarted',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.notStarted'],
	},
	panelConversationNotFound: {
		description:
			"Shown in a Panel whose Agent's conversation record Orchbee did not find; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.notFound',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.notFound'],
	},
	panelConversationSharedDirectory: {
		description:
			"Shown in a Panel whose Agent shares its folder with another run of the same Agent; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.sharedDirectory',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.sharedDirectory'],
	},
	panelConversationUnsupportedAgent: {
		description:
			"Shown in a Panel whose Agent's records the Session does not read; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.unsupportedAgent',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.unsupportedAgent'],
	},
	panelConversationNoAgent: {
		description: 'Shown in a Panel whose Session says runs no Agent any more.',
		id: 'workbench.panels.conversation.noAgent',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.noAgent'],
	},
	panelConversationUnavailable: {
		description:
			"Shown in a Panel when the Session could not say where its Agent's conversation is.",
		id: 'workbench.panels.conversation.unavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.unavailable'],
	},
	panelConversationUnreadable: {
		description: "Shown in a Panel when the record of its Agent's conversation could not be read.",
		id: 'workbench.panels.conversation.unreadable',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.unreadable'],
	},
	panelConversationShowFailed: {
		description:
			"Shown in a Panel when its Agent's conversation could not be read from the record.",
		id: 'workbench.panels.conversation.showFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.showFailed'],
	},
	panelConversationLoadFailed: {
		description: 'Shown in a Panel when the code that shows conversations did not load.',
		id: 'workbench.panels.conversation.loadFailed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.loadFailed'],
	},
	panelConversationRetry: {
		description: "Button under a failure in a Panel's conversation: reads or loads it again.",
		id: 'workbench.panels.conversation.retry',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.retry'],
	},
	panelConversationNotSendable: {
		description:
			"The line below a Panel's conversation, in the input box's place, where messages to the Agent cannot be sent from the conversation; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.notSendable',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.notSendable'],
	},
	panelConversationWaiting: {
		description:
			"The same line while the Agent waits for the person, who answers it in its terminal; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.waiting',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.waiting'],
	},
	panelConversationStartBusy: {
		description:
			"Why the first message of a new conversation went back into its input box: Orchbee had no room to start the Agent's terminal just then.",
		id: 'workbench.panels.conversation.start.busy',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.busy'],
	},
	panelConversationStartExited: {
		description:
			"Why the first message of a new conversation went back into its input box: the Agent stopped before taking it, and what it showed last stands above the input box; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.exited',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.exited'],
	},
	panelConversationStartExitedBlank: {
		description:
			"Why the first message of a new conversation went back into its input box: the Agent stopped before taking it and showed nothing, as where the person told it not to trust the folder; sending again starts it again. {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.exitedBlank',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.exitedBlank'],
	},
	panelConversationStartFailed: {
		description:
			"Why the first message of a new conversation went back into its input box: Orchbee could not start the Agent in the conversation's folder; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.failed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.failed'],
	},
	panelConversationStartGone: {
		description:
			'Why the first message of a new conversation went back into its input box: someone started or closed the conversation from another window or device.',
		id: 'workbench.panels.conversation.start.gone',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.gone'],
	},
	panelConversationStartLate: {
		description:
			"The line under the first message of a new conversation once its Agent took the message and Orchbee has not found the record the Agent keeps of the conversation within the few seconds that usually takes; the message stays and the conversation shows once the record is found; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.late',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.late'],
	},
	panelConversationStartNeverRan: {
		description:
			"Why the first message of a new conversation went back into its input box: the Agent never ran, as where it is not installed or a command of the person's own that starts it failed; what the terminal showed in its place stands above the input box. {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.neverRan',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.neverRan'],
	},
	panelConversationStartNeverRanBlank: {
		description:
			"Why the first message of a new conversation went back into its input box: the Agent never ran, most often as it is not installed, and the terminal showed nothing. {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.neverRanBlank',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.neverRanBlank'],
	},
	panelConversationStartNotSent: {
		description:
			"Why the first message of a new conversation went back into its input box: the request never reached Orchbee's background service.",
		id: 'workbench.panels.conversation.start.notSent',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.notSent'],
	},
	panelConversationStartPromptUnconfirmed: {
		description:
			"Why the first message of a new conversation went back into its input box: the Agent did not get going within half a minute, and nothing was sent; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.promptUnconfirmed',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.promptUnconfirmed'],
	},
	panelConversationStartTerminalTooOld: {
		description:
			"Why the first message of a new conversation went back into its input box: an older Orchbee version still runs in the background and cannot start the Agent; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.terminalTooOld',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.terminalTooOld'],
	},
	panelConversationStartUnavailable: {
		description:
			"Why the first message of a new conversation went back into its input box: Orchbee cannot start programs right now; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.unavailable',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.unavailable'],
	},
	panelConversationStartUnknown: {
		description:
			"Why the first message of a new conversation went back into its input box: the connection ended while the start was on its way, so whether the Agent started is not known; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.unknown',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.unknown'],
	},
	panelConversationStartUnsupportedShell: {
		description:
			"Why the first message of a new conversation went back into its input box: the person's default launch profile runs a shell Orchbee cannot start an Agent from; {place} is the Settings place, as Settings › Terminal › Launch profiles in the product's own labels, and {button} the label of the button there that makes a profile the default; {agent} is the Agent's product name.",
		id: 'workbench.panels.conversation.start.unsupportedShell',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.start.unsupportedShell'],
	},
	panelConversationToTerminal: {
		description:
			"Button on the line below the conversation of an Agent that takes no messages from it yet: shows the Agent's terminal in the conversation's place, as the Conversation | Terminal switch in the Panel's header does.",
		id: 'workbench.panels.conversation.toTerminal',
		defaultMessage: enUSWorkbenchMessages['workbench.panels.conversation.toTerminal'],
	},
});
