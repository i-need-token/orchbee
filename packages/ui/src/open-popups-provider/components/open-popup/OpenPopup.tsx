import { useOpenPopup } from '../../useOpenPopup';

/** Stands in a popup's portal, which is there only while the popup is, to count it among those open. */
export function OpenPopup(): null {
	useOpenPopup();
	return null;
}
