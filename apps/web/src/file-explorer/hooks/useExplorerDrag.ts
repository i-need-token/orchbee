import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { useMemo, useRef } from 'react';

import { FILE_DRAG, type FileDrag } from '../../file-drag';
import { type PointerDrag, SYSTEM_FILE_DRAG } from '../../pointer-drag';
import type { VirtualTreeDragAndDrop, VirtualTreeSegment } from '../../virtual-tree';
import { canOpenExplorerItem } from '../model/canOpenExplorerItem';
import type { ExplorerItem } from '../model/explorer-item';
import { explorerDropReaction, explorerImportReaction } from '../model/explorer-drop';
import type { ExplorerFileImports } from '../model/ExplorerFileImports';
import type { ExplorerFileTransfers } from '../model/ExplorerFileTransfers';
import type { ExplorerTreeState } from '../model/ExplorerTree';
import { incomingItems } from '../model/incoming-files';

/** What drops on the tree run. */
interface ExplorerDropFiles {
	readonly imports: ExplorerFileImports;
	readonly transfers: ExplorerFileTransfers;
}

interface ExplorerDragOptions {
	/**
	 * Where the files of the drop being handled are on the machine that holds the tree, in its order;
	 * null when that is another machine.
	 */
	readonly arrivingPaths: () => Promise<readonly string[] | null>;
	/** What drops on the tree run; null where its files cannot change, which refuses them. */
	readonly files: ExplorerDropFiles | null;
	/** Which platform's key makes a drop copy: Option on a Mac, Ctrl elsewhere. */
	readonly platform: KeyboardShortcutPlatform;
	readonly state: ExplorerTreeState;
	/** The terminal, by its Presentation, whose files the tree shows; null for its Workspace's own. */
	readonly terminal: string | null;
	readonly workspaceId: string;
}

/** The items the Explorer's last drag carries. */
interface DraggedItems {
	readonly drag: FileDrag;
	readonly items: readonly ExplorerItem[];
}

/**
 * The Explorer's part in dragging its rows and dropping them on its tree, while one shows. A drag
 * carries the files and folders it holds, labelled as VS Code's Explorer labels one, with the entry's
 * name, or with how many entries it holds. The tree takes its own drags, whose drop moves what they
 * carry, and copies it with the platform's copy key held, and drags from outside Orchbee, whose drop
 * copies the files in, as VS Code's does; it refuses every other.
 */
export function useExplorerDrag({
	arrivingPaths,
	files,
	platform,
	state,
	terminal,
	workspaceId,
}: ExplorerDragOptions): VirtualTreeDragAndDrop<string, ExplorerItem> | undefined {
	const intl = useOrchbeeIntl();
	const dragged = useRef<DraggedItems | null>(null);
	const root = state.kind === 'tree' ? state.root : null;
	const rules = state.kind === 'tree' ? state.rules : null;
	const copies = useMemoizedFn((drag: PointerDrag): boolean =>
		platform === 'apple' ? drag.modifiers.altKey : drag.modifiers.ctrlKey,
	);
	/** The items of this tree that a drag carries; null for a drag from anywhere else. */
	const itemsOf = useMemoizedFn((drag: PointerDrag): readonly ExplorerItem[] | null => {
		const own = dragged.current;
		return own !== null && FILE_DRAG.read(drag) === own.drag ? own.items : null;
	});
	return useMemo<VirtualTreeDragAndDrop<string, ExplorerItem> | undefined>(() => {
		if (root === null || rules === null) return undefined;
		const drag = (rows: readonly VirtualTreeSegment<string, ExplorerItem>[]) => {
			const items = rows.map((row) => row.element);
			const [first] = items;
			const carried: FileDrag = {
				files: items.filter(canOpenExplorerItem).map(({ path }) => ({ path })),
				paths: items.map((item) => item.path),
				rules,
				terminal,
				workspaceId,
			};
			dragged.current = { drag: carried, items };
			const label =
				items.length === 1 && first !== undefined ? first.name : intl.formatNumber(items.length);
			return FILE_DRAG.carry(carried, label);
		};
		if (files === null) return { drag };
		const { imports, transfers } = files;
		return {
			drag,
			drop: (active, target) => {
				const item = target?.element ?? null;
				const transfer = SYSTEM_FILE_DRAG.read(active)?.transfer;
				if (transfer) void imports.drop(incomingItems(transfer), item, arrivingPaths());
				const items = itemsOf(active);
				if (items !== null) void transfers.drop(items, item, copies(active));
			},
			over: (active, target) => {
				const item = target?.element ?? null;
				if (SYSTEM_FILE_DRAG.read(active) !== undefined) return explorerImportReaction(item);
				const items = itemsOf(active);
				if (items === null) return null;
				return explorerDropReaction(items, item, { copies: copies(active), root, rules });
			},
			takes: (active) =>
				SYSTEM_FILE_DRAG.read(active) !== undefined || FILE_DRAG.read(active) !== undefined,
		};
	}, [arrivingPaths, copies, files, intl, itemsOf, root, rules, terminal, workspaceId]);
}
