import type { WorkbenchPortInput, WorkbenchProcessInput } from '../actions/workbench-action-ids';

const PROCESS = 'process ';

/** A process as its requests go by. */
export function processActivityKey({ created, machine, pid }: WorkbenchProcessInput): string {
	return `${PROCESS}${machine} ${pid} ${created}`;
}

export function isProcessActivityKey(key: string): boolean {
	return key.startsWith(PROCESS);
}

/** A port of a machine as the requests about its forwarding go by. */
export function portActivityKey({ machine, port }: WorkbenchPortInput): string {
	return `port ${machine} ${port}`;
}
