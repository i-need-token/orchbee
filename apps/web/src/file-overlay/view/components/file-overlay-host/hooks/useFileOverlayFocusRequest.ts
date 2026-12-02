import { useMemoizedFn } from '@orchbee/foundation/react';
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';

import type { CodeEditorSearchSeed } from '../../../../../code-editor';
import type { FileOverlayHandle } from '../../../file-overlay-contract';

/**
 * The asks to give the overlay the keys, as its components see them: the active tab takes an ask
 * while the overlay is open, picture-in-picture while it is shrunk.
 */
export interface FileOverlayFocusRequest {
	/** Asks from inside the overlay, as restoring picture-in-picture gives the active tab the keys. */
	readonly ask: () => void;
	/** How many asks there have been; each renders the overlay again. */
	readonly count: number;
	/** Takes the ask that waits: true once for each ask, then false until the next. */
	readonly take: () => boolean;
}

/** The asks to give the active tab's breadcrumbs the keys, which its last breadcrumb takes. */
export interface FileOverlayBreadcrumbsRequest {
	/** How many asks there have been; each renders the overlay again. */
	readonly count: number;
	/** Takes the ask that waits, saying whether it also opens the breadcrumb's folder; else null. */
	readonly take: () => { readonly select: boolean } | null;
}

interface FileOverlayFocusRequests {
	readonly breadcrumbs: FileOverlayBreadcrumbsRequest;
	readonly focus: FileOverlayFocusRequest;
}

const NO_BREADCRUMBS_ASK = { count: 0, select: false };

/**
 * Receives the Workbench's asks to give the overlay, or its breadcrumbs, the keys. An ask waits until
 * the overlay shows the change dispatched with it, which can take more than one render while the
 * overlay opens. The handle the Workbench holds also reads Find in Files' seed through `searchSeed`,
 * and through `heldSearchSeed` the seed only while the editor holds the keys.
 */
export function useFileOverlayFocusRequest(
	reference: Ref<FileOverlayHandle> | undefined,
	searchSeed: () => CodeEditorSearchSeed | null,
	heldSearchSeed: () => CodeEditorSearchSeed | null,
): FileOverlayFocusRequests {
	const [count, setCount] = useState(0);
	const [asked, setAsked] = useState(NO_BREADCRUMBS_ASK);
	const taken = useRef(0);
	const breadcrumbsTaken = useRef(0);
	const ask = useMemoizedFn(() => setCount((before) => before + 1));
	const focusBreadcrumbs = useMemoizedFn((select: boolean) =>
		setAsked((before) => ({ count: before.count + 1, select })),
	);
	useImperativeHandle(
		reference,
		() => ({ focus: ask, focusBreadcrumbs, heldSearchSeed, searchSeed }),
		[ask, focusBreadcrumbs, heldSearchSeed, searchSeed],
	);
	// Each render's own take: the row's layout effects run before this component's, so a callback
	// that this component's layout effect brings up to date would still hold the previous count.
	const focus = useMemo(
		() => ({
			ask,
			count,
			take: (): boolean => {
				if (taken.current === count) return false;
				taken.current = count;
				return true;
			},
		}),
		[ask, count],
	);
	const breadcrumbs = useMemo(
		() => ({
			count: asked.count,
			take: () => {
				if (breadcrumbsTaken.current === asked.count) return null;
				breadcrumbsTaken.current = asked.count;
				return { select: asked.select };
			},
		}),
		[asked],
	);
	return useMemo(() => ({ breadcrumbs, focus }), [breadcrumbs, focus]);
}
