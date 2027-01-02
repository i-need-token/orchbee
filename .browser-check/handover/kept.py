"""What a person made in the older version is there after an update, and again after the computer's restart.
Usage: kept.py data <name> <from> <to>

Projects, Workspaces in their order, a worktree, Tabs, split Panels, a child terminal, every name and every setting are read before the
update and compared afterwards; then the new version's commands work on them."""
import json, os, pathlib, re, shutil, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import matrix, ob
from matrix import *  # noqa: F401,F403

GIT = shutil.which("git")
COMPUTER = '[general]\nlanguage = "zh-CN"\n'
SESSION = '''# at night
[appearance]
mode = "dark"
dark_theme = "tokyo-night"

[terminal]
copy_on_select = true # as in my other terminal
font_size = 16
scrollback_bytes = 20000000

[terminal.default_profile]
windows = "plain"
linux = "plain"
macos = "plain"

[[terminal.profiles.windows]]
id = "plain"
name = "Plain"
program = 'C:\\Windows\\System32\\cmd.exe'

[[terminal.profiles.linux]]
id = "plain"
name = "Plain"
program = "/bin/sh"

[[terminal.profiles.macos]]
id = "plain"
name = "Plain"
program = "/bin/sh"

[worktrees]
base = "main"
'''
# What says something about this moment or this run of the Session, not about what the person made.
PASSING = re.compile(r"(?i)(revision|processId|observedAt|updatedAt|generation|sequence|version|elapsed|activity|lastSeen|startedAt|createdAt|epoch|cursor|^sessionId$|^hostTerminalId$)")


# After a restart a terminal starts again when a window shows its Panel, so until then nothing says what runs there.
RUNNING = (r"[tT]erminalId$", r"\.binding$", r"\.reportedAgent\.view$", r"\.terminalObservation\.", r"\.(foregroundC|c)wd(Source)?$", r"\.workerId$", r"^\.terminals", r"\.endedBeforeRestart$")


def git(folder, *argv):
    done = subprocess.run([GIT, "-c", "user.name=Test", "-c", "user.email=test@example.com", *argv], cwd=folder, capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"git {argv}: {done.stderr[:400]}")
    return done.stdout.strip()


def ids(sb, *argv):
    """Runs one command that must succeed and gives back every ID it names."""
    code, doc = sb.doc(*argv, timeout=120)
    if code:
        raise RuntimeError(f"{' '.join(argv[:3])}: exit {code} {json.dumps(doc)[:700]}")
    found = {}

    def walk(value):
        if isinstance(value, dict):
            for key, each in value.items():
                if isinstance(each, str) and key.endswith("Id"):
                    found.setdefault(key, each)
                walk(each)
        elif isinstance(value, list):
            for each in value:
                walk(each)
    walk(doc.get("result"))
    return found


def probe(sb, mode):
    """The arguments that run the probe in `mode`, and how to hold on to it once it runs."""
    n = len(sb.terms) + 1
    record = sb.root / "work" / f"t{n}-{mode}.log"
    launch = [ob.PY, "-I", "-u", "-X", "utf8", str(ob.PROBE), mode, str(record)]
    argv = ["--exec", launch[0]]
    for each in launch[1:]:
        argv += ["--arg", each]

    def hold():
        for _ in range(200):
            if record.exists() and record.stat().st_size:
                break
            time.sleep(0.1)
        pid = int(record.read_text("utf-8").split("\n", 1)[0].split()[1])
        _, listed = sb.doc("terminal", "list")
        known = {t.get("id") for t in sb.terms}
        new = [x for x in (f"terminal:0x{int(t['terminalId'], 16):x}" for t in listed["result"]["terminals"]) if x not in known]
        sb.terms.append({"n": n, "mode": mode, "record": record, "pid": pid, "created": ob.processes()[pid][0], "id": new[0] if len(new) == 1 else None})
    return argv, hold


def picture(sb):
    """Everything the command line says about what the person made."""
    out = {name: sb.doc(*argv)[1].get("result") for name, argv in {
        "projects": ["project", "list"], "workspaces": ["workspace", "list", "--worktrees"], "tabs": ["tab", "list"],
        "panels": ["panel", "list"], "terminals": ["terminal", "list"]}.items()}
    spaces = [w["workspaceId"] for w in rows(out["workspaces"])]
    out["layout"] = {w: sb.doc("workspace", "layout", w)[1].get("result") for w in spaces}
    return out


def rows(result):
    """The one list a list command answers with."""
    return next(v for v in result.values() if isinstance(v, list)) if isinstance(result, dict) else []


def changes(old, new, path=""):
    """Every value of `old` that `new` says otherwise or not at all. What `new` says besides is the newer version's."""
    if PASSING.search(path.rsplit(".", 1)[-1]):
        return
    if isinstance(old, dict) and isinstance(new, dict):
        for key, each in old.items():
            if key not in new:
                if each not in (None, [], {}):
                    yield f"{path}.{key}", each, "(not said any more)"
            else:
                yield from changes(each, new[key], f"{path}.{key}")
    elif isinstance(old, list) and isinstance(new, list):
        if len(old) != len(new):
            yield path, f"{len(old)} entries", f"{len(new)} entries"
        for n, (a, b) in enumerate(zip(old, new)):
            yield from changes(a, b, f"{path}[{n}]")
    elif old != new:
        yield path, old, new


def compare(sb, label, old, new, passing=()):
    """Says what changed; `passing` holds the paths that may."""
    found = [(p, a, b) for p, a, b in changes(old, new) if not any(re.search(x, p) for x in passing)]
    kinds = {}
    for path, a, b in found:
        kinds.setdefault(re.sub(r"\[\d+\]|[0-9a-f]{32}", "[]", path), (path, a, b))
    for path, a, b in list(kinds.values())[:40]:
        sb.say("   -", path, json.dumps(a)[:110], "->", json.dumps(b)[:110])
    sb.say(f"*** {label}:", "LOST" if found else "all there", f"({len(found)} differences)" if found else "")
    return not found


def settings(sb, since):
    """The Session's file is as the person left it, and the computer's file says the same settings."""
    own = (sb.root / "home" / "sessions" / "default" / "config.toml").read_text("utf-8")
    now = (sb.root / "home" / "config.toml").read_text("utf-8")
    wanted = ['language = "zh-CN"', 'mode = "dark"', 'dark_theme = "tokyo-night"', "# at night", "copy_on_select = true # as in my other terminal",
              "font_size = 16", "scrollback_bytes = 20000000", 'id = "plain"', 'base = "main"']
    left = [x for x in wanted if x not in now]
    fine = own == SESSION and (not left or int(sb.active()) < 39)
    code, doc = sb.doc("config", "check")
    sb.say(f"*** settings {since}:", "all there" if fine and code == 0 else "LOST", "" if own == SESSION else "the Session's own file changed", left or "", "" if code == 0 else json.dumps(doc)[:500])
    return fine and code == 0


def data(sb, a, b):
    plain = sb.env
    folder = os.path.dirname(GIT)
    sb.env = lambda **extra: plain(**{"PATH": plain()["PATH"] + os.pathsep + folder, **extra})
    shop = sb.root / "work" / "shop"
    for name in ("web", "api"):
        (shop / name).mkdir(parents=True)
        (shop / name / "readme.md").write_text(f"# {name}\n", "utf-8")
        git(shop / name, "init", "-q", "-b", "main")
        git(shop / name, "add", "readme.md")
        git(shop / name, "commit", "-q", "-m", "first")
    (sb.root / "work" / "notes").mkdir()
    sb.own(sb.root / "work") if hasattr(sb, "own") else None
    sb.install(a)
    own = sb.root / "home" / "sessions" / "default"
    sb.start()
    # Written while it runs, as a person's editor does: the Session has made its private folders by then.
    (own / "config.toml").write_text(SESSION, "utf-8", newline="\n")
    (sb.root / "home" / "config.toml").write_text(COMPUTER, "utf-8", newline="\n")
    if os.name == "posix":
        (own / "config.toml").chmod(0o600)
        (sb.root / "home" / "config.toml").chmod(0o600)
    elif hasattr(sb, "own"):
        sb.own(sb.root / "home")
    time.sleep(2.5)

    project = ids(sb, "project", "create", "--label", "Shop")["projectId"]
    ids(sb, "project", "create", "--label", "Later")
    made = {}
    for label, where, mode, more in (("Front", shop / "web", "echo", ["--project", project]), ("Back", shop / "api", "tick", ["--project", project]),
                                     ("Notes", sb.root / "work" / "notes", "tui", [])):
        argv, hold = probe(sb, mode)
        made[label] = ids(sb, "workspace", "create", "--label", label, "--cwd", str(where), *more, *argv)
        hold()
    front = made["Front"]
    for argv_first, label in ((["tab", "create", "--workspace", front["workspaceId"]], "Tests"),
                              (["panel", "split", front["panelId"], "--direction", "right"], "Logs"),
                              (["panel", "create-terminal", front["panelId"], "--child"], "Helper")):
        argv, hold = probe(sb, "echo")
        made[label] = ids(sb, *argv_first, "--label", label, *argv)
        hold()
    made["Refunds"] = ids(sb, "worktree", "create", "--workspace", front["workspaceId"], "--branch", "refunds", "--label", "Refunds", "--trust-repository")
    ids(sb, "workspace", "move", made["Notes"]["workspaceId"], "--insert-index", "0")
    sb.say(json.dumps(sb.summary()))
    time.sleep(3)
    before = picture(sb)
    time.sleep(1)
    again = picture(sb)
    restless = {re.escape(p) + "$" for p, _, _ in changes(before, again)}
    sb.say("names before:", names(before), "restless:", sorted(restless)[:8])

    since = time.time()
    sb.install(b)
    moved, _ = sb.wait_moved(b, 120)
    time.sleep(3)
    good = compare(sb, "after the update", before, picture(sb), restless)
    good &= settings(sb, "after the update")
    sb.check_programs(since)
    for t in sb.terms:
        sb.say("  input", t["n"], t["mode"], sb.ping(t) if t["id"] and t["mode"] == "echo" else "not asked")

    # The new version's own commands on what the older one made.
    if int(b) > 38:
        both = ids(sb, "worktree", "create", "--workspace", front["workspaceId"], "--repository", str(shop / "web"), "--repository", str(shop / "api"),
                   "--branch", "checkout", "--label", "Checkout", "--trust-repository")
        on = {name: git(shop / name, "branch", "--list", "checkout").strip(" +*") for name in ("web", "api")}
        sb.say("*** one branch in both repositories:", "good" if set(on.values()) == {"checkout"} else "LOST", on)
        good &= set(on.values()) == {"checkout"}
        ids(sb, "worktree", "remove", "--workspace", both["workspaceId"], "--confirm", "--delete-branch", "--trust-repository")
        gone = [git(shop / name, "branch", "--list", "checkout") for name in ("web", "api")]
        sb.say("*** and removed again:", "good" if gone == ["", ""] else "LOST", gone)
        good &= gone == ["", ""]

    # The computer goes off and on. Orchbee saves a change half a second after it was made, so not within that.
    time.sleep(2)
    for _ in range(4):
        for p in sb.mine():
            ob.end_exact(p["pid"], p["created"], sb.root)
        time.sleep(0.5)
    sb.say("off:", json.dumps(sb.summary()))
    sb.start()
    time.sleep(6)
    good &= compare(sb, "after a restart", before, picture(sb), [*restless, *RUNNING])
    good &= settings(sb, "after a restart")
    sb.say("names after:", names(picture(sb)))

    # An old worktree goes the new way.
    ids(sb, "worktree", "remove", "--workspace", made["Refunds"]["workspaceId"], "--confirm", "--delete-branch", "--trust-repository")
    left = git(shop / "web", "branch", "--list", "refunds")
    sb.say("*** the old worktree and its branch are removed:", "good" if not left else "LOST", left)
    good &= not left
    show_events(sb)
    sb.say("RESULT", "clean" if good and moved else "NOT CLEAN")


def names(seen):
    found = []

    def walk(value):
        if isinstance(value, dict):
            for key, each in value.items():
                if key in ("label", "name", "displayName") and isinstance(each, str):
                    found.append(each)
                walk(each)
        elif isinstance(value, list):
            for each in value:
                walk(each)
    for part in ("projects", "workspaces", "tabs", "panels"):
        walk(seen[part])
    return " ".join(dict.fromkeys(found))


if __name__ == "__main__":
    matrix.__dict__.update(data=data)
    matrix.main()
