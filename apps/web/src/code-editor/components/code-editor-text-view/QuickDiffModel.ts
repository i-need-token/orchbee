import type { CodeEditorQuickDiffKind } from '../../code-editor-quick-diff';
import { DiffEditorSides } from '../../DiffEditorSides';
import type { CodeEditorLineChange } from '../../line-change-edits';
import type { LineChangeDiff } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import {
	combineQuickDiffChanges,
	QUICK_DIFF_KINDS,
	type QuickDiffChange,
} from './quick-diff-changes';

/**
 * The diff editors that compute the changes, over VS Code's Quick Diff settings. Nothing of them
 * shows, so they leave out what Monaco would work out for the text in sight.
 */
const HIDDEN_DIFF_EDITOR_OPTIONS: editor.IStandaloneDiffEditorConstructionOptions = {
	colorDecorators: false,
	contextmenu: false,
	diffAlgorithm: 'advanced',
	dimension: { height: 0, width: 0 },
	folding: false,
	ignoreTrimWhitespace: false,
	links: false,
	maxComputationTime: 1000,
	minimap: { enabled: false },
	occurrencesHighlight: 'off',
	readOnly: true,
	renderGutterMenu: false,
	renderMarginRevertIcon: false,
	renderOverviewRuler: false,
	stickyScroll: { enabled: false },
	unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false },
	useInlineViewWhenSpaceIsLimited: false,
};

/** The versions a text may be compared with. */
export type QuickDiffVersions = Readonly<Record<CodeEditorQuickDiffKind, editor.ITextModel | null>>;

/** What compares the text with one version. */
interface VersionDiff {
	readonly instance: editor.IStandaloneDiffEditor;
	readonly sides: DiffEditorSides;
}

/** A version's lines that a change replaced. */
function originalText(original: editor.ITextModel, change: CodeEditorLineChange): string {
	const { originalEndLineNumber: end, originalStartLineNumber: start } = change;
	const lines: string[] = [];
	for (let line = start; end !== 0 && line <= end; line += 1) {
		lines.push(original.getLineContent(line));
	}
	return lines.join('\n');
}

function sideOf(diff: LineChangeDiff | null): Parameters<typeof combineQuickDiffChanges>[0] {
	if (diff === null) return null;
	const { changes, original } = diff;
	return { changes, originalText: (change) => originalText(original, change) };
}

/**
 * The changes of one text against its versions, computed again whenever either side changes and
 * read together, so a version's changes never mix with another's of an earlier text. Monaco computes
 * them only in a diff editor, which each version keeps out of sight.
 */
export class QuickDiffModel {
	private compared: QuickDiffVersions = { primary: null, secondary: null };
	private readonly createDiffEditor: typeof editor.createDiffEditor;
	private readonly diffs = new Map<CodeEditorQuickDiffKind, VersionDiff>();
	private list: readonly QuickDiffChange[] = [];
	private modified: editor.ITextModel | null = null;
	private readonly onChange: (before: readonly QuickDiffChange[]) => void;
	private run = 0;

	/** `onChange` hears of every new diff, with the changes before it. */
	public constructor(
		createDiffEditor: typeof editor.createDiffEditor,
		onChange: (before: readonly QuickDiffChange[]) => void,
	) {
		this.createDiffEditor = createDiffEditor;
		this.onChange = onChange;
	}

	/** The changes in order, as the last diff found them. */
	public get changes(): readonly QuickDiffChange[] {
		return this.list;
	}

	/** Compares a text with its versions in place of any other text. */
	public compare(modified: editor.ITextModel | null, versions: QuickDiffVersions): void {
		// Another text has none of the changes, even until its own are computed.
		if (modified !== this.modified) this.take([]);
		this.modified = modified;
		this.compared = versions;
		for (const kind of QUICK_DIFF_KINDS) {
			const original = versions[kind];
			if (modified === null || original === null) {
				this.diffs.get(kind)?.sides.clear();
				continue;
			}
			const { sides } = this.diffOf(kind);
			if (!sides.shows({ modified, original })) {
				sides.show({ modified, original }, () => void this.settle());
			}
		}
		void this.settle();
	}

	public dispose(): void {
		this.run += 1;
		for (const { instance, sides } of this.diffs.values()) {
			instance.dispose();
			sides.release();
		}
		this.diffs.clear();
	}

	/** The version's text that a kind's changes are against; null without it. */
	public original(kind: CodeEditorQuickDiffKind): editor.ITextModel | null {
		return this.compared[kind];
	}

	/** A version's changes once they are computed for both texts as they stand; null without it. */
	public async settled(kind: CodeEditorQuickDiffKind): Promise<LineChangeDiff | null> {
		return (await this.diffs.get(kind)?.sides.settled()) ?? null;
	}

	private diffOf(kind: CodeEditorQuickDiffKind): VersionDiff {
		const known = this.diffs.get(kind);
		if (known !== undefined) return known;
		const instance = this.createDiffEditor(
			document.createElement('div'),
			HIDDEN_DIFF_EDITOR_OPTIONS,
		);
		const diff = { instance, sides: new DiffEditorSides(instance) };
		instance.onDidUpdateDiff(() => void this.settle());
		this.diffs.set(kind, diff);
		return diff;
	}

	/** Reads every version's changes once each is computed for the text as it stands. */
	private async settle(): Promise<void> {
		this.run += 1;
		const { run } = this;
		const [primary, secondary] = await Promise.all([
			this.settled('primary'),
			this.settled('secondary'),
		]);
		if (this.run === run) this.take(combineQuickDiffChanges(sideOf(primary), sideOf(secondary)));
	}

	private take(changes: readonly QuickDiffChange[]): void {
		if (changes.length === 0 && this.list.length === 0) return;
		const before = this.list;
		this.list = changes;
		this.onChange(before);
	}
}
