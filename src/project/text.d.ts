// What esbuild gives for an import `with { type: 'text' }`.
declare module '*.cpp' {
	const text: string;
	export default text;
}
