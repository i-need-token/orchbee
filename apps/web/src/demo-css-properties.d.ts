export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-demo-${string}`]: string | number | undefined;
	}
}
