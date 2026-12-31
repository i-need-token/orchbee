import type { WorkbenchService } from '../types/workbench-processes';

/** The addresses a program listens on that `localhost` reaches on its own machine. */
const REACHED_AS_LOCALHOST: ReadonlySet<string> = new Set(['0.0.0.0', '127.0.0.1', '::', '::1']);

/** The address a port of this computer has here, as a browser takes it. */
export function localAddress(port: number): string {
	return `http://localhost:${port}`;
}

/**
 * Where a service answers on the machine it runs on, as a person writes it: `localhost` and its port,
 * unless it listens on another address alone.
 */
export function serviceHost({
	addresses,
	port,
}: Pick<WorkbenchService, 'addresses' | 'port'>): string {
	const [first] = addresses;
	if (first === undefined || addresses.some((address) => REACHED_AS_LOCALHOST.has(address))) {
		return `localhost:${port}`;
	}
	return `${first.includes(':') ? `[${first}]` : first}:${port}`;
}

/** The address of a service on the machine it runs on, as a browser takes it. */
export function serviceAddress(service: Pick<WorkbenchService, 'addresses' | 'port'>): string {
	return `http://${serviceHost(service)}`;
}
