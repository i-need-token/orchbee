import { useEffect, useState } from 'react';

/** An address the page can show `file` from while the caller shows it; null until it is made. */
export function useObjectUrl(file: File | null): string | null {
	const [shown, setShown] = useState<{ readonly file: File; readonly url: string } | null>(null);
	useEffect(() => {
		if (file === null) return undefined;
		const url = URL.createObjectURL(file);
		setShown({ file, url });
		return () => URL.revokeObjectURL(url);
	}, [file]);
	return shown !== null && shown.file === file ? shown.url : null;
}
