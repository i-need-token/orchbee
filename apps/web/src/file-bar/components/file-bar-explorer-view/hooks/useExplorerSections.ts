import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	readExplorerSections,
	writeExplorerSections,
	type ExplorerSectionsState,
	type ExplorerSectionsStorage,
} from '../../../file-bar-explorer-sections-storage';

interface ExplorerSections {
	/** Changes what a section remembers, which every Workspace shares. */
	readonly change: (change: Partial<ExplorerSectionsState>) => void;
	readonly sections: ExplorerSectionsState;
}

/** The Explorer's two sections, which the device remembers once the person changes them. */
export function useExplorerSections(
	storage: ExplorerSectionsStorage | undefined,
): ExplorerSections {
	const [sections, setSections] = React.useState(() => readExplorerSections(storage));
	const change = useMemoizedFn((changed: Partial<ExplorerSectionsState>) => {
		const next = { ...sections, ...changed };
		setSections(next);
		writeExplorerSections(storage, next);
	});
	return { change, sections };
}
