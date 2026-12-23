import { VirtualTreeModel } from '../../virtual-tree';
import type { GraphBranchItem } from './graphBranches';

/** What the list's tree holds; the root has no row of its own. */
export type GraphBranchTreeItem = GraphBranchItem | { readonly key: 'root'; readonly kind: 'root' };

const ROOT: GraphBranchTreeItem = { key: 'root', kind: 'root' };
const NO_ITEMS: readonly GraphBranchItem[] = [];

/** The tree of the list of branches, which keeps its open groups, its focus and its place. */
export class GraphBranchList {
	#items: readonly GraphBranchItem[] = NO_ITEMS;
	public readonly tree = new VirtualTreeModel<string, GraphBranchTreeItem>({
		expandedByDefault: () => true,
		input: ROOT,
		source: {
			children: (item) => {
				if (item.kind === 'root') return this.#items;
				return item.kind === 'group' ? item.items : NO_ITEMS;
			},
			hasChildren: ({ kind }) => kind === 'group',
			key: ({ key }) => key,
		},
	});

	public show(items: readonly GraphBranchItem[]): void {
		if (items === this.#items) return;
		this.#items = items;
		void this.tree.refresh(null, { recursive: true });
	}

	public dispose(): void {
		this.tree.dispose();
	}
}
