import type { ListHoverTarget } from '../../list-hover';
import type { VirtualTreeRow } from '../model/virtual-tree-types';

/** What has a hover in a tree, with the row it is in. */
export interface TreeHoverTarget<K, T> extends ListHoverTarget {
	readonly row: VirtualTreeRow<K, T>;
}
