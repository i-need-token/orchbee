import { useMemoizedFn } from '@orchbee/foundation/react';
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';

import type { CodeEditorSearchSeed } from '../../../../../code-editor';
import type { FileOverlayHandle } from '../../../file-overlay-contract';

/**
 * The asks to give the overlay the keys, as its components see them: the active tab takes an ask
 * while the overlay is open, picture-in-picture while it is shrunk.
 */
export interface FileOverlayFocusRequest {
	/** Asks from inside the overlay, as an editor gives the file it created the keys. */
	readonly ask: () => void;
	/** Asks for the overlay's own row, as the Workbench's `focusRow` does. */
	readonly askRow: () => void;
	/** How many asks there have been; each renders the overlay again. */
	readonly count: number;
	/**
	 * Whether the last ask is for the overlay's own row, which takes it whichever tab is active,
	 * rather than for the view of the active tab, which a Panel may show.
	 */
	readonly row: boolean;
	/**
	 * Whether the last ask still stands, which its content checks again as it takes the keys; always
	 * for an ask that names no condition.
	 */
	readonly stands: () => boolean;
	/**
	 * Takes the ask that waits: true once for each ask that still stands, then false until the next.
	 */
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

/** One ask for the keys, the Workbench's with the condition it stands on. */
interface FileOverlayFocusAsk {
	readonly count: number;
	readonly row: boolean;
	readonly stands?: (() => boolean) | undefined;
}

const NO_ASK: FileOverlayFocusAsk = { count: 0, row: false };
const STANDS = (): boolean => true;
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
	const [asked, setAsked] = useState<FileOverlayFocusAsk>(NO_ASK);
	const [breadcrumbsAsked, setBreadcrumbsAsked] = useState(NO_BREADCRUMBS_ASK);
	const taken = useRef(0);
	const breadcrumbsTaken = useRef(0);
	const ask = useMemoizedFn(() => setAsked((before) => ({ count: before.count + 1, row: false })));
	const askWhile = useMemoizedFn((stands?: () => boolean) =>
		setAsked((before) => ({ count: before.count + 1, row: false, stands })),
	);
	const askRow = useMemoizedFn(() =>
		setAsked((before) => ({ count: before.count + 1, row: true })),
	);
	const focusBreadcrumbs = useMemoizedFn((select: boolean) =>
		setBreadcrumbsAsked((before) => ({ count: before.count + 1, select })),
	);
	useImperativeHandle(
		reference,
		() => ({ focus: askWhile, focusBreadcrumbs, focusRow: askRow, heldSearchSeed, searchSeed }),
		[askRow, askWhile, focusBreadcrumbs, heldSearchSeed, searchSeed],
	);
	// Each render's own take: the row's layout effects run before this component's, so a callback
	// that this component's layout effect brings up to date would still hold the previous count.
	const focus = useMemo(
		() => ({
			ask,
			askRow,
			count: asked.count,
			row: asked.row,
			stands: asked.stands ?? STANDS,
			take: (): boolean => {
				if (taken.current === asked.count) return false;
				taken.current = asked.count;
				return asked.stands?.() !== false;
			},
		}),
		[ask, askRow, asked],
	);
	const breadcrumbs = useMemo(
		() => ({
			count: breadcrumbsAsked.count,
			take: () => {
				if (breadcrumbsTaken.current === breadcrumbsAsked.count) return null;
				breadcrumbsTaken.current = breadcrumbsAsked.count;
				return { select: breadcrumbsAsked.select };
			},
		}),
		[breadcrumbsAsked],
	);
	return useMemo(() => ({ breadcrumbs, focus }), [breadcrumbs, focus]);
}
