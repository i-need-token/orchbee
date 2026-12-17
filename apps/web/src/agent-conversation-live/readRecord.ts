import type { LiveRecordFile } from '../agent-transcripts';
import type { LiveRecordFollow } from './agent-conversation-live-contract';

/**
 * Hands each state of a followed record on: its file and how many bytes it holds, or that it cannot be
 * read, now or any more. One that is not written yet is waited for. What this returns ends the follow.
 */
export function readRecord(
	follow: LiveRecordFollow,
	update: (file: LiveRecordFile, size: number) => void,
	unreadable: () => void,
): () => void {
	const take = (): void => {
		const record = follow.getSnapshot();
		if (record.kind === 'file') update(record.file, record.size);
		else if (record.kind === 'unreadable') unreadable();
	};
	const stop = follow.subscribe(take);
	take();
	return () => {
		stop();
		follow.close();
	};
}
