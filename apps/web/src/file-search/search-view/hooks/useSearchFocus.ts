import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { SearchViewFocus } from '../types/search-view-focus';

interface SearchFocus {
	/** Focus entered the boxes. */
	readonly onInputsFocus: () => void;
	/** Focus entered the results. */
	readonly onResultsFocus: () => void;
}

/**
 * The Search view's side of a focus request, as VS Code focuses its view: the search box, with its
 * text selected, unless the results had focus last and still show any, which then take it again.
 */
export function useSearchFocus(
	reference: React.Ref<SearchViewFocus> | undefined,
	inputReference: React.RefObject<HTMLTextAreaElement | null>,
	treeReference: React.RefObject<HTMLDivElement | null>,
	hasResults: boolean,
): SearchFocus {
	const lastReference = React.useRef<'input' | 'results'>('input');
	React.useImperativeHandle(
		reference,
		() => ({
			focus: () => {
				const tree = treeReference.current;
				if (lastReference.current === 'results' && hasResults && tree !== null) {
					tree.focus({ preventScroll: true });
					return;
				}
				const input = inputReference.current;
				input?.focus({ preventScroll: true });
				input?.select();
			},
		}),
		[hasResults, inputReference, treeReference],
	);
	const onInputsFocus = useMemoizedFn(() => {
		lastReference.current = 'input';
	});
	const onResultsFocus = useMemoizedFn(() => {
		lastReference.current = 'results';
	});
	return { onInputsFocus, onResultsFocus };
}
