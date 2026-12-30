//! A terminal is given only a program that runs.
use super::lay_down;
use std::{
    fs,
    os::unix::fs::{DirBuilderExt as _, PermissionsExt as _},
};

/// The shells take the copy for Antigravity, so one that does not run would keep the person from it.
#[test]
fn a_copy_takes_the_place_of_another_only_once_it_ran() {
    let base = fs::canonicalize(std::env::temp_dir()).unwrap();
    let base = base.join(format!("orchbee-worker-agy-{}", std::process::id()));
    fs::DirBuilder::new().mode(0o700).create(&base).unwrap();
    let (files, program) = (base.join("files"), base.join("limits").join("agy"));
    let laid = |script: &str| {
        fs::write(&files, script).unwrap();
        fs::set_permissions(&files, fs::Permissions::from_mode(0o755)).unwrap();
        let laid = lay_down(&files, &program).is_ok();
        (laid, fs::read_to_string(&program).unwrap())
    };
    let (first, second) = ("#!/bin/sh\nexit 0 # 1", "#!/bin/sh\nexit 0 # two");
    assert_eq!(laid(first), (true, first.to_owned()));
    assert_eq!(laid(second), (true, second.to_owned()));
    assert_eq!(laid("#!/bin/sh\nexit 1"), (false, second.to_owned()));
    let _ = fs::remove_dir_all(&base);
}
