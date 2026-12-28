/** One program of a drawing, with its uniforms by name. */
export class DustProgram {
	readonly #gl: WebGL2RenderingContext;
	readonly #places = new Map<string, WebGLUniformLocation | null>();
	readonly #program: WebGLProgram;

	/** Sets the compiling going, which `settled` and `linked` tell the end of. */
	constructor(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
		this.#gl = gl;
		this.#program = gl.createProgram();
		for (const [kind, text] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind);
			if (shader === null) continue;
			gl.shaderSource(shader, text);
			gl.compileShader(shader);
			gl.attachShader(this.#program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(this.#program);
	}

	/** Whether the program can be drawn with, which waits for the compiling to end. */
	get linked(): boolean {
		return this.#gl.getProgramParameter(this.#program, this.#gl.LINK_STATUS) === true;
	}

	/** Whether the compiling has ended, asked without waiting for it where the browser can tell. */
	get settled(): boolean {
		const parallel = this.#gl.getExtension('KHR_parallel_shader_compile');
		return (
			parallel === null ||
			this.#gl.getProgramParameter(this.#program, parallel.COMPLETION_STATUS_KHR) === true
		);
	}

	/** Takes an attribute of two numbers from the buffer that is bound. */
	readPairs(name: string): void {
		const place = this.#gl.getAttribLocation(this.#program, name);
		this.#gl.enableVertexAttribArray(place);
		this.#gl.vertexAttribPointer(place, 2, this.#gl.FLOAT, false, 0, 0);
	}

	/** Sets a uniform of one to four numbers of the program in use. */
	set(name: string, ...values: readonly number[]): void {
		const place = this.#place(name);
		if (values.length === 1) this.#gl.uniform1fv(place, values);
		else if (values.length === 2) this.#gl.uniform2fv(place, values);
		else if (values.length === 3) this.#gl.uniform3fv(place, values);
		else this.#gl.uniform4fv(place, values);
	}

	/** Sets a uniform of one whole number, such as a texture's unit, of the program in use. */
	setWhole(name: string, value: number): void {
		this.#gl.uniform1i(this.#place(name), value);
	}

	use(): void {
		this.#gl.useProgram(this.#program);
	}

	#place(name: string): WebGLUniformLocation | null {
		const known = this.#places.get(name);
		if (known !== undefined) return known;
		const place = this.#gl.getUniformLocation(this.#program, name);
		this.#places.set(name, place);
		return place;
	}
}
