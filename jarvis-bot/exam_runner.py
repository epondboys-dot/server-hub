# Runs one model-written Python function against hidden tests (exam-python.js). On the Mac it is started inside
# sandbox-exec (no file writes, no network, no new processes). Results compare as JSON (tuples become lists).
import json, sys

def canon(v):
    if isinstance(v, (list, tuple)):
        return [canon(x) for x in v]
    if isinstance(v, dict):
        return {str(k): canon(v[k]) for k in sorted(v, key=str)}
    if isinstance(v, float) and v.is_integer():
        return int(v)  # 5.0 and 5 are the same answer (JSON from JavaScript drops the .0)
    return v

data = json.load(sys.stdin)
scope = {}
try:
    exec(data["code"], scope)
except Exception as e:  # noqa: BLE001
    print(json.dumps({"error": "load: " + str(e)[:160]}))
    sys.exit(0)
fn = scope.get(data["fn"])
if not callable(fn):
    print(json.dumps({"error": "no function named " + data["fn"]}))
    sys.exit(0)
results = []
for args, want in data["tests"]:
    try:
        got = fn(*json.loads(json.dumps(args)))
        ok = want != "throws" and json.dumps(canon(got), sort_keys=True) == json.dumps(canon(want), sort_keys=True)
    except Exception:  # noqa: BLE001
        ok = want == "throws"
    results.append(1 if ok else 0)
print(json.dumps({"results": results}))
