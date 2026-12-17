import type { LiveRecord, LiveRecordFollow } from './agent-conversation-live-contract';

/**
 * Hands each state of a followed record on: the record as it stands, or that it cannot be read, now or
 * any more. One that is not written yet is waited for. What this returns ends the follow.
 */
export function readRecord(
	follow: LiveRecordFollow,
	update: (record: LiveRecord) => void,
	unreadable: () => void,
): () => void {
	const take = (): void => {
		const state = follow.getSnapshot();
		if (state.kind === 'file') update(state.record);
		else if (state.kind === 'unreadable') unreadable();
	};
	const stop = follow.subscribe(take);
	take();
	return () => {
		stop();
		follow.close();
	};
}
