import type { DemoSession, DemoTarget } from '../workbench-client';

/**
 * Where the tour looks for what it points at: the page, the Session it shows, its window, and the
 * terminal window beside it inside another page's frame.
 */
export interface DemoTargetScope {
	readonly interface: HTMLElement | null;
	readonly page: Document;
	readonly session: DemoSession;
	readonly window: HTMLElement | null;
}

/** A rectangle in the page's viewport coordinates. */
export interface DemoRect {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

function attribute(name: string, value: string): string {
	return `[${name}="${CSS.escape(value)}"]`;
}

function shown(element: Element | null | undefined): element is HTMLElement {
	if (!(element instanceof HTMLElement)) return false;
	const rect = element.getBoundingClientRect();
	return rect.width > 0 && rect.height > 0;
}

/** Shown, and not hidden by the layout, as a narrow frame hides the window a step is not about. */
function visible(element: HTMLElement | null): element is HTMLElement {
	return (
		shown(element) &&
		element.ownerDocument.defaultView?.getComputedStyle(element).visibility !== 'hidden'
	);
}

function first(scope: DemoTargetScope, selector: string): HTMLElement | null {
	for (const element of scope.page.querySelectorAll(selector)) {
		if (shown(element)) return element;
	}
	return null;
}

function panelOf(scope: DemoTargetScope, presentationId: string): HTMLElement | null {
	const located = scope.session.locate(presentationId);
	if (located !== null) {
		const panel = first(
			scope,
			`[data-slot="workbench-panel"]${attribute('data-panel-id', located.panel.panelId)}`,
		);
		if (panel !== null) return panel;
	}
	const surface = scope.page.querySelector(
		attribute('data-terminal-presentation-id', presentationId),
	);
	const panel = surface?.closest('[data-slot="workbench-panel"]');
	return shown(panel) ? panel : null;
}

function workspaceRow(scope: DemoTargetScope, workspaceId: string): HTMLElement | null {
	return first(
		scope,
		`li${attribute('data-workspace-id', workspaceId)} [data-slot="workbench-sidebar-workspace"]`,
	);
}

/** A changed file's row in Source Control, whose hover names the file's whole path first. */
function changeRow(scope: DemoTargetScope, path: string): HTMLElement | null {
	for (const label of scope.page.querySelectorAll(
		'[data-slot="source-control"] [data-tree-hover]',
	)) {
		const [named = ''] = (label.getAttribute('data-tree-hover') ?? '').split(' • ');
		if (named !== path && !named.endsWith(`/${path}`)) continue;
		const row = label.closest('[role="treeitem"]');
		if (shown(row)) return row;
	}
	return null;
}

function stripOf(scope: DemoTargetScope, presentationId: string): HTMLElement | null {
	const strip = panelOf(scope, presentationId)?.querySelector(
		'[data-slot="workbench-panel-bottom-bar"]',
	);
	return shown(strip) ? strip : null;
}

/** Overflow and an open child can change which terminals the strip shows. */
function childItem(scope: DemoTargetScope, presentationId: string): HTMLElement | null {
	const item = stripOf(scope, presentationId)?.querySelector(
		attribute('data-child-terminal', presentationId),
	);
	return shown(item) ? item : null;
}

/**
 * The fold control of the main Agent row whose main terminal this is, which shows under the
 * pointer in its glyph's place, but stands there all the same.
 */
function agentFold(scope: DemoTargetScope, presentationId: string): HTMLElement | null {
	const row = first(scope, `[data-agent-row]${attribute('data-presentation-id', presentationId)}`);
	const fold = row?.querySelector('[data-sidebar-fold]');
	return shown(fold) ? fold : null;
}

/** The element of the real interface a target names, or null while the window does not show it. */
export function demoTargetElement(scope: DemoTargetScope, target: DemoTarget): HTMLElement | null {
	switch (target.kind) {
		case 'panel':
			return panelOf(scope, target.presentationId);
		case 'panels':
			return first(scope, '[data-slot="workbench-panel"]');
		case 'tab':
			return first(scope, `[role="tab"]${attribute('data-tab-id', target.tabId)}`);
		case 'sidebar-workspace':
			return workspaceRow(scope, target.workspaceId);
		case 'sidebar-agent':
			return first(
				scope,
				`[data-agent-row]${attribute('data-presentation-id', target.presentationId)}`,
			);
		case 'sidebar-agent-fold':
			return agentFold(scope, target.presentationId);
		case 'sidebar-agents':
			return first(
				scope,
				`li${attribute('data-workspace-id', target.workspaceId)} > [data-slot="workbench-sidebar-workspace-agents"]`,
			);
		case 'child-strip':
			return stripOf(scope, target.presentationId);
		case 'child-item':
			return childItem(scope, target.presentationId);
		case 'file-bar-toggle':
			return first(scope, '[data-slot="workbench-file-bar-toggle"]');
		case 'sidebar-toggle':
			return first(scope, '[data-slot="workbench-sidebar-toggle"]');
		case 'file-bar-view':
			return first(
				scope,
				`[data-slot="file-bar-view-toggle"]${attribute('data-view', target.view)}`,
			);
		case 'file-bar-content':
			return first(scope, '[data-slot="file-bar-view"]');
		case 'scm-file':
			return changeRow(scope, target.path);
		case 'diff':
			return first(scope, '[data-slot="code-editor-diff-view"]');
		case 'file-overlay-close':
			return first(scope, '[data-slot="floating-frame-close"]');
		case 'interface':
			return visible(scope.interface) ? scope.interface : null;
		case 'window':
			return scope.window;
	}
}

/** Where a target lies on the page; the Panels of a Tab lie together. */
export function demoTargetRect(scope: DemoTargetScope, target: DemoTarget): DemoRect | null {
	if (target.kind === 'panels') {
		let rect: DemoRect | null = null;
		for (const panel of scope.page.querySelectorAll('[data-slot="workbench-panel"]')) {
			if (!shown(panel)) continue;
			const next = panel.getBoundingClientRect();
			rect =
				rect === null
					? next
					: {
							bottom: Math.max(rect.bottom, next.bottom),
							left: Math.min(rect.left, next.left),
							right: Math.max(rect.right, next.right),
							top: Math.min(rect.top, next.top),
						};
		}
		return rect;
	}
	return demoTargetElement(scope, target)?.getBoundingClientRect() ?? null;
}
