import type { WorkbenchService } from '../types/workbench-processes';

/** The addresses a program listens on that `localhost` reaches on its own machine. */
const REACHED_AS_LOCALHOST: ReadonlySet<string> = new Set(['0.0.0.0', '127.0.0.1', '::', '::1']);

/** The address a port of this computer has here, as a browser takes it. */
export function localAddress(port: number): string {
	return `http://localhost:${port}`;
}

/**
 * The address of a service on the machine it runs on: `localhost`, unless it listens on another
 * address alone.
 */
export function serviceAddress({
	addresses,
	port,
}: Pick<WorkbenchService, 'addresses' | 'port'>): string {
	const [first] = addresses;
	if (first === undefined || addresses.some((address) => REACHED_AS_LOCALHOST.has(address))) {
		return localAddress(port);
	}
	return `http://${first.includes(':') ? `[${first}]` : first}:${port}`;
}
