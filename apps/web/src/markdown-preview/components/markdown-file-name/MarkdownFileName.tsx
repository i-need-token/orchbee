import { useContext, type ReactNode } from 'react';

import { MarkdownMessageFilesContext } from '../../markdown-message-files';
import { MarkdownLink } from '../markdown-link/MarkdownLink';

interface MarkdownFileNameProps {
	/** The name as the message writes it, a path from the folder its author works in or a whole one. */
	readonly name: string;
	/** How the name shows: as text, or in its inline code span. */
	readonly children: ReactNode;
}

const NO_PROPERTIES = {};

/** What a link's address writes a name as, which reading the address gives back whole. */
function addressOf(name: string): string {
	return name.replaceAll('%', '%25').replaceAll('#', '%23').replaceAll('?', '%3F');
}

/**
 * A name of a file a message writes: a link that opens the file once the application found that the
 * name names one, as the message's other links to files open; as the message writes it otherwise.
 */
export function MarkdownFileName({ children, name }: MarkdownFileNameProps): ReactNode {
	const files = useContext(MarkdownMessageFilesContext);
	if (files?.found.has(name) !== true) return children;
	return (
		<MarkdownLink href={addressOf(name)} properties={NO_PROPERTIES}>
			{children}
		</MarkdownLink>
	);
}
