//! What a person types or pastes to name a machine: an address, or a whole `ssh` command. The add
//! forms and `machine add` read both here, into a target the catalog stores and the `ssh` options
//! that decide how the machine is reached. `apps/orchbee/docs/machines.md#addresses-and-commands`
//! owns the rules.

// module-layer: values

/// The longest text read as an address or a command, in bytes.
pub const TEXT_LIMIT: usize = 4_096;
/// The most arguments the options of one machine take, and their bytes together.
const OPTION_ARGUMENTS: usize = 32;
const OPTION_BYTES: usize = 2_048;
const URI: &str = "ssh://";

/// The `-o` keys kept: each decides how the machine is reached or how the login goes.
const KEPT: [&str; 30] = [
    "AddKeysToAgent",
    "AddressFamily",
    "BindAddress",
    "BindInterface",
    "CanonicalDomains",
    "CanonicalizeHostname",
    "CertificateFile",
    "CheckHostIP",
    "Ciphers",
    "Compression",
    "GSSAPIAuthentication",
    "GlobalKnownHostsFile",
    "HostKeyAlgorithms",
    "HostKeyAlias",
    "HostName",
    "IPQoS",
    "IdentitiesOnly",
    "IdentityAgent",
    "IdentityFile",
    "KbdInteractiveAuthentication",
    "KexAlgorithms",
    "MACs",
    "PKCS11Provider",
    "PasswordAuthentication",
    "PreferredAuthentications",
    "ProxyCommand",
    "ProxyJump",
    "PubkeyAcceptedAlgorithms",
    "PubkeyAuthentication",
    "UserKnownHostsFile",
];
/// Kept as [`KEPT`] is, under spellings older OpenSSH releases read.
const KEPT_OLDER: [&str; 5] = [
    "ProxyUseFdpass",
    "PubkeyAcceptedKeyTypes",
    "SecurityKeyProvider",
    "TCPKeepAlive",
    "UseKeychain",
];
/// The `-o` keys left out without a word: Orchbee sets them itself, or a background connection
/// has no use for them.
const UNUSED: [&str; 24] = [
    "BatchMode",
    "ClearAllForwardings",
    "ConnectTimeout",
    "ConnectionAttempts",
    "ControlMaster",
    "ControlPath",
    "ControlPersist",
    "EnableEscapeCommandline",
    "EscapeChar",
    "ExitOnForwardFailure",
    "ForkAfterAuthentication",
    "LocalCommand",
    "LogLevel",
    "NumberOfPasswordPrompts",
    "PermitLocalCommand",
    "RemoteCommand",
    "RequestTTY",
    "ServerAliveCountMax",
    "ServerAliveInterval",
    "SessionType",
    "StdinNull",
    "StrictHostKeyChecking",
    "UpdateHostKeys",
    "VisualHostKey",
];
/// The `-o` keys whose effect a person may count on, which are left out with a word.
const NOTED: [&str; 10] = [
    "DynamicForward",
    "ForwardAgent",
    "ForwardX11",
    "GSSAPIDelegateCredentials",
    "LocalForward",
    "RemoteForward",
    "SendEnv",
    "SetEnv",
    "Tunnel",
    "TunnelDevice",
];
/// The options that can send a connection somewhere else than its target says, as `-o` keys.
const ROUTING: [&str; 8] = [
    "BindAddress",
    "BindInterface",
    "CanonicalDomains",
    "CanonicalizeHostname",
    "HostName",
    "ProxyCommand",
    "ProxyJump",
    "ProxyUseFdpass",
];

/// What the text names.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Address {
    /// As the catalog stores it: `[user@]host`, or `ssh://[user@]host[:port]` where the port is
    /// not 22 or the host is an IPv6 address.
    pub target: String,
    /// The arguments `ssh` takes before the target, such as `-i` and its path.
    pub options: Vec<String>,
    /// What of a command is not kept, though the person may count on it.
    pub left_out: Vec<LeftOut>,
    /// More than a plain address was typed: a command, or a port.
    pub detailed: bool,
}

/// A part of a command that is not kept.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LeftOut {
    /// An option, as `-L` or `-o LocalForward`.
    Option(String),
    /// The command after the address.
    Command,
}

/// Why the text names no machine. Each names at most an option, never the text.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AddressError {
    /// A plain address that is none.
    Address,
    /// Several words that are no `ssh` command.
    NotSsh,
    NoHost,
    /// The host or user name holds characters `ssh` does not take there.
    Host,
    User,
    Password,
    Port,
    /// A quote is left open.
    Quote,
    Unknown(String),
    /// The option's value is missing or unusable.
    Value(String),
    /// The option's path is relative to the folder the command was copied from.
    RelativePath(String),
    TooLong,
}

/// The parts of an address the forms show back, each only if given.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Summary {
    pub host: String,
    pub user: Option<String>,
    pub port: Option<String>,
    pub key: Option<String>,
    pub jump: Option<String>,
}

/// Reads `text`, an address or a whole `ssh` command.
///
/// # Errors
/// What keeps the text from naming a machine.
pub fn parse(text: &str) -> Result<Address, AddressError> {
    let text = text.trim();
    if text.len() > TEXT_LIMIT {
        return Err(AddressError::TooLong);
    }
    // PowerShell's prompt holds a space after `PS`, so it goes before the words are read.
    let text = text
        .strip_prefix("PS ")
        .and_then(|rest| rest.split_once('>'))
        .map_or(text, |(_, command)| command);
    let words = words(text)?;
    let program = words
        .iter()
        .position(|word| is_ssh(word))
        .filter(|&at| at == 0 || is_prompt(&words[at - 1]));
    let arguments = match program {
        Some(at) => &words[at + 1..],
        // A command that runs `ssh` through something else, such as `sudo`.
        None if words.len() > 1 && words.iter().any(|word| is_ssh(word)) => {
            return Err(AddressError::NotSsh);
        }
        None => {
            let prompts = words.iter().take_while(|word| is_prompt(word)).count();
            let rest = &words[prompts..];
            if !rest.iter().any(|word| word.starts_with('-')) {
                return match rest {
                    [address] => plain(address),
                    [] => Err(AddressError::Address),
                    _ => Err(AddressError::NotSsh),
                };
            }
            rest
        }
    };
    let mut read = command(arguments)?;
    read.detailed = true;
    Ok(read)
}

/// The address as it is shown: without the `ssh://` the stored form needs for a port.
#[must_use]
pub fn shown(target: &str) -> &str {
    target.strip_prefix(URI).unwrap_or(target)
}

/// The options as one line, a word that holds spaces in quotes.
#[must_use]
pub fn options_line(options: &[String]) -> String {
    let words: Vec<String> = options
        .iter()
        .map(|word| {
            if word.contains(char::is_whitespace) {
                format!("\"{word}\"")
            } else {
                word.clone()
            }
        })
        .collect();
    words.join(" ")
}

/// Whether `options` are ones this build reads, each as [`parse`] spells it: a stored list that
/// is not takes no connection, since leaving one out could reach another machine.
#[must_use]
pub fn holds(options: &[String]) -> bool {
    let mut arguments = options.to_vec();
    arguments.push("host".to_owned());
    command(&arguments).is_ok_and(|read| {
        read.options == options && read.left_out.is_empty() && read.target == "host"
    })
}

/// Whether one of `options` can send the connection somewhere else than the target says, so a
/// release that would leave it out must not connect at all.
#[must_use]
pub fn routes(options: &[String]) -> bool {
    options
        .windows(2)
        .any(|pair| pair[0] == "-o" && ROUTING.iter().any(|key| value_of(&pair[1], key).is_some()))
        || options
            .iter()
            .any(|word| matches!(word.as_str(), "-J" | "-F" | "-b" | "-B"))
}

/// The target whose host `ssh` names in its questions and `known_hosts`: `HostKeyAlias` or
/// `HostName` where the options give one, otherwise `target` itself.
#[must_use]
pub fn reached(target: &str, options: &[String], alias: bool) -> String {
    let named = |key: &str| {
        options
            .iter()
            .find_map(|word| value_of(word, key))
            .map(str::to_owned)
    };
    if alias && let Some(alias) = named("HostKeyAlias") {
        return alias;
    }
    let Some(host) = named("HostName") else {
        return target.to_owned();
    };
    let port = split_target(target).2;
    let host = bracketed(&host);
    match port {
        Some(port) => format!("{URI}{host}:{port}"),
        None => host,
    }
}

/// What the forms show of `target` and `options`.
#[must_use]
pub fn summary(target: &str, options: &[String]) -> Summary {
    let (user, host, port) = split_target(target);
    let flag = |name: &str| {
        options
            .windows(2)
            .find(|pair| pair[0] == name)
            .map(|pair| pair[1].clone())
    };
    let setting = |key: &str| {
        options
            .iter()
            .find_map(|word| value_of(word, key))
            .map(str::to_owned)
    };
    Summary {
        host: setting("HostName").unwrap_or(host),
        user,
        port,
        key: flag("-i").or_else(|| setting("IdentityFile")),
        jump: flag("-J").or_else(|| setting("ProxyJump")),
    }
}

/// `word`'s value where it is the stored `-o` spelling of `key`.
fn value_of<'a>(word: &'a str, key: &str) -> Option<&'a str> {
    word.strip_prefix(key)?.strip_prefix('=')
}

/// A stored target's user, host and port.
fn split_target(target: &str) -> (Option<String>, String, Option<String>) {
    let authority = shown(target);
    let (user, host) = authority
        .rsplit_once('@')
        .map_or((None, authority), |(user, host)| {
            (Some(user.to_owned()), host)
        });
    let (host, port) = match host.strip_prefix('[') {
        Some(rest) => rest
            .split_once(']')
            .map_or((rest, ""), |(address, port)| (address, port)),
        None => host
            .find(':')
            .map_or((host, ""), |at| (&host[..at], &host[at..])),
    };
    let port = port.strip_prefix(':').map(str::to_owned);
    (user, host.to_owned(), port)
}

fn bracketed(host: &str) -> String {
    if host.parse::<std::net::Ipv6Addr>().is_ok() {
        format!("[{host}]")
    } else {
        host.to_owned()
    }
}

/// The words of `text` as `sh`, PowerShell and `cmd` quote them. A backslash is kept, as in a
/// Windows path, except before a space or a quote; a lone `\`, `^` or backtick, or one that ends a
/// line, continues the line.
fn words(text: &str) -> Result<Vec<String>, AddressError> {
    let mut words = Vec::new();
    let mut word: Option<String> = None;
    let mut characters = text.chars().peekable();
    while let Some(character) = characters.next() {
        match character {
            quote @ ('\'' | '"') => {
                let word = word.get_or_insert_with(String::new);
                loop {
                    let next = characters.next().ok_or(AddressError::Quote)?;
                    if next == quote {
                        // PowerShell and `cmd` write a quote inside quotes twice.
                        if characters.next_if_eq(&quote).is_none() {
                            break;
                        }
                        word.push(quote);
                    } else if quote == '"'
                        && matches!(next, '\\' | '`')
                        && characters.next_if_eq(&'"').is_some()
                    {
                        word.push('"');
                    } else {
                        word.push(next);
                    }
                }
            }
            '\\' | '^' | '`' => {
                let ends = characters
                    .peek()
                    .is_none_or(|next| matches!(next, '\r' | '\n'));
                let lone =
                    word.is_none() && characters.peek().is_none_or(|next| next.is_whitespace());
                if ends || lone {
                    continue;
                }
                let escaped = (character == '\\')
                    .then(|| characters.next_if(|next| matches!(next, ' ' | '"' | '\'')))
                    .flatten();
                word.get_or_insert_with(String::new)
                    .push(escaped.unwrap_or(character));
            }
            space if space.is_whitespace() => words.extend(word.take()),
            other if other.is_control() => return Err(AddressError::Address),
            other => word.get_or_insert_with(String::new).push(other),
        }
    }
    words.extend(word);
    Ok(words)
}

/// Whether `word` runs `ssh`: the program by name or by path, a prompt glued before it aside.
fn is_ssh(word: &str) -> bool {
    let program = word
        .rsplit(['/', '\\', '>', '$'])
        .next()
        .unwrap_or_default();
    program.eq_ignore_ascii_case("ssh") || program.eq_ignore_ascii_case("ssh.exe")
}

/// A shell prompt, or PowerShell's call operator.
fn is_prompt(word: &str) -> bool {
    word == "&" || word.ends_with(['$', '>', '#', '%'])
}

/// An address on its own: what a target takes, and `host:port`.
fn plain(address: &str) -> Result<Address, AddressError> {
    let mut read = Reading::default();
    read.destination(address).map_err(|error| match error {
        AddressError::Password | AddressError::Port => error,
        _ => AddressError::Address,
    })?;
    let port = read.port;
    let target = read.target().map_err(|_| AddressError::Address)?;
    Ok(Address {
        target,
        detailed: port.is_some(),
        ..Address::default()
    })
}

#[derive(Default)]
struct Reading {
    user: Option<String>,
    host: Option<String>,
    port: Option<u16>,
    options: Vec<String>,
    left_out: Vec<LeftOut>,
}

impl Reading {
    /// Takes the destination. A user or port an option named first stands, as for `ssh`.
    fn destination(&mut self, destination: &str) -> Result<(), AddressError> {
        let uri = destination.strip_prefix(URI);
        let authority = uri.map_or(destination, |rest| rest.strip_suffix('/').unwrap_or(rest));
        let (user, host) = authority
            .rsplit_once('@')
            .map_or((None, authority), |(user, host)| (Some(user), host));
        if let Some(user) = user {
            if user.contains(':') {
                return Err(AddressError::Password);
            }
            let user = admitted_user(user)?;
            self.user.get_or_insert(user);
        }
        let (host, port) = if let Some(rest) = host.strip_prefix('[') {
            let (address, port) = rest.split_once(']').ok_or(AddressError::Host)?;
            if address.parse::<std::net::Ipv6Addr>().is_err() {
                return Err(AddressError::Host);
            }
            match port {
                "" => (address, None),
                port => (
                    address,
                    Some(port.strip_prefix(':').ok_or(AddressError::Port)?),
                ),
            }
        } else if host.parse::<std::net::Ipv6Addr>().is_ok() {
            (host, None)
        } else {
            host.split_once(':')
                .map_or((host, None), |(host, port)| (host, Some(port)))
        };
        if host.is_empty() {
            return Err(AddressError::NoHost);
        }
        if let Some(port) = port {
            let port = admitted_port(port)?;
            self.port.get_or_insert(port);
        }
        self.host = Some(host.to_owned());
        Ok(())
    }

    fn target(&self) -> Result<String, AddressError> {
        let host = self.host.as_deref().ok_or(AddressError::NoHost)?;
        let address = bracketed(host);
        let user = self
            .user
            .as_ref()
            .map(|user| format!("{user}@"))
            .unwrap_or_default();
        let target = match self.port.filter(|port| *port != 22) {
            Some(port) => format!("{URI}{user}{address}:{port}"),
            // `ssh` reads brackets only in its URI form.
            None if address != host => format!("{URI}{user}{address}"),
            None => format!("{user}{address}"),
        };
        if valid_target(&target) {
            Ok(target)
        } else {
            Err(AddressError::Host)
        }
    }

    fn keep(&mut self, flag: &str, value: &str) {
        self.options.push(flag.to_owned());
        self.options.push(value.to_owned());
    }

    fn leave_out(&mut self, option: String) {
        let option = LeftOut::Option(option);
        if !self.left_out.contains(&option) {
            self.left_out.push(option);
        }
    }

    /// One flag that takes a value.
    fn flag(&mut self, flag: char, value: &str) -> Result<(), AddressError> {
        let name = format!("-{flag}");
        if value.is_empty() || value.chars().any(char::is_control) {
            return Err(AddressError::Value(name));
        }
        match flag {
            'p' => {
                let port = admitted_port(value)?;
                self.port.get_or_insert(port);
            }
            'l' => {
                let user = admitted_user(value)?;
                self.user.get_or_insert(user);
            }
            'i' | 'F' => {
                admitted_path(&name, value)?;
                self.keep(&name, value);
            }
            'J' => {
                if !value.split(',').all(admitted_jump) {
                    return Err(AddressError::Value(name));
                }
                self.keep(&name, value);
            }
            'b' | 'B' | 'c' | 'm' => {
                if value.starts_with('-') {
                    return Err(AddressError::Value(name));
                }
                self.keep(&name, value);
            }
            'o' => self.setting(value)?,
            'D' | 'L' | 'R' | 'W' | 'w' => self.leave_out(name),
            // Logging, the escape character, a tag and a control socket.
            'E' | 'e' | 'P' | 'S' => {}
            _ => return Err(AddressError::Unknown(name)),
        }
        Ok(())
    }

    /// One `-o` setting, as `Key=value` or `Key value`.
    fn setting(&mut self, setting: &str) -> Result<(), AddressError> {
        let setting = setting.trim();
        let at = setting
            .find(|character: char| character == '=' || character.is_whitespace())
            .unwrap_or(setting.len());
        let (key, rest) = setting.split_at(at);
        let rest = rest.trim_start();
        let value = rest.strip_prefix('=').unwrap_or(rest).trim();
        let known = |keys: &[&'static str]| {
            keys.iter()
                .copied()
                .find(|known| known.eq_ignore_ascii_case(key))
        };
        if value.is_empty() {
            return Err(AddressError::Value(format!("-o {key}")));
        }
        if key.eq_ignore_ascii_case("Port") {
            return self.flag('p', value);
        }
        if key.eq_ignore_ascii_case("User") {
            return self.flag('l', value);
        }
        if let Some(key) = known(&KEPT).or_else(|| known(&KEPT_OLDER)) {
            if matches!(key, "IdentityFile" | "CertificateFile") {
                admitted_path(&format!("-o {key}"), value)?;
            }
            self.options.push("-o".to_owned());
            self.options.push(format!("{key}={value}"));
        } else if let Some(key) = known(&NOTED) {
            if !value.eq_ignore_ascii_case("no") {
                self.leave_out(format!("-o {key}"));
            }
        } else if known(&UNUSED).is_none() {
            return Err(AddressError::Unknown(format!("-o {}", named(key))));
        }
        Ok(())
    }
}

/// The arguments of an `ssh` command.
fn command(arguments: &[String]) -> Result<Address, AddressError> {
    let mut read = Reading::default();
    let mut words = arguments.iter();
    let mut ended = false;
    while let Some(word) = words.next() {
        let flags = word.strip_prefix('-').filter(|flags| !flags.is_empty());
        if !ended && word == "--" {
            ended = true;
        } else if !ended && let Some(flags) = flags {
            if flags.starts_with('-') {
                return Err(AddressError::Unknown(named(word)));
            }
            for (at, flag) in flags.char_indices() {
                match flag {
                    '4' | '6' | 'C' => read.options.push(format!("-{flag}")),
                    // A terminal, verbosity and other things a background connection has no
                    // use for.
                    'a' | 'f' | 'g' | 'k' | 'M' | 'N' | 'n' | 'q' | 's' | 'T' | 't' | 'v' | 'x'
                    | 'y' => {}
                    'A' | 'K' | 'X' | 'Y' => read.leave_out(format!("-{flag}")),
                    'B' | 'b' | 'c' | 'D' | 'E' | 'e' | 'F' | 'i' | 'J' | 'L' | 'l' | 'm' | 'o'
                    | 'P' | 'p' | 'R' | 'S' | 'W' | 'w' => {
                        let joined = &flags[at + flag.len_utf8()..];
                        let value = if joined.is_empty() {
                            words
                                .next()
                                .map(String::as_str)
                                .ok_or_else(|| AddressError::Value(format!("-{flag}")))?
                        } else {
                            joined
                        };
                        read.flag(flag, value)?;
                        break;
                    }
                    _ => return Err(AddressError::Unknown(format!("-{flag}"))),
                }
            }
        } else if read.host.is_none() {
            read.destination(word)?;
        } else {
            read.left_out.push(LeftOut::Command);
            break;
        }
    }
    let target = read.target()?;
    let bytes: usize = read.options.iter().map(String::len).sum();
    if read.options.len() > OPTION_ARGUMENTS || bytes > OPTION_BYTES {
        return Err(AddressError::TooLong);
    }
    Ok(Address {
        target,
        options: read.options,
        left_out: read.left_out,
        detailed: true,
    })
}

/// An option's name as a message repeats it, never longer than a name is.
fn named(name: &str) -> String {
    name.chars()
        .take_while(|character| character.is_ascii_alphanumeric() || *character == '-')
        .take(32)
        .collect()
}

fn admitted_port(port: &str) -> Result<u16, AddressError> {
    port.bytes()
        .all(|byte| byte.is_ascii_digit())
        .then(|| port.parse::<u16>().ok())
        .flatten()
        .filter(|port| *port != 0)
        .ok_or(AddressError::Port)
}

fn admitted_user(user: &str) -> Result<String, AddressError> {
    if valid_target(&format!("{user}@host")) {
        Ok(user.to_owned())
    } else {
        Err(AddressError::User)
    }
}

/// One hop of `-J`, which `ssh` hands to a shell: only what a target takes.
fn admitted_jump(hop: &str) -> bool {
    let mut read = Reading::default();
    read.destination(hop).is_ok() && read.target().is_ok()
}

/// A path `ssh` finds from any folder: absolute, or one it expands itself. The connection runs in
/// the background, so a path relative to the person's folder would name another file or none.
fn admitted_path(option: &str, path: &str) -> Result<(), AddressError> {
    let drive =
        matches!(path.as_bytes(), [letter, b':', b'/' | b'\\', ..] if letter.is_ascii_alphabetic());
    let found = drive
        || path.starts_with(['/', '~'])
        || ["\\\\", "%d", "${"]
            .iter()
            .any(|start| path.starts_with(start))
        || path == "none";
    if found {
        Ok(())
    } else {
        Err(AddressError::RelativePath(option.to_owned()))
    }
}

/// Deliberately admits SSH destinations, never option fragments or passwords.
pub fn valid_target(value: &str) -> bool {
    if value.is_empty() || value.len() > 1024 || !value.is_ascii() {
        return false;
    }
    let (uri, authority) = match value.strip_prefix("ssh://") {
        Some(rest) => (true, rest),
        None => (false, value),
    };
    let host = if let Some((user, host)) = authority.split_once('@') {
        if user.is_empty()
            || user.starts_with('-')
            || !user
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"_.+\\-".contains(&b))
        {
            return false;
        }
        host
    } else {
        authority
    };
    let (host, port) = if let Some(rest) = host.strip_prefix('[') {
        let Some((address, suffix)) = rest.split_once(']') else {
            return false;
        };
        if address.parse::<std::net::Ipv6Addr>().is_err() {
            return false;
        }
        (address, suffix)
    } else {
        let (host, port) = host
            .find(':')
            .map_or((host, ""), |index| (&host[..index], &host[index..]));
        if host.is_empty()
            || host.starts_with('-')
            || !host
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        {
            return false;
        }
        (host, port)
    };
    if host.is_empty() {
        return false;
    }
    if port.is_empty() {
        return true;
    }
    uri && port.strip_prefix(':').is_some_and(|p| {
        !p.is_empty()
            && p.bytes().all(|b| b.is_ascii_digit())
            && p.parse::<u16>().is_ok_and(|n| n != 0)
    })
}
#[cfg(test)]
mod tests;
