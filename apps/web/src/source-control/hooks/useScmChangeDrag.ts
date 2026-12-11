import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { FILE_DRAG } from '../../file-drag';
import { filePathName } from '../../file-session';
import type { VirtualTreeDragAndDrop } from '../../virtual-tree';
import type { ScmTreeItem } from '../model/scm-tree';
import type { SourceControlModel, SourceControlState } from '../model/SourceControlModel';

/**
 * Drags the changed files of the Changes tree, as VS Code's does: a terminal takes their paths, and
 * the file overlay opens the files themselves. The label is the file's name, or how many rows are
 * dragged. Only a file's row starts a drag, and the tree takes no drop.
 */
export function useScmChangeDrag(
	model: SourceControlModel | null,
	state: SourceControlState | null,
): VirtualTreeDragAndDrop<string, ScmTreeItem> | undefined {
	const intl = useOrchbeeIntl();
	const rules = state?.rules ?? null;
	const workspaceId = model?.session.workspaceId ?? null;
	const terminal = model?.session.terminal ?? null;
	return React.useMemo(() => {
		if (rules === null || workspaceId === null) return undefined;
		return {
			drag: (rows, pressed) => {
				if (pressed.element.kind !== 'resource') return null;
				// A path changed in the index and in the working tree is one file.
				const paths = [
					...new Set(
						rows.flatMap(({ element }) =>
							element.kind === 'resource' ? [element.resource.path] : [],
						),
					),
				];
				const [first] = paths;
				if (first === undefined) return null;
				const label =
					rows.length === 1 ? filePathName(first, rules) : intl.formatNumber(rows.length);
				const files = paths.map((path) => ({ path }));
				return FILE_DRAG.carry({ files, paths, rules, terminal, workspaceId }, label);
			},
		};
	}, [intl, rules, terminal, workspaceId]);
}
