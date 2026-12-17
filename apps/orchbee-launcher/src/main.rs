//! The Windows launcher, installed by the PATH step as `bin\<name>.exe` in the release store. It
//! reads the store's `active.json` and runs `versions\<product>\<name>.exe` with the unchanged
//! command line, console, standard handles and environment, ends that Client when the launcher
//! itself is ended, and returns its exit code. Where automatic updates run, it follows the
//! relaunch protocol: a Client that asks for it is started again on the active version, and a
//! relaunched Client that fails to start or to join gives way to the one it replaced while the
//! store still counts that failure. After any failed start or join of a moved version, it runs the
//! previous version's Client once to record the failure for the fallback after a failed move. It
//! reads nothing else.
mod localization;
#[cfg(windows)]
mod relaunch;
#[cfg(windows)]
mod resolve;
#[cfg(windows)]
mod windows;

/// Exit code `1`: a local failure before any Client started, under `docs/cli/output.md`.
#[cfg(windows)]
const LOCAL_FAILURE: i32 = 1;

#[cfg(windows)]
fn main() {
    let code = match windows::launch() {
        Ok(code) => code,
        Err(failure) => {
            let locale = localization::locale(
                |name| std::env::var_os(name),
                orchbee_local_runtime::read_windows_display_language,
            );
            eprintln!("{}", localization::failure(locale, &failure));
            LOCAL_FAILURE
        }
    };
    std::process::exit(code);
}

/// Exit code `4`: this platform cannot serve the request.
#[cfg(not(windows))]
fn main() {
    let locale = localization::locale(|name| std::env::var_os(name), || None);
    eprintln!("{}", localization::unsupported_platform(locale));
    std::process::exit(4);
}
