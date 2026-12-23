import type { WorkbenchPortInput, WorkbenchProcessInput } from '../actions/workbench-action-ids';

/** A process as its requests go by. */
export function processActivityKey({ created, machine, pid }: WorkbenchProcessInput): string {
	return `process ${machine} ${pid} ${created}`;
}

/** A port of a machine as the requests about its forwarding go by. */
export function portActivityKey({ machine, port }: WorkbenchPortInput): string {
	return `port ${machine} ${port}`;
}
