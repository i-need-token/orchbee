/** The cells of a presented grid that a surface shows; `clipped` says the grid did not fit. */
export interface LiveCrop {
	readonly clipped: boolean;
	readonly column: number;
	readonly columns: number;
	readonly row: number;
	readonly rows: number;
}

interface LiveCropGrid {
	readonly columns: number;
	readonly cursor: { readonly column: number; readonly row: number; readonly visible: boolean };
	readonly rows: number;
}

/** How a crop chooses its rows while the cursor is hidden. */
export interface LiveCropOptions {
	/**
	 * The grid row the crop ends at while the cursor is hidden, instead of the bottom row: the last
	 * row that shows anything, so a prompt with blank rows below it stays in view. Without it, or
	 * with a visible cursor, the shared rule applies.
	 */
	readonly hiddenCursorEndRow?: number | undefined;
}

/**
 * Choose what a surface smaller than the grid shows, as the native Client's live view does: the
 * visible cursor on both axes, or the bottom-left corner while it is hidden. Only the controller's
 * surface sizes the terminal, so a viewer crops locally instead of competing for the size.
 */
export function cropLiveGrid(
	grid: LiveCropGrid,
	surfaceColumns: number,
	surfaceRows: number,
	options: LiveCropOptions = {},
): LiveCrop {
	const columns = Math.min(surfaceColumns, grid.columns);
	const rows = Math.min(surfaceRows, grid.rows);
	const { cursor } = grid;
	const column = cursor.visible ? Math.max(0, cursor.column - (columns - 1)) : 0;
	const endRow = Math.min(Math.max(options.hiddenCursorEndRow ?? grid.rows - 1, 0), grid.rows - 1);
	const row = Math.max(0, (cursor.visible ? cursor.row : endRow) - (rows - 1));
	return {
		clipped: grid.columns > columns || grid.rows > rows,
		column: Math.min(column, grid.columns - columns),
		columns,
		row: Math.min(row, grid.rows - rows),
		rows,
	};
}
