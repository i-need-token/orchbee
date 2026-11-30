import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import type { CodeEditorDiffHandle } from '../../code-editor-diff-handle';
import type { CodeEditorTextReveal } from '../../code-editor-text-handle';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import type { LineChangeDiff } from '../../lineChangeRanges';
import type { editor } from '../../monaco-entry';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
import type { TextEditorHandleRuntime } from '../../textEditorHandle';
import { diffEditorHandle } from './diffEditorHandle';

/**
 * The diff editor over Monaco's defaults: read only until its right document saves, without Monaco's
 * context menu, and with VS Code's inline breakpoint and computation timeout pinned. Narrower than
 * 900 pixels it shows the inline view, and a diff that takes longer than 5 seconds to compute shows
 * none.
 */
const DIFF_EDITOR_OPTIONS: editor.IStandaloneDiffEditorConstructionOptions = {
	automaticLayout: true,
	contextmenu: false,
	maxComputationTime: 5000,
	readOnly: true,
	renderSideBySideInlineBreakpoint: 900,
};

/** The two sides a diff compares. */
interface DiffModels {
	readonly modified: editor.ITextModel;
	readonly original: editor.ITextModel;
}

/** What the hook needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface DiffEditorRuntime extends TextEditorHandleRuntime {
	readonly editor: Pick<
		typeof editor,
		| 'EndOfLineSequence'
		| 'MouseTargetType'
		| 'OverlayWidgetPositionPreference'
		| 'OverviewRulerLane'
		| 'createDiffEditor'
		| 'setModelLanguage'
	>;
}

interface DiffEditorOptions {
	readonly host: RefObject<HTMLDivElement | null>;
	/** The sides to compare, or null while the view shows a placeholder instead. */
	readonly models: DiffModels | null;
	/** Receives the editor's handle once it exists, and null as it goes. */
	readonly onHandle: ((handle: CodeEditorDiffHandle | null) => void) | undefined;
	/** Hears that the editor took a reveal, by its serial. */
	readonly onRevealed: ((serial: number) => void) | undefined;
	/** Whether the right side refuses edits, as a version in Git does; the left side always does. */
	readonly readOnly: boolean;
	/** The first range's first line shows in the middle once the sides show, over their view state. */
	readonly reveal: CodeEditorTextReveal | null;
	readonly runtime: DiffEditorRuntime;
	/** The key the shown diff's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<editor.IDiffEditorViewState>;
}

/** The sides an editor holds, with what ends its watch of them and tells it let go. */
interface HeldDiff {
	readonly release: () => void;
	readonly released: Promise<void>;
	readonly viewModel: editor.IDiffEditorViewModel;
}

/** What the editor compares, once its diff is computed for both texts as they stand. */
async function settledDiff(
	instance: editor.IStandaloneDiffEditor,
	held: () => HeldDiff | null,
): Promise<LineChangeDiff | null> {
	const diff = held();
	if (diff === null) return null;
	// A view model disposed of meanwhile computes no diff to wait for.
	await Promise.race([diff.viewModel.waitForDiff(), diff.released]);
	if (held() !== diff) return null;
	const changes = instance.getLineChanges();
	return changes === null ? null : { ...diff.viewModel.model, changes };
}

/**
 * One Monaco diff editor in `host` for as long as the view is mounted, moving between pairs of
 * models with `setModel` and keeping each pair's view state, as `useTextEditor` does for one model.
 * Monaco reports a side disposed of while it still compares it as a bug, so the editor watches the
 * sides it holds, even behind a placeholder, and lets go of both before either goes. A right click
 * in either side reaches the view's owner where `offerEditorContextMenu` lets it.
 */
export function useDiffEditor({
	host,
	models,
	onHandle,
	onRevealed,
	readOnly,
	reveal,
	runtime,
	viewStateKey,
	viewStates,
}: DiffEditorOptions): void {
	const [instance, setInstance] = useState<editor.IStandaloneDiffEditor | null>(null);
	const saveShownReference = useRef<() => void>(() => undefined);
	const heldReference = useRef<HeldDiff | null>(null);
	const announce = useMemoizedFn((handle: CodeEditorDiffHandle | null): void => onHandle?.(handle));
	/** Forgets the sides the editor held, which it no longer compares. */
	const releaseHeld = useMemoizedFn((): void => {
		const held = heldReference.current;
		if (held === null) return;
		heldReference.current = null;
		held.release();
	});

	useLayoutEffect(() => {
		const element = host.current;
		if (element === null) return undefined;
		const created = runtime.editor.createDiffEditor(element, DIFF_EDITOR_OPTIONS);
		const { dispose, handle } = diffEditorHandle(created, runtime, () =>
			settledDiff(created, () => heldReference.current),
		);
		const contextMenus = [created.getOriginalEditor(), created.getModifiedEditor()].map((side) =>
			offerEditorContextMenu(side, runtime.editor),
		);
		setInstance(created);
		announce(handle);
		return () => {
			announce(null);
			// The shown diff's view state outlives the editor, which lets go of its sides.
			saveShownReference.current();
			for (const contextMenu of contextMenus) contextMenu.dispose();
			dispose();
			created.dispose();
			releaseHeld();
		};
	}, [announce, host, releaseHeld, runtime]);

	const original = models?.original ?? null;
	const modified = models?.modified ?? null;
	useLayoutEffect(() => {
		if (instance === null || original === null || modified === null) return undefined;
		const saveShown = (): void => {
			const shown = instance.saveViewState();
			if (shown !== null) viewStates.set(viewStateKey, shown);
		};
		// Added before Monaco's own listeners, these run first. The editor lets go before it stops
		// watching, as Monaco's emitter still calls a listener removed during its delivery once that
		// listener is the only one left, and Monaco's own would then report the side as a bug.
		const viewModel = instance.createViewModel({ modified, original });
		const showing = (): boolean => heldReference.current?.viewModel === viewModel;
		const letGo = (): void => {
			if (!showing()) return;
			saveShown();
			instance.setModel(null);
			releaseHeld();
		};
		const watches = [original.onWillDispose(letGo), modified.onWillDispose(letGo)];
		let tellReleased = (): void => undefined;
		const released = new Promise<void>((resolve) => {
			tellReleased = resolve;
		});
		instance.setModel(viewModel);
		releaseHeld();
		heldReference.current = {
			release: () => {
				for (const watch of watches) watch.dispose();
				viewModel.dispose();
				tellReleased();
			},
			released,
			viewModel,
		};
		const saved = viewStates.get(viewStateKey);
		if (saved !== undefined) instance.restoreViewState(saved);
		saveShownReference.current = saveShown;
		return () => {
			saveShownReference.current = () => undefined;
			// The sides stay held, and watched, until other sides or the editor's disposal replace them.
			if (showing()) saveShown();
		};
	}, [instance, modified, original, releaseHeld, viewStateKey, viewStates]);

	useLayoutEffect(() => {
		instance?.updateOptions({ originalEditable: false, readOnly });
	}, [instance, readOnly]);

	const revealed = useMemoizedFn((serial: number): void => onRevealed?.(serial));
	// After the sides' own effect, so the line wins over the view state it restored.
	useLayoutEffect(() => {
		if (instance === null || original === null || modified === null || reveal === null) {
			return undefined;
		}
		const shown = instance.getModifiedEditor();
		const apply = (): void => {
			const [first] = reveal.ranges;
			if (first !== undefined) instance.revealLineInCenter(first.startLineNumber);
			revealed(reveal.serial);
		};
		// The commit may have resized the box, as leaving picture-in-picture does, before the editor's
		// own observer measures it.
		instance.layout();
		if (shown.getLayoutInfo().height > 0) {
			apply();
			return undefined;
		}
		// An editor that just stopped hiding has no height to center in until its next layout.
		const layout = shown.onDidLayoutChange((info) => {
			if (info.height <= 0) return;
			layout.dispose();
			apply();
		});
		return () => layout.dispose();
	}, [instance, modified, original, reveal, revealed]);
}
