//! `agy` in cmd, which runs no startup that could define it: an alias of its console, as `doskey`
//! sets one. It counts for the lines typed there and for no batch file.
use std::{
    ffi::OsString,
    io,
    os::windows::process::CommandExt as _,
    process::{Command, Stdio},
    time::Duration,
};

use orchbee_local_runtime::{DataRoot, KeeperProcess, windows_system_program};
use winsafe::{HPROCESS, HPROCESSLIST, co};

use crate::{antigravity_limits::program, bounded_helper::HelperPool, console_helper::Deed};

/// Consoles that wait for their alias; the ones past it go without.
static ALIASES: HelperPool = HelperPool::new(16);

/// Has the console the helper is attached to know `agy`, by the program it is given.
pub(crate) const DEFINE: Deed = Deed {
    option: "--define-antigravity",
    act: |program| define(program.ok_or(io::ErrorKind::InvalidInput)?),
};

/// Has the cmd that the process `host` has just started know `agy`. Nothing waits for it.
pub(crate) fn define_in_cmd(host: (u32, u64)) {
    let Some(cmd) = started_last(host) else {
        return;
    };
    let _later = ALIASES.run("antigravity-alias", Duration::ZERO, move || {
        // Where a script of the person's comes first, `agy` stays theirs.
        let program = super::installed().then(program).flatten()?;
        DEFINE.run(cmd, Some(program.as_ref())).ok()
    });
}

/// The cmd among the children of `host` that started last.
fn started_last((host, host_created): (u32, u64)) -> Option<KeeperProcess> {
    let snapshot = HPROCESSLIST::CreateToolhelp32Snapshot(co::TH32CS::SNAPPROCESS, None);
    let mut snapshot = snapshot.ok()?;
    let cmds: Vec<_> = snapshot
        .iter_processes()
        .map_while(Result::ok)
        .filter(|process| {
            process.th32ParentProcessID == host
                && process.szExeFile().eq_ignore_ascii_case("cmd.exe")
        })
        .map(|process| process.th32ProcessID)
        .collect();
    cmds.into_iter()
        .filter_map(|pid| {
            let process =
                HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let (created, _, _, _) = process.GetProcessTimes().ok()?;
            Some(KeeperProcess {
                pid,
                created: created.into(),
            })
        })
        // An older one is the child of an earlier process with the ID of `host`.
        .filter(|cmd| cmd.created >= host_created)
        .max_by_key(|cmd| cmd.created)
}

fn define(program: OsString) -> io::Result<()> {
    let program = program
        .into_string()
        .map_err(|_| io::ErrorKind::InvalidInput)?;
    // Quotes keep neither from its meaning: `%` names a variable to cmd, `$` a part of the line to the
    // console, which knows no way to write the sign itself.
    if program.contains(['%', '$']) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let doskey = windows_system_program("doskey.exe")?;
    let known = Command::new(&doskey)
        .arg("/macros")
        .stdin(Stdio::null())
        .output()?;
    // One that the person has cmd set wherever it starts stays theirs.
    let theirs = |line: &str| {
        let name = line.split_once('=').map(|(name, _)| name);
        name.is_some_and(|name| name.eq_ignore_ascii_case("agy"))
    };
    if String::from_utf8_lossy(&known.stdout).lines().any(theirs) {
        return Ok(());
    }
    let set = Command::new(doskey)
        .raw_arg(alias(&program))
        .stdin(Stdio::null())
        .status()?;
    if set.success() {
        Ok(())
    } else {
        Err(io::Error::other("the alias was not set"))
    }
}

/// What `doskey` is given for an alias that runs `program` with the rest of the line as it stands.
fn alias(program: &str) -> String {
    format!(
        "agy=\"{program}\" {} $*",
        DataRoot::ANTIGRAVITY_TYPED_IN_CMD
    )
}
