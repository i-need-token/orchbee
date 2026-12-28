import type { ReactNode } from 'react';

import styles from './AgentViewTransition.module.css';
import { useViewChanges, type ViewChangesSource } from './hooks/useViewChanges';

/**
 * The change of a Panel between its Agent's terminal and its conversation: the conversation falls off
 * the terminal like a sheet, and is hung before it again. It stands right after the Panel's view and
 * plays over it, while the view that comes already has the keys and the pointer.
 */
export function AgentViewTransition(source: ViewChangesSource): ReactNode {
	const layer = useViewChanges(source);
	return (
		<div aria-hidden className={styles['layer']} data-slot='agent-view-transition' ref={layer} />
	);
}
