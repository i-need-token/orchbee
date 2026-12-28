//! Shared SSH command policy, the remote launch line, and the OpenSSH release remembered answers
//! need, without catalog or UI ownership. The launch line reads the remote's active version only to
//! spell the link helper as that release reads it; nothing here compares a product version,
//! protocol, or cohort across machines: the remote Session judges this Client through the
//! handshake a hub Session stream carries.

// module-layer: workflow

use crate::machine_credentials::Store;
use crate::remembered_answers::Remembering;
use base64::Engine as _;
use std::{
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, Instant},
};

/// The exit status of the remote launch line when it finds no Orchbee to run or cannot start it.
pub const PROGRAM_NOT_FOUND: i32 = 125;
/// The exit status of a copy line that could not place the Client because the remote volume is
/// full.
pub const DISK_FULL: i32 = 123;
/// The exit status of the remote launch line on a system or processor no release of Orchbee runs
/// on.
pub const PLATFORM_UNSUPPORTED: i32 = 124;
/// The options the launch line starts every PowerShell with.
const POWERSHELL_OPTIONS: &str = "-NoLogo -NoProfile -NonInteractive";
/// The development and test program that replaces `ssh` and its launch line in the machine hub.
pub const STAND_IN: &str = "ORCHBEE_MACHINE_HUB_SSH_STAND_IN";
/// How long `ssh -V` may take.
const VERSION_DEADLINE: Duration = Duration::from_secs(5);
/// The remote link helper as releases from 0.1.0-beta.25 on read it.
const LINK_HELPER: &str = "--machine-link";
/// The link helper's earlier spelling, the only one releases 0.1.0-beta.1 to 0.1.0-beta.24 read.
const EARLIER_LINK_HELPER: &str = "--machine-link-v1";
/// The first word of every line a launch line reports: `OBLR1 <platform> <architecture>` on
/// standard error when it finds no Orchbee to run, and on standard output as a copy's first line,
/// then `OBLR1 ready` once the copied Client is in place.
pub const REPORT: &str = "OBLR1";
/// The word a copy line's PowerShell adds to its report, since it reads the [rest](copy_rest) of
/// the copy, and with it the program with which the remote installs the release itself, which a
/// Windows MSYS or Cygwin shell never reads.
const POWERSHELL_READS: &str = "powershell";
/// The line a copy's launch line writes once the copied Client is in place, just before it runs it.
pub const READY: &str = "OBLR1 ready";
/// The line a copy line writes once the remote [installed](RemoteInstall) the release itself, just
/// before it runs that release's link helper.
pub const INSTALLED: &str = "OBLR1 installed";
/// The line a copy line writes when the remote could not download the release itself, before it
/// waits for the copy's count.
pub const OFFLINE: &str = "OBLR1 offline";
/// The first words of the line a copy line writes when the remote's own install failed otherwise,
/// then the installer's exit status.
pub const FAILED: &str = "OBLR1 failed";
/// The exit status of the installer scripts when the release could not be downloaded, and nothing
/// was installed.
const DOWNLOAD_FAILED: i32 = 10;
/// The test variable naming the folder, ending in `/`, of the installer scripts a remote
/// downloads, `install.sh` and `install.ps1`, as the remote reaches it; the remote installs itself
/// only with [`INSTALL_FEED`] too.
pub const INSTALL_SCRIPTS: &str = "ORCHBEE_MACHINE_INSTALL_SCRIPTS";
/// The test variable naming the feed those installer scripts read in place of the published one,
/// as the remote reaches it.
pub const INSTALL_FEED: &str = "ORCHBEE_MACHINE_INSTALL_FEED";
/// The folder of the installer scripts a release's remote downloads: orchbee.com's, which install
/// the published release of the version they are given.
const RELEASE_SCRIPTS: &str = "https://orchbee.com/";
/// The folder under the remote store root that keeps the Client a copy runs.
pub const COPY_FOLDER: &str = ".bootstrap";

/// How a copy line has the remote install the release itself before anything is copied: the
/// folder of the installer scripts it downloads, and the feed those scripts read in place of the
/// published one, if any.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RemoteInstall {
    scripts: String,
    feed: Option<String>,
}

impl RemoteInstall {
    /// The remote install a hub asks for. A release build's runs orchbee.com's installer scripts,
    /// which read the published feed. A test build's comes from its [`INSTALL_SCRIPTS`] and
    /// [`INSTALL_FEED`]: both are needed, since the published feed installs the release
    /// environment, and each must be an address a line can carry. A development build asks for
    /// none, since `orchbee install` refuses a development release.
    #[must_use]
    pub fn configured(scripts: Option<&str>, feed: Option<&str>) -> Option<Self> {
        use orchbee_local_runtime::EnvironmentKind;
        match orchbee_local_runtime::environment_kind() {
            EnvironmentKind::Release => Some(Self {
                scripts: RELEASE_SCRIPTS.to_owned(),
                feed: None,
            }),
            EnvironmentKind::Development => None,
            EnvironmentKind::Test => {
                let (scripts, feed) = (scripts?, feed?);
                // `install.ps1` is the longer of the two script addresses.
                let carried = scripts.ends_with('/')
                    && address(&format!("{scripts}install.ps1"))
                    && address(feed);
                carried.then(|| Self {
                    scripts: scripts.to_owned(),
                    feed: Some(feed.to_owned()),
                })
            }
        }
    }

    /// Whether a remote that reports `platform` can install the release itself: macOS and Linux,
    /// and Windows where PowerShell runs the copy line.
    #[must_use]
    pub fn runs_on(platform: &str) -> bool {
        matches!(platform, "macos" | "linux" | "windows")
    }

    /// The line the hub writes to a copy line of `version` whose last line is its `report`, and
    /// that line runs: `sh` on macOS and Linux, PowerShell on a Windows whose report says
    /// PowerShell reads it. None where the copy line reads no program, as on a Windows whose
    /// OpenSSH shell is MSYS or Cygwin.
    #[must_use]
    pub fn program(&self, version: &str, report: &[u8]) -> Option<String> {
        let (platform, _, powershell) = report_words(report)?;
        match platform {
            "macos" | "linux" => Some(self.posix(version)),
            "windows" if powershell => Some(self.powershell(version)),
            _ => None,
        }
    }

    /// The `sh` program with which a macOS or Linux remote installs `version` itself: it downloads
    /// `install.sh` with `curl` into a private temporary folder and runs it with `--version` and
    /// `--no-path` under the login's own file mode mask, apart from the line's input and output,
    /// with the feed the script reads, or with none set, so it reads the published one. A script
    /// that could not be downloaded, `curl` missing, or the script's own [`DOWNLOAD_FAILED`]
    /// answers [`OFFLINE`]; success answers [`INSTALLED`] and runs the installed release's link
    /// helper, exiting [`PROGRAM_NOT_FOUND`] without it; any other status answers [`FAILED`] with
    /// it and the version the store's pointer makes active, read as the launch line reads it, and
    /// ends the line.
    fn posix(&self, version: &str) -> String {
        let (scripts, feed) = (&self.scripts, self.feed.as_deref().unwrap_or_default());
        let script = format!("{scripts}install.sh");
        format!(
            "x={DOWNLOAD_FAILED};w=$(mktemp -d 2>/dev/null) || w=;\
            if [ ${{#w}} -gt 0 ] && command -v curl >/dev/null 2>&1 \
            && curl -fsSL -o $w/i {script} </dev/null >/dev/null 2>&1;then \
            (umask $u;ORCHBEE_INSTALL_SH_FEED={feed} /bin/sh $w/i --version {version} --no-path \
            </dev/null >/dev/null 2>&1);x=$?;fi;\
            [ ${{#w}} -gt 0 ] && rm -rf $w;\
            case $x in 0) echo {INSTALLED};c=$r/versions/{version}/$n;\
            [ -f $c ] && [ -x $c ] || exit {PROGRAM_NOT_FOUND};umask $u;exec $c {LINK_HELPER};;\
            {DOWNLOAD_FAILED}) echo {OFFLINE};;*) v=$(tr -cs [:alnum:].- _ 2>/dev/null <$r/active.json);\
            case $v in _version_1_active_product_[0-9]*) v=${{v#_version_1_active_product_}};v=${{v%%_*}};;\
            *) v=;; esac;echo {FAILED} $x $v;exit 1;; esac\n"
        )
    }

    /// The PowerShell program with which a Windows remote installs `version` itself, which the
    /// copy line runs in its own scope: it downloads `install.ps1` with `curl.exe` into a private
    /// temporary folder and runs it with `-Version` and `-NoPath` in a Windows PowerShell of its
    /// own, whose input is empty and whose output stays apart from the line's. It answers as
    /// [`posix`](Self::posix) does, and a script that arrived but could not start answers
    /// [`FAILED`] with status 1.
    fn powershell(&self, version: &str) -> String {
        let (scripts, feed) = (&self.scripts, self.feed.as_deref().unwrap_or_default());
        let (_, stem) = store_names();
        let installed = literal(&format!("versions\\{version}\\{stem}.exe"));
        format!(
            "&{{$ErrorActionPreference=2;$x={DOWNLOAD_FAILED};\
            $t=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid());\
            try{{[void][IO.Directory]::CreateDirectory($t);$f=Join-Path $t 'install.ps1';\
            $null=& curl.exe -fsL -o $f '{scripts}install.ps1';\
            if(!$LASTEXITCODE){{$x=1;$n=Join-Path $t 'n';[IO.File]::WriteAllBytes($n,[byte[]]@());\
            $env:ORCHBEE_INSTALL_PS1_FEED='{feed}';\
            $p=Start-Process (Join-Path $PSHOME 'powershell.exe') \
            ('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',\
            ('\"'+$f+'\"'),'-Version','{version}','-NoPath') -NoNewWindow -PassThru \
            -RedirectStandardInput $n -RedirectStandardOutput (Join-Path $t 'o') \
            -RedirectStandardError (Join-Path $t 'e');$h=$p.Handle;$p.WaitForExit();\
            $x=$p.ExitCode}}}}catch{{}}finally{{Remove-Item Env:ORCHBEE_INSTALL_PS1_FEED -ErrorAction 0;\
            Remove-Item -LiteralPath $t -Recurse -Force -ErrorAction 0}};\
            if($x -eq 0){{w '{INSTALLED}';$c=Join-Path $r {installed};\
            if(!(Test-Path -LiteralPath $c -PathType Leaf)){{exit {PROGRAM_NOT_FOUND}}};\
            & $c '{LINK_HELPER}';exit $LASTEXITCODE}};\
            if($x -eq {DOWNLOAD_FAILED}){{w '{OFFLINE}'}}else{{$v='';\
            try{{$j=[IO.File]::ReadAllText((Join-Path $r 'active.json'))|ConvertFrom-Json;\
            if($j.version -eq 1){{$v=' '+$j.active.product}}}}catch{{}};w ('{FAILED} '+$x+$v);exit 1}}}}\n"
        )
    }
}

/// Whether `value` is an address the remote's [program](RemoteInstall::program) carries as one
/// word: `https://`, `http://127.0.0.1:` or `file:///`, then only letters, digits and `-._/:%+=,@`,
/// which `sh` does not expand, at most 512 bytes.
fn address(value: &str) -> bool {
    value.len() <= 512
        && ["https://", "http://127.0.0.1:", "file:///"]
            .iter()
            .any(|scheme| value.starts_with(scheme))
        && value.bytes().all(|byte| {
            byte.is_ascii_alphanumeric()
                || matches!(
                    byte,
                    b'-' | b'.' | b'_' | b'/' | b':' | b'%' | b'+' | b'=' | b',' | b'@'
                )
        })
}

/// What a copy line whose remote [installed](RemoteInstall) the release itself answered.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RemoteAnswer {
    /// The release is installed, and the line runs its link helper.
    Installed,
    /// Nothing could be downloaded there, and the line waits for the copy.
    Offline,
    /// The installer exited with this status, and the line ends. The version the remote store's
    /// pointer makes active follows, where it names one a store could hold.
    Failed(i32, Option<String>),
}

impl RemoteAnswer {
    /// The answer a copy line's `line` gives, without its LF; none for any other line.
    #[must_use]
    pub fn read(line: &[u8]) -> Option<Self> {
        let line = std::str::from_utf8(line).ok()?;
        match line {
            INSTALLED => Some(Self::Installed),
            OFFLINE => Some(Self::Offline),
            line => {
                let failed = line.strip_prefix(FAILED)?.strip_prefix(' ')?;
                let (status, active) = failed
                    .split_once(' ')
                    .map_or((failed, None), |(status, active)| (status, Some(active)));
                let active = active
                    .filter(|active| store_version(active))
                    .map(str::to_owned);
                Some(Self::Failed(status.parse().ok()?, active))
            }
        }
    }
}

/// An OpenSSH release, as `ssh -V` names it.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub struct Version {
    pub major: u32,
    pub minor: u32,
}

impl Version {
    /// The first release whose keyboard-interactive prompts carry a `(user@host)` prefix, so a
    /// prompt a server sends cannot read as `ssh`'s own password or passphrase sentence. Remembered
    /// answers are recalled only for this release or a later one.
    pub const REMEMBERING: Self = Self { major: 8, minor: 5 };

    /// The release the first line of `ssh -V`'s output names: `OpenSSH_<major>.<minor>`, with
    /// `for_Windows_` after the underscore in Microsoft's builds, and anything after the minor
    /// number. Anything else names none.
    pub fn parse(text: &str) -> Option<Self> {
        let line = text.trim_start().lines().next()?;
        let rest = line.strip_prefix("OpenSSH_")?;
        let rest = rest.strip_prefix("for_Windows_").unwrap_or(rest);
        let (major, rest) = leading_number(rest)?;
        let (minor, _) = leading_number(rest.strip_prefix('.')?)?;
        Some(Self { major, minor })
    }

    /// Whether a remembered answer may be given to this release.
    pub fn remembers(self) -> bool {
        self >= Self::REMEMBERING
    }
}

/// The decimal number `text` begins with, and what follows it.
fn leading_number(text: &str) -> Option<(u32, &str)> {
    let end = text
        .find(|character: char| !character.is_ascii_digit())
        .unwrap_or(text.len());
    let (digits, rest) = text.split_at_checked(end)?;
    Some((digits.parse().ok()?, rest))
}

/// The release `command`, an `ssh` without arguments, names when run with `-V` alone; none when it
/// cannot be run, fails, or prints no release. It contacts nothing. OpenSSH prints the line on
/// standard error.
pub fn version(mut command: Command) -> Option<Version> {
    command.arg("-V");
    let output = execute(command, Some(Instant::now() + VERSION_DEADLINE), || {
        Ok(false)
    })
    .ok()?;
    if output.failure.is_some() {
        return None;
    }
    Version::parse(&String::from_utf8_lossy(&output.stderr))
        .or_else(|| Version::parse(&String::from_utf8_lossy(&output.stdout)))
}

/// The program the machine hub runs as `ssh`, as this process's environment names it: in a
/// development or test build the stand-in when one is named, otherwise the system `ssh`. None when
/// that program cannot be run.
pub fn hub_program() -> Option<PathBuf> {
    if !orchbee_local_runtime::is_release()
        && let Some(stand_in) = std::env::var_os(STAND_IN)
    {
        let stand_in = PathBuf::from(stand_in);
        return stand_in.is_absolute().then_some(stand_in);
    }
    executable().ok()
}

/// Whether answers can be remembered here: the store's own answer, unless the `ssh` the machine
/// hub runs is older than [`Version::REMEMBERING`] or names no release. It reads the store and runs
/// `ssh -V`, so it never runs on an interface thread.
pub fn remembering(store: &Store) -> Remembering {
    match store.remembering() {
        Remembering::Unavailable => Remembering::Unavailable,
        _ if !hub_program()
            .map(Command::new)
            .and_then(version)
            .is_some_and(Version::remembers) =>
        {
            Remembering::NeedsNewerSsh
        }
        kept => kept,
    }
}
pub fn literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}
/// The remote command the machine hub's carrier runs: the remote link helper of `own`, the hub's
/// own version, where the remote store holds it, so a Session keeps its remote nodes while a newer
/// version is active there, and otherwise of the active version a remote store's pointer names,
/// spelled as that version reads it, with exit 125 when there is none. An unreadable pointer names
/// none, and nothing is inferred from `PATH`. The line first writes a [`REPORT`] line on standard
/// error naming the remote system, which [`reported`] reads, so a hub that finds no helper there,
/// or one it cannot use, knows which release to offer.
pub fn link_program(own: &str) -> String {
    launch(
        LINK_HELPER,
        EARLIER_LINK_HELPER,
        store_version(own).then_some(own),
    )
}

/// The remote command of a copy: it writes [`REPORT`] with the remote's platform and architecture
/// on standard output. In Windows PowerShell, whose report then says so, it then reads one line
/// and runs it, the [rest](copy_rest) of the copy, so the line's length depends on no version.
/// With `remote`, which Windows PowerShell takes through [`copy_rest`], on macOS and Linux and in
/// Windows PowerShell it then reads one more line and runs it, the
/// [program](RemoteInstall::program) with which the remote installs `version` itself. Unless that
/// ends the line, it reads one line holding a decimal byte count and then exactly that many bytes,
/// the Client to run, into [`COPY_FOLDER`] under the remote store root, writes [`READY`], and runs
/// that Client as the link helper on the same standard input and output. Once that helper exits
/// 0, as it does after the hub's `bye`, the line runs the link helper of `version`, the release
/// the copy installs, from the store's `versions` folder on the same input and output, so the
/// copy's login also starts what it installed. It exits 124 on a system or processor no release
/// runs on, 123 when the remote volume is full as it places the Client, 125 when it cannot place
/// or start the Client otherwise or finds no installed program, and otherwise as the program it
/// ran last. A Client it could not place leaves no partial file. Reading only the stated count
/// before it answers keeps every later byte for the helpers, so the hub sends its offer only after
/// [`READY`]. None for a `version` a release store could not name.
pub fn copy_program(version: &str, remote: Option<&RemoteInstall>) -> Option<String> {
    store_version(version).then(|| line(&copy_powershell(), &copy_posix(version, remote)))
}

/// Whether `version` can name a folder in a release store's `versions` exactly as the launch line
/// reads one: a digit first, then letters, digits, dots and hyphens, 64 characters at most, so it
/// needs no quoting in any remote shell.
fn store_version(version: &str) -> bool {
    version.len() <= 64
        && version.starts_with(|character: char| character.is_ascii_digit())
        && version
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-'))
}

/// The [copy line](copy_program) of `version` as this computer's own shell runs it: Windows
/// PowerShell below `system_root` on Windows, and `/bin/sh` elsewhere. A development or test
/// hub's `ssh` [stand-in](STAND_IN) runs it in place of the remote's shell. None in a release
/// build, for a `version` no copy line names, and on Windows without the system folder.
pub fn local_copy(
    system_root: Option<&Path>,
    version: &str,
    remote: Option<&RemoteInstall>,
) -> Option<Command> {
    if orchbee_local_runtime::is_release() || !store_version(version) {
        return None;
    }
    #[cfg(windows)]
    {
        // PowerShell reads the version and the remote install with the copy's rest.
        let _unused = remote;
        let program = system_root?
            .join("System32")
            .join("WindowsPowerShell")
            .join("v1.0")
            .join("powershell.exe");
        let mut command = Command::new(program);
        command
            .args(POWERSHELL_OPTIONS.split(' '))
            .arg("-EncodedCommand")
            .arg(encoded(&copy_powershell()));
        Some(command)
    }
    #[cfg(not(windows))]
    {
        let _unused = system_root;
        let mut command = Command::new("/bin/sh");
        command.arg("-c").arg(copy_posix(version, remote));
        Some(command)
    }
}

/// The platform and architecture the last [`REPORT`] line in `text` names, when both are ones a
/// release is built for: `windows`, `macos` or `linux`, and `x86_64` or `aarch64`.
pub fn reported(text: &[u8]) -> Option<(&'static str, &'static str)> {
    report_words(text).map(|(platform, architecture, _)| (platform, architecture))
}

/// The platform and architecture [`reported`] reads, and whether a Windows copy line's PowerShell
/// added [`POWERSHELL_READS`] after them.
fn report_words(text: &[u8]) -> Option<(&'static str, &'static str, bool)> {
    text.split(|byte| *byte == b'\n').rev().find_map(|line| {
        let line = line.strip_suffix(b"\r").unwrap_or(line);
        let mut words = std::str::from_utf8(line).ok()?.split(' ');
        if words.next()? != REPORT {
            return None;
        }
        let platform = words.next()?;
        let platform = ["windows", "macos", "linux"]
            .into_iter()
            .find(|known| *known == platform)?;
        let architecture = words.next()?;
        let architecture = ["x86_64", "aarch64"]
            .into_iter()
            .find(|known| *known == architecture)?;
        let powershell = match words.next() {
            None => false,
            Some(POWERSHELL_READS) if platform == "windows" => true,
            Some(_) => return None,
        };
        words
            .next()
            .is_none()
            .then_some((platform, architecture, powershell))
    })
}
/// The remote command that runs the program the remote store's pointer names with `argument`, a
/// plain option, or with `earlier`, its earlier spelling, when the pointer names a release from
/// 0.1.0-beta.1 to 0.1.0-beta.24, whichever shell the remote OpenSSH runs it with. Win32-OpenSSH's
/// default `cmd.exe` runs only the first line, where `%OS:Windows_NT=%`, Windows' own `OS` variable
/// with its whole value replaced by nothing, leaves `powershell.exe`. Every other shell finds no
/// program of the literal name, which holds no character a shell globs, not even zsh's `^` or `~`
/// under `extendedglob`, and runs the second line: PowerShell, as a Windows `DefaultShell`, fails
/// `exec` and starts the same PowerShell program, while a POSIX shell, fish or csh replaces itself
/// with `/bin/sh` running [`posix`]. The line holds no double quote, which Win32-OpenSSH passes
/// unescaped on PowerShell's command line.
fn launch(argument: &str, earlier: &str, own: Option<&str>) -> String {
    line(
        &powershell(argument, earlier, own),
        &posix(argument, earlier, own),
    )
}
/// The two-line remote command that runs `script` in PowerShell on Windows and `posix` in `/bin/sh`
/// everywhere else, as [`launch`] describes.
fn line(script: &str, posix: &str) -> String {
    let encoded = encoded(script);
    format!(
        "power%OS:Windows_NT=%shell.exe {POWERSHELL_OPTIONS} -EncodedCommand {encoded}\n\
        exec /bin/sh -c '{posix}' ; powershell.exe {POWERSHELL_OPTIONS} -EncodedCommand {encoded} ; exit $LASTEXITCODE"
    )
}
/// `script` as PowerShell's `-EncodedCommand` reads it: Base64 of its UTF-16LE text.
fn encoded(script: &str) -> String {
    base64::engine::general_purpose::STANDARD.encode(
        script
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    )
}
/// The PowerShell program that resolves the program on Windows, `own`'s where the store holds that
/// version and otherwise the one the pointer names, and runs it with `argument`, or with `earlier`
/// for a release up to 0.1.0-beta.24. It first [reports](REPORT) the remote system on standard
/// error. Its names are short and its preferences numbers, 1 for `Stop` and 0 for
/// `SilentlyContinue`, so the line stays within `cmd.exe`'s 8191 characters.
fn powershell(argument: &str, earlier: &str, own: Option<&str>) -> String {
    let (folder, stem) = store_names();
    let (folder, client) = (
        literal(&format!("Programs\\{folder}")),
        literal(&format!("\\{stem}.exe")),
    );
    // The versions each root is looked in for, in order: `own`, then the one its pointer names.
    let versions = own.map_or_else(|| "$w".to_owned(), |own| format!("{},$w", literal(own)));
    let (argument, earlier) = (literal(argument), literal(earlier));
    let report = format!(
        "{POWERSHELL_ARCHITECTURE}if($a){{[Console]::Error.WriteLine('{REPORT} windows '+$a)}};"
    );
    // The loops end at the root and the version that hold the program, so `$v` is its version.
    format!(
        "$ErrorActionPreference=1;$ProgressPreference=0;\
        [Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false);\
        $OutputEncoding=[Console]::OutputEncoding;\
        try{{{report}$g=$null;\
        $s=if($env:ORCHBEE_INSTALL_DIR){{,$env:ORCHBEE_INSTALL_DIR}}else{{,(Join-Path $env:LOCALAPPDATA {folder})}};\
        foreach($t in $s){{if($g){{break}};try{{$w=$null;\
        try{{$p=[IO.File]::ReadAllText((Join-Path $t 'active.json'))|ConvertFrom-Json;if($p.version -eq 1){{$w=$p.active.product}}}}catch{{}};\
        foreach($v in {versions}){{if($v -is [string] -and $v -cmatch '^[0-9][0-9A-Za-z.-]{{0,63}}$'){{\
        $c=Join-Path $t ('versions\\'+$v+{client});if(Test-Path -LiteralPath $c -PathType Leaf){{$g=$c;break}}}}}}}}catch{{}}}};\
        if(!$g){{exit {PROGRAM_NOT_FOUND}}};\
        $u=if($v -cmatch '^0\\.1\\.0-beta\\.([1-9]|1[0-9]|2[0-4])$'){{{earlier}}}else{{{argument}}};\
        & $g $u;exit $LASTEXITCODE}}catch{{exit {PROGRAM_NOT_FOUND}}}"
    )
}
/// The PowerShell lines that name the processor a release is built for as `$a`: `x86_64` or
/// `aarch64`, or nothing on any other, read through a 32-bit PowerShell's own view.
const POWERSHELL_ARCHITECTURE: &str = "$m=$env:PROCESSOR_ARCHITEW6432;if(!$m){$m=$env:PROCESSOR_ARCHITECTURE};\
    $a=switch($m){'AMD64'{'x86_64'}'ARM64'{'aarch64'}};";
/// The PowerShell program of a [copy](copy_program) on Windows, which the line carries twice, in
/// Base64 of its UTF-16 text, within `cmd.exe`'s 8191 characters: it writes the [report](REPORT)
/// with [`POWERSHELL_READS`], then reads one line and runs it, the [rest](copy_rest) of the copy,
/// so no version or name lengthens the line. Its names are short and its preferences numbers, 1
/// for `Stop` and 0 for `SilentlyContinue`. It reads standard input through a `FileStream` over
/// the console stream's private handle (binding flags 36: non-public instance), with a one-byte
/// buffer so no read takes a byte past the line it reads: Win32-OpenSSH hands its programs
/// overlapped pipes, and on those Windows PowerShell's console stream never finishes a read begun
/// before the bytes arrive, which the hub sends only after the report.
fn copy_powershell() -> String {
    format!(
        "$ErrorActionPreference=1;$ProgressPreference=0;\
        try{{{POWERSHELL_ARCHITECTURE}if(!$a){{exit {PLATFORM_UNSUPPORTED}}};\
        $i=[Console]::OpenStandardInput();\
        $i=New-Object IO.FileStream($i.GetType().GetField('_handle',36).GetValue($i),'Read',1);\
        $o=[Console]::OpenStandardOutput();\
        function w($t){{$b=[Text.Encoding]::ASCII.GetBytes(\"$t`n\");$o.Write($b,0,$b.Count);$o.Flush()}};\
        function l{{$t='';while(($c=$i.ReadByte()) -ne 10){{if($c -lt 0){{exit {PROGRAM_NOT_FOUND}}};$t+=[char]$c}};$t}};\
        w \"{REPORT} windows $a {POWERSHELL_READS}\";iex(l)}}catch{{exit {PROGRAM_NOT_FOUND}}}"
    )
}
/// The rest of a Windows [copy](copy_program) of `version`: the line the hub writes once the copy
/// line's `report` says that PowerShell reads it, and that PowerShell runs. With `remote` it first
/// reads and runs the [program](RemoteInstall::program) with which the remote installs `version`
/// itself. It reserves the Client's whole size before it writes a byte, so a volume without room
/// refuses at once and the line exits [`DISK_FULL`], and a Client it could not place is removed.
/// None for any other report, and for a `version` a release store could not name.
pub fn copy_rest(version: &str, remote: Option<&RemoteInstall>, report: &[u8]) -> Option<String> {
    let (platform, _, powershell) = report_words(report)?;
    if platform != "windows" || !powershell || !store_version(version) {
        return None;
    }
    let (folder, stem) = store_names();
    let (folder, client) = (literal(folder), literal(&format!("{stem}.exe")));
    let helper = literal(LINK_HELPER);
    // What a refused reservation, `$z`, takes off the status the line otherwise exits.
    let reserve = PROGRAM_NOT_FOUND - DISK_FULL;
    let itself = if remote.is_some() { "iex(l);" } else { "" };
    Some(format!(
        "try{{$r=$env:ORCHBEE_INSTALL_DIR;if(!$r){{$r=Join-Path $env:LOCALAPPDATA ('Programs\\'+{folder})}};\
        {itself}$s=l;if($s -notmatch '^\\d{{1,10}}$'){{exit {PROGRAM_NOT_FOUND}}};\
        $e={client};$d=\"$r\\{COPY_FOLDER}\";[void][IO.Directory]::CreateDirectory($d);\
        $f=\"$d\\$e\";$p=\"$f.part\";$h=[IO.File]::Create($p);\
        try{{$l=[long]$s;$z={reserve};$h.SetLength($l);$z=0;$u=New-Object byte[] 65536;\
        while($l -gt 0){{$n=$i.Read($u,0,[Math]::Min($l,65536));if(!$n){{throw}};\
        $h.Write($u,0,$n);$l-=$n}}}}finally{{$h.Close()}};\
        Move-Item -LiteralPath $p $f -Force;w '{READY}';\
        & $f {helper};if($LASTEXITCODE){{exit $LASTEXITCODE}};\
        & \"$r\\versions\\{version}\\$e\" {helper};exit $LASTEXITCODE}}\
        catch{{try{{[IO.File]::Delete($p)}}catch{{}};exit ({PROGRAM_NOT_FOUND}-$z)}}\n"
    ))
}
/// The `sh` program that resolves the program on macOS and Linux, and on a Windows whose OpenSSH
/// shell is MSYS or Cygwin, as [`powershell`] does, and runs it with `argument`, or with `earlier`
/// for a release up to 0.1.0-beta.24; it exits [`PLATFORM_UNSUPPORTED`] on any other system or
/// processor. It holds no quote, so it can sit inside the single quotes of every shell: an empty
/// `IFS` and `set -f` keep each expansion one unglobbed word, and `tr` turns the pointer into
/// `_`-separated words, which only the store's own member order matches. Where the store holds
/// `own`, it runs that version's program without reading the pointer. It first
/// [reports](REPORT) the remote system on standard error.
fn posix(argument: &str, earlier: &str, own: Option<&str>) -> String {
    let store = posix_store();
    let pointer = format!(
        "p=$(tr -cs [:alnum:].- _ 2>/dev/null <$r/active.json) || exit {PROGRAM_NOT_FOUND};\
        case $p in _version_1_active_product_[0-9]*) ;; *) exit {PROGRAM_NOT_FOUND};; esac;\
        v=${{p#_version_1_active_product_}};v=${{v%%_*}};[ ${{#v}} -le 64 ] || exit {PROGRAM_NOT_FOUND};\
        c=$r/versions/$v/$n;[ -f $c ] && [ -x $c ] || exit {PROGRAM_NOT_FOUND};"
    );
    let resolve = match own {
        Some(own) => {
            format!(
                "v={own};c=$r/versions/$v/$n;if [ -f $c ] && [ -x $c ];then :;else {pointer}fi;"
            )
        }
        None => pointer,
    };
    format!(
        "{store}echo {REPORT} $o $a >&2;{resolve}\
        case $v in 0.1.0-beta.[1-9]|0.1.0-beta.1[0-9]|0.1.0-beta.2[0-4]) exec $c {earlier};; esac;\
        exec $c {argument}"
    )
}
/// The `sh` lines that set the store root `r`, the Client's name `n`, and the platform `o` and the
/// architecture `a` a [report](REPORT) names on macOS, Linux and a Windows MSYS or Cygwin shell,
/// and exit [`PLATFORM_UNSUPPORTED`] anywhere else.
fn posix_store() -> String {
    let (folder, stem) = store_names();
    format!(
        "IFS=;set -f;case $(uname -s) in \
        Darwin|Linux) case $(uname -m) in x86_64|amd64) a=x86_64;; aarch64|arm64) a=aarch64;; *) exit {PLATFORM_UNSUPPORTED};; esac;\
        case $(uname -s) in Darwin) o=macos;; *) o=linux;; esac;\
        r=${{ORCHBEE_INSTALL_DIR:-$HOME/.local/share/{stem}}};n={stem};;\
        MINGW*|MSYS*|CYGWIN*) o=windows;a=$(uname -m);r=$(cygpath -u ${{ORCHBEE_INSTALL_DIR:-$LOCALAPPDATA/Programs/{folder}}}) || exit {PROGRAM_NOT_FOUND};n={stem}.exe;;\
        *) exit {PLATFORM_UNSUPPORTED};; esac;"
    )
}
/// The `sh` program of a [copy](copy_program) of `version` on macOS, Linux and a Windows MSYS or
/// Cygwin shell: `read` takes the count line byte by byte, `head -c` stops at the count, and the
/// hub sends nothing more before [`READY`], so no byte meant for the helper is read here. The
/// installed release's helper starts with the mask of files the login began with, as the launch
/// line's does, rather than the copy's own. With `remote`, on macOS and Linux, `read` first takes
/// the program with which the remote installs the release itself, which the hub writes once it
/// read the report, so that program and its addresses stay out of the line `cmd.exe` bounds. A
/// Client it could not place is removed, and one `head` could not write because the volume is
/// full, as its message in the C locale says, exits [`DISK_FULL`].
fn copy_posix(version: &str, remote: Option<&RemoteInstall>) -> String {
    let store = posix_store();
    let itself = if remote.is_some() {
        format!("case $o in macos|linux) read -r p || exit {PROGRAM_NOT_FOUND};eval $p;; esac;")
    } else {
        String::new()
    };
    format!(
        "u=$(umask);umask 077;{store}\
        echo {REPORT} $o $a;{itself}read -r s || exit {PROGRAM_NOT_FOUND};\
        [ ${{#s}} -ge 1 ] && [ ${{#s}} -le 10 ] && [ x$(printf %s $s | tr -cd 0-9) = x$s ] || exit {PROGRAM_NOT_FOUND};\
        d=$r/{COPY_FOLDER};mkdir -p $d || exit {PROGRAM_NOT_FOUND};f=$d/$n;rm -f $f.part;\
        e=$(LC_ALL=C head -c $s 2>&1 >$f.part) && [ $(($(wc -c <$f.part))) -eq $s ] && chmod 700 $f.part && mv -f $f.part $f || {{ rm -f $f.part;case $e in *No?space?left*) exit {DISK_FULL};; esac;exit {PROGRAM_NOT_FOUND}; }};\
        echo {READY};$f {LINK_HELPER} || exit $?;\
        c=$r/versions/{version}/$n;[ -f $c ] && [ -x $c ] || exit {PROGRAM_NOT_FOUND};umask $u;exec $c {LINK_HELPER}"
    )
}
/// The remote store folder under `%LOCALAPPDATA%\Programs` and the Client stem the launch line
/// looks for: this build's environment's only. The macOS and Linux store folder under
/// `$HOME/.local/share` is the stem itself. A development or test build never runs the release
/// installation, nor another build's, so a remote without its own reads as not installed.
fn store_names() -> (&'static str, &'static str) {
    if orchbee_local_runtime::is_release() {
        ("Orchbee", orchbee_connection_handshake::RELEASE_ENVIRONMENT)
    } else {
        let stem = orchbee_local_runtime::environment_stem();
        (stem, stem)
    }
}
/// The machine hub's carrier `ssh`: without batch mode and with `StrictHostKeyChecking=ask`, so
/// `ssh` puts every login question to the askpass program the hub sets and refuses a changed host
/// key without asking; it never rewrites `known_hosts` by itself, and forwards and multiplexes
/// nothing. The machine's own `options` follow Orchbee's, so for a setting both name, `ssh`
/// takes Orchbee's.
pub fn carrier_command(ssh: &Path, options: &[String], target: &str, remote: &str) -> Command {
    with_options(
        ssh,
        options,
        target,
        remote,
        ["BatchMode=no", "StrictHostKeyChecking=ask"],
    )
}
/// `ssh` with `policy`, the options every Orchbee `ssh` shares, `own`, and `-- <target> <remote>`.
fn with_options(
    ssh: &Path,
    own: &[String],
    target: &str,
    remote: &str,
    policy: [&str; 2],
) -> Command {
    let mut command = Command::new(ssh);
    command.arg("-T");
    for option in policy.into_iter().chain([
        // OpenSSH 8.5 and later otherwise add and remove a host's keys after a login.
        "UpdateHostKeys=no",
        "ConnectionAttempts=1",
        "ConnectTimeout=10",
        "ServerAliveInterval=5",
        "ServerAliveCountMax=2",
        "ClearAllForwardings=yes",
        "ForwardAgent=no",
        "ForwardX11=no",
        "PermitLocalCommand=no",
        "RemoteCommand=none",
        "ControlMaster=no",
        "ControlPath=none",
    ]) {
        command.args(["-o", option]);
    }
    command.args(own);
    command.args(["--", target, remote]);
    command
}

#[cfg(windows)]
#[path = "machine_ssh/windows.rs"]
mod platform;
#[cfg(not(windows))]
#[path = "machine_ssh/unix.rs"]
mod platform;
pub use platform::{executable, execute};

use orchbee_local_runtime::CommandOutput as Output;

#[cfg(test)]
mod tests;
