/**
 * The programs that draw a change between an Agent's terminal and its conversation. Lengths are CSS
 * pixels from the drawing's upper left, times milliseconds since the front of the change set out.
 */

const VERSION = '#version 300 es\n';

const SHARED = `
precision highp float;
precision highp int;
uniform sampler2D picture;
uniform vec4 frame;
uniform vec2 size, origin, cell;
/** Whether the terminal's ground is dark, and whether the conversation's is. */
uniform vec2 nights;
uniform vec3 paper, sheet, accent, spark;
uniform float now, reach, sweep, flight, back;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3. - 2. * f);
	return mix(
		mix(hash(i), hash(i + vec2(1, 0)), f.x),
		mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x),
		f.y
	);
}
/** When the front reaches a point. */
float met(vec2 p) {
	return distance(p, origin) / reach * sweep;
}
/** When the front takes the terminal's cell at a point: whole cells go, some a little early. */
float taken(vec2 p) {
	vec2 at = floor((p - frame.xy) / cell);
	return met((at + .5) * cell + frame.xy) + (hash(at * 1.7 + 3.1) - .5) * 40. / reach * sweep;
}
/**
 * How long after that the terminal's letters stand there on the way back, before the terminal itself
 * shows: until none of the conversation is left in sight anywhere.
 */
float stands(vec2 p) {
	return max(flight * 1.2, sweep + 90. - taken(p));
}
`;

export const FIELD_VERTEX = `${VERSION}
in vec2 corner;
out vec2 at;
uniform vec2 size;
void main() {
	at = corner * size;
	gl_Position = vec4(corner.x * 2. - 1., 1. - corner.y * 2., 0., 1.);
}
`;

/**
 * The ground of the change. On the way to the conversation the terminal's picture stands until the
 * front takes it, swelling just before, and the ground it leaves clears to the conversation below; on
 * the way back the terminal's ground covers the conversation, and clears once its letters are home.
 * The front itself is a thin line in a soft glow.
 */
export const FIELD_FRAGMENT = `${VERSION}${SHARED}
in vec2 at;
out vec4 color;
vec3 terminal(vec2 p) {
	vec2 uv = (p - frame.xy) / frame.zw;
	if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return paper;
	vec4 seen = textureLod(picture, uv, 0.);
	return seen.rgb + paper * (1. - seen.a);
}
void main() {
	float far = distance(at, origin);
	float near = far - reach * now / sweep;
	float since = now - taken(at);
	vec2 outward = (at - origin) / max(far, .001);
	vec4 ground = vec4(0.);
	if (back < .5) {
		if (since < 0.) {
			float swell = smoothstep(0., 30., near) * exp(-pow(max(near - 18., 0.) / 58., 2.));
			vec2 shift = outward * swell * 8.;
			ground = vec4(
				terminal(at - shift * 1.14).r, terminal(at - shift).g, terminal(at - shift * .86).b, 1.
			);
		} else {
			float cover = 1. - smoothstep(flight * .28, flight * 1.02, since);
			ground = vec4(sheet, 1.) * cover;
		}
	} else if (since >= 0.) {
		float stay = stands(at);
		float cover = smoothstep(0., 55., since) * (1. - smoothstep(stay, stay + flight * .22, since));
		ground = vec4(paper, 1.) * cover;
	}
	float dark = (near > 0.) == (back < .5) ? nights.x : nights.y;
	float life = smoothstep(0., .06, now / sweep) * (1. - smoothstep(.78, 1.08, now / sweep));
	float shimmer = .55 + .75 * noise(outward * 3.4 + vec2(now * .0045, -now * .003));
	float line = exp(-pow(near / 1.5, 2.));
	float glow = exp(-pow(near / (near > 0. ? 52. : 20.), 2.));
	float strength = life * shimmer;
	vec3 light = mix(accent, spark, .55) * line * mix(.42, .95, dark)
		+ mix(accent, spark, .35) * glow * mix(.15, .34, dark);
	float shade = line * mix(.42, .3, dark) + glow * mix(.15, .04, dark);
	color = vec4(ground.rgb * (1. - shade * strength) + light * strength,
		ground.a + shade * strength * (1. - ground.a));
}
`;

/**
 * The letters' pieces. Each belongs to one place of the terminal's picture and to one point on the
 * conversation's lines of text, about as far down and across them; it needs no data but its number. It
 * leaves when the front takes its place, drifts in a slow current and lands as the other text comes.
 */
export const DUST_VERTEX = `${VERSION}${SHARED}
in vec2 corner;
out vec2 uv;
out vec2 local;
out vec3 tone;
out float alpha;
out float whole;
uniform highp sampler2D lines;
uniform vec2 piece;
uniform float lineLength, blur, halo;
uniform int across, lineCount, stride;

uint mixed(uint v) {
	uint s = v * 747796405u + 2891336453u;
	uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
	return (w >> 22u) ^ w;
}
float unit(uint v) {
	return float(v >> 8) / 16777215.;
}
vec2 current(vec2 p) {
	return vec2(
		noise(p + vec2(0., .6)) - noise(p - vec2(0., .6)),
		noise(p - vec2(.6, 0.)) - noise(p + vec2(.6, 0.))
	);
}
/** A point on the conversation's lines for the piece at a share of the picture. */
vec2 landing(vec2 share, float r1, float r2, float r3) {
	float want = clamp(share.y + (r1 - .5) * .16, 0., .9999) * lineLength;
	int low = 0, high = lineCount - 1;
	for (int i = 0; i < 10 && low < high; i++) {
		int middle = (low + high) >> 1;
		if (texelFetch(lines, ivec2(middle, 1), 0).x < want) low = middle + 1;
		else high = middle;
	}
	vec4 line = texelFetch(lines, ivec2(low, 0), 0);
	float along = (share.x * frame.z + frame.x - line.x) / line.z + (r2 - .5) * .7;
	if (along <= 0. || along >= 1.) along = r2;
	return line.xy + vec2(along, .24 + .52 * r3) * line.zw;
}
void main() {
	gl_Position = vec4(2., 2., 0., 1.);
	int number = gl_InstanceID * stride;
	vec2 share = (vec2(number % across, number / across) + .5) * piece / frame.zw;
	vec4 mean = textureLod(picture, share, blur);
	vec3 seen = mean.rgb + paper * (1. - mean.a);
	float mass = length(seen - paper);
	if (mass < .03) return;
	uint h = mixed(uint(number));
	float r1 = unit(h); h = mixed(h);
	float r2 = unit(h); h = mixed(h);
	float r3 = unit(h); h = mixed(h);
	float r4 = unit(h);
	vec2 home = frame.xy + share * frame.zw;
	vec2 line = landing(share, r1, r2, r3);
	vec2 from = back < .5 ? home : line, to = back < .5 ? line : home;
	float leaves = back < .5 ? taken(home) + r1 * r1 * 70. : met(line) + r1 * 36.;
	float lands = max(leaves + flight * (.62 + .55 * r2), met(to) + flight * (.8 + .42 * r3));
	float t = (now - leaves) / (lands - leaves);
	bool waits = back < .5 && t < 0. && now >= taken(home);
	bool rests = back > .5 && t > 1. && now < taken(home) + stands(home) + flight * .22;
	if ((t < 0. && !waits) || (t > 1. && !rests)) return;
	float k = clamp(t, 0., 1.);
	float eased = mix(k, k < .5 ? 4. * k * k * k : 1. - pow(2. - 2. * k, 3.) / 2., .72);
	float mid = sin(3.14159 * k);
	float far = distance(from, to);
	vec2 drift = current(from * .0052 + vec2(now * .0007, r1 * .1)) * (84. + .2 * far)
		+ current(from * .017 + vec2(r2, r3) * .35 + now * .0011) * 34.
		+ (vec2(r3, r4) - .5) * 13.;
	vec2 burst = normalize(from - origin + .001) * 36. * mid * (1. - k);
	vec2 p = mix(from, to, eased) + drift * mid + burst;
	whole = back < .5 ? 1. - smoothstep(0., .22, k) : smoothstep(.72, .98, k);
	float dark = back < .5 ? nights.y : nights.x;
	float grain = mix(1.05, 1.8, r4 * r4) * mix(1., 1.2, dark);
	vec2 offset = corner - .5;
	p += offset * (halo > .5 ? vec2(14. + 22. * r3) : mix(vec2(grain), piece, whole));
	alpha = back < .5 ? 1. - smoothstep(.62, 1., k) : smoothstep(0., .16, k);
	alpha *= mix(mix(.62, .95, r2), 1., whole);
	if (halo > .5) alpha = mid * mid * min(1., mass * 2.);
	vec3 own = clamp(paper + (seen - paper) * min(2.6, .62 / max(mass, .05)), 0., 1.);
	tone = mix(own, mix(accent, spark, r3 * r3), smoothstep(.04, .42, mid) * (.45 + .5 * r2));
	local = corner * 2. - 1.;
	uv = share + offset * piece / frame.zw;
	gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.);
}
`;

export const DUST_FRAGMENT = `${VERSION}${SHARED}
in vec2 uv;
in vec2 local;
in vec3 tone;
in float alpha;
in float whole;
out vec4 color;
uniform float halo;
void main() {
	float dark = back < .5 ? nights.y : nights.x;
	if (halo > .5) {
		float soft = exp(-dot(local, local) * 3.4) * alpha;
		color = vec4(mix(accent, spark, .35) * soft * mix(.055, .13, dark), soft * mix(.055, 0., dark));
		return;
	}
	vec4 seen = textureLod(picture, uv, 0.);
	vec3 own = seen.rgb + paper * (1. - seen.a);
	float ink = clamp(length(own - paper) / .3, 0., 1.);
	float round_ = 1. - smoothstep(.45, 1.05, length(local));
	color = mix(vec4(tone, mix(1., .72, dark)) * round_, vec4(own, 1.) * ink, whole) * alpha;
}
`;
