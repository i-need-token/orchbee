/**
 * The colors to choose from without mixing one, in the order of their hues and then the ink, which is
 * black on a light theme and white on a dark one. The ten hues are about as light as each other, and
 * each carries a white label as it is on both themes of the Orchbee pair.
 */
export const ACCENT_COLORS = [
	{ color: '#ca4948', id: 'coral' },
	{ color: '#b95a2e', id: 'clay' },
	{ color: '#9e6b1e', id: 'amber' },
	{ color: '#45833f', id: 'fern' },
	{ color: '#278369', id: 'jade' },
	{ color: '#1d8093', id: 'lagoon' },
	{ color: '#4974ba', id: 'denim' },
	{ color: '#656dc9', id: 'iris' },
	{ color: '#8a63bb', id: 'wisteria' },
	{ color: '#bb517c', id: 'rose' },
	{ color: '#262626', id: 'ink' },
] as const;

export type AccentColorId = (typeof ACCENT_COLORS)[number]['id'];

const HUES = ACCENT_COLORS.flatMap(({ color, id }) => (id === 'ink' ? [] : [color]));

/** Every hue in one round, in the tones of the ready colors: the face of a choice of any other color. */
export const ACCENT_COLOR_WHEEL = `conic-gradient(from 20deg, ${[...HUES, ...HUES.slice(0, 1)].join(', ')})`;
