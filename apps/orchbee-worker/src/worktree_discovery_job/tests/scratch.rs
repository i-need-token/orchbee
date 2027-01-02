//! A temporary folder with several repositories in it, for reads that look at more than one.
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::atomic::{AtomicU64, Ordering},
};

pub(crate) struct Scratch {
    root: PathBuf,
}

impl Scratch {
    pub(crate) fn new() -> Self {
        static SERIAL: AtomicU64 = AtomicU64::new(0);
        // Git names a repository by its real path; macOS's temporary folder sits behind /var.
        #[cfg(unix)]
        let parent = std::env::temp_dir().canonicalize().unwrap();
        #[cfg(windows)]
        let parent = std::env::temp_dir();
        let root = parent.join(format!(
            "orchbee-worktree-scratch-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&root).unwrap();
        Self { root }
    }

    pub(crate) fn path(&self, name: &str) -> PathBuf {
        name.split('/')
            .fold(self.root.clone(), |path, name| path.join(name))
    }

    /// Makes a repository with one commit on `main`.
    pub(crate) fn repository(&self, name: &str) {
        fs::create_dir_all(self.path(name)).unwrap();
        self.git(name, &["init", "-b", "main"]);
        self.commit(name, 1_700_000_000);
    }

    /// Commits nothing, at `time` in seconds since 1970.
    pub(crate) fn commit(&self, name: &str, time: u64) {
        let time = format!("{time} +0000");
        self.run(name, &["commit", "--allow-empty", "-m", "commit"], |git| {
            git.env("GIT_COMMITTER_DATE", &time);
        });
    }

    pub(crate) fn git(&self, name: &str, args: &[&str]) {
        self.run(name, args, |_| {});
    }

    fn run(&self, name: &str, args: &[&str], with: impl FnOnce(&mut Command)) {
        let at = self.path(name);
        let mut git = Command::new(orchbee_git_process::GIT_PROGRAM);
        crate::git_repository::configure(&mut git, Path::new(&at), false).unwrap();
        for setting in [
            "user.name=Fixture",
            "user.email=fixture@example.invalid",
            "commit.gpgsign=false",
            "core.hooksPath=.git/no-hooks",
        ] {
            git.args(["-c", setting]);
        }
        git.arg("-C")
            .arg(&at)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        with(&mut git);
        let output = git.output().unwrap();
        assert!(
            output.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let resolved = fs::canonicalize(&self.root).unwrap();
        let temporary = fs::canonicalize(std::env::temp_dir()).unwrap();
        assert_eq!(resolved.parent(), Some(temporary.as_path()));
        fs::remove_dir_all(resolved).unwrap();
    }
}
