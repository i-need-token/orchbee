/**
 * Pointer hit-target sizes for a divider that is a hairline between two contents (fine `17px` =
 * `1px` visual hairline + `8px` `--ob-ref-space-2` expansion on each side so CSS cursor hover
 * and pointer capture agree).
 */
export const WORKBENCH_RESIZE_TARGET_SIZE_PX = {
	coarse: 24,
	fine: 17,
} as const;

/**
 * Least hit-target sizes for a divider whose element is the ground it lies in: the Sidebar's edge
 * (`10px`: the rows' end inset and a sheet's inset), the File Bar's edge at the layout's end
 * (`6px`: what the Areas and a sheet keep from it, and its own width) and a divider in the docked
 * layout (`5px` side by side, `6px` one above the other). No such element is smaller than the fine
 * size, so a fine pointer takes it as it is and the target never reaches over a row, a Tab, a
 * scrollbar or a sheet; a coarse pointer keeps its `24px` around the element's middle.
 */
export const WORKBENCH_GROUND_RESIZE_TARGET_SIZE_PX = {
	coarse: 24,
	fine: 5,
} as const;
