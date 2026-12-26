import type { NavigationIconSymbolId } from './navigation-icon-symbols';

/** What a person chose an icon to show. */
export type NavigationIconPicture =
	/**
	 * One or two characters as the person typed them, or one that fills a square, as a Chinese
	 * character or an emoji does; left out, those of the name.
	 */
	| { readonly kind: 'letters'; readonly text?: string | undefined }
	| { readonly kind: 'symbol'; readonly symbol: NavigationIconSymbolId }
	/** A drawn shape by its code, which says the whole shape. */
	| { readonly kind: 'shape'; readonly shape: string }
	/** The person's own picture, as the address of its data. */
	| { readonly kind: 'image'; readonly source: string };

/** What a person chose for the icon of a Project or a Workspace. A part left out stays automatic. */
export interface NavigationIconChoice {
	/** A color as `#rrggbb`. Left out, the icon keeps the color its identifier gives it. */
	readonly color?: string | undefined;
	/** Left out, the icon shows what it does by itself: see `NavigationIconFallback`. */
	readonly picture?: NavigationIconPicture | undefined;
}

/**
 * What an icon shows where the person chose no picture: the letters of the name, as a Workspace in a
 * Project does, or the folder, as a Workspace outside one does once it has a color of its own.
 */
export type NavigationIconFallback = 'folder' | 'letters';

/**
 * What an icon shows, with every automatic part settled. An emoji and an image have their own
 * colors.
 */
export type NavigationIconView =
	| { readonly kind: 'letters'; readonly text: string; readonly color: string }
	| { readonly kind: 'symbol'; readonly symbol: NavigationIconSymbolId; readonly color: string }
	| { readonly kind: 'shape'; readonly shape: string; readonly color: string }
	| { readonly kind: 'emoji'; readonly emoji: string }
	| { readonly kind: 'image'; readonly source: string };
