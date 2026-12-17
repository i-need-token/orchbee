import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useReducer, useState } from 'react';

import type { FileResource } from '../../../../../../../../../file-session';
import type { FileOverlayFolderImages } from '../../../../../../../file-overlay-contract';
import { useFileOverlayHostListFolderImages } from '../../../../../contexts/file-overlay-host-store';

/** How long an image shows before its folder is read again, so that steps in a row read it once. */
const RESTS_AFTER_MS = 300;

/** Where an image is among those of its folder. */
interface FileTabFolderImages {
	readonly count: number;
	/** Its place, from 1. */
	readonly position: number;
	/** Reads the folder again, whose images may have changed. */
	readonly refresh: () => void;
	/** Shows the next image, or the previous one; at the end it looks for one that is new. */
	readonly step: (by: -1 | 1) => void;
}

/** The images of the folder that `file` is in; null until they are known, or where they cannot be read. */
export function useFileTabFolderImages(file: FileResource | null): FileTabFolderImages | null {
	const list = useFileOverlayHostListFolderImages();
	const [images, setImages] = useState<FileOverlayFolderImages | null>(null);
	const [asked, refresh] = useReducer((count: number) => count + 1, 0);
	const placeOf = (resource: FileResource): number =>
		images?.files.findIndex(({ key }) => key === resource.key) ?? -1;
	const known = useMemoizedFn((resource: FileResource) => placeOf(resource) !== -1);
	useEffect(() => {
		if (file === null) return undefined;
		const reading = new AbortController();
		const read = async (): Promise<void> => {
			const next = await list(file.path, reading.signal);
			if (next !== null && !reading.signal.aborted) setImages(next);
		};
		const timer = setTimeout(() => void read(), known(file) ? RESTS_AFTER_MS : 0);
		return () => {
			clearTimeout(timer);
			reading.abort();
		};
	}, [asked, file, known, list]);
	const place = file === null ? -1 : placeOf(file);
	const step = useMemoizedFn((by: -1 | 1) => {
		const next = images?.files[place + by];
		if (images === null || place === -1 || next === undefined) refresh();
		else images.show(next);
	});
	if (images === null || place === -1) return null;
	return { count: images.files.length, position: place + 1, refresh, step };
}
