export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-pointer-drag-${string}`]: string | number | undefined;
	}
}
