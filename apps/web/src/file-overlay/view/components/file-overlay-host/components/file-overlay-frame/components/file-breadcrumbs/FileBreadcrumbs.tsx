import { useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import {
	fileBreadcrumbs,
	fileBreadcrumbsPath,
	type FileBreadcrumb,
} from '../../../../../../../model';
import {
	useFileOverlayHostBreadcrumbs,
	useFileOverlayHostBreadcrumbsRequest,
	useFileOverlayHostChanges,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { BreadcrumbsRow } from './components/breadcrumbs-row/BreadcrumbsRow';

const NO_BREADCRUMBS: readonly FileBreadcrumb[] = [];

interface FileBreadcrumbsProps {
	/** False while picture-in-picture shows the content alone. */
	readonly shown: boolean;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * VS Code's breadcrumbs under the tabs: the path of the file the active tab shows, in a row that stays
 * empty until the Workspace's root is known. A tab that shows no file has none, and neither has
 * picture-in-picture.
 */
export function FileBreadcrumbs({ shown }: FileBreadcrumbsProps): ReactNode {
	const tab = useFileOverlayHostStore(
		({ tabs }) => tabs.tabs.find(({ id }) => id === tabs.activeId) ?? null,
	);
	const { enabled } = useFileOverlayHostBreadcrumbs();
	const request = useFileOverlayHostBreadcrumbsRequest();
	const changes = useFileOverlayHostChanges();
	const place = useSyncExternalStore(
		changes?.subscribe ?? subscribeToNothing,
		() => changes?.place() ?? null,
	);
	const input = tab?.input ?? null;
	const path = useMemo(() => (input === null ? null : fileBreadcrumbsPath(input)), [input]);
	const breadcrumbs = useMemo(
		() => (path === null || place === null ? NO_BREADCRUMBS : fileBreadcrumbs(path, place)),
		[path, place],
	);
	const visible = enabled && shown && path !== null;
	// The row below takes an ask first; one that no row takes lapses, so that it cannot move the keys
	// when breadcrumbs show later.
	useLayoutEffect(() => {
		if (!visible) request.take();
	}, [request, visible]);
	if (!visible || tab === null) return null;
	return (
		<BreadcrumbsRow
			breadcrumbs={breadcrumbs}
			// A tab that already shows the file has nothing to open.
			file={tab.input.kind === 'change' && !path.whole ? path.path : null}
			// Another tab or path closes the folder a breadcrumb opened.
			key={[tab.id, breadcrumbs.length, path.path].join('\n')}
			place={place}
			terminal={tab.terminal ?? null}
		/>
	);
}
