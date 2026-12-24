use super::*;
use std::{
    collections::BTreeSet,
    fs,
    sync::atomic::{AtomicU64, Ordering},
};

/// An owned folder of empty files laid out like Git installations and other `PATH` folders.
struct Layout(PathBuf);

impl Layout {
    fn new() -> Self {
        static SERIAL: AtomicU64 = AtomicU64::new(0);
        let root = std::env::temp_dir().join(format!(
            "orchbee-git-launcher-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&root).unwrap();
        Self(root)
    }

    fn file(&self, relative: &str) -> PathBuf {
        let path = self.0.join(relative);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"").unwrap();
        path
    }

    fn target(&self, folders: &[&str]) -> Option<PathBuf> {
        launcher_target(folders.iter().map(|folder| self.0.join(folder)).collect())
    }
}

impl Drop for Layout {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn only_a_first_match_launcher_with_one_installation_git_is_replaced() {
    let layout = Layout::new();
    let x64 = layout.file(r"x64\ucrt64\bin\git.exe");
    layout.file(r"x64\cmd\git.exe");
    layout.file(r"x64\bin\git.exe");
    let arm = layout.file(r"arm\clangarm64\bin\git.exe");
    layout.file(r"arm\cmd\git.exe");
    layout.file(r"plain\git.exe");
    layout.file(r"bare\cmd\git.exe");
    layout.file(r"both\cmd\git.exe");
    layout.file(r"both\mingw64\bin\git.exe");
    layout.file(r"both\ucrt64\bin\git.exe");

    // Folders without a `git.exe` are passed over, as process creation passes them.
    assert_eq!(layout.target(&["missing", r"x64\cmd"]), Some(x64.clone()));
    assert_eq!(layout.target(&[r"x64\bin"]), Some(x64));
    assert_eq!(layout.target(&[r"arm\cmd"]), Some(arm));
    // The first match decides: an earlier Git, such as one in the Worker's or the system folder,
    // the installation's own Git or a launcher without exactly one Git to start keeps the name.
    assert_eq!(layout.target(&["plain", r"x64\cmd"]), None);
    assert_eq!(layout.target(&[r"x64\ucrt64\bin", r"x64\cmd"]), None);
    assert_eq!(layout.target(&[r"bare\cmd", r"x64\cmd"]), None);
    assert_eq!(layout.target(&[r"both\cmd"]), None);
    assert_eq!(layout.target(&["missing"]), None);
    assert_eq!(layout.target(&[]), None);
}

/// Programs that Git starts, such as filters, find what they would find behind the launcher.
#[test]
fn the_git_behind_the_launcher_gives_programs_the_launchers_environment() {
    let first = first_holding_git(searched_folders().unwrap()).unwrap();
    let installation = first.parent().and_then(Path::parent).unwrap();
    // Where no launcher comes first on `PATH`, there is none to follow.
    if !installation.join("git-cmd.exe").is_file() {
        return;
    }
    let (git, _) = git_behind_launcher().expect("the launcher's Git is in a folder not known");
    let profile = std::env::var("USERPROFILE").unwrap();
    let system = winsafe::GetSystemDirectory().unwrap();
    let (drive, folder) = Path::new(&profile)
        .parent()
        .and_then(Path::to_str)
        .unwrap()
        .split_at(2);
    let (system_drive, system_folder) = system.split_at(2);
    let names = ["HOME", "HOMEDRIVE", "HOMEPATH", "PLINK_PROTOCOL"];
    for given in [
        [None; 4],
        [None, Some(drive), Some(folder), Some("raw")],
        [None, Some(system_drive), Some(system_folder), None],
        [Some(&*profile), Some(drive), Some(folder), None],
    ] {
        let told = |program: &OsStr, environment: Vec<(&str, OsString)>| {
            let mut command = Command::new(program);
            for (name, value) in names.iter().zip(given) {
                match value {
                    Some(value) => command.env(name, value),
                    None => command.env_remove(name),
                };
            }
            let output = command
                .envs(environment)
                .args(["-c", "alias.told=!env", "told"])
                .output()
                .unwrap();
            assert!(output.status.success(), "{output:?}");
            let text = String::from_utf8(output.stdout).unwrap();
            assert!(text.contains("MSYSTEM="), "{text}");
            text.lines().map(str::to_owned).collect::<BTreeSet<_>>()
        };
        let environment = launcher_environment(&git, |name| {
            match names.iter().position(|known| *known == name) {
                Some(index) => given[index].map(OsString::from),
                None => std::env::var_os(name),
            }
        });
        assert_eq!(
            told(git.as_os_str(), environment.unwrap()),
            told(GIT_PROGRAM.as_ref(), Vec::new()),
            "{given:?}"
        );
    }
}
