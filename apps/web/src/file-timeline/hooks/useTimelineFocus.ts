import * as React from 'react';

import type { TimelineModel } from '../model/TimelineModel';
import type { FileTimelineFocus } from '../types/file-timeline-focus';
import type { TimelineTarget } from '../types/timeline';

/**
 * The section's side of what the view around it asks: the keys go to its tree, or to the section
 * until the tree is there, and a target opens pinned once there is a model to pin it in.
 */
export function useTimelineFocus(
	reference: React.Ref<FileTimelineFocus> | undefined,
	rootReference: React.RefObject<HTMLElement | null>,
	treeReference: React.RefObject<HTMLElement | null>,
	model: TimelineModel | null,
): void {
	const waiting = React.useRef<TimelineTarget | null>(null);
	React.useEffect(() => {
		const target = waiting.current;
		if (model === null || target === null) return;
		waiting.current = null;
		model.pin(target);
	}, [model]);
	React.useImperativeHandle(
		reference,
		() => ({
			focus: () => {
				(treeReference.current ?? rootReference.current)?.focus({ preventScroll: true });
			},
			open: (target) => {
				if (model === null) waiting.current = target;
				else model.pin(target);
			},
		}),
		[model, rootReference, treeReference],
	);
}
