import type { WorkbenchAgentConversationFollow } from '../types/workbench-agent-conversations';

/** The wait for the record of one terminal's conversation. */
interface AwaitedRecord {
	/** The ID of the conversation once it has a record; null until then. */
	conversationId: string | null;
	readonly follow: WorkbenchAgentConversationFollow;
}

/**
 * The conversations that showed no more before their Agents had a record of what the person sent in
 * them, each followed until it has one or its Agent is gone. With a record, it is that conversation's
 * and no longer the person's to send again once the Agent is gone. That a turn ended would not tell:
 * one that failed, or that the person stopped, may have left no record.
 */
export class WorkbenchAwaitedRecords {
	readonly #awaited = new Map<string, AwaitedRecord>();

	/** Goes on with `follow`, that of the conversation in this terminal, which nothing shows now. */
	follow(presentationId: string, follow: WorkbenchAgentConversationFollow): void {
		this.end(presentationId);
		const awaited: AwaitedRecord = { conversationId: null, follow };
		const look = (): void => {
			const followed = follow.getSnapshot();
			if (followed.kind === 'located') {
				// One the Agent left, or comes back to, may be of an earlier run.
				if (followed.agent === 'here') awaited.conversationId = followed.conversationId;
				else if (followed.agent === 'returning') return;
			} else if (followed.kind !== 'absent' || followed.reason !== 'no-agent') return;
			stop();
			follow.close();
		};
		const stop = follow.subscribe(look);
		this.#awaited.set(presentationId, awaited);
		look();
	}

	/** Ends the wait in this terminal; the ID of the conversation that got its record, null for none. */
	end(presentationId: string): string | null {
		const awaited = this.#awaited.get(presentationId);
		this.#awaited.delete(presentationId);
		awaited?.follow.close();
		return awaited?.conversationId ?? null;
	}

	clear(): void {
		for (const presentationId of this.#awaited.keys()) this.end(presentationId);
	}
}
