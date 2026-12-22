import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';
import { ScmDiscoveryNotices } from '../model/ScmDiscoveryNotices';
import type {
	SourceControlNotifications,
	SourceControlQuickInput,
	SourceControlTextFiles,
} from '../types/source-control-ports';
import { useGitClientFocus } from './useGitClientFocus';

interface SourceControlNoticePorts {
	readonly notifications: SourceControlNotifications;
	/** Opens a page in the person's browser; absent where the window has none to hand it to. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** Where the parent repository question's Yes and Manage Unsafe Repositories list repositories. */
	readonly quickInput: SourceControlQuickInput;
	readonly settings: UserSettingsControl | undefined;
	/** Where an answer that ends a warning is kept; without it, only the run remembers it. */
	readonly storage: FileRecordStorage | undefined;
	/** The folders where the terminals of the session's Workspace stand on the session's machine. */
	readonly terminalFolders: (session: FileWorkspaceSession) => Promise<readonly string[]>;
	/** The overlay's text editors, where the too-many-changes warning adds to `.gitignore`. */
	readonly textFiles: SourceControlTextFiles;
}

/**
 * Tells what VS Code's Git tells on its own about the session's Workspace while the caller keeps
 * the session, whether or not Source Control shows, and remembers what it told for as long as the
 * caller stays, so a Workspace shown again is not told twice.
 */
export function useSourceControlNotices(
	session: FileWorkspaceSession | null,
	{
		notifications,
		openExternal,
		quickInput,
		settings,
		storage,
		terminalFolders,
		textFiles,
	}: SourceControlNoticePorts,
): void {
	const intl = useOrchbeeIntl();
	const currentIntl = useMemoizedFn(() => intl);
	const currentOpenExternal = useMemoizedFn(() => openExternal);
	const [memory] = React.useState(() => ScmDiscoveryNotices.createMemory());
	useGitClientFocus(session?.git ?? null);
	React.useEffect(() => {
		if (session === null) return undefined;
		const notices = new ScmDiscoveryNotices({
			intl: currentIntl,
			memory,
			notifications,
			openExternal: currentOpenExternal,
			quickInput,
			session,
			settings,
			storage,
			terminalFolders,
			textFiles,
		});
		return () => notices.dispose();
	}, [
		currentIntl,
		currentOpenExternal,
		memory,
		notifications,
		quickInput,
		session,
		settings,
		storage,
		terminalFolders,
		textFiles,
	]);
}
