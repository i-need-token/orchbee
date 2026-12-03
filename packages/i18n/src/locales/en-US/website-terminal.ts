export const enUSWebsiteTerminalMessages = {
	'website.terminal.metaTitle': 'Terminal interface — Orchbee',
	'website.terminal.metaDescription':
		'Runs inside the terminal you already use, with a sidebar, Tabs, and split Panels. It is the same Session the desktop application shows.',
	'website.terminal.lead':
		'Runs inside the terminal you already use, with a sidebar, Tabs, and split Panels. It is the same Session the desktop application shows.',
	'website.terminal.note': 'Then run <code>orchbee</code>.',
	'website.terminal.stage.caption':
		'<b>Demo</b>The sidebar, one Tab, and three Panels: a shell and two agents.',
	'website.terminal.panels.kicker': 'panels',
	'website.terminal.panels.title': 'Split a Panel in any of four directions',
	'website.terminal.panels.lead':
		'Press the prefix, <code>Ctrl+b</code>, then one key. Click the window and the keys work right here; so do the buttons below, a click on a Panel, and a drag on a divider.',
	'website.terminal.highlights.title': 'Built for the keyboard, at home with the mouse',
	'website.terminal.highlight.prefix.title': 'One prefix, every action',
	'website.terminal.highlight.prefix.body':
		'Press <code>Ctrl+b</code>, then <code>Space</code>: a menu you can search lists every action with its key. There is nothing else to memorize.',
	'website.terminal.highlight.mouse.title': 'The mouse works',
	'website.terminal.highlight.mouse.body':
		'Drag a divider to resize Panels, drag to select, right-click for a menu, <code>Ctrl</code>+click a link, scroll the wheel into history. <code>Ctrl+b</code> <code>m</code> hands the mouse back to the terminal Orchbee runs in.',
	'website.terminal.highlight.copyMode.title': 'Copy mode',
	'website.terminal.highlight.copyMode.body':
		'Puts a cursor in the output. Move with vi keys, search forward or backward, select, and copy, without touching the mouse.',
	'website.terminal.highlight.find.title': 'Find in a Panel',
	'website.terminal.highlight.find.body':
		'Searches the output of the Panel you are in. <code>Alt+C</code> switches case matching.',
	'website.terminal.highlight.agents.title': 'Agents from the keyboard',
	'website.terminal.highlight.agents.body':
		"Starts an agent CLI from a list. <code>Ctrl+b</code> <code>'{'</code> and <code>'}'</code> jump to the previous and the next agent.",
	'website.terminal.highlight.worktrees.title': 'Git worktrees as Workspaces',
	'website.terminal.highlight.worktrees.body':
		'Creates a worktree and opens it as a Workspace beside the current one, so parallel work stays on separate branches. <code>Ctrl+b</code> <code>Shift+O</code> opens an existing checkout.',
	'website.terminal.highlight.childTerminals.title': 'Child terminals',
	'website.terminal.highlight.childTerminals.body':
		'Give a Panel up to 16 child terminals for side work, such as a dev server or a second agent. Each opens over the main terminal, which keeps its size, and folds away while it keeps running. <code>Ctrl+b</code> <code>)</code> and <code>(</code> switch between them and the main terminal.',
	'website.terminal.highlight.machines.title': 'Run on other computers',
	'website.terminal.highlight.machines.body':
		'Add a computer you reach over SSH in Settings › Machines, then choose where a Workspace, a Tab, or a single terminal runs; the list shows what each computer has free. Terminals there keep running when the connection drops.',
	'website.terminal.highlight.sessions.title': 'More than one Session',
	'website.terminal.highlight.sessions.body':
		'Keep separate Sessions on one computer, each with its own Workspaces, settings, and machines. <code>Ctrl+b</code> <code>s</code> switches between them, and the one you leave keeps running.',
	'website.terminal.highlight.settings.title': 'Settings inside the terminal',
	'website.terminal.highlight.settings.body':
		'Eight categories, a search on <code>/</code>, and 16 themes with separate choices for light and dark. Changes are saved to <code>config.toml</code>.',
	'website.terminal.highlight.leave.title': 'Leave, and come back',
	'website.terminal.highlight.leave.body':
		'Leaves the interface; the terminals keep running. Run <code>orchbee</code> again and everything is where you left it. When a Session is restored on Windows, conversations of supported Agents, such as Claude Code, Codex and Gemini, resume as well, and other terminals show their recent output again.',
	'website.terminal.highlight.size.title': 'Any window size',
	'website.terminal.highlight.size.body':
		'Full layout from 100 columns by 24 rows. Below 60 columns it switches to a compact layout made for narrow windows. <code>Ctrl+b</code> <code>b</code> hides the sidebar at any size.',
	'website.terminal.themes.kicker': 'themes',
	'website.terminal.themes.title': 'One theme for light, one for dark',
	'website.terminal.themes.lead':
		'The sidebar, the Tabs, and the programs in every Panel take the colors of the theme you choose: one for a light appearance, another for a dark one.',
	'website.terminal.themes.count':
		'{count, plural, one {# built-in theme} other {# built-in themes}}',
	'website.terminal.themes.dark': 'Dark',
	'website.terminal.themes.light': 'Light',
	'website.terminal.keys.title': 'Keys',
	'website.terminal.keys.lead':
		'Each key follows the prefix <code>Ctrl+b</code>. The bindings may still change during the beta.',
	'website.terminal.keys.panels': 'Panels',
	'website.terminal.keys.panels.splitRight': 'Split right',
	'website.terminal.keys.panels.splitDown': 'Split down',
	'website.terminal.keys.panels.splitLeft': 'Split left',
	'website.terminal.keys.panels.splitUp': 'Split up',
	'website.terminal.keys.panels.focus': 'Move focus',
	'website.terminal.keys.panels.resize': 'Resize',
	'website.terminal.keys.panels.maximize': 'Maximize or restore',
	'website.terminal.keys.panels.move': 'Move the Panel',
	'website.terminal.keys.panels.last': 'Go to the last Panel',
	'website.terminal.keys.panels.close': 'Close the Panel',
	'website.terminal.keys.panels.childTerminal': 'Next or previous child terminal',
	'website.terminal.keys.tabs': 'Tabs and Workspaces',
	'website.terminal.keys.tabs.newTab': 'New Tab',
	'website.terminal.keys.tabs.nextTab': 'Next or previous Tab',
	'website.terminal.keys.tabs.tabNumber': 'Go to a Tab by its number',
	'website.terminal.keys.tabs.moveTab': 'Move the Tab',
	'website.terminal.keys.tabs.renameTab': 'Rename the Tab',
	'website.terminal.keys.tabs.closeTab': 'Close the Tab',
	'website.terminal.keys.tabs.newWorkspace': 'New Workspace',
	'website.terminal.keys.tabs.renameWorkspace': 'Rename the Workspace',
	'website.terminal.keys.tabs.closeWorkspace': 'Close the Workspace',
	'website.terminal.keys.tabs.navigator': 'Navigator',
	'website.terminal.keys.agents': 'Agents and worktrees',
	'website.terminal.keys.agents.startAgent': 'Start an agent',
	'website.terminal.keys.agents.nextAgent': 'Previous or next agent',
	'website.terminal.keys.agents.notification': 'Open what a notification points to',
	'website.terminal.keys.agents.createWorktree': 'Create a worktree',
	'website.terminal.keys.agents.openWorktree': 'Open a worktree',
	'website.terminal.keys.interface': 'Interface',
	'website.terminal.keys.interface.actionMenu': 'Action menu',
	'website.terminal.keys.interface.settings': 'Settings',
	'website.terminal.keys.interface.session': 'Switch Session',
	'website.terminal.keys.interface.sidebar': 'Show or hide the sidebar',
	'website.terminal.keys.interface.focusSidebar': 'Focus the sidebar',
	'website.terminal.keys.interface.find': 'Find in the Panel',
	'website.terminal.keys.interface.copyMode': 'Copy mode',
	'website.terminal.keys.interface.history': 'Scroll into history',
	'website.terminal.keys.interface.mouse': 'Hand the mouse to the host terminal',
	'website.terminal.keys.interface.sendPrefix': 'Send the prefix key to the terminal',
	'website.terminal.keys.interface.leave': 'Leave; terminals keep running',
} as const;

export type WebsiteTerminalMessageId = keyof typeof enUSWebsiteTerminalMessages;
