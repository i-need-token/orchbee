import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchUsagePageHost } from '../../../../../../../../../types/workbench-usage-page';

interface UsagePageKeyboardOptions extends Pick<WorkbenchUsagePageHost, 'bindFocus'> {
	readonly autoFocus: boolean;
	readonly contentId: string;
}

/**
 * Gives the page the keyboard while its Panel is to have it, and whenever the window asks for the page
 * by its content. What holds the keyboard inside the page keeps it.
 */
export function useUsagePageKeyboard(
	rootReference: React.RefObject<HTMLDivElement | null>,
	{ autoFocus, bindFocus, contentId }: UsagePageKeyboardOptions,
): void {
	const focus = useMemoizedFn(() => {
		const root = rootReference.current;
		if (root === null || root.contains(root.ownerDocument.activeElement)) return;
		root.focus({ focusVisible: false, preventScroll: true });
	});
	React.useEffect(() => bindFocus(contentId, focus), [bindFocus, contentId, focus]);
	React.useEffect(() => {
		if (autoFocus) focus();
	}, [autoFocus, focus]);
}
