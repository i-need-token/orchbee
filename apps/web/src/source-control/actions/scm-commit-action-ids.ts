/** What VS Code's Git and GitHub offer on any commit. */
export const SCM_COMMIT_ACTION_IDS = {
	copyHash: 'source-control.commit.copy-hash',
	copyMessage: 'source-control.commit.copy-message',
	openOnGitHub: 'source-control.commit.open-on-github',
	writeToAuthor: 'source-control.commit.write-to-author',
} as const;
