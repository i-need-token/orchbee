import { z } from 'zod';

import { CanonicalUint64TextSchema } from './control';
import { containsUnpairedSurrogate } from './containsUnpairedSurrogate';
import { AttachmentIdSchema, TerminalIdSchema } from './identifiers';

const MAXIMUM_PROCESS_SAMPLE_ROWS = 256;
const MAXIMUM_PROCESS_TEXT_UTF16_UNITS = 4096;
const MAXIMUM_RESUME_REPORTS = 8;
const MAXIMUM_RESUME_COMMAND_WORDS = 256;
const MAXIMUM_ENTER_TIMES = 32;

const pid = z.number().int().min(1).max(0xffff_ffff);
const text = z
	.string()
	.refine(
		(value) =>
			value.length <= MAXIMUM_PROCESS_TEXT_UTF16_UNITS &&
			!containsUnpairedSurrogate(value) &&
			!value.includes('\0'),
		'Invalid process text',
	);

/**
 * How the Host launched the Terminal root, from its own launch record. A name this release does not
 * know reads as `other`.
 */
const TerminalLaunchKindSchema = z
	.enum(['managed-powershell', 'cmd', 'managed-zsh', 'managed-bash', 'managed-fish', 'other'])
	.or(z.string().transform(() => 'other' as const));

const word = z
	.string()
	.refine(
		(value) => !containsUnpairedSurrogate(value) && !value.includes('\0'),
		'Invalid command word',
	);

/**
 * How a live process of the Terminal says to come back to where it is now (OSC 7577). Without
 * `arguments` it shows nothing to come back to.
 */
const TerminalResumeReportSchema = z
	.strictObject({
		pid,
		arguments: z
			.array(word)
			.max(MAXIMUM_RESUME_COMMAND_WORDS)
			.refine((words) => words[0], 'A command names its program')
			.optional(),
		directory: word.optional(),
	})
	.refine(
		(report) => report.arguments !== undefined || report.directory === undefined,
		'A directory belongs to a command',
	);

/**
 * Only `includeLaunchKind: true` adds `launchKind` to the response, and only
 * `includeResumeEvidence: true`, which takes a Host with `resume-evidence`, adds `resumeReports` and
 * `enterTimes`, each where it has any.
 */
export const ReadProcessInfoSchema = z.strictObject({
	attachmentId: AttachmentIdSchema,
	includeLaunchKind: z.boolean().optional(),
	includeResumeEvidence: z.boolean().optional(),
});
export const TerminalProcessInfoSchema = z.strictObject({
	attachmentId: AttachmentIdSchema,
	terminalId: TerminalIdSchema,
	kind: z.literal('windows-job'),
	launchKind: TerminalLaunchKindSchema.optional(),
	rootPid: pid,
	processes: z
		.array(
			// [pid, parentPid, creationTime, console, image, commandLine, currentDirectory]
			z.tuple([
				pid,
				pid.nullable(),
				CanonicalUint64TextSchema.refine(
					(value) => value !== '0',
					'Creation time must be positive',
				),
				z.enum(['attached', 'detached', 'none', 'unknown']),
				text.nullable(),
				text.nullable(),
				text.nullable(),
			]),
		)
		.max(MAXIMUM_PROCESS_SAMPLE_ROWS)
		.refine(
			(rows) => rows.every((row, index) => index === 0 || row[0] > (rows[index - 1]?.[0] ?? 0)),
			'Process PIDs must be strictly increasing',
		),
	resumeReports: z
		.array(TerminalResumeReportSchema)
		.min(1)
		.max(MAXIMUM_RESUME_REPORTS)
		.refine(
			(reports) => new Set(reports.map((report) => report.pid)).size === reports.length,
			'A process reports once',
		)
		.optional(),
	/** When Enter was pressed in the Terminal last, in Unix milliseconds and in that order. */
	enterTimes: z.array(z.number().int().positive()).min(1).max(MAXIMUM_ENTER_TIMES).optional(),
});
