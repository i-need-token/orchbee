import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type ReactNode } from 'react';

import type { FileOverlayGitGraphView } from '../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostRenderGitGraph,
} from '../../../../../../contexts/file-overlay-host-store';

type FileTabGitGraphProps = Pick<FileOverlayGitGraphView, 'repository' | 'tab'>;

/** The graph of a repository's history, which the Workbench renders and the tab hands the keys. */
export function FileTabGitGraph({ repository, tab }: FileTabGitGraphProps): ReactNode {
	const render = useFileOverlayHostRenderGitGraph();
	const [take, setTake] = useState<(() => void) | null>(null);
	const onFocus = useMemoizedFn((next: (() => void) | null) => setTake(() => next));
	useFileOverlayHostOfferContentFocus(tab.id, take);
	return render?.({ onFocus, repository, tab }) ?? null;
}
