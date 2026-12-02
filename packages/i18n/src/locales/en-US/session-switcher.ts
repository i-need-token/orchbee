export const enUSSessionSwitcherMessages = {
	'session.switcher.action': 'Switch Session…',
	'session.switcher.background.attention':
		'{session}: {count, plural, one {# Agent needs} other {# Agents need}} attention',
	'session.switcher.background.failed':
		'{session}: {count, plural, one {# Agent} other {# Agents}} failed',
	'session.switcher.background.finished':
		'{session}: {count, plural, one {# Agent} other {# Agents}} finished',
	'session.switcher.cancel': 'Cancel',
	'session.switcher.close': 'Close',
	'session.switcher.commandName': 'Commands call it {name}',
	'session.switcher.create.failed': 'Couldn’t create the Session.',
	'session.switcher.defaultLabel': 'Default',
	'session.switcher.delete': 'Delete Session…',
	'session.switcher.delete.failed': 'Couldn’t delete {session}.',
	'session.switcher.delete.kept': 'Project folders are kept.',
	'session.switcher.delete.machines':
		'Its terminals on other machines keep running until they’re reclaimed there or that machine restarts:',
	'session.switcher.delete.running': 'Couldn’t delete {session}. Stop it first.',
	'session.switcher.delete.submit': 'Delete',
	'session.switcher.delete.title': 'Delete the Session?',
	'session.switcher.delete.what': 'Its settings, saved machines and Workspaces will be deleted.',
	'session.switcher.deleteRunning': 'Stop it first to delete it',
	'session.switcher.label.tooLong': 'Use at most 64 characters.',
	'session.switcher.machine':
		'{terminals, plural, one {{machine}: # terminal} other {{machine}: # terminals}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, one {{machine}: # terminal, can’t be reached} other {{machine}: # terminals, can’t be reached}}',
	'session.switcher.moreActions': 'More actions',
	'session.switcher.new': 'New Session…',
	'session.switcher.new.copyHelp':
		'Copies its settings and saved machines, not its Projects, Workspaces or terminals.',
	'session.switcher.new.copyOf': 'Copy of “{session}”',
	'session.switcher.new.defaults': 'Defaults',
	'session.switcher.new.from': 'Starting point',
	'session.switcher.new.label': 'Display name (optional)',
	'session.switcher.new.labelHelp': 'The switcher shows it, in any language.',
	'session.switcher.new.name': 'Name',
	'session.switcher.new.name.characters': 'Use only letters, digits, ., _ and -.',
	'session.switcher.new.name.dot': 'It can’t start or end with a dot.',
	'session.switcher.new.name.required': 'Enter a name.',
	'session.switcher.new.name.reserved': '{name} is reserved on Windows; choose another.',
	'session.switcher.new.name.taken': 'A Session named {name} already exists.',
	'session.switcher.new.name.tooLong': 'Use at most 64 characters.',
	'session.switcher.new.nameHelp': '1–64 letters, digits, ., _ and -; fixed once created.',
	'session.switcher.new.submit': 'Create',
	'session.switcher.new.title': 'New Session',
	'session.switcher.noMatch': 'No matching Sessions',
	'session.switcher.rename': 'Rename…',
	'session.switcher.rename.failed': 'Couldn’t rename the Session.',
	'session.switcher.rename.help': 'Leave it empty to show {shown}; commands still use {name}.',
	'session.switcher.rename.submit': 'Rename',
	'session.switcher.rename.title': 'Rename Session',
	'session.switcher.search': 'Search Sessions',
	'session.switcher.state.starting': 'Starting…',
	'session.switcher.state.stopped': 'Stopped',
	'session.switcher.state.stopping': 'Stopping…',
	'session.switcher.stop': 'Stop Session…',
	'session.switcher.stop.failed': 'Couldn’t stop {session}.',
	'session.switcher.stop.here':
		'{terminals, plural, one {This computer: # terminal} other {This computer: # terminals}}',
	'session.switcher.stop.kept':
		'The layout and working directories are kept; screen contents and the Agents’ work in progress are not.',
	'session.switcher.stop.none': 'None of its terminals will stop.',
	'session.switcher.stop.submit': 'Stop',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {It has no running terminals.} one {# terminal will stop.} other {# terminals will stop.}}',
	'session.switcher.stop.title': 'Stop the Session?',
	'session.switcher.stop.unreachable':
		'Terminals on a machine that can’t be reached keep running until this Session starts again, they’re reclaimed on that machine, or it restarts.',
	'session.switcher.stopped.body': 'Start it to open its Workspaces and terminals as they were.',
	'session.switcher.stopped.start': 'Start',
	'session.switcher.stopped.title': 'This Session is stopped',
	'session.switcher.trigger': 'Switch Session',
	'session.switcher.trigger.name': 'Switch Session, now {session}',
	'session.switcher.unknown': 'Not sure it finished. Check, then try again.',
} as const;

export type SessionSwitcherMessageId = keyof typeof enUSSessionSwitcherMessages;
