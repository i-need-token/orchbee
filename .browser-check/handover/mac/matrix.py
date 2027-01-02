"""Update scenarios, each in its own sandbox. Usage: matrix.py <scenario> <name> [args...]"""

import json
import re
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, __import__("os").path.dirname(__import__("os").path.abspath(__file__)))
import ob

EVENTS = (r"terminal-move|keeper-|\"host-|session-restart|handover|successor|fallback|recover|worker-lost|worker-replaced"
          r"|\"level\":\"(error|warning)\"")


def report(sb, since, target, ok):
    sb.say("status:", sb.brief(sb.status()))
    sb.check_programs(since)
    for t in sb.terms:
        if t["mode"] not in ("noread",):
            sb.say("  input", t["n"], t["mode"], sb.ping(t))
    show_events(sb)
    left = {v: r for v, r in sb.summary().items() if v != f"beta.{target}"}
    sb.say("RESULT", "clean" if ok else "NOT CLEAN", "left of other versions:", json.dumps(left))


def show_events(sb, pattern=EVENTS, limit=60):
    rows = []
    for _, line in sb.events(pattern):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if 'time' not in d or 'role' not in d:
            continue
        rows.append(f"{d['time'][14:23]} {d['level'][:4]} {d['role']}#{d['pid']} {d['event']} {json.dumps(d['fields'])[:230]}")
    for row in rows[-limit:]:
        sb.say("   ev", row)


def update(sb, a, b, modes, timeout=150, before=None):
    sb.install(a)
    sb.start()
    for mode in modes:
        sb.open(*mode.split("=", 1))
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    if before:
        before(sb)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, timeout)
    report(sb, since, b, ok)
    return ok


def plain(sb, a, b, modes="echo,tick,tui,child", timeout="120"):
    update(sb, a, b, modes.split(","), int(timeout))


def restart(sb, a, b, modes="echo,tick,tui,child", timeout="50"):
    """Activates b, then has a person run the new version's `server restart`."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    began = time.time()
    # As a window or a plain console starts it: outside every Job, unlike this harness's shell.
    ob.outside_job(sb.env(), [str(sb.client()), "server", "restart"], sb.root / "work")
    while time.time() - began < 60 and not sb.events(r'"event":"server-restart-finished"'):
        time.sleep(0.2)
    ended = sb.events(r'"event":"server-restart-finished"')
    sb.say(f"server restart finished after {time.time() - began:.1f}s:", ended[-1][1][-120:] if ended else "no")
    if not ended or '"status":0' not in ended[-1][1]:
        timeout = "2"
    ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b, ok)


def typing(sb, a, b, every="1.0", timeout="60"):
    """A person who types into one terminal more often than every two seconds."""
    stop = threading.Event()
    sent = []

    def before(sb):
        def run():
            n = 0
            while not stop.is_set():
                n += 1
                t = time.time()
                code, doc = sb.doc("terminal", "send", sb.terms[0]["id"], "--text", f"typed-{n}", "--enter")
                sent.append((n, code, time.time() - t, json.dumps(doc.get("result") or doc)[:400]))
                stop.wait(float(every))
        threading.Thread(target=run, daemon=True).start()
    try:
        update(sb, a, b, ["echo", "echo"], int(timeout), before)
    finally:
        stop.set()
    pids, last, gap, other = sb.beats(sb.terms[0])
    got = [int(x.split("-")[1]) for x in other if x.startswith("line typed-")]
    sb.say("typed lines sent", len(sent), "received", len(got), "twice or out of order:", got != sorted(set(got)))
    for n, code, took, doc in sent:
        if n not in got or code != 0 or took > 0.8:
            sb.say(f"  typed-{n}: exit {code}, {took:.2f}s, received {n in got}: {doc}")


def killing(sb, a, b, role, when, modes="echo,tick,tui,echo,echo", timeout="100", times="1"):
    """Ends one process the first time it is seen: `role` like new:server, old:host, helper; `when`
    is a delay in seconds after it appeared or `moved:N`, after N terminals moved."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    since = time.time()
    side, _, what = role.partition(":")
    left = [int(times)]
    done = threading.Event()

    def version(v):
        return (v == f"beta.{b}") == (side == "new")

    def run():
        killed = set()
        while not done.is_set() and left[0]:
            found = [(r, pid, c) for v, rows in sb.orchbee().items() if version(v) for r, pid, c in rows
                     if (r == what or r.startswith("client --" + what)) and pid not in killed]
            if when.startswith("moved:"):
                moved = len(sb.events(r'"event":"terminal-moved"'))
                if moved < int(when.split(":")[1]):
                    time.sleep(0.05)
                    continue
            if not found:
                time.sleep(0.02)
                continue
            if not when.startswith("moved:"):
                time.sleep(float(when))
            r, pid, created = found[0]
            ended = ob.end_exact(pid, created, sb.root)
            killed.add(pid)
            left[0] -= 1
            sb.say(f"*** ended {side} {r}#{pid}: {ended}")
    thread = threading.Thread(target=run, daemon=True)
    if side == "old":
        sb.install(b)
        thread.start()
    else:
        thread.start()
        sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    done.set()
    if not ok and not any(r == "server" for rows in sb.orchbee().values() for r, _, _ in rows):
        # What the next window, TUI or command start does.
        sb.say("no Server runs; a person opens Orchbee again")
        sb.start()
        ok, _ = sb.wait_moved(b, 45)
    report(sb, since, b, ok)


def sessions(sb, a, b, count="3", timeout="120"):
    """Several Sessions of one data root, each with two terminals, updated together."""
    sb.install(a)
    each = []
    for n in range(int(count)):
        s = ob.Sandbox(sb.name, session=f"s{n}")
        s.root, s.t0, s.log = sb.root, sb.t0, sb.log
        s.start()
        s.open("echo", via=None)
        s.terms[-1]["record"] = s.terms[-1]["record"]
        each.append(s)
        # The probe's record is named after the terminal's number, so give each Session its own.
        (sb.root / "work" / f"t1-echo.log").rename(sb.root / "work" / f"s{n}.log") if False else None
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    for s in each:
        s.say(s.session, "status:", s.brief(s.status()))
        s.check_programs(since)
        for t in s.terms:
            s.say("  input", s.session, s.ping(t))
    show_events(sb)
    left = {v: r for v, r in sb.summary().items() if v != f"beta.{b}"}
    sb.say("RESULT", "clean" if ok else "NOT CLEAN", "left of other versions:", json.dumps(left))


def chain(sb, versions, modes="echo,midseq", wait="25"):
    """One update after the other, `wait` seconds apart, whatever the last one has finished."""
    versions = versions.split("-")
    sb.install(versions[0])
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2.5)
    since = time.time()
    ok = False
    for v in versions[1:]:
        running = max((int(x[5:]) for x, rows in sb.orchbee().items() for r, _, _ in rows if r == "server"), default=99)
        sb.install(v)
        if running <= 30:
            # A Server before beta.31 never moves by itself; the new version's window restarts it.
            ob.outside_job(sb.env(), [str(sb.client()), "server", "restart"], sb.root / "work")
        ok, _ = sb.wait_moved(v, float(wait))
        sb.say("status:", sb.brief(sb.status()))
        # A new terminal after each update needs that version's own Host.
        sb.open("echo")
    report(sb, since, versions[-1], ok)


def pick(sb, b, role):
    """The one process `role` (new:host, old:keeper, ...) names now, as (role, pid, created)."""
    side, _, what = role.partition(":")
    for v, rows in sb.orchbee().items():
        if (v == f"beta.{b}") == (side == "new"):
            for r, pid, created in rows:
                if r == what:
                    return r, pid, created
    return None


def freezing(sb, a, b, role, when, secs="5", modes="echo,tick,tui,echo", timeout="75"):
    """Stops one process for `secs` seconds and lets it go on, as a loaded or sleeping computer does.
    `when`: `open`, while a terminal opens before the update; `moved:N`; `event:<name>` of the new
    version's processes; or seconds after it appeared. `role` may be `all`."""
    sb.install(a)
    sb.start()
    modes = modes.split(",")
    for mode in modes[:-1]:
        sb.open(*mode.split("=", 1))

    def freeze():
        rows = [r for rows in sb.orchbee().values() for r in rows if "OpenConsole" not in r[0]] if role == "all" else [pick(sb, b, role)]
        if not rows or rows[0] is None:
            return False
        done = [ob.suspend_exact(pid, created, sb.root) for _, pid, created in rows]
        sb.say(f"*** stopped {role} {[(r, pid) for r, pid, _ in rows]} {done}")
        return rows

    def thaw(rows):
        time.sleep(float(secs))
        for _, pid, created in rows:
            ob.suspend_exact(pid, created, sb.root, resume=True)
        sb.say(f"*** {role} goes on after {secs}s")

    if when == "open":
        rows = freeze()
        threading.Thread(target=thaw, args=(rows,), daemon=True).start()
        t = time.time()
        sb.open(*modes[-1].split("=", 1))
        sb.say(f"a terminal opened meanwhile in {time.time() - t:.1f}s")
        time.sleep(float(secs) + 3)
        sb.say("status before the update:", sb.brief(sb.status()))
    else:
        sb.open(*modes[-1].split("=", 1))
    time.sleep(2.5)
    since = time.time()
    done = threading.Event()

    def run():
        while not done.is_set():
            if when.startswith("moved:"):
                count, _, later = when.split(":")[1].partition("+")
                due = len(sb.events(r'"event":"terminal-moved"')) >= int(count)
                if due and later:
                    time.sleep(float(later))
            elif when.startswith("event:"):
                due = any(f'"version":"0.1.0-beta.{b}"' in l or True for _, l in sb.events('"event":"' + when.split(":")[1] + '"')
                          if f"beta.{b}" in json.dumps(sb.summary()))
            else:
                due = pick(sb, b, role) is not None
                if due:
                    time.sleep(float(when))
            if due:
                rows = freeze()
                if rows:
                    thaw(rows)
                    return
            time.sleep(0.03)

    if when != "open":
        threading.Thread(target=run, daemon=True).start()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    done.set()
    report(sb, since, b, ok)


def lastresort(sb, a, b, modes="midseq,echo,tick,tui,imagehalf", wait="14", timeout="40"):
    """One terminal cannot move. Then its old Host is ended: does the new version take over all of its programs?"""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, float(wait))
    sb.say("status:", sb.brief(sb.status()))
    host = pick(sb, b, "old:host")
    if ok or not host:
        sb.say("nothing was stuck")
    else:
        sb.say(f"*** ended the old Host #{host[1]}:", ob.end_exact(host[1], host[2], sb.root))
        ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b, ok)
    for t in sb.terms:
        sb.say("  screen", t["n"], t["mode"], sb.screen(t, 3))


def starving(sb, a, b, burners="6", modes="echo,tick,tui,child,echo", timeout="110"):
    """Every process of the sandbox on one processor that `burners` busy programs share."""
    import subprocess
    k = ob.k32
    k.SetProcessAffinityMask.argtypes = [ob.w.HANDLE, ob.ctypes.c_size_t]
    k.OpenProcess.restype = ob.w.HANDLE
    mask = 1 << (hash(sb.name) % 8 + 12)

    def confine():
        for p in sb.mine(commands=True):
            handle = k.OpenProcess(0x0200 | 0x1000, False, p["pid"])
            if handle:
                k.SetProcessAffinityMask(handle, mask)
                k.CloseHandle(handle)

    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    stop = threading.Event()

    def loop():
        while not stop.is_set():
            confine()
            stop.wait(0.05)
    threading.Thread(target=loop, daemon=True).start()
    burning = [subprocess.Popen([ob.PY, "-I", "-c", f"import ctypes,time\nk=ctypes.WinDLL('kernel32')\nk.GetCurrentProcess.restype=ctypes.c_void_p\nk.SetProcessAffinityMask.argtypes=[ctypes.c_void_p,ctypes.c_size_t]\nk.SetProcessAffinityMask(k.GetCurrentProcess(),{mask})\nend=time.time()+170\nwhile time.time()<end: pass"], creationflags=0x08000000) for _ in range(int(burners))]
    try:
        time.sleep(2.5)
        since = time.time()
        sb.install(b)
        ok, _ = sb.wait_moved(b, int(timeout))
        report(sb, since, b, ok)
    finally:
        stop.set()
        for each in burning:
            each.kill()


def console(sb, pid, what="read", *text):
    import subprocess
    done = subprocess.run([ob.PY, "-I", "-X", "utf8", str(ob.SP / "scripts" / "conio.py"), what, str(pid), *text],
                          capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=0x08000000, timeout=20)
    return done.stdout.splitlines()


def tuis(sb):
    """This sandbox's TUI processes: Clients started without an internal command."""
    return [(v, pid, created) for v, rows in sb.orchbee().items() for r, pid, created in rows
            if r.startswith("client ") and not r.startswith("client --")]


def withtui(sb, a, b, modes="echo,tick,tui", timeout="60", extra=""):
    """A TUI of version a stays open through the update."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    entry = sb.root / "store" / "bin" / "orchbee.exe"
    launcher = ob.outside_job(sb.env(), [str(entry if entry.exists() else sb.client())], sb.root / "work")
    time.sleep(6)
    before = tuis(sb)
    sb.say("TUI before:", before, "started through", entry.name if entry.exists() else "the client", launcher)
    if before:
        for line in console(sb, before[0][1])[:12]:
            sb.say("   |", line)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    time.sleep(3)
    after = tuis(sb)
    sb.say("TUI after:", after)
    for v, pid, _ in after[:1]:
        for line in console(sb, pid):
            sb.say("   |", line)
    report(sb, since, b, ok)


def pasting(sb, a, b, mode="rawnoread", size="20000", timeout="35"):
    """A long paste waits in a terminal whose program does not read for now; other terminals are idle."""
    def before(sb):
        text = "p" * int(size)
        t = time.time()
        done = sb.run(sb.client(), "terminal", "send", sb.terms[0]["id"], "--stdin", "--format", "json", stdin=text)
        if done.returncode != 0:
            sb.say("stdin send:", done.returncode, done.stdout[:300], done.stderr[:300])
            for n in range(0, len(text), 2000):
                code, doc = sb.doc("terminal", "send", sb.terms[0]["id"], "--text", text[n:n + 2000])
                if code != 0:
                    sb.say(f"  at {n}: exit {code}", json.dumps(doc.get("result") or doc)[:300])
                    break
        sb.say(f"pasted {size} in {time.time() - t:.1f}s")
        time.sleep(2.5)
    update(sb, a, b, [mode, "echo", "tick"], int(timeout), before)



def lateread(sb, a, b, size="20000", then="", timeout="40"):
    """A paste waits unread while its terminal moves (twice with `then`); the program then reads: every byte once?"""
    import hashlib
    sent = "".join(f"{n:07d}\n" for n in range(int(size) // 8))
    def before(sb):
        t = time.time()
        done = sb.run(sb.client(), "terminal", "send", sb.terms[0]["id"], "--stdin", "--format", "json", stdin=sent)
        sb.say(f"pasted {len(sent)} in {time.time() - t:.1f}s: exit {done.returncode}", done.stdout[:200], done.stderr[:200])
        time.sleep(2.5)
    update(sb, a, b, ["lateread", "echo", "tick"], int(timeout), before)
    if then:
        since = time.time()
        sb.install(then)
        ok, _ = sb.wait_moved(then, int(timeout))
        report(sb, since, then, ok)
    # What a person types after the moves comes after what they pasted before them.
    term = sb.terms[0]
    done = sb.run(sb.client(), "terminal", "send", sb.terms[0]["id"], "--stdin", "--format", "json", stdin="typed after the move")
    sb.say("typed after the move: exit", done.returncode, done.stdout[:300], done.stderr[:300])
    Path(str(term["record"]) + ".go").touch()
    t = time.time()
    got = Path(str(term["record"]) + ".got")
    while time.time() - t < 30 and not got.exists():
        time.sleep(0.2)
    time.sleep(0.5)
    raw = got.read_bytes() if got.exists() else b""
    for mark in (b"\x1b[200~", b"\x1b[201~"):
        raw = raw.replace(mark, b"")
    # The harness's own check typed one line into every terminal after each move.
    plain = re.sub(r"ping-\d+\n", "", raw.replace(b"\r", b"\n").decode("utf-8", "replace"))
    want = sent + "typed after the move"
    same = plain == want
    sb.say(f"program read {len(raw)} bytes, sent {len(want)}, every byte once and in order: {same}",
           hashlib.sha256(plain.encode()).hexdigest()[:16], hashlib.sha256(want.encode()).hexdigest()[:16])
    if not same:
        at = next((i for i, (x, y) in enumerate(zip(plain, want)) if x != y), min(len(plain), len(want)))
        sb.say("  first difference at", at, repr(plain[max(0, at - 40):at + 60]), "wanted", repr(want[max(0, at - 40):at + 60]))
    if int(a) < 35:
        # An older Host keeps the terminal until its program reads; then it follows by itself.
        since = time.time()
        ok, _ = sb.wait_moved(then or b, 320)
        report(sb, since, then or b, ok)


def piped(sb, a, b, kind="zh", count="400", timeout="30"):
    """An everyday command, `log writer | cat`, whose output stops at a block's edge, then two plain terminals."""
    sb.install(a)
    sb.start()
    script = str(ob.SP / "scripts" / "logger.py")
    code, doc = sb.doc("workspace", "create", "--label", "piped", "--cwd", str(sb.root / "work"), "--exec", "/bin/sh",
                       "--arg", "-c", "--arg", f"/usr/bin/python3 -I {script} {kind} {count} | cat" if kind != "tail"
                       else f"tail -n +1 -f {ob.SP}/logs/zh{count}.log | grep 请求 | cat")
    sb.say("piped terminal:", code)
    for _ in range(2):
        sb.open("echo")
    time.sleep(2.5)
    since = time.time()
    sb.install(b)
    ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b, ok)


def afterwards(sb, a, b, c, kind, role, when, modes="echo,tick,tui,echo", wait="22", timeout="40"):
    """A fault during a -> b leaves terminals behind; does the next update b -> c, without a fault, heal it?"""
    if kind == "freeze":
        freezing(sb, a, b, role, when, "6", modes, wait)
    else:
        killing(sb, a, b, role, when, modes, wait)
    sb.say("======== next update", b, "->", c)
    since = time.time()
    sb.install(c)
    ok, _ = sb.wait_moved(c, int(timeout))
    report(sb, since, c, ok)


def crashall(sb, a, b, moved="1", keep="keeper", modes="echo,tick,tui,echo", timeout="20"):
    """Every Orchbee process but `keep` dies at once in the middle of the moves; then a person opens Orchbee again."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2)
    since = time.time()
    sb.install(b)
    while time.time() - since < 30 and len(sb.events(r'"event":"terminal-moved"')) < int(moved):
        time.sleep(0.02)
    ended = []
    for _ in range(3):
        for v, rows in sb.orchbee().items():
            for r, pid, c in rows:
                if r not in keep.split("+"):
                    ended.append((v, r, ob.end_exact(pid, c, sb.root)))
    sb.say("*** ended at once:", ended)
    time.sleep(1)
    sb.say(json.dumps(sb.summary()))
    sb.check_programs(since)
    try:
        sb.start()
    except Exception as error:  # noqa: BLE001
        sb.say("  start:", str(error)[:200])
        done = sb.run(sb.client(), "server", "start", timeout=40)
        sb.say("  `orchbee server start` says:", done.returncode, (done.stdout + done.stderr)[-900:])
    ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b, ok)


def recent(sb, term, lines="1000"):
    code, doc = sb.doc("terminal", "read", term["id"], "--source", "recent", "--lines", lines)
    try:
        return doc["result"]["content"]["text"].splitlines() if code == 0 else [f"exit {code}"]
    except (KeyError, TypeError):
        return [f"exit {code}: {json.dumps(doc)[:200]}"]


def standstill(sb, a, secs="15", how="asked", modes="echo,tick,tui,echo", after="12", b=""):
    """The Host of version `a` stands still for `secs` seconds; `asked`: a request meets it every
    second, `quiet`: nothing asks. With `b`, that version is then installed and everything moves."""
    sb.install(a)
    sb.start()
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    for t in sb.terms:
        if t["mode"] == "echo":
            for n in range(3):
                sb.ping(t, f"before-{n}")
    time.sleep(4)
    first = {t["n"]: recent(sb, t)[:6] for t in sb.terms if t["mode"] != "tui"}
    hosts = [(r, pid, c) for rows in sb.orchbee().values() for r, pid, c in rows if r == "host"]
    sb.say("Hosts:", [(r, pid) for r, pid, _ in hosts])
    since = time.time()
    done = threading.Event()

    def ask():
        while not done.is_set():
            t = time.time()
            code, _ = sb.doc("terminal", "read", sb.terms[0]["id"], "--source", "visible")
            if time.time() - t > 1 or code != 0:
                sb.say(f"   a read took {time.time() - t:.1f}s, exit {code}")
            time.sleep(1)

    for _, pid, c in hosts:
        sb.say("*** stopped", pid, ob.suspend_exact(pid, c, sb.root))
    if how == "asked":
        threading.Thread(target=ask, daemon=True).start()
    time.sleep(float(secs))
    for _, pid, c in hosts:
        if ob.alive(pid, c):
            ob.suspend_exact(pid, c, sb.root, resume=True)
    sb.say(f"*** goes on after {secs}s")
    time.sleep(float(after))
    done.set()
    time.sleep(1.5)
    for _, pid, c in hosts:
        sb.say("the same Host still runs:", ob.alive(pid, c))
    for t in sb.terms:
        if t["mode"] != "tui":
            now = recent(sb, t)[:6]
            sb.say("  history", t["n"], t["mode"], "KEPT" if now == first[t["n"]] else f"LOST: now {now} was {first[t['n']]}")
    ok = True
    if b:
        sb.install(b)
        ok, _ = sb.wait_moved(b, 90)
    report(sb, since, b or a, ok)


def racing(sb, a, b="", count="2", timeout="90"):
    """`count` terminals run `yes` as fast as the system lets them. How long a line typed into a quiet
    terminal takes meanwhile, and with `b` how the update to it goes."""
    sb.install(a)
    sb.start()
    for mode in ("echo", "tick"):
        sb.open(mode)
    quiet = [sb.ping(sb.terms[0])[0] for _ in range(10)]
    for n in range(int(count)):
        code, doc = sb.doc("workspace", "create", "--label", f"yes{n}", "--cwd", str(sb.root / "work"), "--exec", "/bin/sh",
                           "--arg", "-c", "--arg", "yes busy-busy-busy-busy-busy-busy")
        sb.say("a terminal with yes:", code)
    time.sleep(3)
    busy = [sb.ping(sb.terms[0])[0] for _ in range(20)]
    for name, rows in (("quiet", quiet), ("while yes runs", busy)):
        times = sorted(x if x is not None else 99.0 for x in rows)
        sb.say(f"  a typed line, {name}: median {times[len(times) // 2]:.3f}s, longest {times[-1]:.3f}s")
    since = time.time()
    ok = True
    if b:
        sb.install(b)
        ok, _ = sb.wait_moved(b, int(timeout))
    report(sb, since, b or a, ok)
    after = sorted(x if x is not None else 99.0 for x in (sb.ping(sb.terms[0])[0] for _ in range(10)))
    sb.say(f"  a typed line afterwards: median {after[len(after) // 2]:.3f}s, longest {after[-1]:.3f}s")


def ready(sb, version):
    """Puts `version` into the store without making it active, so that `point` takes no time."""
    import shutil
    source = ob.release_dir(version) if int(version) <= 38 else ob.SP / "x" / f"head.{version}"
    shutil.copytree(source, sb.root / "store" / "versions" / f"0.1.0-beta.{version}", symlinks=True)
    target = sb.root / "store" / "versions" / f"0.1.0-beta.{version}"
    for each in [target, *target.rglob("*")]:
        if not each.is_symlink():
            each.chmod(0o700 if each.is_dir() or each.stat().st_mode & 0o100 else 0o600)


def point(sb, version):
    """Makes `version` active, as an install does at its end."""
    import hashlib, os
    product = f"0.1.0-beta.{version}"
    target = sb.root / "store" / "versions" / product
    entry = {"product": product, "manifest": hashlib.sha256((target / "release.json").read_bytes()).hexdigest()}
    path = sb.root / "store" / "active.json"
    pointer = json.loads(path.read_text("utf-8"))
    pointer["previous"], pointer["active"] = pointer["active"], entry
    fallback = pointer.setdefault("extensions", {}).setdefault("fallback", {"held": []})
    fallback["move"] = {"back": True, "entry": entry}
    fresh = path.with_suffix(".new")
    fresh.write_text(json.dumps(pointer), "utf-8")
    fresh.chmod(0o600)
    os.replace(fresh, path)


def during(sb, a, b, c, event="drain", how="helper", delay="0", modes="echo,tick,tui,echo", timeout="75"):
    """Version `c` becomes active while the Worker of `b` is about something: `drain`, it just told the old Host
    to end; `stuck`, that Host then never finishes its end; `start`, it just starts its first Host; `lost`, its
    Host just ended. `helper`: the program the Server
    runs for its own move runs at once; `click`: a person restarts the Session at once; `auto`: only the Server
    itself acts."""
    sb.install(a)
    sb.start()
    ready(sb, c)
    names = modes.split(",")
    if event != "start":
        for mode in names:
            sb.open(*mode.split("=", 1))
        time.sleep(2)
    since = time.time()
    if a != b:
        ready(sb, b)
        olds = [(pid, created) for rows in sb.orchbee().values() for r, pid, created in rows if r == "host"]
        point(sb, b)
        if event in ("drain", "stuck"):
            while time.time() - since < 60 and not sb.events(r'"event":"host-draining"'):
                time.sleep(0.02)
            if event == "stuck":
                for pid, created in olds:
                    sb.say("*** stopped the old Host for good", pid, ob.suspend_exact(pid, created, sb.root))
        else:
            sb.wait_moved(b, 60)
    opening = None
    if event == "start":
        opening = threading.Thread(target=lambda: sb.open(names[0]), daemon=True)
        opening.start()
    elif event == "lost":
        for rows in sb.orchbee().values():
            for role, pid, created in rows:
                if role == "host":
                    sb.say("*** ended the Host", pid, ob.end_exact(pid, created, sb.root))
    time.sleep(float(delay))
    began = time.time()
    point(sb, c)
    if how == "helper":
        done = sb.run(sb.client(c), "--restart-session", sb.session or "default", "--automatic", timeout=200)
        sb.say(f"*** the helper took {time.time() - began:.1f}s, exit {done.returncode}: {(done.stdout or done.stderr)[-300:]}")
    elif how == "click":
        code, doc = sb.doc("server", "restart", timeout=200)
        result = doc.get("result") or doc.get("error") or doc
        sb.say(f"*** server restart took {time.time() - began:.1f}s, exit {code}: {json.dumps(result)[:300]}")
    if opening:
        opening.join(30)
    ok, _ = sb.wait_moved(c, int(timeout))
    for _, line in sb.events(r'"event":"(session-follow|handover-successor|server-restart-finished)"')[-8:]:
        sb.say("   ", line[:260])
    report(sb, since, c, ok)


def twice(sb, a, b, c, gap, modes="echo,tick,tui,echo", timeout="120"):
    """Version `c` becomes active `gap` seconds after `b`, wherever the move to `b` stands then; nobody acts."""
    sb.install(a)
    sb.start()
    ready(sb, b)
    ready(sb, c)
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2)
    since = time.time()
    point(sb, b)
    time.sleep(max(0.0, since + float(gap) - time.time()))
    done = [json.loads(line)["event"] for _, line in sb.events(r'"event":"(session-follow|handover-successor|keeper-updated|terminal-moved|host-draining|host-drained)"')]
    point(sb, c)
    sb.say(f"*** {c} active {time.time() - since:.1f}s after {b}; so far:", ",".join(done))
    ok, _ = sb.wait_moved(c, int(timeout), quiet=True)
    for _, line in sb.events(r'"event":"(session-follow|handover-successor)"')[-10:]:
        sb.say("   ", line[:260])
    report(sb, since, c, ok)


def slowstart(sb, a, b, c="-", hold="6", rest="20", modes="echo,tick,tui,echo", timeout="100", lose="no", more="no", what="host"):
    """The Worker of `b` stands still for `hold` seconds at the moment it starts its new Host, whose start then fails
    as on a computer where that takes too long; `rest` seconds later `c` becomes active. `lose`: `yes`, the Worker of
    `b` ends after that and is replaced; `start`, it ends in the middle of that start; `server`, so does the Server of
    `b`, and a person opens Orchbee again once it all stands. `more`: then two more terminals
    are opened. `what`: `keeper`, its start of the new Keeper instead; `ready`, the new Host itself stands still, so
    that it runs but is not ready in time."""
    sb.install(a)
    sb.start()
    ready(sb, b)
    if c != "-":
        ready(sb, c)
    for mode in modes.split(","):
        sb.open(*mode.split("=", 1))
    time.sleep(2)
    path = next((sb.root / "home" / "sessions").glob("*/session.json"))
    def recorded():
        while True:
            try:
                return json.loads(path.read_text("utf-8"))["processes"]
            except (OSError, ValueError):
                pass
    before = recorded()["worker"]["identity"]["pid"]
    since = time.time()
    point(sb, b)
    while True:
        worker = recorded()["worker"].get("identity") or {"pid": before}
        if worker["pid"] != before:
            break
        if time.time() - since > 60:
            raise RuntimeError("the new Worker was not seen")
        time.sleep(0.05)
    created = next(stamp for rows in sb.orchbee().values() for role, pid, stamp in rows if pid == worker["pid"])
    slots = ("keeper", "keeper1") if what == "keeper" else ("host1", "host2", "host3")
    state = "identified" if what == "ready" else "spawning"
    starting = [f'"{slot}":{{"state":"{state}"'.encode() for slot in slots]
    while True:
        try:
            seen = path.read_bytes()
        except OSError:
            continue
        if any(slot in seen for slot in starting):
            if what == "ready":
                processes = json.loads(seen)["processes"]
                worker = next(processes[slot]["identity"] for slot in slots if processes.get(slot, {}).get("identity"))
                created = next(stamp for rows in sb.orchbee().values() for role, pid, stamp in rows if pid == worker["pid"])
            stopped = ob.suspend_exact(worker["pid"], created, sb.root)
            break
        if time.time() - since > 60:
            raise RuntimeError("the start of the new Host was not seen")
        # A reader that never pauses keeps Windows from replacing the record.
        time.sleep(0.003)
    sb.say("*** stopped the Worker as it starts its new Host", worker["pid"], stopped)
    kind = "keeper" if what == "keeper" else "host"
    slots = {k: v.get("state") for k, v in json.loads(path.read_text("utf-8"))["processes"].items() if k.startswith(kind)}
    if lose == "start":
        sb.say("*** ended it there", ob.end_exact(worker["pid"], created, sb.root), json.dumps(slots))
    if lose == "server":
        ended = [(r, ob.end_exact(pid, stamp, sb.root)) for v, rows in sb.orchbee().items() for r, pid, stamp in rows
                 if r in ("server", "worker")]
        sb.say("*** ended there:", ended, json.dumps(slots))
    time.sleep(float(hold))
    sb.say("*** and let it go on", ob.suspend_exact(worker["pid"], created, sb.root, resume=True), json.dumps(slots))
    time.sleep(float(rest))
    after = {k: v.get("state") + ("" if v.get("epoch") else " without epoch") for k, v in json.loads(path.read_text("utf-8"))["processes"].items() if k.startswith(kind)}
    sb.say("*** the record now:", json.dumps(after), "processes:", json.dumps({v: [r for r, _, _ in rows] for v, rows in sb.orchbee().items()}))
    if lose == "yes":
        sb.say("*** ended that Worker", ob.end_exact(worker["pid"], created, sb.root))
        time.sleep(8)
        sb.say("*** then:", json.dumps({v: [r for r, _, _ in rows] for v, rows in sb.orchbee().items()}))
    if more == "yes":
        for mode in ("echo", "tick"):
            try:
                term = sb.open(mode)
                sb.say("*** opened another terminal", term["n"], mode)
            except Exception as error:
                sb.say("*** another terminal did not open:", str(error)[:120])
        time.sleep(2)
    if lose == "server":
        try:
            sb.start(b)
        except Exception as error:
            sb.say("*** it does not start again:", str(error)[:200])
            done = sb.run(sb.client(b), "server", "start", timeout=40)
            sb.say("*** `orchbee server start` says:", done.returncode, (done.stdout + done.stderr)[-400:])
    if c == "-":
        ok, _ = sb.wait_moved(b, int(timeout))
        report(sb, since, b, ok)
        return
    then = time.time()
    point(sb, c)
    ok, _ = sb.wait_moved(c, int(timeout))
    for _, line in sb.events(r'"event":"(session-follow|handover-successor)"')[-6:]:
        sb.say("   ", line[:260])
    report(sb, then, c, ok)


def main():
    scenario, name, *args = sys.argv[1:]
    prod = ob.production()
    sb = ob.Sandbox(name).create()
    try:
        globals()[scenario](sb, *args)
    except Exception as error:  # noqa: BLE001
        sb.say("EXCEPTION", type(error).__name__, str(error)[:1500])
        show_events(sb)
    finally:
        sb.say("installed Orchbee's core processes unchanged:", prod == ob.production())
        sb.cleanup()
        (ob.SP / "results").mkdir(exist_ok=True)
        (ob.SP / "results" / f"{name}.txt").write_text("\n".join(sb.log), "utf-8")


if __name__ == "__main__":
    main()
