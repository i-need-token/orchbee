import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { SourceControlFocus } from '../types/source-control-focus';

type ScmSectionId = 'changes' | 'graph' | 'repositories';

interface UseSourceControlFocusOptions {
	/** Moves focus into a commit input when the Changes section would take it; false when it did not. */
	readonly focusInput: () => boolean;
	readonly reference: React.Ref<SourceControlFocus> | undefined;
	readonly rootReference: React.RefObject<HTMLDivElement | null>;
	/** Whether a section's tree shows. */
	readonly treeShown: boolean;
	/** Each section's tree, which is there while the section shows it. */
	readonly trees: Readonly<Record<ScmSectionId, React.RefObject<HTMLDivElement | null>>>;
}

interface SourceControlFocusTracking {
	/** Moves focus into Source Control, as a focus request does. */
	readonly focus: () => void;
	/** Records that focus entered the Changes section. */
	readonly onChangesFocus: () => void;
	/** Records that focus entered the Graph section. */
	readonly onGraphFocus: () => void;
	/** Records that focus entered the Repositories section. */
	readonly onRepositoriesFocus: () => void;
}

/** The sections in the order they take focus, after the one focused last. */
const SECTIONS: readonly ScmSectionId[] = ['changes', 'repositories', 'graph'];

/**
 * Source Control's side of a focus request: the tree of the section focused last takes focus, else
 * the first shown of Changes, Repositories and Graph, where a commit input may take it first. While
 * no tree shows, the view itself takes focus and hands it to a tree once one shows, unless focus has
 * moved.
 */
export function useSourceControlFocus({
	focusInput,
	reference,
	rootReference,
	treeShown,
	trees,
}: UseSourceControlFocusOptions): SourceControlFocusTracking {
	const lastReference = React.useRef<ScmSectionId>('changes');
	const pendingReference = React.useRef(false);
	const firstTree = useMemoizedFn((): HTMLDivElement | null => {
		for (const section of [lastReference.current, ...SECTIONS]) {
			const tree = trees[section].current;
			if (tree !== null) return tree;
		}
		return null;
	});
	const focus = useMemoizedFn(() => {
		if (lastReference.current === 'changes' && focusInput()) return;
		const tree = firstTree();
		pendingReference.current = tree === null;
		(tree ?? rootReference.current)?.focus({ preventScroll: true });
	});
	React.useImperativeHandle(reference, () => ({ focus }), [focus]);
	React.useLayoutEffect(() => {
		const root = rootReference.current;
		const tree = firstTree();
		if (!treeShown || !pendingReference.current || root === null || tree === null) return;
		pendingReference.current = false;
		if (root.ownerDocument.activeElement === root) tree.focus({ preventScroll: true });
	}, [firstTree, rootReference, treeShown]);
	return React.useMemo(
		() => ({
			focus,
			onChangesFocus: () => {
				lastReference.current = 'changes';
			},
			onGraphFocus: () => {
				lastReference.current = 'graph';
			},
			onRepositoriesFocus: () => {
				lastReference.current = 'repositories';
			},
		}),
		[focus],
	);
}
