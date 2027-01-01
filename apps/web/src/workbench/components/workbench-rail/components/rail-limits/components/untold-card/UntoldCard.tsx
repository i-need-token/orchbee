import * as React from 'react';

import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../../../types/workbench-usage';
import { useUntoldViews } from '../../hooks/useUntoldViews';
import type { AccountView } from '../../types/account-view';
import { UntoldLimits } from '../untold-limits/UntoldLimits';

interface UntoldCardProps {
	readonly markOf: (machine: WorkbenchPlacement) => WorkbenchMachineMark | undefined;
	readonly now: number;
	/** All accounts. */
	readonly views: readonly AccountView[];
	/** Hears the card open and close. Keep the function stable. */
	readonly onOpen: (open: boolean) => void;
	/** Has the rail hide the ring the card is of. */
	readonly onShow: () => void;
}

/** The card of the one ring of the accounts nobody was told of. */
export function UntoldCard({
	markOf,
	now,
	onOpen,
	onShow,
	views,
}: UntoldCardProps): React.ReactNode {
	const { untold } = useUntoldViews(views);
	React.useLayoutEffect(() => {
		onOpen(true);
		return () => onOpen(false);
	}, [onOpen]);
	return <UntoldLimits shown markOf={markOf} now={now} views={untold} onShow={onShow} />;
}
