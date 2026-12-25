import { Children, Fragment, type ReactElement, type ReactNode } from 'react';

import styles from './Phrases.module.css';

// The punctuation a line of Chinese may end after, with the name whose brackets it closes.
const PHRASE_END = /((?:\w+（[^）]*)?[，。、；：！？）]+)/u;

/** `text` with a possible line end after each run of such punctuation. */
function phrasesOf(text: string): ReactNode {
	return text.split(PHRASE_END).map((part, position) =>
		PHRASE_END.test(part) ? (
			<Fragment key={String(position)}>
				{part.includes('（') ? <span className={styles['name']}>{part}</span> : part}
				<wbr />
			</Fragment>
		) : (
			part
		),
	);
}

/**
 * Text whose lines may end after its Chinese punctuation. Under `word-break: keep-all`, which keeps a
 * phrase whole, Safari ends a line of Chinese only at a space, and Firefox never before a part that does
 * not wrap, so the text ran off a phone's screen. Text without such punctuation stays as it is.
 */
export function Phrases({ children }: { children: ReactNode }): ReactElement {
	return (
		<>{Children.map(children, (part) => (typeof part === 'string' ? phrasesOf(part) : part))}</>
	);
}
