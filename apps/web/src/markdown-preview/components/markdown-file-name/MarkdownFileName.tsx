import { useContext, type ReactNode } from 'react';

import {
	MarkdownMessageFilesContext,
	type MarkdownFileMention,
} from '../../markdown-message-files';
import { MarkdownLink } from '../markdown-link/MarkdownLink';

interface MarkdownFileNameProps {
	/** The file, by a path from the folder the message's author works in or a whole one. */
	readonly file: MarkdownFileMention;
	/** How the name shows: as text, or in its inline code span. */
	readonly children: ReactNode;
}

const NO_PROPERTIES = {};

/** What a link's address writes a file as, which reading the address gives back whole. */
function addressOf({ lines, name }: MarkdownFileMention): string {
	const path = name.replaceAll('%', '%25').replaceAll('#', '%23').replaceAll('?', '%3F');
	return lines === '' ? path : `${path}#${lines}`;
}

/**
 * A name of a file a message writes: a link that opens the file at the lines named with it once the
 * application found that the name names one, as the message's other links to files open; as the
 * message writes it otherwise.
 */
export function MarkdownFileName({ children, file }: MarkdownFileNameProps): ReactNode {
	const files = useContext(MarkdownMessageFilesContext);
	if (files?.found.has(file.name) !== true) return children;
	return (
		<MarkdownLink href={addressOf(file)} properties={NO_PROPERTIES}>
			{children}
		</MarkdownLink>
	);
}
