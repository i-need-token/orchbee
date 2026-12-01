import type { GitPort } from '../../file-session';
import { ScmBlames } from './ScmBlames';

const blamesByGit = new WeakMap<GitPort, ScmBlames>();

/** The session's blames, which its editors share; they live as long as the session's Git port. */
export function scmBlamesOf(git: GitPort): ScmBlames {
	let blames = blamesByGit.get(git);
	if (blames === undefined) {
		blames = new ScmBlames(git);
		blamesByGit.set(git, blames);
	}
	return blames;
}
