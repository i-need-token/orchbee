import type { TimelineFollowing, TimelineTarget } from '../types/timeline';

/** What names a target among those of one session's files. */
export function timelineTargetKey(target: TimelineTarget): string {
	switch (target.kind) {
		case 'file':
			return `${target.directory ? 'folder' : 'file'} ${target.resource.key}`;
		case 'unsaved':
			return `unsaved ${target.name}`;
		case 'workspace':
			return 'workspace';
	}
}

/** Whether two targets are the same, whose loaded items then stay. */
export function sameTimelineTarget(
	one: TimelineTarget | null,
	other: TimelineTarget | null,
): boolean {
	if (one === null || other === null) return one === other;
	if (one.kind === 'file') {
		return (
			other.kind === 'file' &&
			one.resource.key === other.resource.key &&
			one.directory === other.directory
		);
	}
	if (one.kind === 'unsaved') return other.kind === 'unsaved' && one.name === other.name;
	return other.kind === 'workspace';
}

/**
 * The target of what the active tab is of, where `workspace` says whether a source provides the
 * Workspace's timeline, which shows while there is no tab.
 */
export function followedTimelineTarget(
	following: Exclude<TimelineFollowing, { readonly kind: 'keep' }>,
	workspace: boolean,
): TimelineTarget | null {
	switch (following.kind) {
		case 'file':
			return { directory: false, kind: 'file', resource: following.resource };
		case 'none':
			return workspace ? { kind: 'workspace' } : null;
		case 'unsaved':
			return following;
	}
}
