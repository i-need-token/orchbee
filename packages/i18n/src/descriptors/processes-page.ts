import { defineMessages } from 'react-intl';

import { enUSProcessesPageMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSProcessesPageMessages);

/** The page of ports and processes: its lists, its actions and the questions it asks. */
export const processesPageMessages = defineMessages({
	categoryLabel: message(
		'processesPage.category.label',
		'Names the pair of buttons Ports and Processes, for assistive technology.',
	),
	categoryPorts: message('processesPage.category.ports'),
	categoryProcesses: message('processesPage.category.processes'),
	columnMemory: message('processesPage.column.memory'),
	columnName: message('processesPage.column.name'),
	columnProcessor: message('processesPage.column.processor'),
	columnTime: message('processesPage.column.time'),
	copyAddress: message(
		'processesPage.copyAddress',
		"Copies a service's address, such as http://localhost:3000.",
	),
	copyCommand: message('processesPage.copyCommand'),
	emptyPorts: message(
		'processesPage.empty.ports',
		'A service is a program in one of the terminals that listens on a port, such as a development server.',
	),
	emptyPortsDetail: message('processesPage.empty.ports.detail'),
	emptyProcesses: message('processesPage.empty.processes'),
	end: message('processesPage.end'),
	endAgent: message('processesPage.end.agent'),
	endClosesTerminal: message('processesPage.end.closesTerminal'),
	endQuestion: message('processesPage.end.question'),
	endTitle: message('processesPage.end.title'),
	ending: message(
		'processesPage.ending',
		'Stands in the place of how long a process has run, until it is gone.',
	),
	failedEnd: message('processesPage.failed.end'),
	failedForward: message('processesPage.failed.forward'),
	failedNoPortFree: message('processesPage.failed.noPortFree'),
	failedRefused: message('processesPage.failed.refused'),
	failedStillRunning: message(
		'processesPage.failed.stillRunning',
		'Below a service or process that was told to end and has not.',
	),
	failedStop: message('processesPage.failed.stop'),
	failedStopForwarding: message('processesPage.failed.stopForwarding'),
	filterClear: message('processesPage.filter.clear'),
	filterNone: message('processesPage.filter.none'),
	filterPortUnused: message('processesPage.filter.portUnused'),
	filterPorts: message('processesPage.filter.ports'),
	filterProcesses: message('processesPage.filter.processes'),
	forward: message(
		'processesPage.forward',
		"Makes a port of another machine reachable at this computer's own localhost.",
	),
	forwarded: message(
		'processesPage.forwarded',
		'Below a service of another machine; {address} is such as localhost:3001.',
	),
	forwardedElsewhere: message(
		'processesPage.forwarded.elsewhere',
		"As `forwarded`, with why its port here is another than on its machine; {port} is the machine's.",
	),
	forwardedSection: message('processesPage.forwarded.section'),
	goToTerminal: message('processesPage.goToTerminal'),
	machineConnect: message('processesPage.machine.connect'),
	machineConnecting: message('processesPage.machine.connecting'),
	machinePartial: message(
		'processesPage.machine.partial',
		'{here} is true for the computer the window is on, and {machine} then stays unused.',
	),
	machineReading: message('processesPage.machine.reading'),
	machineTooOld: message('processesPage.machine.tooOld'),
	machineUnreachable: message('processesPage.machine.unreachable'),
	machineUnreachableNothing: message('processesPage.machine.unreachable.nothing'),
	open: message('processesPage.open', 'Opens a service in Orchbee itself.'),
	openInSystemBrowser: message('processesPage.openInSystemBrowser'),
	openPage: message(
		'processesPage.openPage',
		"Row of a Workspace's and a terminal's menu, and of the command list.",
	),
	openPageFailed: message('processesPage.openPage.failed'),
	openPageKeywords: message(
		'processesPage.openPage.keywords',
		'Words people type who look for it under another name. Action search finds Open Ports & Processes by them and never shows them.',
	),
	others: message(
		'processesPage.others',
		'Heading over the programs that hold a port and are not services of the terminals.',
	),
	othersAgent: message('processesPage.others.agent'),
	othersBrowser: message(
		'processesPage.others.browser',
		'A browser that a program drives, whose port is only for that program.',
	),
	othersDebugger: message('processesPage.others.debugger'),
	othersOrchbee: message('processesPage.others.orchbee'),
	othersOutside: message(
		'processesPage.others.outside',
		'A program that no terminal of Orchbee started.',
	),
	othersPrivate: message(
		'processesPage.others.private',
		'A port a program opens for its own use, which is no service.',
	),
	othersUnnamed: message('processesPage.others.unnamed'),
	port: message('processesPage.port', "A port's number for assistive technology."),
	processIdentifier: message(
		'processesPage.processIdentifier',
		"The system's number of a program that holds a port.",
	),
	stop: message('processesPage.stop', 'Ends a service; its terminal stays.'),
	stopConfirm: message('processesPage.stop.confirm'),
	stopForwarding: message('processesPage.stopForwarding'),
	stopQuestion: message('processesPage.stop.question'),
	stopTitle: message('processesPage.stop.title'),
	stopping: message(
		'processesPage.stopping',
		'Stands in the place of how long a service has run, until it is gone.',
	),
	title: message('processesPage.title', "The page's name, on its Tab."),
	webPageRunning: message(
		'processesPage.webPage.running',
		'Heading in a new web page over the services it can open.',
	),
});
