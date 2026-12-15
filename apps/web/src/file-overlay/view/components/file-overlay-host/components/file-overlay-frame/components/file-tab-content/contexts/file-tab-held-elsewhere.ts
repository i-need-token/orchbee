import { createContext, useContext } from 'react';

/** Whether another window holds unsaved changes to the file a view shows, which keeps it read-only. */
export const FileTabHeldElsewhereContext = createContext(false);

export function useFileTabHeldElsewhere(): boolean {
	return useContext(FileTabHeldElsewhereContext);
}
