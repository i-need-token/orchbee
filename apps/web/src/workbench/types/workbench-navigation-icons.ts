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

/** A choice the Session did not keep. The icon then shows what the Session keeps for it. */
export interface WorkbenchNavigationIconRefusal {
	/**
	 * `image-too-large`: the image is larger than the Session keeps for one icon. `images-full`: the
	 * Session keeps as many images as it can. `unusable`: the Session keeps no such icon, as one
	 * that runs an older Orchbee may not. `failed`: any other refusal, or an answer that was lost.
	 */
	readonly reason: 'failed' | 'image-too-large' | 'images-full' | 'unusable';
}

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
	/**
	 * Tells `listener` each time the Session did not keep a choice. Absent where every choice is
	 * kept.
	 */
	readonly subscribeToRefusals?:
		| ((listener: (refusal: WorkbenchNavigationIconRefusal) => void) => () => void)
		| undefined;
}
