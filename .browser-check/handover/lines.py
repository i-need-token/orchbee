"""Types one line after another into many terminals while an update moves them, and holds what every command answered against
what each program got. Usage: lines.py typed <name> <from> <to> [terminals] [seconds between two lines to one terminal] [lanes]
       lines.py keys <name> <from> <to> [terminals] [shortest rest between two lines] [longest]

Each terminal rests long enough between its lines that it may move meanwhile, so some lines meet its move. Of a line that
the command calls sent, the program must get exactly one; of a line it calls not sent, none."""
import collections, json, os, random, re, subprocess, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ob


def verdict(code, doc):
    """In few words what the command said of one line."""
    text = json.dumps(doc)
    found = [m for name in ("kind", "code", "reason", "promptState") for m in re.findall(rf'"{name}": "([^"]+)"', text)]
    return f"exit {code} " + " ".join(dict.fromkeys(found))[:160]


def typed(sb, a, b, count="16", period="3.2", lanes="4", timeout="150"):
    count, period, lanes = int(count), float(period), int(lanes)
    sb.install(a)
    sb.start()
    for _ in range(count):
        sb.open("echo")
    sb.say(json.dumps(sb.summary()))
    time.sleep(2.5)
    sent, lock, stop, began = [], threading.Lock(), threading.Event(), [0.0]

    def lane(number):
        mine = sb.terms[number::lanes]
        turn = 0
        while not stop.is_set():
            for term in mine:
                due = time.time() + period / len(mine)
                turn += 1
                text = f"typed-{number}-{turn}"
                at = time.time()
                try:
                    code, doc = sb.doc("terminal", "send", term["id"], "--text", text, "--enter", timeout=90)
                except Exception as error:  # noqa: BLE001
                    code, doc = "none", {"kind": type(error).__name__}
                with lock:
                    sent.append({"term": term, "text": text, "at": at, "took": time.time() - at, "code": code, "doc": doc})
                if stop.is_set():
                    return
                time.sleep(max(0.0, due - time.time()))

    threads = [threading.Thread(target=lane, args=(n,), daemon=True) for n in range(lanes)]
    began[0] = since = time.time()
    for t in threads:
        t.start()
    time.sleep(2.0)
    sb.install(b)
    installed = time.time()
    ok, _ = sb.wait_moved(b, int(timeout), quiet=True)
    time.sleep(5.0)
    stop.set()
    for t in threads:
        t.join(100)
    time.sleep(3.0)
    sb.check_programs(since)
    got = {}
    for term in sb.terms:
        rows = []
        for line in term["record"].read_text("utf-8", errors="replace").splitlines():
            parts = line.split(" ", 2)
            if len(parts) == 3 and parts[2].startswith("line "):
                rows.append((float(parts[0]), parts[2][5:]))
        got[term["n"]] = rows
    said, bad, late = collections.Counter(), [], []
    for each in sent:
        rows = [at for at, text in got[each["term"]["n"]] if text == each["text"]]
        each["got"] = len(rows)
        word = "sent" if each["code"] == 0 else "not sent"
        what = verdict(each["code"], each["doc"])
        unknown = "outcome-unknown" in what
        fine = len(rows) == 1 if word == "sent" else (len(rows) <= 1 if unknown else len(rows) == 0)
        said[f"{what}; the program got {len(rows)}"] += 1
        if rows:
            late.append((rows[0] - each["at"], each))
        where = f"terminal {each['term']['n']}, {each['at'] - installed:.2f}s after the switch, answered after {each['took']:.2f}s"
        if not fine:
            bad.append(f"LOST or doubled: {each['text']} {where}: {what}; the program got {len(rows)}")
        elif each["code"] != 0:
            sb.say("  refused", each["text"], where, what)
    for term in sb.terms:
        mine = [each["text"] for each in sent if each["term"] is term and each["got"]]
        kept = [text for _, text in got[term["n"]] if text.startswith("typed-")]
        if [t for t in dict.fromkeys(kept)] != mine:
            bad.append(f"LOST order in terminal {term['n']}: {kept} for {mine}")
        partial = [text for _, text in got[term["n"]] if text not in {e["text"] for e in sent}]
        if partial:
            bad.append(f"LOST part of a line in terminal {term['n']}: {partial[:5]}")
    for what, n in said.most_common():
        sb.say(f"*** {n} of {len(sent)} lines: {what}")
    late.sort(key=lambda row: row[0], reverse=True)
    for wait, each in late[:4]:
        sb.say(f"*** {wait:.2f}s from the command's start to the program: {each['text']}, {each['at'] - installed:.2f}s after the switch")
    for line in bad[:20]:
        sb.say("***", line)
    if bad:
        names = {f"t{each['term']['n']}" for each in sent if each["got"] != 1}
        sb.say("terminals concerned:", sorted(names))
        for _, line in sb.events(r"terminal-move|\"level\":\"(error|warning)\"|session-restart|worker-replaced")[-60:]:
            sb.say("   ev", line[:300])
    left = {v: r for v, r in sb.summary().items() if v != f"beta.{b}"}
    sb.say("RESULT", "clean" if ok and not bad else "NOT CLEAN", "left of other versions:", json.dumps(left))


class Hand:
    """A person at one terminal: over one lasting connection that controls it, as a window has, types a line letter by letter,
    rests long enough for the terminal to move, types the next. When the connection ends, the next one takes over and starts
    a fresh line, as a person does who sees a half one."""

    def __init__(self, sb, term, stop, rest):
        self.sb, self.term, self.stop, self.rest = sb, term, stop, rest
        self.typed, self.ends, self.waits = [], [], []

    def open(self):
        client = self.sb.client()
        argv = [str(client)] + [ob.spelled(client, a) for a in ("terminal", "session", "control", self.term["id"], "--takeover")]
        more = {"creationflags": 0x08000000} if os.name == "nt" else {}
        self.child = subprocess.Popen(argv, env=self.sb.env(), cwd=str(self.sb.root / "work"), stdin=subprocess.PIPE,
                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE, **more)
        self.answers, self.ready, self.over, self.ordinal = {}, threading.Event(), threading.Event(), 0
        threading.Thread(target=self.listen, args=(self.child, self.answers, self.ready, self.over), daemon=True).start()
        limit = time.time() + 30
        while time.time() < limit and not self.ready.is_set() and not self.over.is_set():
            self.over.wait(0.02)
        return self.ready.is_set() and not self.over.is_set()

    def listen(self, child, answers, ready, over):
        for line in child.stdout:
            try:
                said = json.loads(line)
            except ValueError:
                continue
            result = said.get("result") or {}
            if said.get("kind") == "opened":
                ready.set()
            elif said.get("kind") == "control" and result.get("operation") == "input":
                answers[int(result["ordinal"])] = (time.time(), result["outcome"])
            elif said.get("kind") in ("closed", "terminal", "ended", "failed"):
                self.ends.append((time.time(), json.dumps(result)[:200]))
                over.set()
        if not over.is_set():
            self.ends.append((time.time(), "the output ended: " + child.stderr.read().decode("utf-8", "replace")[-200:].strip()))
        over.set()

    def key(self, letter):
        """The answer to one key: True when it was taken, False when it was refused, None when nobody can say."""
        self.ordinal += 1
        at, mine = time.time(), self.ordinal
        try:
            self.child.stdin.write((json.dumps({"type": "terminal.input", "text": letter}) + "\n").encode())
            self.child.stdin.flush()
        except OSError:
            return None
        while mine not in self.answers:
            if self.over.wait(0.004) and mine not in self.answers:
                return None
            if time.time() - at > 20:
                self.ends.append((time.time(), "no answer to a key for 20 s"))
                return None
        when, outcome = self.answers[mine]
        self.waits.append((when - at, at))
        return True if outcome.get("kind") == "input-accepted" else False if outcome.get("kind") == "rejected" else None

    def run(self):
        turn, fresh = 0, False
        while not self.stop.is_set():
            if not self.open():
                self.close()
                time.sleep(0.4)
                continue
            if fresh and self.key("\r") is not True:
                self.close()
                continue
            fresh = False
            while not self.stop.is_set() and not self.over.is_set():
                turn += 1
                text, taken, whole = f"key-{self.term['n']}-{turn}", "", True
                for letter in text + "\r":
                    answer = self.key(letter)
                    if answer is not True:
                        whole = False
                        break
                    taken += letter
                    time.sleep(random.uniform(0.03, 0.09))
                # Of a broken line, what was taken must be there; the key without an answer may be.
                self.typed.append({"text": text, "taken": taken.rstrip("\r"), "whole": whole, "answer": answer})
                if not whole:
                    fresh = True
                    break
                self.stop.wait(random.uniform(*self.rest))
            self.close()

    def close(self):
        try:
            self.child.stdin.close()
        except OSError:
            pass
        try:
            self.child.wait(15)
        except subprocess.TimeoutExpired:
            self.child.kill()


def keys(sb, a, b, count="8", shortest="2.0", longest="3.6", timeout="150"):
    sb.install(a)
    sb.start()
    for _ in range(int(count)):
        sb.open("echo")
    time.sleep(2.5)
    stop = threading.Event()
    hands = [Hand(sb, term, stop, (float(shortest), float(longest))) for term in sb.terms]
    threads = [threading.Thread(target=hand.run, daemon=True) for hand in hands]
    since = time.time()
    for t in threads:
        t.start()
    time.sleep(6.0)
    sb.install(b)
    installed = time.time()
    ok, _ = sb.wait_moved(b, int(timeout), quiet=True)
    time.sleep(6.0)
    stop.set()
    for t in threads:
        t.join(60)
    time.sleep(2.0)
    sb.check_programs(since)
    bad, whole, broken, unclear, letters = [], 0, 0, 0, 0
    for hand in hands:
        got = []
        for line in hand.term["record"].read_text("utf-8", errors="replace").splitlines():
            parts = line.split(" ", 2)
            if len(parts) == 3 and (parts[2] == "line" or parts[2].startswith("line ")):
                got.append(parts[2][5:])
        # The Enter that starts a fresh line gives an empty one where nothing was left of the broken one.
        left = [x for x in got if x]
        for each in hand.typed:
            letters += len(each["taken"])
            if each["whole"]:
                whole += 1
                if each["text"] not in left:
                    bad.append(f"LOST in terminal {hand.term['n']}: typed {each['text']!r}, the program got {left[:2]}")
                    continue
                where = left.index(each["text"])
                if where:
                    bad.append(f"LOST count in terminal {hand.term['n']}: {left[:where]} came before {each['text']!r}, and nobody typed that")
                del left[:where + 1]
                continue
            broken += 1
            unclear += each["answer"] is None
            seen = left[0] if left and each["text"].startswith(left[0]) else ""
            if seen:
                left.pop(0)
            if not seen.startswith(each["taken"]) and each is not hand.typed[-1]:
                bad.append(f"LOST in terminal {hand.term['n']}: {each['taken']!r} of {each['text']!r} was taken, the program got {seen!r}")
        if left:
            bad.append(f"LOST count in terminal {hand.term['n']}: more than was typed: {left[:4]}")
    waits = sorted(((wait, at - installed, hand.term["n"]) for hand in hands for wait, at in hand.waits), reverse=True)
    slow = [w for w in waits if w[0] > 0.12]
    sb.say(f"*** {whole} lines typed letter by letter ({letters} letters), every one whole" if not bad else f"*** {whole} lines, {len(bad)} WRONG")
    sb.say(f"*** {broken} lines broken off as their connection ended, {unclear} of them at a key nobody answered; {sum(len(h.ends) for h in hands)} connections ended")
    sb.say(f"*** {len(slow)} of {len(waits)} keys waited longer than 0.12s: " + ", ".join(f"{w:.2f}s at {at:.1f}s (terminal {n})" for w, at, n in slow[:12]))
    for line in bad[:20]:
        sb.say("***", line)
    for hand in hands[:3]:
        sb.say("  ends of", hand.term["n"], [(round(at - installed, 1), why) for at, why in hand.ends][:5])
    if bad:
        for _, line in sb.events(r"terminal-move|\"level\":\"(error|warning)\"|session-restart|worker-replaced")[-60:]:
            sb.say("   ev", line[:300])
    left = {v: r for v, r in sb.summary().items() if v != f"beta.{b}"}
    sb.say("RESULT", "clean" if ok and not bad else "NOT CLEAN", "left of other versions:", json.dumps(left))


if __name__ == "__main__":
    scenario, name, *rest = sys.argv[1:]
    box = ob.Sandbox(name)
    box.create()
    try:
        {"keys": keys, "typed": typed}[scenario](box, *rest)
    except Exception as error:  # noqa: BLE001
        box.say("EXCEPTION", type(error).__name__, str(error)[:900])
    finally:
        box.cleanup()
