use super::*;
use manifest::Manifest;
use orchbee_agent_observation_protocol::AgentReportProvider as Provider;
use orchbee_workbench_protocol::PanelAgentState::{Blocked, Idle, Unknown, Working};
fn input(screen: &str) -> ScreenInput<'_> {
    ScreenInput {
        screen,
        title: "",
        progress: "",
        taken_over: true,
    }
}

#[test]
fn grok_browser_login_blocks_idle_signals_until_the_ready_screen_replaces_it() {
    let engine = ScreenDetector::bundled().unwrap();
    for screen in [
        "Approve in your browser to finish signing in.\n\nWaiting for approval...\nctrl+q  go back",
        "A browser window will open for authentication.\n\nWaiting for login to complete...\nctrl+q  go back",
        "Sign in to Grok\nOpen this URL in your browser to approve:\n\nWaiting for approval…",
        // Narrow chrome may wrap the header; the anchored caption and local return hint remain.
        "Approve in your browser to\nfinish signing in.\nWaiting for approval...\nctrl+q  go back",
    ] {
        for title in ["grok", "session - grok", "⠋ grok"] {
            for progress in ["4;0;0", "4;1;-1", ""] {
                let sample = ScreenInput {
                    screen,
                    title,
                    progress,
                    taken_over: true,
                };
                let detected = engine.detect(Some(Provider::Grok), sample).unwrap();
                assert_eq!(detected.state, Blocked, "{sample:?}");
                assert!(detected.visible_blocker && !detected.visible_idle);
                let explanation = engine.explain(Provider::Grok, sample).unwrap();
                assert_eq!(explanation.state, detected.state);
                assert_eq!(
                    explanation.matched_rule.unwrap().id,
                    "browser_login_blocked"
                );
            }
        }
    }
    for (screen, expected) in [
        ("Waiting for approval...", Unknown), // No authentication context.
        ("Waiting for login to complete...", Unknown),
        (
            "Sign in to Grok\nThe transcript says Waiting for approval...",
            Idle,
        ),
        ("Ctrl+.:shortcuts", Idle), // Authentication completed; composer replaces the blocker.
    ] {
        let result = engine
            .detect(
                Some(Provider::Grok),
                ScreenInput {
                    screen,
                    title: "grok",
                    progress: "4;0;0",
                    taken_over: true,
                },
            )
            .unwrap();
        assert_eq!(result.state, expected, "{screen}");
        assert!(!result.visible_blocker);
    }
}

#[test]
fn devin_thinking_footer_is_working_and_missing_evidence_is_unknown() {
    let engine = ScreenDetector::bundled().unwrap();
    for (screen, expected) in [
        (
            ": Thinking · 1s (esc twice to interrupt)\nGuide Devin while it works",
            Working,
        ),
        (": Thinking · 1s (esc twice to interrupt)", Working),
        ("  Thinking · 1.5s (esc to interrupt)", Working),
        (
            "This transcript discusses Thinking · 1s (esc twice to interrupt)",
            Unknown,
        ),
        ("Thinking", Unknown),
        ("No current footer", Unknown),
        (
            "❭ Ask Devin to build features, fix bugs, or explain your code",
            Idle,
        ),
        // Sampled rows lose trailing spaces, so a choice that ends its row must still match.
        (
            " ✱ Do you trust the authors of this directory?
   For security, devin should not be run in directories with untrusted content.
 ~/src/app
 ❭ 1 Yes, trust
   2 No, exit
 ↑↓ select · ↵ confirm · esc cancel",
            Blocked,
        ),
        // A first-run choice must be answered before Devin proceeds; the question alone is not one.
        (
            "3    }
Detected light theme but configured for dark. Switch?
❭ 1 Yes, switch theme
  2 No, keep current
  3 Yes, always auto-detect
  4 No, don't ask again
↑↓ select · ↵ confirm",
            Blocked,
        ),
        (
            "The log says: Detected light theme but configured for dark. Switch?",
            Unknown,
        ),
    ] {
        let explanation = engine.explain(Provider::Devin, input(screen)).unwrap();
        explanation.validate().unwrap();
        assert_eq!(explanation.state, expected, "{screen}");
        assert_eq!(
            engine
                .detect(Some(Provider::Devin), input(screen))
                .unwrap()
                .state,
            expected
        );
    }
    for state in ["done", "error"] {
        assert!(
            Manifest::parse(
                Provider::Devin,
                &format!(
                    "id='devin'\n[[rules]]\nid='outcome'\nstate='{state}'\ncontains=['finished']"
                )
            )
            .is_err(),
            "screen text cannot claim a reliable {state} outcome"
        );
    }
}
/// Redacted live screens from opencode 2.2.5, pi 1.5.0 and omp 18.16.0. An idle report needs
/// positive composer chrome; busy or question chrome outranks it, and stray words stay unknown.
#[test]
fn opencode_pi_and_omp_report_idle_only_from_live_composer_chrome() {
    const OC_PROMPT: &str = "  ┃\n  ┃  Build · Model Default / OpenCode\n  ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n";
    const PI_EDITOR: &str = "──────────────────────\n\n──────────────────────\n~/src/app\n";
    // Pi 1.5.0 in a new folder, its path replaced.
    const PI_TRUST: &str = concat!(
        "────────────────────────────────────────────────────────────────────────────────\n",
        " Trust project folder?\n",
        " C:\\work\\scratch\n",
        "\n",
        " This allows pi to load .pi settings and resources, install missing project\n",
        " packages, and execute project extensions.\n",
        "\n",
        " → Trust\n",
        "   Trust parent folder (C:\\work)\n",
        "   Trust (this session only)\n",
        "   Do not trust\n",
        "   Do not trust (this session only)\n",
        "\n",
        " ↑↓ navigate  enter select  escape/ctrl+c cancel\n",
        "────────────────────────────────────────────────────────────────────────────────\n",
    );
    const OMP_COMPOSER: &str = "──────────────────────\n❯\n──────────────────────\n";
    let oc_idle = format!("{OC_PROMPT}  ~/src/app        9.2K (5%)  ctrl+p commands    ~/src/app");
    let oc_home = format!(
        "  ┃  Ask anything… \"Fix broken tests\"\n{OC_PROMPT}  ~/src/app    shift+tab agents  ctrl+p commands\n                    2.2.5"
    );
    let oc_busy = format!("{OC_PROMPT}   ■■■⬝⬝⬝⬝⬝ esc interrupt       8.4K (4%)  ctrl+p commands");
    let oc_busy_hint = format!("{OC_PROMPT}   esc interrupt       8.4K (4%)  ctrl+p commands");
    let oc_question = "  ┃  Questions\n  ┃  Pick one\n  ┃  ↑↓ select  enter submit  esc dismiss\n  ~/src/app   ctrl+p commands";
    let pi_idle = format!("{PI_EDITOR}0.0%/0 (auto)                              no-model");
    let pi_model =
        format!("{PI_EDITOR}↑1.2k ↓340 $0.004 4.5%/200k (auto)     model • thinking off");
    let pi_busy = format!("── ⠋ Working ─────────\n\n{PI_EDITOR}?/200k (auto)    model");
    let pi_shell = format!(
        "$ ping localhost\n ⠙ Running... (escape/ctrl+c to cancel)\n{PI_EDITOR}0.0%/0 (auto)    no-model"
    );
    let omp_idle = format!("{OMP_COMPOSER} π · ◒ Model · 🗑 src\\app · ◫ 4.2%/200K ⟲");
    let omp_busy =
        format!("  ⎋ Working…\n{OMP_COMPOSER} ⠴ 0s · ◒ Model · 🗑 src\\app · ◫ 4.1%/200K ⟲");
    let omp_shell = format!(
        "$ ping localhost\n─── ⣾ Running… (⎋ to cancel) ─────\n{OMP_COMPOSER} π · ◒ Model · 🗑 src\\app"
    );
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, screen, title, expected) in [
        (Provider::OpenCode, oc_idle.as_str(), "OC | session", Idle),
        (Provider::OpenCode, &oc_home, "OpenCode", Idle),
        (Provider::OpenCode, &oc_busy, "OC | session", Working),
        (Provider::OpenCode, &oc_busy_hint, "OC | session", Working),
        (Provider::OpenCode, oc_question, "OC | session", Blocked),
        (
            Provider::OpenCode,
            "the docs say ctrl+p commands",
            "",
            Unknown,
        ),
        (Provider::OpenCode, OC_PROMPT, "", Unknown), // Footer clipped away.
        (Provider::Pi, &pi_idle, "π - app", Idle),
        (Provider::Pi, &pi_model, "π - app", Idle),
        (Provider::Pi, &pi_busy, "π - app", Working),
        (Provider::Pi, &pi_shell, "π - app", Working),
        (Provider::Pi, "context 0.0%/0 (auto)", "π - app", Unknown),
        (Provider::Pi, PI_TRUST, "pi", Blocked),
        (Provider::Pi, "Trust project folder?", "pi", Unknown),
        (Provider::Omp, "", "π > app", Idle),
        (Provider::Omp, "", "π ⠋ app", Working),
        (Provider::Omp, "", "π : app", Working),
        (Provider::Omp, &omp_idle, "π ! app", Blocked),
        (Provider::Omp, "", "π: app", Unknown), // Title animation disabled.
        (Provider::Omp, &omp_idle, "", Idle),
        (Provider::Omp, &omp_idle, "π ⠙ app", Working),
        (Provider::Omp, &omp_busy, "π > app", Working), // Title lags the screen.
        (Provider::Omp, &omp_shell, "π > app", Working),
        (Provider::Omp, "a π · in the transcript", "", Unknown),
    ] {
        let sample = ScreenInput {
            screen,
            title,
            progress: "4;0;0",
            taken_over: true,
        };
        let explanation = engine.explain(provider, sample).unwrap();
        assert_eq!(
            explanation.state, expected,
            "{provider:?} {title:?}\n{screen}"
        );
        assert_eq!(
            engine.detect(Some(provider), sample).unwrap().state,
            expected
        );
    }
}
/// Redacted live opencode 2.2.5 screens. The input area starts at the prompt box's top bar row,
/// so the answer stays above it and the box, status and footer rows below it are the area;
/// transcript boxes without the bottom edge and a question in place of the box leave it unknown.
#[test]
fn opencode_input_area_starts_at_the_live_prompt_box() {
    const BOX: &str = "  ┃\n  ┃\n  ┃\n  ┃  Build · Model Default / OpenCode\n  ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n  ~/src/app        shift+tab agents  ctrl+p commands";
    let transcript = " • New session                   +\n\n  ┃\n  ┃  Count slowly from 1 to 40, one number per line.\n  ┃\n\n     Error: ECONNREFUSED: Unable to connect.\n\n     Build · Model Default · 1m 18s\n";
    let blank = "\n".repeat(25);
    let answer = format!("{transcript}{blank}{BOX}");
    let logo = "\n".repeat(15);
    let home = format!(
        "{logo}  /update to install v2.2.7\n\n  ┃\n  ┃  Ask anything… \"Fix a TODO\"\n{BOX}\n\n                    2.2.5"
    );
    let engine = ScreenDetector::bundled().unwrap();
    let row = |provider, screen: &str| engine.input_row(provider, input(screen));
    let rows = |text: &str| Some(u16::try_from(text.lines().count()).unwrap());
    assert_eq!(
        row(Provider::OpenCode, &answer),
        rows(&format!("{transcript}{blank}"))
    );
    assert_eq!(
        row(Provider::OpenCode, &home),
        rows(&format!("{logo}  /update to install v2.2.7\n\n"))
    );
    let question = "  ┃  Questions\n  ┃  Pick one\n  ┃  ↑↓ select  enter submit  esc dismiss\n  ~/src/app   ctrl+p commands";
    for (provider, screen) in [
        (Provider::OpenCode, transcript),
        (Provider::OpenCode, question),
        (Provider::OpenCode, ""),
        (Provider::Pi, answer.as_str()),
    ] {
        assert_eq!(row(provider, screen), None, "{provider:?}\n{screen}");
    }
}
/// Redacted Windows screens from atomcode 5.2.6, mimo 0.1.16, reasonix, snow 0.9.15, mcode 0.7.6,
/// mothx 1.3.108, prime-agent 0.10.2, jcode 0.99.1, codebuddy 2.182.0, command-code, deveco
/// 0.3.0, gemini 0.67.0 and 0.68.0, kilo 7.8.27, openclaw 2026.11, kimi 2.5.3 and the Hermes TUI. Busy chrome outranks the composer that stays on screen, a startup question blocks only
/// while its live choices or empty answer row are shown, and stray words stay unknown.
#[test]
fn new_provider_rules_follow_redacted_windows_captures() {
    use Provider as P;
    const ATOM: &str = "─────────\n❯\n─────────\nmodel │ app │ 27.2K/1M tok (3%)";
    const MIMO_BOX: &str = "  ┃\n  ┃  Build · Model\n  ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n";
    const TRUST: &str = "│  Once trusted, the Agent can read, edit, and execute files.\n│\n◆\n│  ● Yes, I trust this folder\n│  ○ No, exit\n└";
    const RX: &str = "─────────\n ❯\n─────────\n";
    const SNOW: &str = " ─────────\n ❯ Ask me anything about coding... New line: Alt+Enter / Ctrl+Enter\n ─────────\n\n § default | ⏱ 0 tok/s";
    const MC: &str =
        "   ─────────\n ›  Ask Mcode to do anything\n   ─────────\n\n app │ Auto │ ✦ Model";
    const MOTH: &str = "▄▄▄▄▄▄▄▄▄▄▄▄\n Type a message...\n 🚀 YOLO | Model | …\n";
    const PRIME: &str = "        Collapsed mode (Ctrl+O to expand)\n >\n← manage        model · 0 (0%)\n─────────\n ◆ 0 subagents  ·  ◷ 0 heartbeats  ·  ▸ 0 shells";
    const JC_FOOT: &str = " C:\\Users\\example\\src\\app 0% Model";
    const DOUBAO_FOOT: &str = "─────────\n  Auto · Medium · C:\\Users\\example\\workspace";
    let doubao_box = format!("─────────\n❯  Ask Doubao to do anything\n{DOUBAO_FOOT}");
    let doubao_idle = format!("◆ Done.\n{doubao_box}");
    // The row directly above the composer.
    let doubao_turn =
        |row: &str| format!("▍ Delete sample.txt.\n◇ Processing\n{row}\n{doubao_box}");
    let doubao_draft = format!(
        "◆ Done.\n─────────\n❯ Summarise the notes in this folder and list the open\n  questions at the end.\n{DOUBAO_FOOT}\n\n  Loading agents… · Ctrl+T view agents"
    );
    let doubao_loading = "─────────\n❯  Ask Doubao to do anything\n─────────\n  ⠋ Loading… · You can type; sending is paused";
    // Doubao's stray `(null)` lines, printed at the cursor soon after it starts.
    let doubao_stray = "─────────\n❯ (null)oubao to do anything\n(null)─────────\n  Auto · Medium · C:\\Users\\example\\workspace";
    let doubao_agents = "\n\n  1 active agent · Ctrl+T view agents\n  ◇ Reviewer · Running";
    let doubao_panel = |hint: &str| {
        format!(
            "◇ Processing\n◇ 等待用户回复\n─────────\n  (required) Tea or coffee?\n❯ ( ) Tea\n  ( ) Coffee\n  Submit\n  Skip\n  Reject and stop\n{hint}{doubao_agents}"
        )
    };
    let doubao_update = "检测到豆包 CLI 有可用的新版本：2.40.2 -> 2.41.0。\n是否现在更新？[Y/N]";
    let doubao_close = "检测到豆包 CLI 有可用的新版本：2.40.2 -> 2.41.0。\n检测到豆包 CLI 正在运行。继续更新会退出旧实例，并中断其中的任务。输入 Y 确认更新\n，或输入 N 取消更新。";
    let atom_idle = format!("✻ Done 02:19 · 10.9s · 1 rounds · 0 tools\n{ATOM}");
    let atom_busy = format!("⠧ waiting for the model （0s elapsed）\n{ATOM}");
    let mimo_idle = format!(
        "{MIMO_BOX}   27.6K/900K (3%) · $0.00  tab switch   ctrl+p        @ attach     $ subagent/\n                            mode         settings      file                   commands"
    );
    let mimo_busy = format!(
        "{MIMO_BOX}           ∙·˙∙·🛸  esc         27.6K/900K (3%) · $0.00  tab switch mode ctrl+p settings\n                    interrupt"
    );
    let rx_tail = " MODEL model   EFFORT auto\n ─────────\n CTX 5.9K (0%)  COMPACT 90%";
    let rx_idle = format!("{RX}  Ask  · ready · Shift+Tab read-only/ask/auto/YOLO/plan\n{rx_tail}");
    let rx_busy =
        format!("  ⣻ working · 0s\n{RX}  Ask  · Shift+Tab read-only/ask/auto/YOLO/plan\n{rx_tail}");
    let snow_idle = format!(" └─ AI finished at 02:23:18 (10s)\n{SNOW}");
    let snow_busy = format!(
        " ✼ Thinking...( model · 3s · awaiting response...)\n   └─ tips: Type / to view all commands\n{SNOW}"
    );
    let snow_approval = " │ [Tool Confirmation]\n │ Tool: terminal-execute\n │ Select action:\n │ ❯ Approve (once)\n │   Reject with reply\n ╰─────────╯";
    let snow_reply = " │ [Tool Confirmation]\n │ Select action:\n │ Enter rejection reason:\n │ >\n │ Press Enter to submit\n ╰─────────╯";
    let mc_idle = format!("   Message · Enter send · Shift+Enter newline\n{MC}");
    let mc_loading = format!("   ⠸ Loading · Alt+Enter queue · Esc stop\n{MC}");
    let mc_running = format!("   ⠴ Running 11s · Alt+Enter queue · Esc stop\n{MC}");
    let jc_idle = format!(" ~\\src\\app\n\n1>\n{JC_FOOT}");
    let jc_busy = format!(" 1› Count to forty\n⠦ sending context… 2s · https\n2…\n{JC_FOOT}");
    let jc_question =
        "│    [y] Set up   [n] Not now   [d] Don't ask again        │\n└──────────┘\n  >";
    // Gemini CLI 0.67 folder trust box; the marker moves with the selection.
    let gemini_trust = |first: &str, last: &str| {
        format!(
            " ╭─────────╮\n │                                        │\n │ Do you trust the files in this folder? │\n │                                        │\n │ Trusting a folder allows Gemini CLI to load its local configurations, inc… │\n │ custom commands, hooks, MCP servers, agent skills, and settings. These │\n │                                        │\n │ {first} 1. Trust folder (app)                │\n │   2. Trust parent folder (src)         │\n │ {last} 3. Don't trust                       │\n │                                        │\n ╰─────────╯"
        )
    };
    let gemini_trust_first = gemini_trust("●", " ");
    let gemini_trust_last = gemini_trust(" ", "●");
    let gemini_idle = "ℹ Do you trust the files in this folder?\n  1. Trust folder (app)\n\n ╭─────────╮\n │ >   Type your message or @path/to/file │\n ╰─────────╯\n ~\\src\\app      no sandbox      model";
    // The answered box stays above the restart line, the banner and the new composer: it no longer
    // blocks, and the composer below it is idle.
    let gemini_composer = "─────────\n Shift+Tab to accept edits      2 skills\n▄▄▄▄▄▄▄▄▄\n > list the files\n▀▀▀▀▀▀▀▀▀\n ~\\src\\app      no sandbox      model";
    let gemini_trusted = format!(
        "{gemini_trust_first}\n\n Gemini CLI is restarting to apply the trust changes...\n\n ▝▜▄     Gemini CLI v0.68.0\n ▝▀\n\n{gemini_composer}"
    );
    let gemini_trusted_later = format!("{gemini_trust_first}\n\n ▝▀\n\n{gemini_composer}");
    // Gemini CLI 0.68 composer and footer; typed text replaces the placeholder and the shortcut hint.
    let gemini_foot = " workspace (/directory)      sandbox         /model\n ~\\src\\app                  no sandbox      model";
    let gemini_live = |above: &str, input: &str| {
        format!(
            "{above}\n─────────\n Shift+Tab to accept edits      2 skills\n▄▄▄▄▄▄▄▄▄\n > {input}\n▀▀▀▀▀▀▀▀▀\n{gemini_foot}"
        )
    };
    let gemini_ready = gemini_live(
        "                 ? for shortcuts",
        "  Type your message or @path/to/file",
    );
    let gemini_typed = gemini_live("", "abc");
    let gemini_footer_hidden = gemini_ready.strip_suffix(gemini_foot).unwrap().trim_end();
    let gemini_ready_after_trust = format!(
        "{gemini_trust_first}\n\n Gemini CLI is restarting to apply the trust changes...\n\n ▝▜▄     Gemini CLI v0.68.0\n ▝▀\n\n{gemini_ready}"
    );
    let gemini_busy = gemini_live(" ⠏ Thinking... (esc to cancel, 3s)", "abc");
    // Kilo CLI 7.8.27 start screen: the prompt box sits mid-screen, above a notice and a tip.
    let kilo_box = |input: &str| {
        format!(
            "       ┃\n       ┃  {input}\n       ┃\n       ┃  Code  · Model\n       ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n"
        )
    };
    let kilo_tail = "\n        ● Tip Use /editor or ctrl+x e to compose messages in your external editor\n\n  ~\\src\\app                          7.8.27";
    let kilo_home = format!(
        "{}                    tab agents  ctrl+p commands\n\n       ● Move your opencode configuration\n         Kilo no longer falls back to opencode configuration.\n{kilo_tail}",
        kilo_box("Ask anything... \"Fix broken tests\"")
    );
    let kilo_typed = format!(
        "{}                    tab agents  ctrl+p commands\n{kilo_tail}",
        kilo_box("abc")
    );
    let kilo_busy = format!(
        "{}       esc interrupt        tab agents  ctrl+p commands\n{kilo_tail}",
        kilo_box("abc")
    );
    let kilo_retry = format!(
        "{}   ⬝[Provider] The model is temporarily rate-limited upstream. ... (\n    expand) [retrying attempt #1]",
        kilo_box("")
    );
    let kilo_after_retry = format!("{kilo_retry}\n{kilo_typed}");
    let kilo_menu = format!(
        "                   Commands                      esc\n       ┃  Ask a    Suggested\n       ╹▀▀▀▀▀▀▀    System                        ▀▀▀▀▀▀▀\n                   Hide tips         ctrl+x h    ommands\n       ● Move y    Reload Reload config, skills, agents, and commands f\n{kilo_tail}"
    );
    let kilo_clipped = kilo_box("abc");
    // OpenClaw 2026.11 local TUI: the status line sits right above the agent line and the composer.
    let claw = |chat: &str, status: &str, agent: &str, below: &str| {
        format!(
            " openclaw tui - local embedded - agent main - session main\n\n session agent:main:main\n\n{chat}\n {status}\n {agent}\n─────────\n{below}\n─────────"
        )
    };
    let claw_agent =
        "agent main | session main | model medium | deliver:off |\n tokens 15k/1.0m (1%)";
    let claw_idle = claw("Reply line.", "local ready | idle", claw_agent, "");
    let claw_typed = claw(
        "Reply line.",
        "local ready | idle",
        claw_agent,
        "Count from 1 to 3.",
    );
    let claw_menu = format!(
        "{}\n→ exit        Exit the TUI",
        claw("Reply line.", "local ready | idle", claw_agent, "/exit")
    );
    let claw_retry = claw(
        " session history not ready — wait or retry /session",
        "local ready | idle",
        "agent main | session main | unknown | deliver:off | tokens ?",
        "Count from 1 to 3.",
    );
    let claw_start = claw(
        "Count from 1 to 3.",
        "⠼ bamboozling… • 0s | local ready",
        claw_agent,
        "",
    );
    let claw_stream = claw(
        " local ready | idle\n1. Reply line.",
        "⠸ streaming • 3s | local ready",
        claw_agent,
        "",
    );
    let claw_narrow = claw(
        "Reply line.",
        "⠹ streaming • 1m 4s | local ready",
        "agent main | session main |\n model medium | deliver:off\n | tokens 15k/1.0m (1%)",
        "",
    );
    // Kimi Code 2.5.3 mid-answer: the status word ends with an ellipsis character.
    let kimi_busy = |status: &str| {
        format!(
            "   12 — Twelve strokes of the clock.\n   13\n\n  ⠋ {status} · Tip: /tasks to check progress and status for background tasks\n ╭─────────╮\n │ >       │\n ╰─────────╯\n model thinking: high  ~\\src\\app\n                              context: 0% (0/977k)"
        )
    };
    // MiMo Code 0.1.16 start screen: stars twinkle and a shooting star of braille dots crosses the
    // rows around the centred prompt box.
    const MIMO_STARS: &str = "\n                 ✧\n\n    ● Tip Press Tab or Shift+Tab to cycle between Build and Plan agents\n\n                                                      ✦\n                                    ✧\n  ✦\n\n                                                   ✶                         ✧\n";
    const MIMO_SHOOTING_STAR: &str = "\n                 ✧\n                    ⡠⠖⠁\n    ● Tip Press Tab⠋or Shift+Tab to cycle between Build and Plan agents\n              ⢀⡤⠚⠁\n            ⣠⠖⠉                                       ✦\n         ⣀⠴⠋                                ✧\n  ✦     ⢀⡤⠞⠁\n      ⣠⠖⠉\n   ⣀⠴⠋                                       ✶                         ✧\n ⢀⡤⠞⠁\n⣠⠖⠋";
    let mimo_home = |around: &str| {
        format!(
            "       ┃\n       ┃  Type your message... (type / for commands)            ✶\n       ┃\n       ┃  Build · Model                                ✦\n       ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n        tab switch mode  ctrl+p settings⠔⠋   @ attach file  $ subagent  / commands\n{around}\n  ~\\src\\app                                                 0.1.16"
        )
    };
    // A spinner frame with no dot beside the UFO; the footer's interrupt hint still shows.
    let mimo_busy_bare = format!(
        "{MIMO_BOX}   🛸           esc interrupt                          tab switch mode  ctrl+p settings"
    );
    // Hermes TUI on Windows with a title that carries no state.
    const HERMES_FOOT: &str = " ☤ Model · ctx -- · [░░░░░░░░░░] -- · 1m · ⏱ 1s           ";
    let hermes_busy = format!(
        "─────────\n❯ Count to forty.\n─────────\n── ⠙ Working… · 2s ─────────\n☤ ❯ type to redirect this turn · Tab queues it for after\n─────────────────\n{HERMES_FOOT}enter interrupt · tab queue · ctrl+c stop"
    );
    let hermes_ready = "Welcome to Hermes Agent! Type your message or /help for commands.\n\n─────────────────\n❯ Type / to browse commands, or Ctrl+P for the palette\n─────────────────\n ☤ Model · ctx -- · [░░░░░░░░░░] -- · 23s · ⏲ 0s · …\\src\\app  / commands · @ files · ! shell".to_owned();
    let hermes_done = "─ 16.4s · 10:30 PM\n─────────── Count to forty… ─\n❯ Type / to browse commands, or Ctrl+P for the palette\n─────────────────\n ☤ Model · 14.2K/131.1K · [█░░░░░░░░░] 11% · ◷ 10.7s · ↑ 42 t/s · 1m · ⏲ 15s · ✓ 0s".to_owned();
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, screen, title, expected) in [
        (P::Gemini, gemini_trust_first.as_str(), "", Blocked),
        (P::Gemini, &gemini_trusted, "", Idle), // Answered box is not Blocked; the composer is idle.
        (P::Gemini, &gemini_trusted_later, "", Idle),
        (P::Gemini, &gemini_trust_last, "", Blocked),
        (P::Gemini, gemini_idle, "", Unknown),
        (P::Gemini, &gemini_ready, "◇  Ready (app)", Idle),
        (P::Gemini, &gemini_ready_after_trust, "◇  Ready (app)", Idle),
        (P::Gemini, &gemini_typed, "◇  Ready (app)", Idle),
        (P::Gemini, gemini_footer_hidden, "◇  Ready (app)", Idle),
        (P::Gemini, &gemini_trust_first, "◇  Ready (app)", Blocked), // The title is Ready while the box waits.
        (P::Gemini, &gemini_busy, "◇  Ready (app)", Working),
        (P::Gemini, gemini_foot, "◇  Ready (app)", Unknown), // No composer.
        (P::Kilo, &kilo_home, "Kilo CLI", Idle),
        (P::Kilo, &kilo_typed, "Kilo CLI", Idle),
        (P::Kilo, &kilo_busy, "Kilo CLI", Working),
        (P::Kilo, &kilo_retry, "Kilo CLI", Working),
        (P::Kilo, &kilo_after_retry, "Kilo CLI", Idle),
        (P::Kilo, &kilo_menu, "Kilo CLI", Unknown), // The command list covers the footer.
        (P::Kilo, &kilo_clipped, "Kilo CLI", Unknown), // No footer under the box.
        (P::Kilo, "the docs say ctrl+p commands", "", Unknown),
        (P::AtomCode, atom_idle.as_str(), "🟢 atomcode", Idle),
        (P::AtomCode, &atom_idle, "", Idle),
        (P::AtomCode, &atom_busy, "🟡 Summary", Working),
        (P::AtomCode, &atom_busy, "🟢 Summary", Working), // Title lags.
        (P::AtomCode, "the log says （3s elapsed）", "", Unknown),
        (P::Mimo, &mimo_idle, "MC | Summary", Idle),
        (P::Mimo, &mimo_busy, "MC | Summary", Working),
        (P::Mimo, TRUST, "", Blocked),
        (
            P::Mimo,
            "◇\n│  Yes, I trust this folder\n│\n◆  Workspace trusted.",
            "",
            Unknown,
        ),
        (P::Doubao, &doubao_idle, "", Idle),
        (P::Doubao, &doubao_draft, "", Idle),
        (
            P::Doubao,
            &doubao_turn("✦ Responding… (3s • esc to interrupt)"),
            "",
            Working,
        ),
        (
            P::Doubao,
            &doubao_turn("◇ Thinking… (12s • esc to interrupt) · End to latest"),
            "",
            Working,
        ),
        (P::Doubao, &doubao_turn("◈ Running tool… (8s…"), "", Working), // A narrow pane.
        (
            P::Doubao,
            &doubao_turn("◇ Compacting… (2s • esc to interrupt)"),
            "",
            Working,
        ),
        (P::Doubao, &doubao_turn("◇ Waited… (3s)"), "", Idle), // A step row, not the activity row.
        (P::Doubao, &format!("◆ Done.\n{doubao_stray}"), "", Idle),
        (
            P::Doubao,
            &format!("◇ Processing\n✦ Responding… (3s • esc to interrupt)\n{doubao_stray}"),
            "",
            Working,
        ),
        (P::Doubao, doubao_loading, "", Unknown),
        (
            P::Doubao,
            &format!("{doubao_idle}{doubao_agents}"),
            "",
            Unknown,
        ),
        (
            P::Doubao,
            &doubao_panel("  Ctrl+S submit | Space/Enter select | ↑↓ move\n  Esc skip"),
            "",
            Blocked,
        ),
        (
            P::Doubao,
            &doubao_panel("  ↑↓ navigate | Enter / shortcut confirm | Esc stop"),
            "",
            Blocked,
        ),
        (
            P::Doubao,
            &doubao_panel("  Submitting, waiting for confirmation… | Esc stop"),
            "",
            Unknown,
        ),
        (P::Doubao, doubao_update, "", Blocked),
        (P::Doubao, &format!("{doubao_update} n"), "", Unknown),
        (P::Doubao, doubao_close, "", Blocked),
        (
            P::Doubao,
            "the log says ⋄ Responding… (3s • esc to interrupt)",
            "",
            Unknown,
        ),
        (P::Reasonix, &rx_idle, "", Idle),
        (P::Reasonix, &rx_busy, "", Working),
        (
            P::Reasonix,
            "Allow anonymous CLI usage statistics? [Y/n]:",
            "",
            Blocked,
        ),
        (
            P::Reasonix,
            "Allow anonymous CLI usage statistics? [Y/n]: n\nPS C:\\Users\\example\\src\\app>",
            "",
            Unknown,
        ),
        (P::Snow, &snow_idle, "Snow CLI - Task - snow", Idle),
        (P::Snow, &snow_busy, "Snow CLI - Task - snow", Working),
        (P::Snow, snow_approval, "", Blocked),
        (P::Snow, snow_reply, "", Blocked),
        (
            P::Snow,
            &snow_idle,
            "[ ! ] Action Required - Snow CLI - Task - snow",
            Blocked,
        ),
        (P::Snow, "Thinking...", "Snow CLI - Task - snow", Unknown),
        (P::MinimaxCode, "", "Ready | app | MCode", Idle),
        (P::MinimaxCode, "", "Done | Summary | MCode", Idle),
        (P::MinimaxCode, "", "Stopped | Summary | MCode", Idle),
        (
            P::MinimaxCode,
            &mc_idle,
            "Working | Summary | MCode",
            Working,
        ),
        (P::MinimaxCode, &mc_idle, "", Idle),
        (P::MinimaxCode, &mc_loading, "", Working),
        (
            P::MinimaxCode,
            &mc_running,
            "Done | Summary | MCode",
            Working,
        ),
        (P::MinimaxCode, "", "notes | Ready", Unknown),
        (
            P::Mothx,
            &format!("{MOTH} | Tab:mode Esc:abort Ctrl+O:details"),
            "",
            Idle,
        ),
        (
            P::Mothx,
            &format!("{MOTH} last 9s | Tab:mode Esc:abort"),
            "",
            Idle,
        ),
        (
            P::Mothx,
            &format!("{MOTH} ⠙ <1s · esc to cancel     🔓 No sandbox"),
            "",
            Working,
        ),
        (
            P::Mothx,
            &format!("{MOTH} ⠧ 1m02s · esc to cancel     🔓 No sandbox"),
            "",
            Working,
        ),
        (P::Mothx, "the docs say esc to cancel", "", Unknown),
        (P::Kimi, &kimi_busy("Working…"), "", Working),
        (P::Kimi, &kimi_busy("Thinking…"), "", Working),
        (P::Kimi, &kimi_busy("Working..."), "", Working),
        (P::Kimi, "the log says Working…", "", Unknown),
        (P::Mimo, &mimo_home(MIMO_STARS), "", Idle),
        (P::Mimo, &mimo_home(MIMO_SHOOTING_STAR), "", Idle),
        (P::Mimo, &mimo_busy_bare, "MC | Summary", Working),
        (P::Hermes, &hermes_busy, "", Working),
        (P::Hermes, &hermes_ready, "", Idle),
        (P::Hermes, &hermes_done, "", Idle),
        (P::Hermes, &hermes_ready, "⏳ Hermes", Working), // The title outranks the screen.
        (
            P::Hermes,
            "❯ a prompt quoted in the transcript",
            "",
            Unknown,
        ),
        (
            P::PrimeAgent,
            &format!(" Operation aborted · 3s\n{PRIME}"),
            "",
            Idle,
        ),
        (
            P::PrimeAgent,
            &format!(" ⠇ Writing · 3s · ↓ 109 tokens\n{PRIME}"),
            "",
            Working,
        ),
        (
            P::PrimeAgent,
            " Share agent traces with Prime Intellect?\n\n > Share\n   Not now\n\n You can change this anytime with /traces.",
            "",
            Blocked,
        ),
        (P::Jcode, &jc_idle, "", Idle),
        (P::Jcode, &jc_busy, "", Working),
        (P::Jcode, "", "🌐 jcode/server Client · work ~2s", Working),
        (
            P::Jcode,
            "",
            "🌐 jcode/server Client · last ~1m33s",
            Unknown,
        ),
        (P::Jcode, jc_question, "", Blocked),
        (P::Jcode, &format!("{jc_question} n"), "", Unknown),
        (
            P::CodeBuddy,
            "│ Do you trust the files in this folder?      │\n│   > 1. Trust folder only (app)              │\n│     4. No, exit (escape)                    │\n│ Enter to confirm • Esc to exit              │\n╰─────────╯",
            "",
            Blocked,
        ),
        (
            P::CodeBuddy,
            " Select login method:\n\n ❯ Log in via International Site\n\n (Use ↑↓ to select, Enter to login)",
            "",
            Blocked,
        ),
        (
            P::CommandCode,
            "Sign in to Command Code\n\n⠧ Complete login in your browser...\n│ API Key: Paste your API key... │\n\nAuthorize in browser, or paste API key here\n\nctrl+c to cancel",
            "",
            Blocked,
        ),
        (
            P::CommandCode,
            "Sign in to Command Code\n│ API Key: Paste your API key... │\nctrl+c to cancel\n└  ✘ Authentication cancelled by user.",
            "",
            Unknown,
        ),
        (P::DevEco, TRUST, "", Blocked),
        (
            P::DevEco,
            "   [ ] I have read and agree to the Terms of Use and Privacy Notice\n\n   Space: check · Enter: agree and continue\n\n  ~\\src\\app      0.3.0-stable",
            "",
            Blocked,
        ),
        (P::OpenClaw, &claw_idle, "", Idle),
        (P::OpenClaw, &claw_typed, "", Idle),
        (P::OpenClaw, &claw_menu, "", Idle),
        (P::OpenClaw, &claw_retry, "", Idle), // A refused command leaves the turn idle.
        (P::OpenClaw, &claw_start, "", Working),
        (P::OpenClaw, &claw_stream, "", Working),
        (P::OpenClaw, &claw_narrow, "", Working),
        // No status chrome under the words, and the title carries no state.
        (
            P::OpenClaw,
            " local ready | idle\nmore chat",
            "openclaw",
            Unknown,
        ),
    ] {
        let sample = ScreenInput {
            screen,
            title,
            progress: "",
            taken_over: true,
        };
        let detected = engine.detect(Some(provider), sample).unwrap();
        assert_eq!(detected.state, expected, "{provider:?} {title:?}\n{screen}");
        assert_eq!(detected.visible_blocker, expected == Blocked);
        assert_eq!(engine.explain(provider, sample).unwrap().state, expected);
    }
    // A chat line that repeats OpenClaw's idle status is not its status line.
    let streaming = engine.explain(P::OpenClaw, input(&claw_stream)).unwrap();
    assert!(
        streaming
            .evaluated_rules
            .iter()
            .any(|e| e.rule.id == "ready_status_idle" && !e.matched)
    );
}
/// Redacted Windows screens from Cline 3.x and Command Code 1.88.5. Both keep their composer on
/// screen during a turn, so busy chrome decides: Cline's spinner status at the head of the newest
/// block, wherever streamed text below pushes it, and Command Code's status row right above its
/// composer. A finished or interrupted turn is idle, and a start screen without the composer, such
/// as the shell line that launches the Agent, proves nothing.
#[test]
fn cline_and_command_code_states_follow_redacted_windows_captures() {
    use Provider as P;
    const CLINE_FOOT: &str = "─────────\n❯ Count slowly from 1 to 40.\n─────────\n Model (6,663) $0.00        ○ Plan ● Act (Tab)\n C:\\src\\app\n ⏵⏵ Auto-approve all enabled (Shift+Tab)";
    const CLINE_ECHO: &str = " ❯ Count slowly from 1 to 40.\n\n";
    let cline_home = "               @@@@@@\n\n        What can I do for you?\n\n Use / for slash commands, @ for file mentions, Ctrl+P for menu\n\n─────────\n❯ What can I do for you?\n─────────\n\n Model (0) $0.00        ○ Plan ● Act (Tab)\n C:\\src\\app\n ⏵⏵ Auto-approve all enabled (Shift+Tab)";
    let cline_waiting =
        format!("{CLINE_ECHO} ⠹ Thinking... (esc to cancel)          █\n\n{CLINE_FOOT}");
    // Streamed thinking pushes the spinner more than twenty nonempty rows above the bottom.
    let cline_thinking = format!(
        "{CLINE_ECHO} ⠦ Thinking...\n{}{CLINE_FOOT}",
        "   The user wants me to count slowly.          █\n".repeat(16)
    );
    let cline_answering = format!(
        "{CLINE_ECHO} ▶ Thinking: ...I can answer it directly.\n ⠸ Here's the count:\n   1. One step closer.\n   2. Two hands to build\n{CLINE_FOOT}"
    );
    let cline_done = format!(
        "   39. Thirty-nine — one step away.\n   40. Forty — I did it!\n          █\n{CLINE_FOOT}"
    );
    let cline_stopped = format!(
        "{CLINE_ECHO} ▶ Thinking: ...the user is asking for the same thing.  █\n\n * Here's the count from 1 to 40, with a short sentence  █\n{CLINE_FOOT}"
    );
    let cline_launch = "PS C:\\src\\app> & (Get-Command 'cline' -CommandType Application,ExternalScript -ErrorAction Stop | Select-Object -First 1)";
    const CC_BOX: &str =
        "─────────\n❯ Ask your question...\n─────────\n  ? for shortcuts · taste off (byok)";
    const CC_TRUST: &str = "Do you trust the files in this folder?\n\n❯ 1. Yes, proceed\n  2. No, exit\n↑/↓ to navigate · enter to select · esc to exit";
    const CC_ECHO: &str = "❯ Count slowly from 1 to 40, one number per line, with a short sentence after\n  each number.\n\n";
    let cc_home = format!(
        "   ███████ ███████\n\n# Command Code v1.88.5\n# models: provider/model · provider (byok)\n# ~\\src\\app\n\n{CC_BOX}"
    );
    let cc_status = |above: &str, status: &str| format!("{CC_ECHO}{above} {status}\n{CC_BOX}");
    let cc_started = cc_status("", "☆ Tuning…  esc to interrupt • 0s • ↓ 0");
    let cc_assembling = cc_status("", "✧ Assembling…  esc to interrupt • 3s • ↓ 0");
    let cc_answering = cc_status(
        "  17: Seventeen shades of green fill the forest edge.\n  18: Eighteen wheels\n\n",
        "○ Honing…  esc to interrupt • 8s • ↓ 262",
    );
    let cc_done =
        format!("  40: Forty dreams, all equally wonderful.\n\n✻ Worked for 12s\n\n{CC_BOX}");
    let cc_stopped = format!(
        "{CC_ECHO}  22 — Twenty-two\n\n❯ Interrupted · What should Command Code do instead?\n\n✻ Worked for 3s\n\n{CC_BOX}"
    );
    // Typed text hides the footer.
    let cc_typed = "✻ Worked for 12s\n\n─────────\n❯ Count slowly from 1 to 40, one number per line, with a short sentence after each\n  number.\n─────────";
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, screen, expected) in [
        (P::Cline, cline_home, Idle),
        (P::Cline, &cline_waiting, Working),
        (P::Cline, &cline_thinking, Working),
        (P::Cline, &cline_answering, Working),
        (P::Cline, &cline_done, Idle),
        (P::Cline, &cline_stopped, Idle),
        (P::Cline, cline_launch, Unknown),
        (P::Cline, "the log says ❯ What can I do for you?", Unknown),
        (P::CommandCode, &cc_home, Idle),
        (P::CommandCode, &cc_started, Working),
        (P::CommandCode, &cc_assembling, Working),
        (P::CommandCode, &cc_answering, Working),
        (P::CommandCode, &cc_done, Idle),
        (P::CommandCode, &cc_stopped, Idle),
        (P::CommandCode, cc_typed, Idle),
        (P::CommandCode, CC_TRUST, Blocked),
        (P::CommandCode, &format!("{CC_TRUST}\n\n{CC_BOX}"), Idle),
        (P::CommandCode, "PS C:\\src\\app> command-code", Unknown),
        (
            P::CommandCode,
            &format!("the docs say ✧ Assembling…  esc to interrupt • 3s\n{CC_BOX}"),
            Unknown,
        ),
        (P::CommandCode, "─────────\n❯ Ask your question...", Unknown), // Composer clipped.
    ] {
        let detected = engine.detect(Some(provider), input(screen)).unwrap();
        assert_eq!(detected.state, expected, "{provider:?}\n{screen}");
        assert_eq!(
            engine.explain(provider, input(screen)).unwrap().state,
            expected
        );
    }
}
#[test]
fn claude_status_slot_above_the_prompt_box_follows_live_shapes() {
    const BOX: &str = "────────────────\n❯ \n────────────────";
    let footer = "  ⏵⏵ bypass permissions on (shift+tab to cycle) · /tasks to see subagents";
    let engine = ScreenDetector::bundled().unwrap();
    // The interrupt hint in the footer marks a running turn.
    let turn = format!(
        "● Reading the files.\n\n✻ Zesting… (2s · thinking)\n{BOX}\n  ⏵⏵ bypass permissions on (shift+tab to cycle) · esc to interrupt · ↓ to manage\n"
    );
    // The turn has ended while background agents run; an update notice sits below the Waiting line.
    let waiting = format!(
        "● Summarized the diff.\n\n✻ Waiting for 3 background agents to finish\n  ✓ Update installed · restart to apply\n{BOX}\n{footer}\n  ◯ general-purpose  Summarizing the diff   2m 4s\n"
    );
    // A Waiting line scrolled well above the box is history, not the status slot.
    let stale = format!(
        "✻ Waiting for 4 background agents to finish\nEarlier output one.\nEarlier output two.\nEarlier output three.\nEarlier output four.\n{BOX}\n  ? for shortcuts\n"
    );
    // A finished turn hands over while work it started runs on; an event from that work starts a new turn.
    let monitor = format!(
        "● Sent the two values.\n\n✻ Churned for 20s · done 6:05 AM · 1 monitor still running\n\n{BOX}\n  ⏵⏵ bypass permissions on · 1 monitor · ↓ to manage\n"
    );
    let mcp = format!("✻ Worked for 1m 3s · 2 MCP tasks still running\n{BOX}\n{footer}\n");
    for (screen, expected) in [
        (&turn, Working),
        (&waiting, Working),
        (&stale, Idle),
        (&monitor, Idle),
        (&mcp, Idle),
    ] {
        let detected = engine
            .detect(Some(Provider::Claude), input(screen))
            .unwrap();
        assert_eq!(detected.state, expected, "{screen}");
        assert_eq!(
            engine
                .explain(Provider::Claude, input(screen))
                .unwrap()
                .state,
            expected
        );
    }
}
#[test]
fn kimi_copilot_and_antigravity_follow_real_turn_captures() {
    // Live rows from Kimi Code 2.5.3, GitHub Copilot CLI 1.0.114 and Antigravity CLI 1.5.12 in an empty
    // scratch folder. Paths, account names and model plans are replaced; the rows are otherwise unchanged.
    const KIMI_TRUST: &str = "  Trust this folder?\n  ↑↓ navigate · Enter select · Esc exit\n  C:\\work\\scratch-folder\n   ❯ Trust and continue\n     Exit\n";
    const KIMI_TURN: &str = " ❯ reply with the word ok\n  🌒 · Tip: ask Kimi to schedule tasks, e.g. \"remind me at 5pm\"\n ╭──────────────────────────╮\n │ >                        │\n ╰──────────────────────────╯\n Model name · Plan thinking: high  C:\\work\\project\n                                                           context: 0% (0/977k)\n";
    const KIMI_IDLE: &str = " ❯ reply with the word ok\n ● ok\n ╭──────────────────────────╮\n │ >                        │\n ╰──────────────────────────╯\n Model name · Plan thinking: high  C:\\work\\project\n                                                         context: 2% (15k/977k)\n";
    const COPILOT_TRUST: &str = "│ Confirm folder trust\n│ Do you trust the files in this folder?\n│\n│ ❯ 1. Yes\n│\n│ ↑/↓ to navigate · pgup/pgdn to scroll · enter to select · esc to cancel\n";
    const COPILOT_TURN: &str = " ❯ reply with the word ok                                             07:27\n ~\\work\\scratch  Run on: This computer\n╻▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄\n┃  \n╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n ● Working ctrl+c interrupt                  Model name · Plan\n";
    const COPILOT_IDLE: &str = " ❯ Thought for 1s\n ● ok\n ~\\work\\scratch   Session: credits unavailable\n╻▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄\n┃  \n╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n Interactive · Manual Approval · / commands  Model name · Plan\n";
    const ANTIGRAVITY_TRUST: &str = "Accessing workspace:\n\n  C:\\work\\scratch-folder\n\nDo you trust the contents of this project?\n\nAntigravity CLI requires permission to read, edit, and execute files here.\n\n> Yes, I trust this folder\n  No, exit\n\n  ↑/↓ Navigate · enter Confirm\n";
    const ANTIGRAVITY_TURN: &str = "> reply with the word ok\n⣷  Generating...\n────────────────────────────────────────────────────────────────────────────────\n>\n────────────────────────────────────────────────────────────────────────────────\nesc to cancel                                     auto · Model name · high\nCtx: 0.00% │ Plan: - Wk: 0.00% │ 3P: - Wk: 0.00%\n";
    const ANTIGRAVITY_IDLE: &str = "> reply with the word ok\n▸ Thought for 4s, 217 tokens\n  ok\n────────────────────────────────────────────────────────────────────────────────\n>\n────────────────────────────────────────────────────────────────────────────────\n? for shortcuts                                   auto · Model name · high\nCtx: 1.33% │ Plan: - Wk: 0.00% │ 3P: - Wk: 0.00%\n";
    // Shaped from a reported step list and Herdr's dialog rows rather than captured: a step count beside the spinner,
    // a step list under the prompt box that pushes the footer up, and a question that replaces the prompt box.
    const ANTIGRAVITY_STEP_SPINNER: &str = "> run the build\n⠋ 2/4 steps · Running command...\n────────────────────────────────────────────────────────────────────────────────\n>\n────────────────────────────────────────────────────────────────────────────────\nesc to cancel                                     auto · Model name · high\nCtx: 0.40% │ Plan: - Wk: 0.00% │ 3P: - Wk: 0.00%\n";
    const ANTIGRAVITY_STEP_LIST: &str = "> run the build\n  2/4 steps · Running command...\n────────────────────────────────────────────────────────────────────────────────\n>\n────────────────────────────────────────────────────────────────────────────────\nesc to cancel                                     auto · Model name · high\nCtx: 0.40% │ Plan: - Wk: 0.00% │ 3P: - Wk: 0.00%\n  ✓ Read the build script\n  ✓ Plan the change\n  ● Running command\n  ○ Summarize\n";
    const ANTIGRAVITY_QUESTION: &str = "Which file should change?\n> src/main.rs\n  src/lib.rs\n\n  ↑/↓ Navigate · enter Select · esc Skip\nesc to cancel                                     auto · Model name · high\nCtx: 0.40% │ Plan: - Wk: 0.00% │ 3P: - Wk: 0.00%\n";
    // Antigravity CLI 1.5.16 keeps the composer available while its task footer shows background work.
    const ANTIGRAVITY_BACKGROUND_TASK: &str = concat!(
        "  started\n",
        "────────────────────────────────────────────────────────────────────────────────\n",
        ">\n",
        "────────────────────────────────────────────────────────────────────────────────\n",
        "  ● [03:27:30] ping -n 150 127.0.0.1 running\n",
        "────────────────────────────────────────────────────────────────────────────────\n",
        "? for shortcuts                                   auto · Model name · xhigh · 1 task(s) · /tasks\n",
    );
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, screen, expected) in [
        (Provider::Kimi, KIMI_TRUST, Blocked),
        (Provider::Kimi, KIMI_TURN, Working),
        (Provider::Kimi, KIMI_IDLE, Idle),
        (Provider::Copilot, COPILOT_TRUST, Blocked),
        (Provider::Copilot, COPILOT_TURN, Working),
        (Provider::Copilot, COPILOT_IDLE, Idle),
        (Provider::Antigravity, ANTIGRAVITY_TRUST, Blocked),
        (Provider::Antigravity, ANTIGRAVITY_TURN, Working),
        (Provider::Antigravity, ANTIGRAVITY_IDLE, Idle),
        (Provider::Antigravity, ANTIGRAVITY_STEP_SPINNER, Working),
        (Provider::Antigravity, ANTIGRAVITY_STEP_LIST, Working),
        (Provider::Antigravity, ANTIGRAVITY_QUESTION, Blocked),
        (Provider::Antigravity, ANTIGRAVITY_BACKGROUND_TASK, Working),
    ] {
        let detected = engine.detect(Some(provider), input(screen)).unwrap();
        assert_eq!(detected.state, expected, "{screen}");
        assert_eq!(
            engine.explain(provider, input(screen)).unwrap().state,
            expected
        );
    }
    for (provider, screen, row) in [
        (Provider::Kimi, KIMI_TURN, 2),
        (Provider::Kimi, KIMI_IDLE, 2),
        (Provider::Copilot, COPILOT_TURN, 2),
        (Provider::Copilot, COPILOT_IDLE, 3),
        (Provider::Antigravity, ANTIGRAVITY_TURN, 2),
        (Provider::Antigravity, ANTIGRAVITY_IDLE, 3),
    ] {
        assert_eq!(
            engine.input_row(provider, input(screen)),
            Some(row),
            "{screen}"
        );
    }
}

#[test]
fn qoder_droid_codebuddy_deveco_and_mastracode_follow_real_turn_captures() {
    // Redacted excerpts of live screens from Qoder CLI 1.1.93, Droid v1.6.0, CodeBuddy Code 2.185.0 (the
    // installed package), DevEco Code 0.3.0-stable and Mastra Code v0.49.0, each in an empty scratch folder.
    // Paths, account names and model plans are replaced, and explanatory rows are left out.
    const QODER_TRUST: &str = " Do you trust the files in this folder?\n────────────────────────────────────────\n Please confirm this is your own project or from a trusted source. Once\n trusted, Qoder CLI can read, modify, and execute files here, and will load\n local configurations (commands, hooks, MCP servers, agents, skills, settings).\n\n C:\\work\\scratch\n\n  ❯ 1. Trust folder\n    2. Don't trust and exit\n\n ↑/↓ navigate · Enter select · Esc back\n";
    const QODER_WORKING: &str = " > Run the shell command echo ok and then tell me the output in one word.\n\n ⠏ Generating... (esc to cancel, 4s)                            ? for shortcuts\n────────────────────────────────────────\n Default Shift+Tab to Accept Edits                                    23 skills\n────────────────────────────────────────\n >   Type your message or @path/to/file\n────────────────────────────────────────\n Model name · ctx ░░░░░░░░░░ 2%\n";
    const QODER_IDLE: &str = "                                                                ? for shortcuts\n────────────────────────────────────────\n Default Shift+Tab to Accept Edits                                    23 skills\n────────────────────────────────────────\n >   Type your message or @path/to/file\n────────────────────────────────────────\n Model name · ctx ░░░░░░░░░░ 2%\n";
    const QODER_FRESH: &str = "                Credits exhausted. Use /usage for details or /upgrade for more.\n────────────────────────────────────────────────────────────────────────────────\n Default Shift+Tab to Accept Edits                                    23 skills\n────────────────────────────────────────────────────────────────────────────────\n >   Type your message or @path/to/file\n────────────────────────────────────────────────────────────────────────────────\n Model name · ctx ░░░░░░░░░░ 0%\n";
    const DROID_TRUST: &str = "  Skills (…)  MCPs (0) ✗  Connectors (…)  AGENTS.md ✓\n╭────────────────────────────────────────╮\n│ Trust this folder?                     │\n│ C:\\work\\scratch                        │\n│ Droid will read, edit, and run files   │\n│ in this folder, and load any project   │\n╰────────────────────────────────────────╯\n> 1. Trust this folder\n  2. Exit without trusting\nEnter to confirm · Esc to exit\n";
    const DROID_WORKING: &str = " > Count from 1 to 40, one number per line. Don't use tools.\n ⡄ Thinking...  (Press ESC to stop)\n Auto (Med) · allow reversible comma… Model name (High)\n > Enter to steer · Ctrl+Enter to queue\n? for help\n";
    const DROID_FRESH: &str = " Auto (Med) · allow reversible comma… Model name (High)\n > Try \"Debug why users can't login\"\n? for help\n";
    const DROID_IDLE: &str = "   38\n   39\n   40\n Auto (Med) · allow reversible comma… Model name (High)\n >\n[⏱ 4s] ? for help\n";
    const CODEBUDDY_TRUST: &str = "╭────────────────────────────────────────────╮\n│ Do you trust the files in this folder?     │\n│ C:\\work\\scratch                            │\n│   > 1. Trust folder only (scratch)         │\n│     2. Trust parent folder (scratch/**)    │\n│     4. No, exit (escape)                   │\n│ Enter to confirm • Esc to exit             │\n╰────────────────────────────────────────────╯\n";
    const CODEBUDDY_WORKING: &str = "> Count from 1 to 40, one number per line. Don't use tools.\n✸ Waking… (0s · waiting for model)\n  └ Tip: Use Plan Mode to prepare for a complex request before making changes.\n    Press Shift+Tab twice to enable.\n────────────────────────────────────────\n>\n────────────────────────────────────────\nmodel-name · ← for agents · ? for shortcuts\n";
    const CODEBUDDY_FRESH: &str = "────────────────────────────────────────\n>\n────────────────────────────────────────\nmodel-name · ← for agents · ? for shortcuts\n";
    const CODEBUDDY_IDLE: &str = "  38\n  39\n  40\n✔ Worked for 6s\n────────────────────────────────────────\n>\n────────────────────────────────────────\nmodel-name · ← for agents · ? for shortcuts\n";
    const DEVECO_TRUST: &str = "┌  Accessing workspace:\n│\n│  C:\\work\\scratch\n│\n│  Safety Check: Is this a project you created or one you trust?\n│\n◆\n│  ● Yes, I trust this folder\n│  ○ No, exit\n└\n";
    const DEVECO_STUDIO: &str = "          Configure DevEco Studio Path (Requires version 6.1 or later)\n               > 1. Enter a custom path\n                 2. Skip (DevEco Studio Tools will be unavailable)\n\n                    Use Enter to Select, Up/Down to navigate\n\n  C:\\work\\scratch                        0.3.0-stable\n";
    const DEVECO_FRESH: &str = "┌────────────────────────────────────────────────────────┐\n│ Ask anything... \"Fix broken tests\"                    │\n│                                                        │\n│ Build · Model name magpie                              │\n└────────────────────────────────────────────────────────┘\ntab agents  ctrl+p commands\n\n\n  C:\\work\\scratch                        0.3.0-stable\n";
    const DEVECO_WORKING: &str = "  ┃\n  ┃\n  ┃  Build · Model name magpie\n  ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n   ⬝⬝⬝■■■■■  esc cancel                            tab agents  ctrl+p commands\n";
    const DEVECO_IDLE: &str = "     ▣  Build · Model name · 7.3s                    ▄\n                                                          Jump to earliest ↑\n  ┃\n  ┃  Build · Model name magpie\n  ╹▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n                                           18.7K (2%) · $0.00  ctrl+p commands\n";
    const MASTRACODE_FRESH: &str = "Update available: v0.50.2 (current: v0.49.0). Run /update to update.\n▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄\n →\n▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n build · magpie/example-model · 0/70k 0%\n C:\\work\\scratch\n";
    const MASTRACODE_WORKING: &str = "  Count from 1 to 40, one number per line. Don't use tools.\n • working  1s · esc to interrupt\n▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄\n →\n▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n build · magpie/example-model · 0/70k 0%\n C:\\work\\scratch\n";
    const MASTRACODE_IDLE: &str = "  39\n  40\n▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄\n →\n▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀\n build · magpie/example-model 7s ✓ · 0/70k 0%\n C:\\work\\scratch\n";
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, screen, expected) in [
        (Provider::Qoder, QODER_TRUST, Blocked),
        (Provider::Qoder, QODER_WORKING, Working),
        (Provider::Qoder, QODER_IDLE, Idle),
        (Provider::Qoder, QODER_FRESH, Idle),
        (Provider::Droid, DROID_TRUST, Blocked),
        (Provider::Droid, DROID_WORKING, Working),
        (Provider::Droid, DROID_FRESH, Idle),
        (Provider::Droid, DROID_IDLE, Idle),
        (Provider::CodeBuddy, CODEBUDDY_TRUST, Blocked),
        (Provider::CodeBuddy, CODEBUDDY_WORKING, Working),
        (Provider::CodeBuddy, CODEBUDDY_FRESH, Idle),
        (Provider::CodeBuddy, CODEBUDDY_IDLE, Idle),
        (Provider::DevEco, DEVECO_TRUST, Blocked),
        (Provider::DevEco, DEVECO_STUDIO, Blocked),
        (Provider::DevEco, DEVECO_WORKING, Working),
        (Provider::DevEco, DEVECO_FRESH, Idle),
        (Provider::DevEco, DEVECO_IDLE, Idle),
        (Provider::Mastracode, MASTRACODE_WORKING, Working),
        (Provider::Mastracode, MASTRACODE_FRESH, Idle),
        (Provider::Mastracode, MASTRACODE_IDLE, Idle),
    ] {
        let detected = engine.detect(Some(provider), input(screen)).unwrap();
        assert_eq!(detected.state, expected, "{screen}");
        assert_eq!(
            engine.explain(provider, input(screen)).unwrap().state,
            expected
        );
    }
    for (provider, screen, row) in [
        (Provider::Qoder, QODER_WORKING, 5),
        (Provider::Qoder, QODER_IDLE, 3),
        (Provider::Qoder, QODER_FRESH, 3),
        (Provider::Droid, DROID_WORKING, 2),
        (Provider::Droid, DROID_FRESH, 0),
        (Provider::Droid, DROID_IDLE, 3),
        (Provider::CodeBuddy, CODEBUDDY_WORKING, 4),
        (Provider::CodeBuddy, CODEBUDDY_FRESH, 0),
        (Provider::CodeBuddy, CODEBUDDY_IDLE, 4),
        (Provider::DevEco, DEVECO_WORKING, 0),
        (Provider::DevEco, DEVECO_FRESH, 0),
        (Provider::DevEco, DEVECO_IDLE, 2),
        (Provider::Mastracode, MASTRACODE_WORKING, 2),
        (Provider::Mastracode, MASTRACODE_FRESH, 1),
        (Provider::Mastracode, MASTRACODE_IDLE, 2),
    ] {
        assert_eq!(
            engine.input_row(provider, input(screen)),
            Some(row),
            "{screen}"
        );
    }
}

#[test]
fn qoder_reads_the_same_in_chinese() {
    // The screens of Qoder CLI above, and its question for a permission, in the Chinese words its 1.2.5 program holds
    // for a person who chose them; they are not captures.
    const TRUST: &str = " 你信任此文件夹中的文件吗？\n────────────────────────────────────────\n C:\\work\\scratch\n\n  ❯ 1. 信任文件夹\n    2. 不信任并退出\n\n ↑/↓ 导航 · Enter 选择 · Esc 返回\n";
    const WORKING: &str = " ⠹ 正在生成... （按 esc 取消，4s）                            按 ? 查看快捷键\n────────────────────────────────────────\n >   输入消息或 @path/to/file\n────────────────────────────────────────\n Model name · 上下文 ░░░░░░░░░░ 2%\n";
    const ASKING: &str =
        " ⠏ 正在等待用户确认……\n\n  ❯ 1. Allow once\n    2. Reject and type something\n    3. No\n";
    const IDLE: &str = "                                                                按 ? 查看快捷键\n────────────────────────────────────────\n >   输入消息或 @path/to/file\n────────────────────────────────────────\n Model name · 上下文 ░░░░░░░░░░ 2%\n";
    const FRESH: &str = "────────────────────────────────────────\n >   输入消息或 @path/to/file\n────────────────────────────────────────\n Model name · 上下文 ░░░░░░░░░░ 0%\n";
    let engine = ScreenDetector::bundled().unwrap();
    for (screen, expected) in [
        (TRUST, Blocked),
        (WORKING, Working),
        (ASKING, Blocked),
        (IDLE, Idle),
        (FRESH, Idle),
    ] {
        let detected = engine.detect(Some(Provider::Qoder), input(screen)).unwrap();
        assert_eq!(detected.state, expected, "{screen}");
    }
}

fn one(rules: &str) -> Manifest {
    Manifest::parse(Provider::Codex, &format!("id='codex'\n{rules}")).unwrap()
}

#[test]
fn explanations_evaluate_all_rules_with_original_evidence_and_first_highest_priority() {
    let manifest = one(r#"
version = "2026.09.28.1"
[[rules]]
id = "first"
priority = 10
state = "working"
contains = ["Working"]
all = [{ contains = ["中文"] }]
[[rules]]
id = "equal"
priority = 10
state = "blocked"
regex = ["Working"]
[[rules]]
id = "lower"
priority = 1
state = "idle"
line_regex = ["^Working"]
[[rules]]
id = "absent"
priority = 100
state = "idle"
region = "osc_title"
contains = ["finished"]
"#);
    let screen = format!("Working 中文 {}", "界".repeat(300));
    let explanation = manifest.explain(input(&screen));
    explanation.validate().unwrap();
    assert_eq!(
        explanation.manifest_version.as_deref(),
        Some("2026.09.28.1")
    );
    assert_eq!(explanation.matched_rule.as_ref().unwrap().id, "first");
    assert_eq!(
        explanation
            .evaluated_rules
            .iter()
            .map(|r| r.matched)
            .collect::<Vec<_>>(),
        [true, true, true, false]
    );
    let evidence = &explanation.evaluated_rules[0].evidence;
    assert_eq!(evidence.contains, ["Working"]);
    assert_eq!(evidence.all_count, 1);
    assert_eq!(evidence.region_bytes as usize, screen.len());
    assert_eq!(evidence.region_preview.chars().count(), 243);
    assert!(evidence.region_preview.ends_with("..."));
    assert_eq!(explanation.evaluated_rules[3].evidence.region_bytes, 0);
    let mut invalid = explanation.clone();
    invalid.matched_rule = Some(invalid.evaluated_rules[1].rule.clone());
    assert!(
        invalid.validate().is_err(),
        "equal-priority later rule cannot claim victory"
    );
}

#[test]
fn explain_and_fallback_detection_agree_for_every_provider_and_bounded_input() {
    let engine = ScreenDetector::bundled().unwrap();
    for provider in Provider::ALL {
        for screen in [
            "",
            "Working...",
            "Action Required",
            "Thinking",
            "> prompt",
            "中文 ✦ 完成",
            "Press Enter",
            "tool execution",
        ] {
            for title in ["", "Working...", "⠋"] {
                let input = ScreenInput {
                    screen,
                    title,
                    progress: "4;3;0",
                    taken_over: true,
                };
                let result = engine.detect(Some(provider), input).unwrap();
                let explanation = engine.explain(provider, input).unwrap();
                assert_eq!(
                    (
                        explanation.state,
                        explanation.skip_state_update,
                        explanation.visible_idle,
                        explanation.visible_blocker,
                        explanation.visible_working
                    ),
                    (
                        result.state,
                        result.skip,
                        result.visible_idle,
                        result.visible_blocker,
                        result.visible_working
                    ),
                    "{provider:?}"
                );
            }
        }
    }
    assert!(
        engine
            .explain(Provider::Pi, input(&"x".repeat(64 * 1024 + 1)))
            .is_err()
    );
}
#[test]
fn all_bundled_manifests_compile_and_provider_absence_cannot_infer_identity() {
    let engine = ScreenDetector::bundled().unwrap();
    for provider in Provider::ALL {
        // Letta deliberately ends with a catch-all unknown rule, including the empty screen.
        let expected = if provider == Provider::Letta {
            Detection::fallback(false)
        } else {
            Detection::fallback(true)
        };
        assert_eq!(
            engine.detect(Some(provider), input("")).unwrap(),
            expected,
            "{provider:?}"
        );
    }
    assert_eq!(
        engine
            .detect(None, input("Working... Action Required"))
            .unwrap(),
        Detection::fallback(false)
    );
}
#[test]
fn known_provider_signals_transcript_skip_and_separate_osc_precedence() {
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, screen, title, progress, state, skip) in [
        (Provider::Pi, "Working...", "", "", Working, false),
        (
            Provider::Pi,
            "── ⠋ Working ─────────",
            "",
            "",
            Working,
            false,
        ),
        (Provider::Pi, "ready", "", "", Unknown, false),
        (
            Provider::Doubao,
            "/ T R A N S C R I P T / / /\n▍ Delete sample.txt.\n─────────── 100%\n  ↑↓ scroll | Ctrl+B/Ctrl+F page | Home/End jump\n  q / Esc / Ctrl+O back | ←→ prompts · Read-only",
            "",
            "",
            Unknown,
            true,
        ),
        (
            Provider::Doubao, // A resize cut the position rule short; a stray `(null)` follows.
            "/ T R A N S C R I P T / / /\n▍ Delete sample.txt.\n────────────────────\n  ↑↓ scroll | Ctrl+B/Ctrl+F page | Home/End jump\n  q / Esc / Ctrl+O back | ←→ prompts · Read-only\n(null)",
            "",
            "",
            Unknown,
            true,
        ),
        (
            Provider::Gemini,
            "│ Apply this change",
            "",
            "",
            Blocked,
            false,
        ),
        (Provider::Gemini, "esc to cancel", "", "", Working, false),
        (
            Provider::Codex,
            "arbitrary output",
            "Action Required",
            "",
            Blocked,
            false,
        ),
        (
            Provider::Codex,
            "arbitrary output",
            "⠋ running",
            "",
            Working,
            false,
        ),
        (
            Provider::Codex,
            "arbitrary output",
            "session title",
            "",
            Idle,
            false,
        ),
        (Provider::Codex, "arbitrary output", "", "", Unknown, false),
        (
            Provider::Codex,
            "› question\n↑/↓ to scroll pgup/pgdn to home/end to jump q to quit esc to edit prev",
            "",
            "",
            Unknown,
            true,
        ),
        (
            Provider::Claude,
            "showing detailed transcript ctrl+o to toggle",
            "",
            "",
            Unknown,
            true,
        ),
        (
            Provider::Grok,
            "",
            "Action Required",
            "4;1;-1",
            Blocked,
            false,
        ),
    ] {
        let found = engine
            .detect(
                Some(provider),
                ScreenInput {
                    screen,
                    title,
                    progress,
                    taken_over: true,
                },
            )
            .unwrap();
        assert_eq!(
            (found.state, found.skip),
            (state, skip),
            "{provider:?}: {screen:?} {title:?}"
        );
        if state == Blocked {
            assert!(found.visible_blocker);
        }
    }
}
/// Until its program takes the terminal over, a run shows the shell's title or the one an earlier
/// Agent left, and a terminal in which nothing drew a progress bar reads as one whose bar was
/// cleared. Neither is visible idle, so a program that only prints and ends never reads as ready.
#[test]
fn a_run_is_visibly_idle_only_once_its_program_has_the_terminal() {
    let engine = ScreenDetector::bundled().unwrap();
    for (provider, title) in [
        (Provider::Claude, "\u{2733} Claude Code"),
        (Provider::Codex, "C:\\WINDOWS\\system32\\cmd.exe - codex"),
        (Provider::Codex, "Windows PowerShell"),
        (Provider::Grok, "C:\\WINDOWS\\system32\\cmd.exe - grok"),
    ] {
        for (title, taken_over, idle) in [
            (title, false, false),
            (title, true, true),
            ("", true, false),
        ] {
            let sample = ScreenInput {
                screen: "Installing the version this folder asks for",
                title,
                progress: "4;0;0",
                taken_over,
            };
            let found = engine.detect(Some(provider), sample).unwrap();
            assert_eq!(found.visible_idle, idle, "{provider:?} {sample:?}");
        }
    }
}
#[test]
fn nested_gates_priority_and_line_patterns_follow_declared_semantics() {
    let m = one(r#"
[[rules]]
id='base'
state='idle'
priority=1
contains=['match']
[[rules]]
id='nested'
state='working'
priority=10
contains=['MATCH']
all=[{any=[{regex=['w[io]n']},{contains=['fallback']}]}]
not=[{contains=['blocked']}]
[[rules]]
id='lines'
state='blocked'
priority=20
line_regex=['^exact line$','^another$']
[[rules]]
id='equal-priority-later'
state='unknown'
priority=20
contains=['exact line']
"#);
    for (screen, expected) in [
        ("match win", Working),
        ("MaTcH fallback", Working),
        ("match WIN", Idle),
        ("match win blocked", Idle),
        ("exact line\nanother", Blocked),
        ("prefix exact line\nanother", Unknown),
    ] {
        assert_eq!(m.detect(input(screen)).state, expected, "{screen}");
    }
}
#[test]
fn generated_gate_truth_table_matches_boolean_oracle() {
    let m = one(r#"
[[rules]]
id='boolean'
state='working'
contains=['alpha']
all=[{contains=['beta']}]
any=[{contains=['gamma']},{contains=['delta']}]
not=[{contains=['epsilon'],not=[{contains=['zeta']}]}]
"#);
    for bits in 0..64 {
        let words = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"];
        let screen = words
            .iter()
            .enumerate()
            .filter(|(i, _)| bits & (1 << i) != 0)
            .map(|(_, v)| *v)
            .collect::<Vec<_>>()
            .join(" ");
        let yes =
            bits & 1 != 0 && bits & 2 != 0 && bits & 12 != 0 && (bits & 16 == 0 || bits & 32 != 0);
        assert_eq!(
            m.detect(input(&screen)).state,
            if yes { Working } else { Unknown },
            "bits={bits}"
        );
    }
}
#[test]
fn invalid_manifest_never_becomes_an_executable_ruleset() {
    for content in [
        "id='codex'",
        "id='different'\n[[rules]]\nid='x'\ncontains=['x']",
        "id='codex'\nunknown=1\n[[rules]]\nid='x'\ncontains=['x']",
        "id='codex'\nmin_engine_version=7\n[[rules]]\nid='x'\ncontains=['x']",
        "id='codex'\nmin_engine_version=4\n[[rules]]\nid='x'\ncontains=['x']\nregion='above_prompt_box_non_empty_lines(3)'",
        "id='codex'\n[[rules]]\nid='x'\ncontains=['x']\nregion='above_prompt_box_non_empty_lines(3)'",
        "id='codex'\nmin_engine_version=3\n[input_area]\nanchor='x'\n[[rules]]\nid='x'\ncontains=['x']",
        "id='codex'\n[input_area]\nabove='x'\n[[rules]]\nid='x'\ncontains=['x']",
        "id='codex'\n[input_area]\nanchor='['\n[[rules]]\nid='x'\ncontains=['x']",
        "id='codex'\n[[rules]]\nid=''\ncontains=['x']",
        "id='codex'\n[[rules]]\nid='x'\nnot=[{contains=['x']}]",
        "id='codex'\n[[rules]]\nid='x'\ncontains=['x']\nregion='bogus'",
        "id='codex'\n[[rules]]\nid='x'\nregex=['[']",
        "id='codex'\n[[rules]]\nid='x'\ncontains=['x']\nstate='stopped'",
        "id='codex'\n[[rules]]\nid='x'\ncontains=['x']\nstate='working'\nskip_state_update=true",
        "id='codex'\n[[rules]]\nid='x'\ncontains=['x']\nstate='unknown'\nskip_state_update=true\nvisible_idle=true",
        "id='codex'\nmin_engine_version=2\n[[rules]]\nid='x'\ncontains=['x']\nregion='top_non_empty_lines(3)'",
        "id='codex'\nmin_engine_version=5\n[[rules]]\nid='x'\ncontains=['x']\nregion='program_title'",
    ] {
        assert!(
            Manifest::parse(Provider::Codex, content).is_err(),
            "{content}"
        );
    }
    let long = format!(
        "id='codex'\n[[rules]]\nid='x'\ncontains=['{}']",
        "字".repeat(513)
    );
    assert!(Manifest::parse(Provider::Codex, &long).is_err());
    let mut gate = "{ contains=['x'] }".to_owned();
    for _ in 0..10 {
        gate = format!("{{all=[{gate}]}}");
    }
    assert!(
        Manifest::parse(
            Provider::Codex,
            &format!("id='codex'\n[[rules]]\nid='x'\nall=[{gate}]")
        )
        .is_err()
    );
    let rules = (0..129)
        .map(|i| format!("\n[[rules]]\nid='{i}'\ncontains=['x']"))
        .collect::<String>();
    assert!(Manifest::parse(Provider::Codex, &format!("id='codex'{rules}")).is_err());
}
#[test]
fn input_bounds_reject_whole_sample_and_visibility_matches_state() {
    let engine = ScreenDetector::bundled().unwrap();
    assert!(engine.detect(None, input(&"x".repeat(65536))).is_ok());
    assert!(engine.detect(None, input(&"x".repeat(65537))).is_err());
    assert!(
        engine
            .detect(
                None,
                ScreenInput {
                    screen: "",
                    title: &"x".repeat(4097),
                    progress: "",
                    taken_over: true,
                }
            )
            .is_err()
    );
    assert!(
        engine
            .detect(
                None,
                ScreenInput {
                    screen: "",
                    title: "",
                    progress: &"x".repeat(4097),
                    taken_over: true,
                }
            )
            .is_err()
    );
    let m = one(
        "[[rules]]\nid='x'\ncontains=['x']\nstate='idle'\nvisible_working=true\nvisible_idle=true\nvisible_blocker=true",
    );
    let d = m.detect(input("x"));
    assert!(d.visible_idle);
    assert!(!d.visible_working && !d.visible_blocker);
}
#[test]
fn live_prompt_regions_exclude_stale_responses_and_preserve_utf8_crlf() {
    use regions::Region;
    for eol in ["\n", "\r\n"] {
        let text = ["你好", "• reply", "› question", "answer"].join(eol);
        let i = input(&text);
        for (name, expected) in [
            ("after_last_prompt_marker", "answer".to_owned()),
            (
                "before_current_prompt_marker",
                format!("你好{eol}• reply{eol}"),
            ),
            ("whole_recent_without_current_prompt_marker", String::new()),
            ("current_prompt_block_marker", "• reply".to_owned()),
            (
                "after_current_prompt_block_marker",
                format!("• reply{eol}› question{eol}answer"),
            ),
            ("bottom_lines(2)", format!("› question{eol}answer")),
            ("top_non_empty_lines(1)", format!("你好{eol}")),
        ] {
            assert_eq!(
                Region::parse(name).unwrap().select(i),
                expected,
                "{name} {eol:?}"
            );
        }
        let stale = format!("{text}{eol}✓ result");
        assert_eq!(Region::BeforePrompt.select(input(&stale)), stale);
        assert_eq!(Region::WithoutPrompt.select(input(&stale)), stale);
    }
}
#[test]
fn prompt_boxes_nonempty_regions_and_invalid_region_counts() {
    use regions::Region;
    let text = "old\nlast signal\n───\n\n输入\n────\nfooter\n";
    for (name, expected) in [
        ("prompt_box_body", "\n输入\n"),
        ("above_prompt_box", "old\nlast signal\n"),
        ("last_non_empty_above_prompt_box", "last signal"),
        ("after_last_horizontal_rule", "footer\n"),
        ("bottom_non_empty_lines(2)", "────\nfooter\n"),
        ("bottom_lines(0)", ""),
        ("above_prompt_box_non_empty_lines(1)", "last signal\n"),
        ("above_prompt_box_non_empty_lines(2)", "old\nlast signal\n"),
        ("above_prompt_box_non_empty_lines(9)", "old\nlast signal\n"),
    ] {
        assert_eq!(Region::parse(name).unwrap().select(input(text)), expected);
    }
    for name in [
        "bottom_lines(-1)",
        "bottom_lines(65536)",
        "top_non_empty_lines(0)",
        "top_non_empty_lines(01)",
        "top_non_empty_lines(+2)",
        "above_prompt_box_non_empty_lines(0)",
        "above_prompt_box_non_empty_lines(01)",
        "above_prompt_box_non_empty_lines(+1)",
        "wat",
    ] {
        assert!(Region::parse(name).is_err(), "{name}");
    }
}
