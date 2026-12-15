import type { Token } from 'markdown-it';

/**
 * Gives a table cell its alignment as the `align` attribute, which the sanitizer keeps, in place of
 * the style markdown-it writes it as, which the sanitizer drops.
 */
export function alignTableCell(token: Token): void {
	const alignment = /^text-align:(?<align>center|left|right)$/u.exec(token.attrGet('style') ?? '');
	const align = alignment?.groups?.['align'];
	if (align === undefined) return;
	token.attrs = (token.attrs ?? []).filter(([name]) => name !== 'style');
	token.attrSet('align', align);
}
