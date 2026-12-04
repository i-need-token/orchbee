//! Traces each helper's start to standard error, which libtest shows only for a failing test: the
//! moment before spawn, when spawn returned, and when the helper reported ready, failed, or ran out
//! of its start allowance. Helpers on CI's Windows runners have stalled together for seconds; these
//! times place such a wait in process creation or in Windows PowerShell's own start. At a timeout
//! the trace adds whether the helper still runs, its creation time and the processor time it has
//! used, which tell a waiting process from a slowly starting one.
use std::{cell::Cell, io, process::Child, time::Instant};
use winsafe::{self as w, co};

/// A helper whose start has not ended. Every caller spawns a helper and waits for it on one
/// thread, one after the other.
#[derive(Clone, Copy)]
struct Starting {
    pid: u32,
    spawning: Instant,
}

thread_local! {
    static STARTING: Cell<Option<Starting>> = const { Cell::new(None) };
}

/// Notes the moment before a helper spawns, and returns it for [`spawned`].
pub(super) fn spawning() -> Instant {
    eprintln!("PowerShell helper spawning at {}", now());
    Instant::now()
}

/// Notes what spawn returned for the helper whose spawn began at `spawning`.
pub(super) fn spawned(spawning: Instant, child: &io::Result<Child>) {
    let at = timing(spawning);
    match child {
        Ok(child) => {
            eprintln!("PowerShell helper {} spawned {at}", child.id());
            STARTING.set(Some(Starting {
                pid: child.id(),
                spawning,
            }));
        }
        Err(error) => eprintln!("PowerShell helper spawn failed {at}: {error}"),
    }
}

/// Notes how the start of this thread's helper ended, once a poll ends it.
pub(super) fn polled(ready: &io::Result<bool>) {
    if matches!(ready, Ok(false)) {
        return;
    }
    let Some(Starting { pid, spawning }) = STARTING.take() else {
        return;
    };
    let at = timing(spawning);
    match ready {
        Ok(_) => eprintln!("PowerShell helper {pid} ready {at}"),
        Err(error) if error.kind() == io::ErrorKind::TimedOut => {
            eprintln!("PowerShell helper {pid} timed out {at}; {}", process(pid));
        }
        Err(error) => eprintln!("PowerShell helper {pid} failed {at}: {error}"),
    }
}

fn timing(spawning: Instant) -> String {
    format!(
        "at {}, {} ms after spawning",
        now(),
        spawning.elapsed().as_millis()
    )
}

/// Whether helper `pid` still runs, when it was created and the processor time it has used. Its
/// owner still holds its handle, so no other process can have taken the ID.
fn process(pid: u32) -> String {
    let process = match w::HPROCESS::OpenProcess(
        co::PROCESS::QUERY_LIMITED_INFORMATION | co::PROCESS::SYNCHRONIZE,
        false,
        pid,
    ) {
        Ok(process) => process,
        Err(error) => return format!("process unavailable: {error}"),
    };
    let state = match process.WaitForSingleObject(Some(0)) {
        Ok(co::WAIT::TIMEOUT) => "alive",
        Ok(co::WAIT::OBJECT_0) => "exited",
        _ => "state unknown",
    };
    match process.GetProcessTimes() {
        // Kernel and user times count 100-nanosecond intervals.
        Ok((created, _, kernel, user)) => format!(
            "{state}, created at {}, CPU {} ms user and {} ms kernel",
            time(created),
            u64::from(user) / 10_000,
            u64::from(kernel) / 10_000
        ),
        Err(error) => format!("{state}, times unavailable: {error}"),
    }
}

fn now() -> String {
    time(w::GetSystemTimePreciseAsFileTime())
}

/// `filetime` as a UTC time with milliseconds, such as `2026-12-04T09:10:11.123Z`, comparable with
/// the runner's process start times and Defender events.
fn time(filetime: w::FILETIME) -> String {
    match w::FileTimeToSystemTime(&filetime) {
        Ok(time) => format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
            time.wYear,
            time.wMonth,
            time.wDay,
            time.wHour,
            time.wMinute,
            time.wSecond,
            time.wMilliseconds
        ),
        Err(_) => format!("FILETIME {}", u64::from(filetime)),
    }
}
