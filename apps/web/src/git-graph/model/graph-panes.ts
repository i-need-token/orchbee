/** How the parts of a graph share its room, which a device keeps for every repository. */
export interface GraphPanes {
	/** Whether the branches show beside the graph; null shows them wherever there is room. */
	readonly branches: boolean | null;
	readonly branchesWidth: number;
	readonly detailsHeight: number;
	/** Where, as long as there is room beside the graph. */
	readonly detailsPlace: 'below' | 'beside';
	readonly detailsWidth: number;
	/** How the details show the files of a change. */
	readonly files: 'list' | 'tree';
}

export const DEFAULT_GRAPH_PANES: GraphPanes = {
	branches: null,
	branchesWidth: 232,
	detailsHeight: 280,
	detailsPlace: 'beside',
	detailsWidth: 360,
	files: 'tree',
};

/** The least room each part keeps, in pixels. */
export const LEAST_BRANCHES_WIDTH = 160;
export const LEAST_GRAPH_WIDTH = 240;
export const LEAST_GRAPH_HEIGHT = 120;
export const LEAST_DETAILS_WIDTH = 260;
export const LEAST_DETAILS_HEIGHT = 120;
/** The widths from which the branches show unless asked not to, and from which they can stand beside. */
const BRANCHES_FROM = 860;
const BRANCHES_BESIDE_FROM = 560;
/** How wide the graph stays, at least, where the details stand beside it. */
const GRAPH_BESIDE_DETAILS = 420;

/** Where each part goes in the room there is. */
export interface GraphArrangement {
	/** Whether the branches have room beside the graph; otherwise they open over it. */
	readonly branchesFit: boolean;
	/** Whether the branches show beside the graph. */
	readonly branchesShown: boolean;
	/** Whether the details have room beside the graph. */
	readonly detailsFit: boolean;
	readonly detailsPlace: GraphPanes['detailsPlace'];
}

export function arrangeGraph(width: number, panes: GraphPanes): GraphArrangement {
	const branchesFit = width >= BRANCHES_BESIDE_FROM;
	const branchesShown = branchesFit && (panes.branches ?? width >= BRANCHES_FROM);
	const left = width - (branchesShown ? panes.branchesWidth : 0);
	const detailsFit = left >= GRAPH_BESIDE_DETAILS + LEAST_DETAILS_WIDTH;
	return {
		branchesFit,
		branchesShown,
		detailsFit,
		detailsPlace: detailsFit ? panes.detailsPlace : 'below',
	};
}
