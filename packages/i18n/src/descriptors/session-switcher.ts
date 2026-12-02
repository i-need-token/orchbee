import { defineMessages } from 'react-intl';

import { enUSSessionSwitcherMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSSessionSwitcherMessages);

/** `session` is a Session's label as the switcher shows it: its display name, Default, or its name. */
export const sessionSwitcherMessages = defineMessages({
	action: message('session.switcher.action', 'Action search entry that opens the Session menu.'),
	backgroundAttention: message(
		'session.switcher.background.attention',
		'Tooltip line of the Session switcher button for a Session in the background. count is how many of its Agents need attention.',
	),
	backgroundFailed: message(
		'session.switcher.background.failed',
		'Tooltip line of the Session switcher button for a Session in the background. count is how many of its Agents failed.',
	),
	backgroundFinished: message(
		'session.switcher.background.finished',
		'Tooltip line of the Session switcher button for a Session in the background. count is how many of its Agents finished a turn no one has looked at.',
	),
	cancel: message('session.switcher.cancel'),
	close: message('session.switcher.close'),
	commandName: message(
		'session.switcher.commandName',
		'Tooltip of a Session whose label is not its name. name is the name commands use, which is not translated.',
	),
	createFailed: message('session.switcher.create.failed'),
	defaultLabel: message(
		'session.switcher.defaultLabel',
		'Label of the Session named default while it has no display name.',
	),
	delete: message('session.switcher.delete'),
	deleteFailed: message('session.switcher.delete.failed'),
	deleteKept: message('session.switcher.delete.kept'),
	deleteMachines: message(
		'session.switcher.delete.machines',
		'Before the count on each machine where a stopped Session still runs terminals, which deleting it leaves running.',
	),
	deleteRunning: message(
		'session.switcher.delete.running',
		'A deletion refused because the Session started meanwhile.',
	),
	deleteRunningReason: message(
		'session.switcher.deleteRunning',
		'Why Delete Session… is unavailable on a running Session, under the grey item.',
	),
	deleteSubmit: message('session.switcher.delete.submit'),
	deleteTitle: message('session.switcher.delete.title'),
	deleteWhat: message('session.switcher.delete.what'),
	labelTooLong: message('session.switcher.label.tooLong'),
	machine: message('session.switcher.machine'),
	machineUnreachable: message('session.switcher.machineUnreachable'),
	moreActions: message('session.switcher.moreActions'),
	new: message('session.switcher.new'),
	newCopyHelp: message('session.switcher.new.copyHelp'),
	newCopyOf: message('session.switcher.new.copyOf', 'Starting point that copies another Session.'),
	newDefaults: message(
		'session.switcher.new.defaults',
		'Starting point that begins with default settings and no saved machines.',
	),
	newFrom: message('session.switcher.new.from'),
	newLabel: message('session.switcher.new.label'),
	newLabelHelp: message('session.switcher.new.labelHelp'),
	newName: message('session.switcher.new.name'),
	newNameCharacters: message('session.switcher.new.name.characters'),
	newNameDot: message('session.switcher.new.name.dot'),
	newNameHelp: message('session.switcher.new.nameHelp'),
	newNameRequired: message('session.switcher.new.name.required'),
	newNameReserved: message(
		'session.switcher.new.name.reserved',
		'name is the typed name, such as CON or nul.txt, which is not translated.',
	),
	newNameTaken: message(
		'session.switcher.new.name.taken',
		'name is the existing Session’s name, which is not translated.',
	),
	newNameTooLong: message('session.switcher.new.name.tooLong'),
	newSubmit: message('session.switcher.new.submit'),
	newTitle: message('session.switcher.new.title'),
	noMatch: message('session.switcher.noMatch'),
	rename: message('session.switcher.rename'),
	renameFailed: message('session.switcher.rename.failed'),
	renameHelp: message(
		'session.switcher.rename.help',
		'shown is what the switcher shows without a display name; name is the name commands use, which is not translated.',
	),
	renameSubmit: message('session.switcher.rename.submit'),
	renameTitle: message('session.switcher.rename.title'),
	search: message('session.switcher.search'),
	stateStarting: message('session.switcher.state.starting'),
	stateStopped: message('session.switcher.state.stopped'),
	stateStopping: message('session.switcher.state.stopping'),
	stop: message('session.switcher.stop'),
	stopFailed: message('session.switcher.stop.failed'),
	stopHere: message('session.switcher.stop.here'),
	stopKept: message('session.switcher.stop.kept'),
	stopNone: message('session.switcher.stop.none'),
	stopSubmit: message('session.switcher.stop.submit'),
	stopTerminals: message('session.switcher.stop.terminals'),
	stopTitle: message('session.switcher.stop.title'),
	stopUnreachable: message('session.switcher.stop.unreachable'),
	stoppedBody: message('session.switcher.stopped.body'),
	stoppedStart: message('session.switcher.stopped.start'),
	stoppedTitle: message(
		'session.switcher.stopped.title',
		'The window’s Session stopped; the window stays and offers Start.',
	),
	trigger: message('session.switcher.trigger', 'Tooltip of the Session switcher button.'),
	triggerName: message(
		'session.switcher.trigger.name',
		'Accessible name of the Session switcher button.',
	),
	unknown: message(
		'session.switcher.unknown',
		'Status line after a Session stop or deletion whose outcome is unknown.',
	),
});
