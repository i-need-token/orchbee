/**
 * How an open floating frame stands below the 36px row: at the box a resize left it at, or before
 * one inside the terminal area, or expanded across the whole width.
 */
export type FloatingFrameTier = 'default' | 'full';

/**
 * A Workspace's floating frame: closed, open at its tier, or shrunk to picture-in-picture. Closed and
 * picture-in-picture keep the tier it opens at next, so it opens at the tier last used.
 */
export interface FloatingFrameMode {
	readonly kind: 'closed' | 'open' | 'pip';
	readonly tier: FloatingFrameTier;
}

/** What changes a frame's mode or tier rather than what it holds. */
export type FloatingFrameModeEvent =
	/**
	 * The scrim was pressed, `at` a point of the window, or an Esc reached the frame with nothing else
	 * consuming it.
	 */
	| {
			readonly at?: { readonly x: number; readonly y: number } | undefined;
			readonly type: 'dismissed';
	  }
	/**
	 * A File Bar control was activated: a view toggle, the File Bar's button, or an item of the
	 * toggles row's menu.
	 */
	| { readonly type: 'file-bar-control-activated' }
	/** Expand or Restore at the end of the tab row, or `Mod+K Mod+M`. */
	| { readonly type: 'full-toggled' }
	/** Picture-in-picture was clicked, or activated with Enter or Space. */
	| { readonly type: 'pip-restored' }
	/**
	 * Something replaced what the terminal area showed behind the frame: another Tab or Workspace,
	 * focus moving into a region the frame covers, or an Action writing into the current terminal.
	 */
	| { readonly type: 'terminal-replaced' };

export function createFloatingFrameMode(): FloatingFrameMode {
	return { kind: 'closed', tier: 'default' };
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
 * restoring that shows it again at its tier. Expand and Restore apply only to the open frame,
 * whose row shows them. A File Bar control restores an expanded frame before it acts, so the File
 * Bar it acts on shows.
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
			return mode.kind === 'open' && mode.tier === 'full' ? { ...mode, tier: 'default' } : mode;
		case 'full-toggled':
			if (mode.kind !== 'open') return mode;
			return { ...mode, tier: mode.tier === 'full' ? 'default' : 'full' };
	}
}
