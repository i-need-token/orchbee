import * as React from 'react';

import type { WorkbenchProcessesPageProps } from '../../../../../../../../workbench-processes-page/WorkbenchProcessesPage';
import { loadProcessesPage } from '../../../../../../../../../processes-page/loadProcessesPage';

/** The page's component once its script is there; null until then. */
export function useLoadedProcessesPage(): React.ComponentType<WorkbenchProcessesPageProps> | null {
	const [page, setPage] = React.useState<React.ComponentType<WorkbenchProcessesPageProps> | null>(
		null,
	);
	React.useEffect(() => {
		let wanted = true;
		void loadProcessesPage().then((loaded) => {
			if (wanted) setPage(() => loaded);
		});
		return () => {
			wanted = false;
		};
	}, []);
	return page;
}
