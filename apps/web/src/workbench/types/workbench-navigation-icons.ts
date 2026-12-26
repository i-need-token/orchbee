import type { NavigationIconChoice } from '../../navigation-icon';

/** What people chose for the icons of Projects and of Workspaces, by identifier. */
export interface WorkbenchNavigationIconChoices {
	readonly projects: Readonly<Record<string, NavigationIconChoice>>;
	readonly workspaces: Readonly<Record<string, NavigationIconChoice>>;
}

/** The Project or the Workspace an icon belongs to. */
export type WorkbenchNavigationIconTarget =
	| { readonly kind: 'project'; readonly projectId: string }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

/** The icons of Projects and Workspaces, where the Session keeps what people chose for them. */
export interface WorkbenchNavigationIcons {
	/** Keeps a choice; null returns the icon to what it is without one. */
	readonly choose: (
		target: WorkbenchNavigationIconTarget,
		choice: NavigationIconChoice | null,
	) => void;
	/** What is chosen now: the same object until a choice changes. */
	readonly getSnapshot: () => WorkbenchNavigationIconChoices;
	readonly subscribe: (listener: () => void) => () => void;
}
