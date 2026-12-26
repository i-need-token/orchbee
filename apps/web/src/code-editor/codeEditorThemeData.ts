import type { editor } from './monaco-entry';
import { SYNTAX_ROLES, type SyntaxRole } from './syntax-roles';

/** The document's current theme colors, in the hex forms Monaco parses. */
export interface CodeEditorThemeColors {
	/** The token's color: `#rrggbb`, or `#rrggbbaa` when translucent; null when it does not parse. */
	color(token: string): string | null;
	/** The token painted over the editor's canvas, as opaque `#rrggbb`; null when either does not parse. */
	onCanvas(token: string): string | null;
}

/**
 * How Monaco takes a token: `as-is` keeps its alpha, so fills layer over the canvas and over one
 * another; `on-canvas` paints it over the canvas first, for text, whose token colors Monaco reads
 * as opaque, and for a surface that code must not show through; a number takes that percentage of
 * the token's own alpha, for a mark that lies over text, as the Markdown preview tints what its find
 * matched.
 */
type ColorUse = 'as-is' | 'on-canvas' | number;

type EditorColor = readonly [id: string, token: string, use: ColorUse];

/** How much of a change's color its mark beside the scrollbar takes, in percent. */
const RULER_MARK = 30;

/**
 * How much of the stronger surface the changed text within a changed line takes, in percent: enough
 * to show within its line, and no more than the syntax roles stay readable on.
 */
const CHANGED_TEXT = 50;

/** The canvas the editor paints, as the terminal does, with its text, cursor and line numbers. */
const TEXT_COLORS: readonly EditorColor[] = [
	['editor.background', '--ob-sys-color-surface-canvas', 'as-is'],
	['editor.foreground', '--ob-sys-color-text-primary', 'on-canvas'],
	['editorLineNumber.foreground', '--ob-sys-color-text-muted', 'on-canvas'],
	['editorLineNumber.activeForeground', '--ob-sys-color-text-primary', 'on-canvas'],
	['editorLineNumber.dimmedForeground', '--ob-sys-color-text-disabled', 'on-canvas'],
	['editorCursor.foreground', '--ob-sys-color-text-primary', 'on-canvas'],
	['editor.lineHighlightBackground', '--ob-sys-color-surface-subtle', 'as-is'],
	['editorIndentGuide.background1', '--ob-sys-color-border-subtle', 'as-is'],
	['editorIndentGuide.activeBackground1', '--ob-sys-color-border-strong', 'as-is'],
	['editorWhitespace.foreground', '--ob-sys-color-border-strong', 'as-is'],
	['editorCodeLens.foreground', '--ob-sys-color-text-secondary', 'on-canvas'],
	['editorRuler.foreground', '--ob-sys-color-border-subtle', 'as-is'],
	['editor.placeholder.foreground', '--ob-sys-color-text-placeholder', 'as-is'],
	['editorGhostText.foreground', '--ob-sys-color-text-placeholder', 'as-is'],
	['editor.foldPlaceholderForeground', '--ob-sys-color-text-muted', 'on-canvas'],
	// The folding controls stand in the gutter the whole time, so they are as quiet as the numbers.
	['editorGutter.foldingControlForeground', '--ob-sys-color-icon-muted', 'as-is'],
	['editorLink.activeForeground', '--ob-sys-color-text-link', 'on-canvas'],
	['editorError.foreground', '--ob-sys-color-status-danger', 'on-canvas'],
	['editorWarning.foreground', '--ob-sys-color-status-warning', 'on-canvas'],
	['editorInfo.foreground', '--ob-sys-color-status-info', 'on-canvas'],
	['editorHint.foreground', '--ob-sys-color-text-muted', 'on-canvas'],
	['editorUnicodeHighlight.border', '--ob-sys-color-status-warning-border-hover', 'as-is'],
	['editorUnicodeHighlight.background', '--ob-sys-color-status-warning-surface', 'as-is'],
	// Bracket pairs cycle through three syntax colors, as VS Code's gold, orchid and blue do.
	['editorBracketHighlight.foreground1', '--ob-sys-color-syntax-type', 'on-canvas'],
	['editorBracketHighlight.foreground2', '--ob-sys-color-syntax-keyword', 'on-canvas'],
	['editorBracketHighlight.foreground3', '--ob-sys-color-syntax-variable', 'on-canvas'],
	[
		'editorBracketHighlight.unexpectedBracket.foreground',
		'--ob-sys-color-status-danger',
		'on-canvas',
	],
];

/**
 * What marks text. A selection is the selected surface, and what the editor marks by itself (the
 * word at the cursor elsewhere, a matched bracket, a line it points at) the lighter hovered one, so
 * that none of it reads as selected; what a find matched is the warning tint the Markdown preview
 * paints its matches in, with the primary text color for its text, since no syntax role reads on
 * that tint, and the match the person is at the solid one, with the canvas for its text.
 */
const MARK_COLORS: readonly EditorColor[] = [
	['editor.selectionBackground', '--ob-sys-color-surface-selected', 'as-is'],
	['editor.wordHighlightBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['editor.wordHighlightStrongBackground', '--ob-sys-color-surface-selected', 'as-is'],
	['editor.hoverHighlightBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['editor.rangeHighlightBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['editorBracketMatch.background', '--ob-sys-color-surface-hovered', 'as-is'],
	['editorBracketMatch.border', '--ob-sys-color-border-strong', 'as-is'],
	['editor.findMatchBackground', '--ob-sys-color-status-warning', 'on-canvas'],
	['editor.findMatchForeground', '--ob-sys-color-surface-canvas', 'on-canvas'],
	['editor.findMatchHighlightBackground', '--ob-sys-color-status-warning', 35],
	['editor.findMatchHighlightForeground', '--ob-sys-color-text-primary', 'as-is'],
	['editor.findRangeHighlightBackground', '--ob-sys-color-surface-hovered', 'as-is'],
];

/**
 * The overview beside the scrollbar and the minimap: what a find matched keeps its tint and a
 * problem its status, and everything else is a neutral line. Additions, removals and changed lines,
 * which Quick Diff and a diff mark there, take the color of their marks in the gutter at less than
 * half its strength, since a solid one down the whole edge would be the loudest thing in the editor.
 */
const OVERVIEW_COLORS: readonly EditorColor[] = [
	['editorOverviewRuler.border', '--ob-sys-color-border-subtle', 'as-is'],
	['editorOverviewRuler.findMatchForeground', '--ob-sys-color-status-warning', 60],
	['editorOverviewRuler.rangeHighlightForeground', '--ob-sys-color-border-strong', 'as-is'],
	['editorOverviewRuler.selectionHighlightForeground', '--ob-sys-color-border-strong', 'as-is'],
	['editorOverviewRuler.wordHighlightForeground', '--ob-sys-color-border-strong', 'as-is'],
	['editorOverviewRuler.wordHighlightStrongForeground', '--ob-sys-color-border-strong', 'as-is'],
	['editorOverviewRuler.bracketMatchForeground', '--ob-sys-color-border-strong', 'as-is'],
	['editorOverviewRuler.errorForeground', '--ob-sys-color-status-danger', 'as-is'],
	['editorOverviewRuler.warningForeground', '--ob-sys-color-status-warning', 'as-is'],
	['editorOverviewRuler.infoForeground', '--ob-sys-color-status-info', 'as-is'],
	['editorOverviewRuler.addedForeground', '--ob-sys-color-status-success', RULER_MARK],
	['editorOverviewRuler.deletedForeground', '--ob-sys-color-status-danger', RULER_MARK],
	['editorOverviewRuler.modifiedForeground', '--ob-sys-color-status-info', RULER_MARK],
	['editorOverviewRuler.currentContentForeground', '--ob-sys-color-status-success', RULER_MARK],
	['editorOverviewRuler.incomingContentForeground', '--ob-sys-color-status-info', RULER_MARK],
	['editorOverviewRuler.commonContentForeground', '--ob-sys-color-border-strong', 'as-is'],
	['minimap.findMatchHighlight', '--ob-sys-color-status-warning', 60],
	['minimap.selectionHighlight', '--ob-sys-color-border-strong', 'as-is'],
	['minimap.selectionOccurrenceHighlight', '--ob-sys-color-border-strong', 'as-is'],
	['minimap.errorHighlight', '--ob-sys-color-status-danger', 'as-is'],
	['minimap.warningHighlight', '--ob-sys-color-status-warning', 'as-is'],
	['minimap.infoHighlight', '--ob-sys-color-status-info', 'as-is'],
	['minimapGutter.addedBackground', '--ob-sys-color-status-success', 'as-is'],
	['minimapGutter.deletedBackground', '--ob-sys-color-status-danger', 'as-is'],
	['minimapGutter.modifiedBackground', '--ob-sys-color-status-info', 'as-is'],
	['scrollbarSlider.background', '--ob-sys-color-scrollbar-thumb', 'as-is'],
	['scrollbarSlider.hoverBackground', '--ob-sys-color-scrollbar-thumb-hover', 'as-is'],
	['scrollbarSlider.activeBackground', '--ob-sys-color-scrollbar-thumb-pressed', 'as-is'],
	// What scrolled under the top edge shows by the faintest shade, and the lines that stick there by
	// a hairline.
	['scrollbar.shadow', '--ob-sys-color-border-subtle', 'as-is'],
	['editorStickyScroll.border', '--ob-sys-color-border-subtle', 'as-is'],
	['editorStickyScrollHover.background', '--ob-sys-color-surface-hovered', 'as-is'],
];

/**
 * Monaco's widgets float on the overlay surface, and their fields, toggles, buttons, lists and
 * messages take the roles the product's own controls do, so that none shows a color of VS Code's.
 */
const WIDGET_COLORS: readonly EditorColor[] = [
	['foreground', '--ob-sys-color-text-primary', 'as-is'],
	['descriptionForeground', '--ob-sys-color-text-secondary', 'as-is'],
	['disabledForeground', '--ob-sys-color-text-disabled', 'as-is'],
	['errorForeground', '--ob-sys-color-status-danger-text', 'as-is'],
	['icon.foreground', '--ob-sys-color-icon-secondary', 'as-is'],
	['focusBorder', '--ob-sys-color-border-focus', 'as-is'],
	['editorWidget.background', '--ob-sys-color-surface-overlay', 'as-is'],
	['editorWidget.foreground', '--ob-sys-color-text-primary', 'as-is'],
	['editorWidget.border', '--ob-sys-color-border-default', 'as-is'],
	['widget.border', '--ob-sys-color-border-default', 'as-is'],
	['editorHoverWidget.statusBarBackground', '--ob-sys-color-surface-subtle', 'as-is'],
	['editorHoverWidget.highlightForeground', '--ob-sys-color-text-link', 'as-is'],
	['input.background', '--ob-sys-color-surface-canvas', 'as-is'],
	['input.foreground', '--ob-sys-color-text-primary', 'as-is'],
	['input.border', '--ob-sys-color-border-default', 'as-is'],
	['input.placeholderForeground', '--ob-sys-color-text-placeholder', 'as-is'],
	['inputOption.activeBackground', '--ob-sys-color-surface-selected', 'as-is'],
	['inputOption.activeForeground', '--ob-sys-color-text-primary', 'as-is'],
	['inputOption.hoverBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['inputValidation.infoBackground', '--ob-sys-color-status-info-surface', 'on-canvas'],
	['inputValidation.infoBorder', '--ob-sys-color-status-info-border', 'as-is'],
	['inputValidation.infoForeground', '--ob-sys-color-text-primary', 'as-is'],
	['inputValidation.warningBackground', '--ob-sys-color-status-warning-surface', 'on-canvas'],
	['inputValidation.warningBorder', '--ob-sys-color-status-warning-border', 'as-is'],
	['inputValidation.warningForeground', '--ob-sys-color-text-primary', 'as-is'],
	['inputValidation.errorBackground', '--ob-sys-color-status-danger-surface', 'on-canvas'],
	['inputValidation.errorBorder', '--ob-sys-color-status-danger-border', 'as-is'],
	['inputValidation.errorForeground', '--ob-sys-color-text-primary', 'as-is'],
	['toolbar.hoverBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['toolbar.activeBackground', '--ob-sys-color-surface-pressed', 'as-is'],
	['button.background', '--ob-sys-color-action-primary', 'as-is'],
	['button.foreground', '--ob-sys-color-action-primary-text', 'as-is'],
	['button.hoverBackground', '--ob-sys-color-action-primary-hover', 'as-is'],
	['button.secondaryBackground', '--ob-sys-color-action-secondary', 'as-is'],
	['button.secondaryForeground', '--ob-sys-color-action-secondary-text', 'as-is'],
	['button.secondaryHoverBackground', '--ob-sys-color-action-secondary-hover', 'as-is'],
	['progressBar.background', '--ob-sys-color-action-primary', 'as-is'],
	['badge.background', '--ob-sys-color-surface-selected', 'as-is'],
	['badge.foreground', '--ob-sys-color-text-secondary', 'as-is'],
	['keybindingLabel.background', '--ob-sys-color-surface-subtle', 'as-is'],
	['keybindingLabel.foreground', '--ob-sys-color-text-secondary', 'as-is'],
	['keybindingLabel.border', '--ob-sys-color-border-default', 'as-is'],
	['keybindingLabel.bottomBorder', '--ob-sys-color-border-strong', 'as-is'],
	['list.hoverBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['list.hoverForeground', '--ob-sys-color-text-primary', 'as-is'],
	['list.focusBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['list.focusForeground', '--ob-sys-color-text-primary', 'as-is'],
	['list.focusOutline', '--ob-sys-color-border-focus', 'as-is'],
	['list.activeSelectionBackground', '--ob-sys-color-surface-selected', 'as-is'],
	['list.activeSelectionForeground', '--ob-sys-color-text-primary', 'as-is'],
	['list.activeSelectionIconForeground', '--ob-sys-color-icon-primary', 'as-is'],
	['list.inactiveSelectionBackground', '--ob-sys-color-surface-selected', 'as-is'],
	['list.inactiveSelectionForeground', '--ob-sys-color-text-primary', 'as-is'],
	['list.highlightForeground', '--ob-sys-color-text-link', 'as-is'],
	['list.focusHighlightForeground', '--ob-sys-color-text-link', 'as-is'],
	['list.errorForeground', '--ob-sys-color-status-danger-text', 'as-is'],
	['list.warningForeground', '--ob-sys-color-status-warning-text', 'as-is'],
	['list.deemphasizedForeground', '--ob-sys-color-text-muted', 'as-is'],
	['menu.background', '--ob-sys-color-surface-overlay', 'as-is'],
	['menu.foreground', '--ob-sys-color-text-primary', 'as-is'],
	['menu.selectionBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['menu.selectionForeground', '--ob-sys-color-text-primary', 'as-is'],
	['menu.separatorBackground', '--ob-sys-color-border-subtle', 'as-is'],
	['menu.border', '--ob-sys-color-border-default', 'as-is'],
	['textLink.foreground', '--ob-sys-color-text-link', 'as-is'],
	['textLink.activeForeground', '--ob-sys-color-text-link-hover', 'as-is'],
	['textCodeBlock.background', '--ob-sys-color-surface-subtle', 'as-is'],
	['textPreformat.foreground', '--ob-sys-color-text-primary', 'as-is'],
	['textPreformat.background', '--ob-sys-color-surface-subtle', 'as-is'],
	['textBlockQuote.background', '--ob-sys-color-surface-subtle', 'as-is'],
	['textBlockQuote.border', '--ob-sys-color-border-strong', 'as-is'],
	['textSeparator.foreground', '--ob-sys-color-border-default', 'as-is'],
];

/**
 * A diff: additions and removals take the success and danger roles, the line in the quiet surface
 * and the changed text within it a part of the stronger one.
 */
const DIFF_COLORS: readonly EditorColor[] = [
	['diffEditor.insertedLineBackground', '--ob-sys-color-status-success-surface', 'as-is'],
	[
		'diffEditor.insertedTextBackground',
		'--ob-sys-color-status-success-surface-hover',
		CHANGED_TEXT,
	],
	['diffEditor.removedLineBackground', '--ob-sys-color-status-danger-surface', 'as-is'],
	['diffEditor.removedTextBackground', '--ob-sys-color-status-danger-surface-hover', CHANGED_TEXT],
	['diffEditorGutter.insertedLineBackground', '--ob-sys-color-status-success-surface', 'as-is'],
	['diffEditorGutter.removedLineBackground', '--ob-sys-color-status-danger-surface', 'as-is'],
	['diffEditorOverview.insertedForeground', '--ob-sys-color-status-success', RULER_MARK],
	['diffEditorOverview.removedForeground', '--ob-sys-color-status-danger', RULER_MARK],
	['diffEditor.border', '--ob-sys-color-border-default', 'as-is'],
	['diffEditor.diagonalFill', '--ob-sys-color-border-subtle', 'as-is'],
	['diffEditor.unchangedRegionBackground', '--ob-sys-color-surface-subtle', 'as-is'],
	['diffEditor.unchangedRegionForeground', '--ob-sys-color-text-secondary', 'as-is'],
	['diffEditor.unchangedRegionShadow', '--ob-sys-color-border-subtle', 'as-is'],
	['diffEditor.unchangedCodeBackground', '--ob-sys-color-surface-hovered', 'as-is'],
	['diffEditor.move.border', '--ob-sys-color-border-strong', 'as-is'],
	['diffEditor.moveActive.border', '--ob-sys-color-border-focus', 'as-is'],
	['multiDiffEditor.background', '--ob-sys-color-surface-canvas', 'as-is'],
	['multiDiffEditor.headerBackground', '--ob-sys-color-surface-subtle', 'as-is'],
	['multiDiffEditor.border', '--ob-sys-color-border-default', 'as-is'],
];

/**
 * Monaco's colors by ID, each a role of the product's, so that the editor and its widgets show none
 * of VS Code's own. A color Monaco derives from one named here, as an inactive selection from the
 * selection, follows it; the few left out besides are for parts this editor does not load.
 */
const EDITOR_COLORS: readonly EditorColor[] = [
	...TEXT_COLORS,
	...MARK_COLORS,
	...OVERVIEW_COLORS,
	...WIDGET_COLORS,
	...DIFF_COLORS,
];

/**
 * What draws nothing here: the line Monaco shows on a resize edge under the pointer, where the
 * pointer's shape alone marks the edge as on every other one; the frame around a toggle that is on,
 * which its surface already says; and the haze under the lines that stick, which have their hairline.
 */
const HIDDEN_COLORS: readonly string[] = [
	'sash.hoverBorder',
	'inputOption.activeBorder',
	'editorStickyScroll.shadow',
];

/** Monaco's form of no color at all. */
const NO_COLOR = '#00000000';

/** `color`, `#rrggbb` or `#rrggbbaa`, at a percentage of its own alpha. */
function tinted(color: string, percent: number): string {
	const alpha = color.length === 9 ? Number.parseInt(color.slice(7), 16) : 255;
	const scaled = Math.round((alpha * percent) / 100);
	return `${color.slice(0, 7)}${scaled.toString(16).padStart(2, '0')}`;
}

/**
 * The color of each syntax role. Types without a role take the editor foreground; the text of a
 * change takes the colors that additions, removals and changed lines do.
 */
const ROLE_COLORS: Readonly<Record<SyntaxRole, string>> = {
	attribute: '--ob-sys-color-syntax-attribute',
	changed: '--ob-sys-color-status-info-text',
	comment: '--ob-sys-color-syntax-comment',
	constant: '--ob-sys-color-syntax-constant',
	deleted: '--ob-sys-color-status-danger-text',
	inserted: '--ob-sys-color-status-success-text',
	invalid: '--ob-sys-color-status-danger',
	keyword: '--ob-sys-color-syntax-keyword',
	string: '--ob-sys-color-syntax-string',
	tag: '--ob-sys-color-syntax-tag',
	type: '--ob-sys-color-syntax-type',
	variable: '--ob-sys-color-syntax-variable',
};

/**
 * The editor theme for the document's current colors. It inherits no rules from Monaco's base
 * theme, whose language-specific colors would show through every named theme; the base supplies
 * only Monaco's defaults, by polarity, for the colors left out.
 */
export function codeEditorThemeData(
	colors: CodeEditorThemeColors,
	dark: boolean,
): editor.IStandaloneThemeData {
	const themeColors: Record<string, string> = {};
	for (const [id, token, use] of EDITOR_COLORS) {
		const value = use === 'on-canvas' ? colors.onCanvas(token) : colors.color(token);
		if (value !== null) themeColors[id] = typeof use === 'number' ? tinted(value, use) : value;
	}
	for (const id of HIDDEN_COLORS) themeColors[id] = NO_COLOR;
	const rules: editor.ITokenThemeRule[] = [
		{ fontStyle: 'italic', token: 'emphasis' },
		{ fontStyle: 'bold', token: 'strong' },
		// VS Code's bold line numbers in a search editor's results.
		{ fontStyle: 'bold', token: 'number.prefix' },
	];
	for (const [token, role] of SYNTAX_ROLES) {
		const foreground = colors.onCanvas(ROLE_COLORS[role]);
		if (foreground !== null) rules.push({ foreground, token });
	}
	return { base: dark ? 'vs-dark' : 'vs', colors: themeColors, inherit: false, rules };
}
