import { useEffect, useMemo, useState } from 'react';

import type { MarkdownMessagePorts } from '../../../markdown-preview-ports';

const NONE: ReadonlySet<string> = new Set();

/** What asking about one list of names came to: the names that name files. */
interface Found {
	readonly names: readonly string[];
	readonly files: ReadonlySet<string>;
}

/**
 * The names among `names` that the application found to name files, asked about each time the list
 * changes; those known to until it answers, and none where it cannot tell. Asking stops once the list
 * changes or the message leaves.
 */
export function useFoundFiles(
	names: readonly string[],
	{ knownFile, probeFile }: Pick<MarkdownMessagePorts, 'knownFile' | 'probeFile'>,
): ReadonlySet<string> {
	const [found, setFound] = useState<Found | null>(null);
	const known = useMemo(() => {
		const files = names.filter((name) => knownFile?.(name) === true);
		return files.length === 0 ? NONE : new Set(files);
	}, [knownFile, names]);
	useEffect(() => {
		if (probeFile === undefined || names.length === 0) return undefined;
		const controller = new AbortController();
		void Promise.all(
			names.map((name) =>
				probeFile(name, controller.signal).then(
					(file) => (file === true ? name : null),
					() => null,
				),
			),
		).then((files) => {
			if (controller.signal.aborted) return;
			setFound({ files: new Set(files.filter((file) => file !== null)), names });
		});
		return () => controller.abort();
	}, [names, probeFile]);
	return found?.names === names ? found.files : known;
}
