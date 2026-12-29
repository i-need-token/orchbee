import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarModule, FileBarPlace } from '../../file-bar';
import type {
	FileRecordStorage,
	FileSessionRegistry,
	FileWorkspaceSession,
} from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';

interface WorkbenchFileBarPlaceOptions {
	/** Whether the File Bar has files of the active Workspace to show or keep, shown or hidden. */
	readonly holding: boolean;
	/** The File Bar's chunk; null until it loaded. */
	readonly loaded: FileBarModule | null;
	readonly sessions: FileSessionRegistry | null;
	readonly settings: UserSettingsControl | undefined;
	/** Whether the File Bar shows. */
	readonly shown: boolean;
	readonly storage: FileRecordStorage | undefined;
	/** The terminal whose files it shows; null for the Workspace's own. */
	readonly terminal: string | null;
	readonly workspaceId: string | null;
}

interface WorkbenchFileBarPlace {
	/** What the views show; null without files, and while they may be of another place. */
	readonly place: FileBarPlace | null;
	/** The session of the files, for what follows them beside the views; null without any. */
	readonly session: FileWorkspaceSession | null;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * What the File Bar shows of the active Workspace's files, or of the terminal's it follows. What it
 * showed last stays for as long as the window, so that a place shown again is there in its first
 * frame as it was left.
 */
export function useWorkbenchFileBarPlace({
	holding,
	loaded,
	sessions,
	settings,
	shown,
	storage,
	terminal,
	workspaceId,
}: WorkbenchFileBarPlaceOptions): WorkbenchFileBarPlace {
	const intl = useOrchbeeIntl();
	const places = React.useMemo(
		() =>
			loaded === null || sessions === null
				? null
				: loaded.createPlaces({ intl, sessions, settings, storage }),
		[intl, loaded, sessions, settings, storage],
	);
	React.useEffect(() => {
		if (places === null) return undefined;
		const save = (): void => places.save();
		window.addEventListener('pagehide', save);
		return () => {
			window.removeEventListener('pagehide', save);
			places.clear();
		};
	}, [places]);
	const held = holding ? workspaceId : null;
	// Before the browser paints, so that a place first shown reads in the frame it shows in.
	React.useLayoutEffect(() => {
		if (held === null) places?.hide();
		else places?.show(held, terminal, shown);
	}, [held, places, shown, terminal]);
	const subscribe = places?.subscribe ?? subscribeToNothing;
	const place = React.useSyncExternalStore(subscribe, () =>
		held === null ? null : (places?.placeOf(held, terminal) ?? null),
	);
	const session = React.useSyncExternalStore(subscribe, () =>
		held === null ? null : (places?.sessionOf(held, terminal) ?? null),
	);
	return { place, session };
}
