/**
 * Orchbee adaptation: a field, of one line or several, is one hairline on whatever it stands on. The
 * line is a step stronger under the pointer, takes the focus color with the caret, and the danger
 * color while the text is not valid, the caret there or not; nothing else of the field answers. The
 * text is 16px under a finger, because Safari on a phone zooms the page into a field with smaller
 * text.
 */
export const TEXT_FIELD =
	'w-full min-w-0 border border-border bg-transparent [font:var(--ob-sys-typography-control-sm)] text-foreground transition-[border-color] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) outline-none placeholder:text-muted-foreground hover:border-(--ob-sys-color-border-strong) focus-visible:border-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive pointer-coarse:[font:var(--ob-sys-typography-body-lg)]';
