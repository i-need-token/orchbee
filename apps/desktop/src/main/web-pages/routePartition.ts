import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

import type { Session } from 'electron';

/**
 * Where the pages of a remote Machine reach the network: the loopback front the page process runs for
 * that Machine, named in the session of each of its partitions. A partition of a remote Machine never
 * goes without one: while the Machine has no front, it names Main's sink, which closes every
 * connection, so a page there reaches nothing rather than this computer's network, and no other
 * program can take the port of a front that ended and serve its pages.
 */

/** How often, and how far apart, a partition's session is asked whether it took its proxy. */
const APPLIED_CHECKS = 40;
const APPLIED_CHECK_MILLISECONDS = 25;

/** The proxy each partition's session took, as `resolveProxy` reads it back. */
const applied = new Map<string, string>();
/** Each partition's routing in progress, which the next one waits for. */
const routing = new Map<string, Promise<boolean>>();
let sinkAddress: Promise<string> | undefined;

/** Main's sink on 127.0.0.1, which it holds for its life and which closes every connection at once. */
function sink(): Promise<string> {
	sinkAddress ??= new Promise<string>((resolve, reject) => {
		const server = createServer((connection) => connection.destroy());
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			if (address === null || typeof address === 'string') {
				reject(new Error('the sink has no port'));
				return;
			}
			server.unref();
			resolve(`127.0.0.1:${address.port}`);
		});
	}).catch((error: unknown) => {
		// A later routing tries again.
		sinkAddress = undefined;
		throw error;
	});
	return sinkAddress;
}

/**
 * Names `front`, the `host:port` of the Machine's front, as the only proxy of partition `partition`
 * and its session `pages`, loopback addresses included, or Main's sink for none, and closes the
 * connections it had. Resolves true once the session reaches the network through `front`; false
 * when there is none or the session could not be shown to take it, when no page of the partition may
 * load.
 */
export function routePartition(
	partition: string,
	pages: Session,
	front: string | null,
): Promise<boolean> {
	const previous = routing.get(partition) ?? Promise.resolve(false);
	const routed = previous
		.catch(() => false)
		.then(() => route(partition, pages, front))
		.catch(() => false);
	routing.set(partition, routed);
	routed.then(
		() => {
			if (routing.get(partition) === routed) routing.delete(partition);
		},
		() => undefined,
	);
	return routed;
}

async function route(partition: string, pages: Session, front: string | null): Promise<boolean> {
	const server = front ?? (await sink());
	if (applied.get(partition) === server) return front !== null;
	applied.delete(partition);
	await pages.setProxy({
		mode: 'fixed_servers',
		proxyBypassRules: '<-loopback>',
		proxyRules: `socks5://${server}`,
	});
	// The network service takes the setting a moment after Electron resolves it; `localhost` goes
	// through the proxy only once it took the whole setting.
	for (let check = 0; check < APPLIED_CHECKS; check += 1) {
		if ((await pages.resolveProxy('http://localhost/')) === `SOCKS5 ${server}`) {
			// What a page had open went through the last proxy.
			await pages.closeAllConnections();
			applied.set(partition, server);
			return front !== null;
		}
		await delay(APPLIED_CHECK_MILLISECONDS);
	}
	return false;
}
