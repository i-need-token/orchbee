/**
 * How an Agent's state draws: its glyph's shape, a filled hexagon, its outline or a dot, and its
 * tone.
 */
export interface AgentStateLook {
	readonly shape: 'dot' | 'hex' | 'ring';
	readonly tone: 'attention' | 'danger' | 'idle' | 'neutral' | 'success' | 'working';
}
