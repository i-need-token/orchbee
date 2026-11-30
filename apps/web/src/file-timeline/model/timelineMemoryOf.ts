import type { FileWorkspaceSession } from '../../file-session';
import type { TimelineMemory } from './TimelineModel';

const memories = new WeakMap<FileWorkspaceSession, TimelineMemory>();

/** What a Workspace's timeline keeps while the view shows another's, as long as its session lasts. */
export function timelineMemoryOf(session: FileWorkspaceSession): TimelineMemory {
	const known = memories.get(session);
	if (known !== undefined) return known;
	const memory: TimelineMemory = { pinned: null };
	memories.set(session, memory);
	return memory;
}
