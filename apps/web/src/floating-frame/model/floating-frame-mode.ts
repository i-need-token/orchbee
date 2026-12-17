/**
 * How much of the window an open floating frame covers below the 36px row: the terminal area, the
 * Sidebar and the terminal area, or the whole width.
 */
export type FloatingFrameTier = 'default' | 'full' | 'left-expand';

/** The tiers below full, which Restore returns to and the frame's left edge chooses between. */
export type FloatingFrameNarrowTier = Exclude<FloatingFrameTier, 'full'>;

/**
 * A Workspace's floating frame: closed, open at its tier, or shrunk to picture-in-picture. Closed and
 * picture-in-picture keep the tier it opens at next, so it opens at the tier last used.
 */
export interface FloatingFrameMode {
	readonly kind: 'closed' | 'open' | 'pip';
	/**
	 * Whether the window offers left-expand: the Sidebar shows docked and the File Bar is on the
	 * right. Neither tier field names left-expand while it is not offered.
	 */
	readonly leftExpandOffered: boolean;
	/** Where Restore returns while the tier is full. */
	readonly restoreTier: FloatingFrameNarrowTier;
	readonly tier: FloatingFrameTier;
}

/** What changes a frame's mode or tier rather than what it holds. */
export type FloatingFrameModeEvent =
	/** The scrim was clicked, or an Esc reached the frame with nothing else consuming it. */
	| { readonly type: 'dismissed' }
	/**
	 * A File Bar control was activated: a view toggle, the File Bar's button, or an item of the
	 * toggles row's menu.
	 */
	| { readonly type: 'file-bar-control-activated' }
	/** Expand or Restore at the end of the tab row, or `Mod+K Mod+M`. */
	| { readonly type: 'full-toggled' }
	| { readonly leftExpandOffered: boolean; readonly type: 'layout-changed' }
	/** Picture-in-picture was clicked, or activated with Enter or Space. */
	| { readonly type: 'pip-restored' }
	/**
	 * Something replaced what the terminal area showed behind the frame: another Tab or Workspace,
	 * focus moving into a region the frame covers, or an Action writing into the current terminal.
	 */
	| { readonly type: 'terminal-replaced' }
	/** The frame's left edge was released over a tier. */
	| { readonly tier: FloatingFrameNarrowTier; readonly type: 'tier-chosen' };

export function createFloatingFrameMode(leftExpandOffered: boolean): FloatingFrameMode {
	return { kind: 'closed', leftExpandOffered, restoreTier: 'default', tier: 'default' };
}

/** Shows a closed or picture-in-picture frame at its remembered tier, as opening a file does. */
export function openFloatingFrameMode(mode: FloatingFrameMode): FloatingFrameMode {
	return mode.kind === 'open' ? mode : { ...mode, kind: 'open' };
}

/** Closes the frame once it holds nothing; the tier stays for the next open. */
export function closeFloatingFrameMode(mode: FloatingFrameMode): FloatingFrameMode {
	return mode.kind === 'closed' ? mode : { ...mode, kind: 'closed' };
}

/**
 * Dismissing the frame or replacing the terminal behind it shrinks it to picture-in-picture, and
 * restoring that shows it again at its tier. Tier changes apply only to the open frame, whose row
 * shows Expand and Restore and whose frame has the left edge. A File Bar control restores the
 * pre-full tier before it acts, so the File Bar it acts on shows. A tier that stops
 * being offered falls back to default, so Restore then returns to default.
 */
export function transitionFloatingFrameMode(
	mode: FloatingFrameMode,
	event: FloatingFrameModeEvent,
): FloatingFrameMode {
	switch (event.type) {
		case 'dismissed':
		case 'terminal-replaced':
			return mode.kind === 'open' ? { ...mode, kind: 'pip' } : mode;
		case 'pip-restored':
			return mode.kind === 'pip' ? { ...mode, kind: 'open' } : mode;
		case 'file-bar-control-activated':
			return mode.kind === 'open' && mode.tier === 'full'
				? { ...mode, tier: mode.restoreTier }
				: mode;
		case 'full-toggled':
			if (mode.kind !== 'open') return mode;
			return mode.tier === 'full'
				? { ...mode, tier: mode.restoreTier }
				: { ...mode, restoreTier: mode.tier, tier: 'full' };
		case 'tier-chosen':
			if (mode.kind !== 'open' || mode.tier === 'full' || mode.tier === event.tier) return mode;
			if (event.tier === 'left-expand' && !mode.leftExpandOffered) return mode;
			return { ...mode, tier: event.tier };
		case 'layout-changed':
			if (event.leftExpandOffered === mode.leftExpandOffered) return mode;
			if (event.leftExpandOffered) return { ...mode, leftExpandOffered: true };
			return {
				...mode,
				leftExpandOffered: false,
				restoreTier: 'default',
				tier: mode.tier === 'left-expand' ? 'default' : mode.tier,
			};
	}
}
