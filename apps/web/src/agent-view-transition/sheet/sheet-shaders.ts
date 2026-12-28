/**
 * Lays an even mesh through the sheet's points, which `points` holds three numbers each. The surface
 * is a cubic spline, so its light runs over the seams between the points without a mark, and a flat
 * sheet comes out exactly flat. With `onWall` it draws where the sheet's shadow falls instead.
 */
export const SHEET_VERTEX = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D points;
uniform ivec2 grid;
uniform ivec2 mesh;
uniform vec2 size;
uniform float eye;
uniform vec3 thrown;
uniform int onWall;
out vec2 at;
out vec3 facing;
out float bend;
out float moved;

vec3 pointAt(ivec2 place) {
	return texelFetch(points, place, 0).xyz;
}

// Past an end of the sheet the points go on as straight as they came.
vec3 neighbor(ivec2 place) {
	ivec2 last = grid - 1;
	ivec2 end = clamp(place, ivec2(0), last);
	if (end == place) return pointAt(place);
	return 2.0 * pointAt(end) - pointAt(clamp(2 * end - place, ivec2(0), last));
}

vec4 spline(float t) {
	float back = 1.0 - t;
	return vec4(
		back * back * back,
		(3.0 * t - 6.0) * t * t + 4.0,
		((3.0 - 3.0 * t) * t + 3.0) * t + 1.0,
		t * t * t
	) / 6.0;
}

vec4 slope(float t) {
	return vec4((2.0 - t) * t - 1.0, (3.0 * t - 4.0) * t, (2.0 - 3.0 * t) * t + 1.0, t * t) / 2.0;
}

vec4 curve(float t) {
	return vec4(1.0 - t, 3.0 * t - 2.0, 1.0 - 3.0 * t, t);
}

void main() {
	int cell = gl_VertexID / 6;
	ivec2 corner = ivec2[6](
		ivec2(0, 0), ivec2(1, 0), ivec2(0, 1), ivec2(0, 1), ivec2(1, 0), ivec2(1, 1)
	)[gl_VertexID % 6];
	at = vec2(ivec2(cell % mesh.x, cell / mesh.x) + corner) / vec2(mesh);
	vec2 along = at * vec2(grid - 1);
	ivec2 base = min(ivec2(along), grid - 2);
	vec2 t = along - vec2(base);
	vec4 x = spline(t.x);
	vec4 y = spline(t.y);
	vec4 slopeX = slope(t.x);
	vec4 slopeY = slope(t.y);
	vec4 curveX = curve(t.x);
	vec4 curveY = curve(t.y);
	vec3 place = vec3(0.0);
	vec3 across = vec3(0.0);
	vec3 down = vec3(0.0);
	vec3 curved = vec3(0.0);
	for (int row = 0; row < 4; row += 1) {
		for (int column = 0; column < 4; column += 1) {
			vec3 near = neighbor(base + ivec2(column - 1, row - 1));
			place += near * x[column] * y[row];
			across += near * slopeX[column] * y[row];
			down += near * x[column] * slopeY[row];
			curved += near * (curveX[column] * y[row] + x[column] * curveY[row]);
		}
	}
	facing = normalize(cross(across, down));
	bend = dot(curved, facing) / length(across);
	moved = clamp(distance(place, vec3(at * size, 0.0)) * 50.0 / size.y, 0.0, 1.0);
	if (onWall == 1) {
		place = vec3(place.xy + (place.z + thrown.z) * thrown.xy, 0.0);
	}
	vec2 middle = size / 2.0;
	vec2 seen = middle + (place.xy - middle) * eye / (eye - min(place.z, eye * 0.6));
	gl_Position = vec4(
		seen.x / size.x * 2.0 - 1.0,
		1.0 - seen.y / size.y * 2.0,
		-place.z / (eye * 2.0),
		1.0
	);
}`;

/**
 * Colors the sheet by its picture and the light, which changes nothing where the sheet hangs flat.
 * Its back shows the picture through, faintly.
 */
export const SHEET_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 size;
uniform vec3 ground;
uniform vec3 light;
uniform float night;
in vec2 at;
in vec3 facing;
in float bend;
in float moved;
out vec4 color;

const float GLOSS = 40.0;

void main() {
	vec3 toward = normalize(facing);
	float side = toward.z < 0.0 ? -1.0 : 1.0;
	toward *= side;
	vec3 face = texture(picture, at).rgb;
	if (side < 0.0) {
		face = mix(ground, textureLod(picture, at, 2.5).rgb, 0.22) * mix(0.93, 1.16, night);
	}
	// What the light gives a slope more or less than it gives the flat sheet, and what a fold hides.
	float turned = dot(toward, light) - light.z;
	float hollow = clamp(bend * side * 0.7, -0.5, 0.6);
	float shade = clamp(-turned * 0.62, 0.0, 0.62) + max(0.0, hollow) * 0.3;
	float shine = clamp(turned * 0.9, 0.0, 1.0) + max(0.0, -hollow) * 0.12;
	vec3 between = normalize(light + vec3(0.0, 0.0, 1.0));
	float gloss = max(0.0, pow(max(0.0, dot(toward, between)), GLOSS) - pow(between.z, GLOSS));
	vec3 shadow = face * mix(vec3(0.42, 0.40, 0.44), vec3(0.0), night);
	vec3 shown = mix(face, shadow, shade * mix(1.0, 0.9, night));
	shown += shine * mix(0.05, 0.13, night) + gloss * mix(0.06, 0.09, night);
	// The hem, a hair darker or lighter than the sheet, and the last pixel fading into what is behind.
	vec2 inside = min(at, 1.0 - at);
	float hem = 1.0 - smoothstep(0.0, 1.6, min(inside.x * size.x, inside.y * size.y));
	shown = mix(shown, mix(shown * 0.82, shown * 1.5 + 0.12, night), hem * moved * 0.7);
	vec2 pixels = inside / max(fwidth(at), vec2(1e-6));
	float cover = clamp(min(pixels.x, pixels.y) + 0.5, 0.0, 1.0);
	color = vec4(min(shown, 1.0) * cover, cover);
}`;

/** The shadow as it falls, before it is softened. */
export const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
out vec4 color;
void main() {
	color = vec4(0.0, 0.0, 0.0, 1.0);
}`;

/** Covers all of what is drawn on. */
export const COVER_VERTEX = `#version 300 es
out vec2 at;
void main() {
	at = vec2(gl_VertexID % 2, gl_VertexID / 2);
	gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Softens a shadow along one way, as far as `reach` steps of it, and leaves `strength` of it. */
export const SOFTEN_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D shadow;
uniform vec2 way;
uniform int reach;
uniform float strength;
in vec2 at;
out vec4 color;
void main() {
	float dark = 0.0;
	float whole = 0.0;
	for (int step = -reach; step <= reach; step += 1) {
		float weight = exp(-float(step * step) / 18.0);
		dark += texture(shadow, at + way * float(step)).a * weight;
		whole += weight;
	}
	color = vec4(0.0, 0.0, 0.0, dark / whole * strength);
}`;
