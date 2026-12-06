//! Defines normalized key identities shared by host decoding, prefix bindings, and help or
//! status labels so matching and display use one canonical form. It owns no input stream,
//! binding registry state, or action execution.

/// The key a host event resolves to. `Enter`, `Tab`, and `Space` are authoring
/// aliases for canonical control chords (`Ctrl+M`, `Ctrl+I`, and literal
/// space); `canonical` folds them so matching never forks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KeyCode {
    Char(char),
    Esc,
    Backspace,
    Delete,
    Insert,
    Home,
    End,
    PageUp,
    PageDown,
    Up,
    Down,
    Left,
    Right,
    F(u8),
    Enter,
    Tab,
    Space,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct Modifiers {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub super_: bool,
}

impl Modifiers {
    pub const NONE: Self = Self {
        ctrl: false,
        alt: false,
        shift: false,
        super_: false,
    };
    pub const CTRL: Self = Self {
        ctrl: true,
        ..Self::NONE
    };

    pub const fn with_ctrl(self) -> Self {
        Self { ctrl: true, ..self }
    }

    pub const fn with_alt(self) -> Self {
        Self { alt: true, ..self }
    }

    pub const fn with_shift(self) -> Self {
        Self {
            shift: true,
            ..self
        }
    }

    pub const fn with_super_(self) -> Self {
        Self {
            super_: true,
            ..self
        }
    }

    const fn without_ctrl(self) -> Self {
        Self {
            ctrl: false,
            ..self
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KeyKind {
    Press,
    Repeat,
    Release,
}

/// One decoded host key event. `kind` is `Press` unless the host protocol
/// reports repeat/release (kitty `CSI u`); legacy decoders only emit `Press`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct KeyEvent {
    pub code: KeyCode,
    pub mods: Modifiers,
    pub kind: KeyKind,
}

impl KeyEvent {
    pub const fn press(code: KeyCode, mods: Modifiers) -> Self {
        Self {
            code,
            mods,
            kind: KeyKind::Press,
        }
    }

    /// The canonical `(code, modifiers)` pair used by binding matching. An
    /// uppercase `Char` folds to lowercase plus Shift; `Enter`/`Tab`/`Space`
    /// fold to their canonical chords. This is the single classification —
    /// modifier supersets stay distinct, so `Ctrl+Shift+X` never matches a
    /// `Ctrl+X` binding.
    pub const fn normalized(self) -> (KeyCode, Modifiers) {
        canonical(self.code, self.mods)
    }
}

/// A normalized key-plus-complete-modifier-set binding. Two bindings match only
/// when their canonical pairs are identical.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Binding {
    pub code: KeyCode,
    pub mods: Modifiers,
}

impl Binding {
    pub const fn new(code: KeyCode, mods: Modifiers) -> Self {
        let (code, mods) = canonical(code, mods);
        Self { code, mods }
    }

    pub const fn matches(&self, event: KeyEvent) -> bool {
        let (code, mods) = event.normalized();
        code_equals(self.code, code) && mods_equal(self.mods, mods)
    }
}

const fn code_equals(left: KeyCode, right: KeyCode) -> bool {
    match (left, right) {
        (KeyCode::Char(left), KeyCode::Char(right)) => left == right,
        (KeyCode::F(left), KeyCode::F(right)) => left == right,
        (KeyCode::Esc, KeyCode::Esc)
        | (KeyCode::Backspace, KeyCode::Backspace)
        | (KeyCode::Delete, KeyCode::Delete)
        | (KeyCode::Insert, KeyCode::Insert)
        | (KeyCode::Home, KeyCode::Home)
        | (KeyCode::End, KeyCode::End)
        | (KeyCode::PageUp, KeyCode::PageUp)
        | (KeyCode::PageDown, KeyCode::PageDown)
        | (KeyCode::Up, KeyCode::Up)
        | (KeyCode::Down, KeyCode::Down)
        | (KeyCode::Left, KeyCode::Left)
        | (KeyCode::Right, KeyCode::Right)
        | (KeyCode::Enter, KeyCode::Enter)
        | (KeyCode::Tab, KeyCode::Tab)
        | (KeyCode::Space, KeyCode::Space) => true,
        _ => false,
    }
}

const fn mods_equal(left: Modifiers, right: Modifiers) -> bool {
    left.ctrl == right.ctrl
        && left.alt == right.alt
        && left.shift == right.shift
        && left.super_ == right.super_
}

const fn canonical(code: KeyCode, mods: Modifiers) -> (KeyCode, Modifiers) {
    match code {
        KeyCode::Enter => (KeyCode::Char('m'), mods.with_ctrl()),
        KeyCode::Tab => (KeyCode::Char('i'), mods.with_ctrl()),
        KeyCode::Space => (KeyCode::Char(' '), mods),
        KeyCode::Char(c) if c.is_ascii_uppercase() => {
            (KeyCode::Char(c.to_ascii_lowercase()), mods.with_shift())
        }
        _ => (code, mods),
    }
}

/// Display style: a Mac keyboard's labels show modifiers as ⌃⌥⇧⌘ with no
/// separators; other keyboards' spell `Ctrl+Alt+Shift+Super+` before the key name.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LabelStyle {
    Apple,
    Other,
}

impl LabelStyle {
    /// The style of this platform's own keyboard, which a native client labels keys for.
    pub const fn for_host() -> Self {
        if cfg!(target_os = "macos") {
            Self::Apple
        } else {
            Self::Other
        }
    }
}

/// The display vocabulary available to a rendered key label. Callers choose
/// this from their already-resolved glyph policy; formatting stays independent
/// from a terminal, renderer, or theme instance.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum KeyLabelGlyphs {
    Unicode,
    #[cfg(any(test, feature = "test-support"))]
    Ascii,
}

/// How one client labels keys: the modifier style of the keyboard it reads and the glyphs its
/// host shows. A native client reads its own platform's keyboard; a browser page reports whether
/// its keyboard is a Mac's.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct KeyLabels {
    pub(crate) style: LabelStyle,
    pub(crate) glyphs: KeyLabelGlyphs,
}

impl KeyLabels {
    /// The label of `binding`.
    pub(crate) fn label(self, binding: &Binding) -> String {
        format_binding_with_glyphs(binding, self.style, self.glyphs)
    }

    /// This platform's own labels in `glyphs`, as a native client shows them.
    #[cfg(test)]
    pub(crate) const fn host(glyphs: KeyLabelGlyphs) -> Self {
        Self {
            style: LabelStyle::for_host(),
            glyphs,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum LetterPresentation {
    EffectiveGesture,
    ConfigurationReport,
}

/// Renders a binding as the key column of help/status text. The named aliases
/// keep their display names: canonical `Ctrl+M` shows `Enter`, `Ctrl+I` shows
/// `Tab`, and bare space shows `Space`; extra modifiers stay explicit
/// (`Shift+Enter`, `Alt+Tab`-style classification never forks).
pub fn format_binding(binding: &Binding, style: LabelStyle) -> String {
    format_binding_with_glyphs(binding, style, KeyLabelGlyphs::Unicode)
}

/// Renders one canonical binding with an explicit glyph vocabulary. ASCII
/// fallback also spells Apple modifiers so the result contains no private
/// platform or arrow glyphs.
pub fn format_binding_with_glyphs(
    binding: &Binding,
    style: LabelStyle,
    glyphs: KeyLabelGlyphs,
) -> String {
    format_binding_with_presentation(binding, style, glyphs, LetterPresentation::EffectiveGesture)
}

/// Renders the stable, platform-independent key vocabulary used by the public
/// Windows configuration report. Interactive labels remain free to describe
/// the effective gesture with explicit Shift and lowercase unshifted letters.
pub fn format_configuration_binding(binding: &Binding) -> String {
    format_binding_with_presentation(
        binding,
        LabelStyle::Other,
        KeyLabelGlyphs::Unicode,
        LetterPresentation::ConfigurationReport,
    )
}

fn format_binding_with_presentation(
    binding: &Binding,
    style: LabelStyle,
    glyphs: KeyLabelGlyphs,
    letters: LetterPresentation,
) -> String {
    let mut mods = binding.mods;
    let name = match binding.code {
        KeyCode::Char('m') if mods.ctrl => {
            mods = mods.without_ctrl();
            "Enter".to_owned()
        }
        KeyCode::Char('i') if mods.ctrl => {
            mods = mods.without_ctrl();
            "Tab".to_owned()
        }
        KeyCode::Char(' ') if mods == Modifiers::NONE => "Space".to_owned(),
        KeyCode::Char(c) => {
            let uppercase = match letters {
                LetterPresentation::EffectiveGesture => mods.shift,
                LetterPresentation::ConfigurationReport => mods != Modifiers::NONE,
            };
            if uppercase && c.is_ascii_alphabetic() {
                c.to_ascii_uppercase().to_string()
            } else {
                c.to_string()
            }
        }
        KeyCode::Esc => "Esc".to_owned(),
        KeyCode::Backspace => "Backspace".to_owned(),
        KeyCode::Delete => "Delete".to_owned(),
        KeyCode::Insert => "Insert".to_owned(),
        KeyCode::Home => "Home".to_owned(),
        KeyCode::End => "End".to_owned(),
        KeyCode::PageUp => "PageUp".to_owned(),
        KeyCode::PageDown => "PageDown".to_owned(),
        KeyCode::Up => match glyphs {
            KeyLabelGlyphs::Unicode => "↑",
            #[cfg(any(test, feature = "test-support"))]
            KeyLabelGlyphs::Ascii => "Up",
        }
        .to_owned(),
        KeyCode::Down => match glyphs {
            KeyLabelGlyphs::Unicode => "↓",
            #[cfg(any(test, feature = "test-support"))]
            KeyLabelGlyphs::Ascii => "Down",
        }
        .to_owned(),
        KeyCode::Left => match glyphs {
            KeyLabelGlyphs::Unicode => "←",
            #[cfg(any(test, feature = "test-support"))]
            KeyLabelGlyphs::Ascii => "Left",
        }
        .to_owned(),
        KeyCode::Right => match glyphs {
            KeyLabelGlyphs::Unicode => "→",
            #[cfg(any(test, feature = "test-support"))]
            KeyLabelGlyphs::Ascii => "Right",
        }
        .to_owned(),
        KeyCode::F(n) => format!("F{n}"),
        // Aliases are canonicalized away in Binding::new; unreachable in
        // practice but keep the formatter total.
        KeyCode::Enter => "Enter".to_owned(),
        KeyCode::Tab => "Tab".to_owned(),
        KeyCode::Space => "Space".to_owned(),
    };
    if style == LabelStyle::Apple && glyphs == KeyLabelGlyphs::Unicode {
        let mut label = String::new();
        if mods.ctrl {
            label.push('⌃');
        }
        if mods.alt {
            label.push('⌥');
        }
        if mods.shift {
            label.push('⇧');
        }
        if mods.super_ {
            label.push('⌘');
        }
        label.push_str(&name);
        label
    } else {
        let mut label = String::new();
        for (set, name) in [
            (mods.ctrl, "Ctrl+"),
            (mods.alt, "Alt+"),
            (mods.shift, "Shift+"),
            (mods.super_, "Super+"),
        ] {
            if set {
                label.push_str(name);
            }
        }
        label.push_str(&name);
        label
    }
}

/// Keep a shared Shift visible once for single-letter alternatives without
/// widening every help row. Mixed modifiers and named keys stay explicit.
pub fn join_key_labels(labels: &[String], style: LabelStyle, separator: &str) -> String {
    let shift = match style {
        LabelStyle::Apple => "⇧",
        LabelStyle::Other => "Shift+",
    };
    let letters = labels
        .iter()
        .map(|label| {
            label.strip_prefix(shift).filter(|key| {
                key.len() == 1 && key.chars().all(|letter| letter.is_ascii_uppercase())
            })
        })
        .collect::<Option<Vec<_>>>();
    if labels.len() > 1
        && let Some(letters) = letters
    {
        return format!("{shift}{}", letters.join(separator));
    }
    labels.join(separator)
}

/// Spells a label written in the `Other` style, such as `Ctrl+b Shift+N`, the way this host shows
/// it with Unicode key glyphs, so a rendering test asserts the effective binding on every
/// platform. ASCII fallback keeps the `Other` spelling everywhere; the key tests pin both styles.
#[cfg(any(test, feature = "test-support"))]
pub fn host_label(other: &str) -> String {
    match LabelStyle::for_host() {
        LabelStyle::Other => other.to_owned(),
        LabelStyle::Apple => other
            .replace("Ctrl+", "⌃")
            .replace("Alt+", "⌥")
            .replace("Shift+", "⇧")
            .replace("Super+", "⌘"),
    }
}

#[cfg(test)]
pub(crate) mod tests;
