import { isMostlyUnderFloatingFrame } from '../../floating-frame';

/**
 * The frame while it shows large over the layout, rather than shrunk to picture in picture: the
 * floating window, or the file overlay's own frame where Workspaces have no Areas.
 */
export const WORKBENCH_LARGE_FLOATING_FRAME = '[data-slot="floating-frame"]:not([data-pip])';

const DOCKED_AREA = '[data-slot="workbench-docked-area"]';
const PANEL = '[data-slot="workbench-panel"]';
/** What a docked Area shows below its Tab row. */
const TAB_CONTENT = '[data-slot="workbench-tab-content"]';
/** A web page's Panel, and the still it shows of its page while something of the window lies over it. */
const PAGE = '[data-slot="workbench-panel-page"]';
const PAGE_STILL = '[data-slot="web-page-still"], [data-slot="web-page-placeholder"]';

/**
 * Whether more than half of an element's box lies under the frame that shows large; false while none
 * does, and for what the frame itself holds.
 */
export function isMostlyUnderWorkbenchFloatingFrame(root: ParentNode, element: Element): boolean {
	const frame = root.querySelector(WORKBENCH_LARGE_FLOATING_FRAME);
	if (frame === null || frame.contains(element)) return false;
	return isMostlyUnderFloatingFrame(frame.getBoundingClientRect(), element.getBoundingClientRect());
}

/**
 * What of the docked layout a press or the keys at `target` ask for: the Panel that holds it or, for
 * a press on a Tab of an Area's row, what that Area shows. Null anywhere else, as in the Sidebar, the
 * File Bar, the frame itself and the rest of a Tab row.
 */
export function resolveWorkbenchDockedAsk(target: Element, pressed: boolean): Element | null {
	const area = target.closest(DOCKED_AREA);
	if (area === null) return null;
	const panel = target.closest(PANEL);
	if (panel !== null && area.contains(panel)) return panel;
	if (!pressed || target.closest('button') !== null || target.closest('[data-tab-id]') === null) {
		return null;
	}
	return area.querySelector(TAB_CONTENT);
}

/**
 * The Panel the keys act on in a docked Area as it is drawn, else what the Area shows; null while the
 * Area is not drawn, as in a Workspace that does not show.
 */
export function findWorkbenchDockedAsk(
	root: ParentNode,
	terminalContextId: string,
): Element | null {
	for (const area of root.querySelectorAll(DOCKED_AREA)) {
		if (area.getAttribute('data-terminal-context-id') !== terminalContextId) continue;
		for (const panel of area.querySelectorAll(`${PANEL}[data-focused]`)) {
			const { height, width } = panel.getBoundingClientRect();
			if (height > 0 && width > 0) return panel;
		}
		return area.querySelector(TAB_CONTENT);
	}
	return null;
}

/**
 * Whether a press at `target` is on the still of a docked web page that the large frame lies over any
 * of. Desktop draws pages above the window, so a page the frame meets can only show a still there,
 * and only the frame going out of the way gives the page back, however little of it the frame took.
 */
export function pressesWorkbenchPageStillUnderFrame(root: ParentNode, target: Element): boolean {
	const page = target.closest(PAGE_STILL)?.closest(PAGE) ?? null;
	const frame = root.querySelector(WORKBENCH_LARGE_FLOATING_FRAME);
	if (page === null || frame === null || frame.contains(page)) return false;
	const over = frame.getBoundingClientRect();
	const box = page.getBoundingClientRect();
	return (
		over.left < box.right && box.left < over.right && over.top < box.bottom && box.top < over.bottom
	);
}

/**
 * Whether the terminal or the conversation a Presentation shows is drawn mostly under the frame that
 * shows large, where the person cannot read it; false for one that is not drawn.
 */
export function isWorkbenchTerminalUnderFloatingFrame(
	root: ParentNode,
	presentationId: string,
): boolean {
	const frame = root.querySelector(WORKBENCH_LARGE_FLOATING_FRAME);
	if (frame === null) return false;
	for (const viewport of root.querySelectorAll(
		'[data-terminal-presentation-id], [data-conversation-presentation-id]',
	)) {
		const id =
			viewport.getAttribute('data-terminal-presentation-id') ??
			viewport.getAttribute('data-conversation-presentation-id');
		if (id !== presentationId || frame.contains(viewport)) continue;
		const box = viewport.getBoundingClientRect();
		if (box.width > 0 && box.height > 0) {
			return isMostlyUnderFloatingFrame(frame.getBoundingClientRect(), box);
		}
	}
	return false;
}
