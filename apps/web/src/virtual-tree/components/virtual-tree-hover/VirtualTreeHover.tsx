import { AnchoredHoverCard, type HoverCardAnchor } from '@orchbee/ui/components';
import * as React from 'react';

import type { ListHover } from '../../../list-hover';
import type { TreeHoverTarget } from '../../types/tree-hover-target';

interface VirtualTreeHoverProps<K, T> {
	readonly hover: ListHover<TreeHoverTarget<K, T>>;
}

/** How far right of the pointer VS Code's hover over a label starts, in pixels. */
const POINTER_OFFSET = 10;

/** A card is beside its row; text is below its element, from the pointer on or from the element's start. */
function anchorOf<K, T>(
	{ element, kind }: TreeHoverTarget<K, T>,
	pointerX: number | null,
): HoverCardAnchor {
	return {
		contextElement: element,
		getBoundingClientRect: () => {
			const box = element.getBoundingClientRect();
			if (kind === 'card' || pointerX === null) return box;
			const x = pointerX + POINTER_OFFSET;
			const { bottom, height, top } = box;
			return { bottom, height, left: x, right: x, top, width: 0, x, y: top };
		},
	};
}

/** The tree's one hover card, which shows what the hover says while there is something. */
export function VirtualTreeHover<K, T>({ hover }: VirtualTreeHoverProps<K, T>): React.ReactNode {
	const view = React.useSyncExternalStore(hover.subscribe, hover.getSnapshot);
	const target = view?.target;
	const pointerX = view?.pointerX ?? null;
	const anchor = React.useMemo(
		() => (target === undefined ? null : anchorOf(target, pointerX)),
		[pointerX, target],
	);
	if (view === null || anchor === null) return null;
	const { kind } = view.target;
	return (
		<AnchoredHoverCard
			anchor={anchor}
			focused={view.pointerX === null}
			kind={kind}
			open={view.open}
			side={kind === 'card' ? 'left' : 'bottom'}
			onClose={hover.dismiss}
			onPointerInside={hover.pointerInside}
		>
			{view.content}
		</AnchoredHoverCard>
	);
}
