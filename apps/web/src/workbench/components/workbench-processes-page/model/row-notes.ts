import { processesPageMessages, type IntlShape } from '@orchbee/i18n';

import { portActivityKey, processActivityKey } from '../../../processes-page/activity-keys';
import type {
	WorkbenchProcessesActivity,
	WorkbenchProcessesActivityState,
} from '../../../processes-page/WorkbenchProcessesActivity';
import type { WorkbenchPortForward } from '../../../types/workbench-processes';
import type { PageMachines } from './page-machines';
import type { PortsItem } from './port-rows';
import type { ProcessesItem } from './process-rows';

/** What a row says below itself, where there is something unusual to say. */
export interface RowNote {
	/** Whether something the person asked for did not happen. */
	readonly problem: boolean;
	readonly text: string;
}

interface NotesInput {
	readonly activities: ReturnType<WorkbenchProcessesActivity['getSnapshot']>;
	readonly intl: IntlShape;
	readonly machines: PageMachines;
}

const NOTHING: readonly RowNote[] = [];

/** The notes of a list's rows, by their keys; a row that says nothing more has none. */
export function notesByRow<Item extends { readonly key: string }>(
	rows: readonly Item[],
	rowsOf: (item: Item) => readonly Item[] | null,
	notesOf: (item: Item) => readonly RowNote[],
): ReadonlyMap<string, readonly RowNote[]> {
	const notes = new Map<string, readonly RowNote[]>();
	const read = (item: Item): void => {
		const said = notesOf(item);
		if (said.length > 0) notes.set(item.key, said);
		rowsOf(item)?.forEach(read);
	};
	rows.forEach(read);
	return notes;
}

const FAILED = {
	end: processesPageMessages.failedEnd,
	forward: processesPageMessages.failedForward,
	stop: processesPageMessages.failedStop,
	'stop-forwarding': processesPageMessages.failedStopForwarding,
} as const;

/** Where a forwarded port is reached on this computer, and why its number differs there. */
export function forwardedText({ localPort, port }: WorkbenchPortForward, intl: IntlShape): string {
	const address = `localhost:${localPort}`;
	return localPort === port
		? intl.formatMessage(processesPageMessages.forwarded, { address })
		: intl.formatMessage(processesPageMessages.forwardedElsewhere, { address, port });
}

export function portNotes(item: PortsItem, input: NotesInput): readonly RowNote[] {
	switch (item.kind) {
		case 'forward':
			return failures(item.forward.machine, [portActivityKey(item.forward)], input);
		case 'service': {
			const { forward, service } = item;
			const { machine, port, process } = service;
			return [
				...(forward === null
					? NOTHING
					: [{ problem: false, text: forwardedText(forward, input.intl) }]),
				...failures(
					machine,
					[
						processActivityKey({ created: process.created, machine, pid: process.pid }),
						portActivityKey({ machine, port }),
					],
					input,
				),
			];
		}
		case 'forwards':
		case 'holder':
		case 'holders':
		case 'root':
		case 'workspace':
			return NOTHING;
	}
}

export function processNotes(item: ProcessesItem, input: NotesInput): readonly RowNote[] {
	if (item.kind !== 'process') return NOTHING;
	const { created, pid } = item.process.process;
	return failures(
		item.machine,
		[processActivityKey({ created, machine: item.machine, pid })],
		input,
	);
}

/** Why what was asked of a row came to nothing, until it is asked again. */
function failures(
	machine: string,
	keys: readonly string[],
	{ activities, intl, machines }: NotesInput,
): readonly RowNote[] {
	return keys.flatMap((key) => {
		const activity = activities.get(key);
		return activity?.kind === 'failed'
			? [{ problem: true, text: failureText(activity, machines.nameOf(machine), intl) }]
			: NOTHING;
	});
}

function failureText(
	{ reason, request }: Extract<WorkbenchProcessesActivityState, { readonly kind: 'failed' }>,
	machine: string,
	intl: IntlShape,
): string {
	switch (reason) {
		case 'machine-unreachable':
			return intl.formatMessage(processesPageMessages.machineUnreachableNothing, { machine });
		case 'no-port-free':
			return intl.formatMessage(processesPageMessages.failedNoPortFree);
		case 'refused':
			return intl.formatMessage(processesPageMessages.failedRefused);
		case 'still-running':
			return intl.formatMessage(processesPageMessages.failedStillRunning);
		case 'denied':
		case 'ends-terminal':
		case 'gone':
		case 'lost':
		case 'not-stoppable':
		case 'unavailable':
		case 'unsupported':
			return intl.formatMessage(FAILED[request]);
	}
}
