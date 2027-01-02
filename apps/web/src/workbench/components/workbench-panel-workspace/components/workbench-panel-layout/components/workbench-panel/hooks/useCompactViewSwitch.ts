import type * as React from 'react';

import { useNarrowerThan } from './useNarrowerThan';

/**
 * Below this width the words of the Conversation | Terminal switch would leave the title of its header
 * a few characters, or none, so the switch shows their icons.
 */
const COMPACT_SWITCH_PX = 320;

/** Whether the Conversation | Terminal switch in `header`, where one `stands`, shows its icons. */
export function useCompactViewSwitch(
	header: React.RefObject<HTMLElement | null>,
	stands: boolean,
): boolean {
	return useNarrowerThan(header, COMPACT_SWITCH_PX, stands);
}
