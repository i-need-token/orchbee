import * as React from 'react';

/** A page's component once its script is there; null until then. `load` stays the same function. */
export function useLoadedPage<Props>(
	load: () => Promise<React.ComponentType<Props>>,
): React.ComponentType<Props> | null {
	const [page, setPage] = React.useState<React.ComponentType<Props> | null>(null);
	React.useEffect(() => {
		let wanted = true;
		void load().then((loaded) => {
			if (wanted) setPage(() => loaded);
		});
		return () => {
			wanted = false;
		};
	}, [load]);
	return page;
}
