/**
 * The Action scope the view of a Panel's file content registers that content's Actions in, as a
 * terminal registers its own in its scope, so Search can prefer the copy of the file the keys go to.
 */
export function panelFileActionScopeId(contentId: string): string {
	return `workbench.panel-file:${contentId}`;
}
