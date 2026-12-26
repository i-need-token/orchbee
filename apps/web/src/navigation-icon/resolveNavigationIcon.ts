import type {
	NavigationIconChoice,
	NavigationIconFallback,
	NavigationIconView,
} from './navigation-icon-choice';
import { navigationIconLeadingEmoji, navigationIconLetters } from './navigation-icon-letters';

/** Typed characters as an icon shows them: an emoji in its own colors, anything else in the icon's. */
function textView(text: string, color: string): NavigationIconView {
	const emoji = navigationIconLeadingEmoji(text);
	return emoji === null ? { color, kind: 'letters', text } : { emoji, kind: 'emoji' };
}

/**
 * Settles what an icon shows. A chosen picture shows as chosen. Letters without typed characters
 * follow the name: an emoji it begins with, else its letters, else the folder, which every name can
 * fall back on.
 */
export function resolveNavigationIcon({
	automaticColor,
	choice,
	fallback,
	name,
}: {
	readonly automaticColor: string;
	readonly choice: NavigationIconChoice | undefined;
	readonly fallback: NavigationIconFallback;
	readonly name: string;
}): NavigationIconView {
	const color = choice?.color ?? automaticColor;
	const picture = choice?.picture;
	switch (picture?.kind) {
		case 'image':
			return { kind: 'image', source: picture.source };
		case 'shape':
			return { color, kind: 'shape', shape: picture.shape };
		case 'symbol':
			return { color, kind: 'symbol', symbol: picture.symbol };
		case 'letters':
			if (picture.text !== undefined) return textView(picture.text, color);
			break;
		case undefined:
			if (fallback === 'folder') return { color, kind: 'symbol', symbol: 'folder' };
			break;
	}
	const emoji = navigationIconLeadingEmoji(name);
	if (emoji !== null) return { emoji, kind: 'emoji' };
	const text = navigationIconLetters(name);
	if (text !== null) return { color, kind: 'letters', text };
	return { color, kind: 'symbol', symbol: 'folder' };
}
