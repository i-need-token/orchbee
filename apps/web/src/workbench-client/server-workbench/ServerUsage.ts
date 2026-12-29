import {
	WORKBENCH_PROTOCOL_VERSION,
	parseWorkbenchRequest,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchUsage } from '../../workbench';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { openServerWorkspacePage } from './openServerWorkspacePage';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/** The Server answers within 10 seconds, with a report that takes its time over a slow line. */
const REPLY_MILLISECONDS = 30_000;
/** An Agent's own command takes as long as its start and its provider do. */
const ASKED_MILLISECONDS = 150_000;

class ServerUsageUnansweredError extends Error {
	constructor() {
		super('The Session did not answer what a machine was asked about its usage.');
		this.name = 'ServerUsageUnansweredError';
	}
}

/**
 * What the Agents used on each machine, asked of a Session whose handshake lists `workbench-usage`,
 * and the page that shows it.
 */
export class ServerUsage implements WorkbenchUsage {
	readonly #session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot' | 'submit'>;

	constructor(session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot' | 'submit'>) {
		this.#session = session;
	}

	open: WorkbenchUsage['open'] = (context, { workspaceId }) =>
		openServerWorkspacePage(context, this.#session, { kind: 'content.usage.open', workspaceId });

	ask: WorkbenchUsage['ask'] = async (machine, question, signal) => {
		signal.throwIfAborted();
		const requestId = createWorkbenchRequestId();
		const answer = await this.#session.ask(
			parseWorkbenchRequest({
				action: { kind: 'ask', machine, question },
				kind: 'workbench.usage',
				protocolVersion: WORKBENCH_PROTOCOL_VERSION,
				requestId,
				sessionId: this.#session.snapshot.sessionId,
			}),
			question.kind === 'ask' ? ASKED_MILLISECONDS : REPLY_MILLISECONDS,
		);
		signal.throwIfAborted();
		if (
			answer.kind !== 'answered' ||
			answer.response.kind !== 'workbench.usage.result' ||
			answer.response.requestId !== requestId
		) {
			throw new ServerUsageUnansweredError();
		}
		return answer.response.outcome;
	};
}
