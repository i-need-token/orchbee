import type { CodeEditorLineChanges } from '../../code-editor-line-changes';
import type { CodeEditorQuickDiffKind } from '../../code-editor-quick-diff';
import type { CodeEditorLineChange } from '../../line-change-edits';
import type { editor } from '../../monaco-entry';
import { QUICK_DIFF_KINDS, type QuickDiffVersions } from '../../quick-diff-changes';
import { QuickDiffModel } from '../../QuickDiffModel';

/**
 * The changes of a diff's right side against its file's versions, which are more than the side the
 * diff shows. Nothing of it exists until that side has a version to compare with.
 */
export class DiffLineChanges implements CodeEditorLineChanges {
	private readonly createDiffEditor: typeof editor.createDiffEditor;
	private readonly listeners = new Set<() => void>();
	private model: QuickDiffModel | null = null;

	public constructor(createDiffEditor: typeof editor.createDiffEditor) {
		this.createDiffEditor = createDiffEditor;
	}

	public async against(
		kind: CodeEditorQuickDiffKind,
	): Promise<readonly CodeEditorLineChange[] | null> {
		return (await this.model?.settled(kind))?.changes ?? null;
	}

	/** Compares the right side's text with its file's versions, or with none. */
	public compare(modified: editor.ITextModel | null, versions: QuickDiffVersions): void {
		if (this.model === null && QUICK_DIFF_KINDS.every((kind) => versions[kind] === null)) return;
		this.model ??= new QuickDiffModel(this.createDiffEditor, () => this.notify());
		this.model.compare(modified, versions);
		this.notify();
	}

	public dispose(): void {
		this.model?.dispose();
	}

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
