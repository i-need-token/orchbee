import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileRecordStorage } from '../../file-session';
import type { ScmSectionsState } from '../model/scm-view-state';
import {
	readSourceControlSections,
	writeSourceControlSections,
} from '../model/source-control-view-state-storage';

/** The heights a person drags, in CSS pixels. */
type ScmSectionSizes = Pick<ScmSectionsState, 'graphSize' | 'repositoriesSize'>;

/** A drag of the sash between two sections. */
export interface ScmSectionsResize {
	/** Keeps the sizes the drag gave. */
	readonly end: () => void;
	readonly move: (sizes: Partial<ScmSectionSizes>) => void;
	readonly start: () => void;
}

interface ScmSections {
	readonly resize: ScmSectionsResize;
	/** The sections' state, with the sizes a drag gives them while it lasts. */
	readonly sections: ScmSectionsState;
	/** Shows the Repositories section, or hides it. */
	readonly showRepositories: (shown: boolean) => void;
	readonly toggle: (section: 'changes' | 'graph' | 'repositories') => void;
}

/**
 * Whether the Repositories section shows, which sections are collapsed and the heights of those that
 * were dragged, which every Workspace shares and the device remembers once the person changes them;
 * a drag is saved when it ends.
 */
export function useScmSections(storage: FileRecordStorage | undefined): ScmSections {
	const [kept, setKept] = React.useState(() => readSourceControlSections(storage));
	const [dragged, setDragged] = React.useState<Partial<ScmSectionSizes> | null>(null);
	const commit = useMemoizedFn((next: ScmSectionsState) => {
		setKept(next);
		writeSourceControlSections(storage, next);
	});
	const end = useMemoizedFn(() => {
		if (dragged !== null) commit({ ...kept, ...dragged });
		setDragged(null);
	});
	const move = useMemoizedFn((sizes: Partial<ScmSectionSizes>) => setDragged(sizes));
	const start = useMemoizedFn(() => setDragged(null));
	const showRepositories = useMemoizedFn((repositoriesVisible: boolean) => {
		commit({ ...kept, repositoriesVisible });
	});
	const toggle = useMemoizedFn((section: 'changes' | 'graph' | 'repositories') => {
		const collapsed = `${section}Collapsed` as const;
		commit({ ...kept, [collapsed]: !kept[collapsed] });
	});
	const resize = React.useMemo(() => ({ end, move, start }), [end, move, start]);
	const sections = React.useMemo(() => ({ ...kept, ...dragged }), [dragged, kept]);
	return { resize, sections, showRepositories, toggle };
}
