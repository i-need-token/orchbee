import type { ReactNode } from 'react';

import type { AgentStateLook } from './agent-state-look';
import styles from './AgentStateGlyph.module.css';

interface AgentStateGlyphProps {
	/**
	 * Centered in its icon box by default, as an icon column needs; `start` sets it at the box's
	 * start, where a line of glyphs begins at a text edge.
	 */
	readonly alignment?: 'center' | 'start';
	/**
	 * The status-glyph size (`icon-xs`) by default; `sign` is the size at which the glyph leads a
	 * row, with the Agent's product mark at its corner.
	 */
	readonly size?: 'sign' | 'status';
	readonly status: AgentStateLook;
}

/** Pointy-top hexagons in a 14-unit box (ORC-320): filled, its outline as a ring, or a dot. */
const SHAPE_PATHS: Readonly<Record<AgentStateLook['shape'], string>> = {
	dot: 'M5 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0Z',
	hex: 'M7 1.5 11.76 4.25v5.5L7 12.5 2.24 9.75v-5.5Z',
	ring: 'M7 2 11.33 4.5v5L7 12 2.67 9.5v-5Z',
};

/**
 * One Agent state's glyph in its tone, at the status-glyph size (`icon-xs`) unless its owner asks
 * for a sign's. The state's words come from its owner.
 */
export function AgentStateGlyph({
	alignment = 'center',
	size = 'status',
	status,
}: AgentStateGlyphProps): ReactNode {
	return (
		<span
			aria-hidden='true'
			className={styles['glyph']}
			data-agent-state-glyph=''
			data-alignment={alignment}
			data-shape={status.shape}
			data-size={size}
			data-tone={status.tone}
		>
			<svg className={styles['shape']} viewBox='0 0 14 14'>
				<path d={SHAPE_PATHS[status.shape]} />
			</svg>
		</span>
	);
}
