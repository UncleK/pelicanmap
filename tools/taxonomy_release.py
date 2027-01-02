"""Local sidecar for daily reviewed releases. Never part of the public payload."""
import argparse
from collections import defaultdict
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import uuid
from urllib.parse import urlsplit

from atomic_files import replace_with_retry
from collection_taxonomy import (csv_bytes, derive, indexed, markup_signals, overrides, read_rows, summarize,
                                 validate_rows, visible)

ROOT = Path(__file__).resolve().parents[1]
CATALOG = "site/data/catalog.json"
STATE = "taxonomy-stage.json"
DECISIONS = "taxonomy-reviewed.csv"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{uuid.uuid4().hex[:14]}.tmp")
    try:
        tmp.write_bytes(data)
        replace_with_retry(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def save(path, record):
    write(path, (json.dumps(record, indent=2, ensure_ascii=False) + "\n").encode())


@contextmanager
def writing(folder):
    # OS lock releases on crash. A stale empty lock file never blocks recovery.
    with (folder / "snapshot.lock").open("a+b") as lock:
        lock.seek(0)
        if os.name == "nt":
            import msvcrt
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def store(root):
    return (root / "maintenance" / "taxonomy").resolve()


def config(folder):
    spec = read(folder / "pipeline.json")
    if spec["schema"] != 1 or not re.fullmatch(r"[0-9-]{10}", spec["seed"]):
        raise ValueError("Unknown taxonomy seed or schema")
    return spec


def current(folder):
    state = read(folder / "current.json")
    if not re.fullmatch(r"(?:[0-9-]{10}|snapshots/[0-9a-f]{64})", state["directory"]):
        raise ValueError("Invalid taxonomy directory")
    path = folder / state["directory"]
    if sha((path / "works.csv").read_bytes()) != state["tables"]["works.csv"]:
        raise ValueError("Active tags changed after verification")
    return state


def initialize(root, batch):
    """Anchor the curated baseline once using its actual verified publication receipt."""
    folder = store(root)
    spec = config(folder)
    seed = folder / spec["seed"]
    receipt = read(batch / "publication-audit.json")
    activation = read(batch / "activation-report.json")
    catalog_bytes = (root / "public-site/data/catalog.json").read_bytes()
    catalog = json.loads(catalog_bytes)
    if (receipt["status"] != "published-and-verified" or receipt["release"] != spec["release"]
            or receipt["counts"] != catalog["counts"] or activation["status"] != "published"
            or Path(activation["release"]).name != receipt["release"]
            or sha(catalog_bytes) != spec["catalogSha256"]
            or sha((seed / "works.csv").read_bytes()) != spec["worksSha256"]):
        raise ValueError("Seed, catalog and verified release must agree")
    validate_rows(indexed(read_rows(seed / "works.csv")), visible(catalog))
    state = dict(schema=1, directory=spec["seed"], release=spec["release"],
                 catalogSha256=spec["catalogSha256"], contentSha256=sha(encode(catalog)),
                 counts=catalog["counts"], tables={"works.csv": spec["worksSha256"]})
    with writing(folder):
        if (folder / "current.json").exists() and state != current(folder):
            raise ValueError("Refusing to reset a newer active taxonomy")
        save(folder / "current.json", state)
    return state


def rules(folder, spec):
    seed = folder / spec["seed"]
    families = indexed(read_rows(seed / "families.csv"), "family")
    aliases = defaultdict(set)
    original = (seed/"works.csv").read_bytes()
    if sha(original) != spec["worksSha256"]:
        raise ValueError("Baseline labels changed outside the reviewed pipeline")
    for r in read_rows(seed / "works.csv"):
        if (r["attribution"] == "source-label" and r["familyBasis"] != "reviewed-exception"
                and r["family"] != "Other" and len(r["modelRaw"]) > 3):
            aliases[r["modelRaw"]].add(r["family"])
    return families, aliases


def demo_key(item):
    motion = item.get("motionPreview") or {}
    link = motion.get("src") if motion.get("type") == "iframe" else item.get("demoUrl")
    if not link:
        return None
    url = urlsplit(link)
    if (url.scheme != "https" or url.netloc != "pelicanmap-demos.aveniqa.com"
            or not re.fullmatch(r"/demos/[a-zA-Z0-9_./-]+", url.path) or ".." in url.path):
        return None
    return "demos" + url.path + ("index.html" if url.path.endswith("/") else "")


def demo_signals(catalog, previous, delta, tree):
    """Read only local bytes bound to this release. No demo rendering, URLs or untrusted code execution."""
    old = visible(previous)
    base = Path(tree) / "public-demos"
    if not base.is_dir():
        return {}
    result = {}
    for key, item in visible(catalog).items():
        entry = demo_key(item)
        if not entry or not entry.endswith((".html", ".htm")):
            continue
        meta = delta["files"].get(entry)
        if not meta or meta["bytes"] > 24*1024*1024:
            continue
        if (key in old and demo_key(old[key]) == entry and item.get("sourceUrl") == old[key].get("sourceUrl")
                and item.get("format") == old[key].get("format")
                and delta["baseline"]["files"].get(entry) == meta):
            continue
        file = base / entry.removeprefix("demos/")
        if not file.is_file() or not file.resolve().is_relative_to(base.resolve()):
            continue
        if file.stat().st_size != meta["bytes"]:
            raise ValueError("Demo size changed since release packaging: " + key)
        payload = file.read_bytes()
        if sha(payload) != meta["sha256"]:
            raise ValueError("Demo changed since release packaging: " + key)
        try:
            result[key] = markup_signals(payload)
        except (AssertionError, ValueError, RecursionError):
            result[key] = {"markupHints": "markup-unresolved", "technologyEvidence": ""}
    return result


def project(catalog, previous, tags, inventory, families, aliases, reviewed, signals=None):
    """Never reclassify an old case for a change to a neighbouring model's sort position."""
    old, new = visible(previous), visible(catalog)
    validate_rows(tags, old)
    rows, diff = {}, []
    # An event belongs to a model, never to its family or bare name. Reuse only
    # unique, reviewed event evidence. An event does not establish a launch date.
    events = defaultdict(set)
    for row in tags.values():
        if row.get("eventDate") and row.get("eventStatus") and row.get("attribution") == "source-label":
            events[(row["groupKey"],row["family"],row["modelLabel"])].add((row["eventDate"],row["eventStatus"]))
    keys = list(next(iter(tags.values())))
    # The original 99-column audit predates two optional intake columns.
    extra = [k for k in ("taskBasis", "sourceWeightFile") if k not in keys]
    keys.extend(extra)
    for key, item in sorted(new.items(), key=lambda kv: kv[1]["caseNumber"]):
        prior = old.get(key)
        if prior and item["caseNumber"] != prior["caseNumber"]:
            raise ValueError("Unstable case number for " + key)
        before = tags.get(key, {})
        if before and extra:
            before = dict(before, taskBasis="curated-seed",
                          sourceWeightFile=str((prior.get("generationConditions") or {}).get("sourceReportedWeightFile") or ""))
        after = derive(item, prior, before, families, aliases, inventory, reviewed.get(key),
                       (signals or {}).get(key))
        if before and before["groupKey"] != after["groupKey"]:
            after.update(eventDate="", eventStatus="")
        event = events.get((after["groupKey"],after["family"],after["modelLabel"]))
        if not after.get("eventDate") and event and len(event)==1 and after["attribution"] == "source-label":
            stamp, status = next(iter(event))
            if after["workDate"] < stamp[:len(after["workDate"])]:
                status="work-predates-event"
            after.update(eventDate=stamp,eventStatus=status)
        unknown = after.keys() - set(keys)
        if unknown:
            raise ValueError(f"Unexpected taxonomy fields: {unknown}")
        rows[key] = {field: after.get(field, "") for field in keys}
        changes = [k for k in keys if before.get(k, "") != rows[key][k]]
        if changes:
            diff.append(dict(id=key, caseNumber=item["caseNumber"], action="update" if before else "add",
                             changedFields=" ".join(changes)))
    for key in sorted(old.keys() - new.keys()):
        if not any(x["id"] == key for x in catalog["items"]):
            raise ValueError(f"Missing retained archive identity: {key}")
        diff.append(dict(id=key, caseNumber=old[key]["caseNumber"], action="withdraw", changedFields="scope"))
    validate_rows(rows, new)
    return rows, diff


def staged_data(folder, state):
    digest = state["key"]
    if not re.fullmatch("[0-9a-f]{64}", digest):
        raise ValueError("Invalid taxonomy snapshot key")
    path = folder / "snapshots" / digest
    info = read(path / "snapshot.json")
    if sha(encode(info)) != digest:
        raise ValueError("Invalid taxonomy snapshot receipt")
    for name, expected in info["tables"].items():
        if not re.fullmatch("[a-z-]+[.]csv", name) or sha((path / name).read_bytes()) != expected:
            raise ValueError("Staged taxonomy changed: " + name)
    return info


def decision_hash(batch):
    source = batch / DECISIONS
    return sha(source.read_bytes()) if source.exists() else None


def verify_coordinates(site_tree, rows, files, updated):
    """A separately edited atlas must not diverge from the labels being promoted."""
    key = "site/data/atlas/coordinates.json"
    path = site_tree / "public-site/data/atlas/coordinates.json"
    if key not in files and not path.exists() and not (site_tree / "site/cube/template.html").exists():
        return  # Pre-atlas historical replay.
    if key not in files or not path.is_file() or sha(path.read_bytes()) != files[key]["sha256"]:
        raise ValueError("Atlas coordinates missing from the verified delta")
    atlas = read(path)
    expected = {key: (row["family"], row["cubeForm"] if row["cubeForm"] in {"static","motion","3d-game"} else "unknown")
                for key, row in rows.items()}
    if (atlas.get("schema") != 1 or atlas.get("updated") != updated
            or len(atlas.get("coordinates", [])) != len(expected) or atlas.get("count") != len(expected)
            or {key:(family, form) for key, family, form in atlas["coordinates"]} != expected):
        raise ValueError("Atlas family or form diverges from reviewed labels")


def stage(root, batch, delta, package_sha, *, site_tree=None):
    folder = store(root)
    if not folder.is_dir():
        if (root / "maintenance/collection-pending.json").exists():
            raise ValueError("Missing local maintenance/taxonomy directory")
        return None  # Public clone has no private collection data.
    spec = config(folder)
    active = current(folder)
    baseline = delta["baseline"]
    if baseline["files"][CATALOG]["sha256"] != active["catalogSha256"]:
        raise ValueError("Taxonomy lags the locked baseline. Finish verify for the earlier batch first.")
    previous = read(batch / "catalog-before.json")
    if sha(encode(previous)) != active["contentSha256"]:
        raise ValueError("Unexpected catalog-before.json for the active tags")
    digest = delta["files"][CATALOG]["sha256"]
    payload = ((site_tree or root) / "public-site/data/catalog.json").read_bytes()
    if sha(payload) != digest:
        raise ValueError("Tag input differs from packaged catalog")
    catalog = json.loads(payload)
    decisions = decision_hash(batch)
    reviewed = overrides(batch / DECISIONS, batch.name, visible(catalog))
    if decisions != decision_hash(batch):
        raise ValueError("Label review changed during build")
    old = indexed(read_rows(folder / active["directory"] / "works.csv"))
    signals = demo_signals(catalog, previous, delta, site_tree or root)
    rows, diff = project(catalog, previous, old, delta["files"], *rules(folder, spec), reviewed, signals)
    verify_coordinates(site_tree or root, rows, delta["files"], catalog.get("updated"))
    tables = summarize(rows)
    tables["works.csv"] = csv_bytes(list(rows.values()))
    tables["changes.csv"] = csv_bytes(diff, ["id", "caseNumber", "action", "changedFields"])
    info = dict(schema=1, baseDirectory=active["directory"], baseCatalog=active["catalogSha256"],
                baseRelease=baseline["release"], catalogSha256=digest, contentSha256=sha(encode(catalog)),
                counts=catalog["counts"], changes={op: sum(r["action"] == op for r in diff)
                                                  for op in ("add", "update", "withdraw")},
                reviewSha256=decisions, tables={name: sha(data) for name, data in tables.items()})
    key = sha(encode(info))
    path = folder / "snapshots" / key
    state = dict(key=key, packageSha256=package_sha)
    with writing(folder):
        if active != current(folder):
            raise ValueError("Active tags moved during build")
        if not (path / "snapshot.json").exists():
            for name, data in tables.items():
                write(path / name, data)
            save(path / "snapshot.json", info)
        staged_data(folder, state)
        write(batch / "taxonomy-changes.csv", tables["changes.csv"])
        save(batch / STATE, state)
    return dict(status="staged", snapshot=key, changes=info["changes"], counts=info["counts"])


def preflight(root, batch, request):
    folder = store(root)
    if not folder.is_dir() and not (batch / STATE).exists() and not (root / "maintenance/collection-pending.json").exists():
        return None
    state = read(batch / STATE)
    info = staged_data(folder, state)
    active = current(folder)
    if (request["packages"]["pelicanmap-update.tar.gz"]["sha256"] != state["packageSha256"]
            or request.get("taxonomySnapshot") != state["key"]
            or request["counts"] != info["counts"] or request["baselineRelease"] != info["baseRelease"]
            or decision_hash(batch) != info["reviewSha256"]):
        raise ValueError("Release or reviewed tags changed since staging")
    if active["directory"] not in (info["baseDirectory"], "snapshots/" + state["key"]):
        raise ValueError("Taxonomy advanced; do not replay a stale release")
    return state, info


def confirm(root, batch, request, result):
    # Pre-integration historical verify remains read-only. New deployments explicitly require a stage.
    if not (batch / STATE).exists() and not request.get("taxonomySnapshot"):
        return None
    if result["status"] != "published-and-verified" or result["canonicalCache"].get("stale"):
        return {"status": "awaiting-cache-verification"}
    folder = store(root)
    with writing(folder):
        state, info = preflight(root, batch, request)
        activation = result["activation"]
        if (result["counts"] != info["counts"] or result["live"]["counts"] != info["counts"]
                or result["canonicalCache"]["status"] != "passed"
                or activation["status"] != "published" or activation["counts"] != info["counts"]
                or Path(activation["release"]).name != result["release"]
                or activation["baseRelease"] != info["baseRelease"]
                or request.get("taxonomySnapshot") != state["key"]):
            raise ValueError("Live verification and the staged taxonomy disagree")
        next_state = dict(schema=1, directory="snapshots/" + state["key"], release=result["release"],
                          catalogSha256=info["catalogSha256"], contentSha256=info["contentSha256"],
                          counts=info["counts"], tables=info["tables"])
        active = current(folder)
        if active["directory"] == next_state["directory"] and active != next_state:
            raise ValueError("The taxonomy snapshot already belongs to a different release")
        if active != next_state:
            save(folder / "current.json", next_state)
        verified = dict(status="verified", release=result["release"], snapshot=state["key"],
                        changes=info["changes"], catalogSha256=info["catalogSha256"])
        save(batch / "taxonomy-verified.json", verified)
        return verified


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["initialize", "status"])
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--batch", type=Path)
    args = parser.parse_args()
    if args.mode == "initialize":
        if not args.batch:
            parser.error("--batch is required to verify the original release")
        output = initialize(args.root, args.batch)
    else:
        output = current(store(args.root))
    print(json.dumps(output, ensure_ascii=False, indent=2))
