import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileError, FileRecordStorage } from '../../../../file-session';
import { ScmGraphModel, type ScmGraphState } from '../../../graph/ScmGraphModel';
import type { SourceControlModel } from '../../../model/SourceControlModel';
import type { SourceControlNotifications } from '../../../types/source-control-ports';
import { tellGitFailure } from '../../../utils/tellGitFailure';

function subscribeToNothing(): () => void {
	return () => undefined;
}

interface UseScmGraphModelOptions {
	/** The repository last used, whose graph shows unless the person chose another. */
	readonly activeRepository: string | null;
	readonly notifications: SourceControlNotifications;
	/** Whether the section shows its rows. */
	readonly shown: boolean;
	readonly sourceControl: SourceControlModel;
	readonly storage: FileRecordStorage | undefined;
}

interface ScmGraphView {
	/** The model while the section shows its rows; null before it is built. */
	readonly model: ScmGraphModel | null;
	readonly state: ScmGraphState | null;
}

/** The Graph of Source Control's repositories while its section shows its rows. */
export function useScmGraphModel({
	activeRepository,
	notifications,
	shown,
	sourceControl,
	storage,
}: UseScmGraphModelOptions): ScmGraphView {
	const intl = useOrchbeeIntl();
	const [model, setModel] = React.useState<ScmGraphModel | null>(null);
	const active = React.useRef(activeRepository);
	const onFailed = useMemoizedFn((error: FileError) => {
		tellGitFailure(notifications, intl, sourceControl.session.workspaceId, error);
	});
	React.useEffect(() => {
		active.current = activeRepository;
		model?.setActive(activeRepository);
	}, [activeRepository, model]);
	React.useEffect(() => {
		if (!shown) return undefined;
		const built = new ScmGraphModel({
			active: active.current,
			onFailed,
			sourceControl,
			storage,
		});
		setModel(built);
		return () => {
			setModel(null);
			built.dispose();
		};
	}, [onFailed, shown, sourceControl, storage]);
	const state = React.useSyncExternalStore(
		model === null ? subscribeToNothing : model.subscribe,
		() => model?.state ?? null,
	);
	return { model, state };
}
