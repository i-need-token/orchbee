import { useContext, type ReactNode } from 'react';

import { markdownFileAddress } from '../../markdown-links';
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

/**
 * A name of a file a message writes: a link to the file, at the lines named with it, once the
 * application found that the name names one, as the message's other links to files are; as the
 * message writes it otherwise.
 */
export function MarkdownFileName({ children, file }: MarkdownFileNameProps): ReactNode {
	const files = useContext(MarkdownMessageFilesContext);
	if (files?.found.has(file.name) !== true) return children;
	return (
		<MarkdownLink href={markdownFileAddress(file.name, file.lines)} properties={NO_PROPERTIES}>
			{children}
		</MarkdownLink>
	);
}
