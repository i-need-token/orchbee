import { useLayoutEffect, useState } from 'react';

/**
 * An address an image shows `picture` from, which holds while what asks for it stands and the
 * picture is the same; null for no picture. It is given back then, and the browser lets go of the
 * picture with it, which it does not of one shown from a `data:` address.
 */
export function usePictureAddress(picture: Blob | null): string | null {
	const [address, setAddress] = useState<string | null>(null);
	useLayoutEffect(() => {
		if (picture === null) return undefined;
		const made = URL.createObjectURL(picture);
		setAddress(made);
		return () => {
			setAddress(null);
			URL.revokeObjectURL(made);
		};
	}, [picture]);
	return address;
}
