import * as React from 'react';

import { PageNotice } from '../page-notice/PageNotice';

/** How long a first reading may take before the page says that it waits for it. */
const LATE_MILLISECONDS = 1_000;

interface LateNoticeProps {
	readonly text: string;
}

/** What takes a moment as a rule, said only once it takes longer. */
export function LateNotice({ text }: LateNoticeProps): React.ReactNode {
	const [late, setLate] = React.useState(false);
	React.useEffect(() => {
		const timer = setTimeout(() => setLate(true), LATE_MILLISECONDS);
		return () => clearTimeout(timer);
	}, []);
	return late ? <PageNotice text={text} /> : null;
}
