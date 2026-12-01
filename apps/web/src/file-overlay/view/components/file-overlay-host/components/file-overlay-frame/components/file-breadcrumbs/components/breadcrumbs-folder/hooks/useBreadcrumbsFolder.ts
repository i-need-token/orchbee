import { useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useState } from 'react';

import { filePathParent } from '../../../../../../../../../../../file-session';
import type { FileBreadcrumb } from '../../../../../../../../../../model';
import type {
	FileOverlayFolders,
	FileOverlayPlace,
} from '../../../../../../../../../file-overlay-contract';
import { useFileOverlayHostBreadcrumbs } from '../../../../../../../contexts/file-overlay-host-store';
import { BreadcrumbsFolderTree } from '../model/BreadcrumbsFolderTree';

/** The folder a breadcrumb is in, as far as it is read. */
type BreadcrumbsFolderState =
	| { readonly kind: 'failed' }
	| { readonly kind: 'loading' }
	| { readonly kind: 'read'; readonly tree: BreadcrumbsFolderTree };

const LOADING: BreadcrumbsFolderState = { kind: 'loading' };
const FAILED: BreadcrumbsFolderState = { kind: 'failed' };

/** Reads the folder a breadcrumb is in, and the folders expanded in it, until the caller goes away. */
export function useBreadcrumbsFolder(
	breadcrumb: FileBreadcrumb,
	place: FileOverlayPlace,
): BreadcrumbsFolderState {
	const { locale } = useOrchbeeIntl();
	const { openFolders } = useFileOverlayHostBreadcrumbs();
	const [folder, setFolder] = useState(LOADING);
	useEffect(() => {
		const reading = new AbortController();
		let folders: FileOverlayFolders | null = null;
		let tree: BreadcrumbsFolderTree | null = null;
		const read = async (): Promise<void> => {
			const opened = await openFolders(reading.signal);
			if (reading.signal.aborted) {
				if (opened.kind === 'ok') opened.value.close();
				return;
			}
			if (opened.kind === 'error') {
				setFolder(FAILED);
				return;
			}
			folders = opened.value;
			const opening = new BreadcrumbsFolderTree({
				folder: filePathParent(breadcrumb.path, place.rules) ?? breadcrumb.path,
				list: folders.list,
				locale,
				place,
			});
			tree = opening;
			const shown = await opening.read(breadcrumb.path);
			if (!reading.signal.aborted) setFolder(shown ? { kind: 'read', tree: opening } : FAILED);
		};
		void read();
		return () => {
			reading.abort();
			tree?.tree.dispose();
			folders?.close();
		};
	}, [breadcrumb, locale, openFolders, place]);
	return folder;
}
