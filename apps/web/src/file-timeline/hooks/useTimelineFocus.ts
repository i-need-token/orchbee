import * as React from 'react';

import type { TimelineModel } from '../model/TimelineModel';
import type { FileTimelineFocus } from '../types/file-timeline-focus';

/**
 * The section's side of what the view around it asks: the keys go to its tree, or to the section
 * until the tree is there, and a target opens pinned.
 */
export function useTimelineFocus(
	reference: React.Ref<FileTimelineFocus> | undefined,
	rootReference: React.RefObject<HTMLElement | null>,
	treeReference: React.RefObject<HTMLElement | null>,
	model: TimelineModel | null,
): void {
	React.useImperativeHandle(
		reference,
		() => ({
			focus: () => {
				(treeReference.current ?? rootReference.current)?.focus({ preventScroll: true });
			},
			open: (target) => model?.pin(target),
		}),
		[model, rootReference, treeReference],
	);
}
