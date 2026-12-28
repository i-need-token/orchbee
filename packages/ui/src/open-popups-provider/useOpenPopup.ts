import { useContext, useEffect } from 'react';

import { OpenPopupsContext, PopupCloseContext } from './contexts';

/** Counts the popup of the nearest root among those open while the component it is called in is there. */
export function useOpenPopup(): void {
	const close = useContext(PopupCloseContext);
	const popups = useContext(OpenPopupsContext);
	useEffect(() => popups?.add(close), [close, popups]);
}
