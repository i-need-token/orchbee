import type { ReactNode } from 'react';

import styles from './AgentViewTransition.module.css';
import { useViewChanges, type ViewChangesSource } from './hooks/useViewChanges';

/**
 * The change of a Panel between its Agent's terminal and its conversation: the letters of the one
 * become the other's. It stands right after the Panel's view and plays over it, while the view that
 * comes already has the keys and the pointer.
 */
export function AgentViewTransition(source: ViewChangesSource): ReactNode {
	const { layer, tint } = useViewChanges(source);
	return (
		<>
			<div
				aria-hidden
				className={styles['tint']}
				data-slot='agent-view-transition-tint'
				hidden
				ref={tint}
			/>
			<div aria-hidden className={styles['layer']} data-slot='agent-view-transition' ref={layer} />
		</>
	);
}
