"""Replay one or more consecutive archived releases, withholding new IDs from the dictionary.
Uses actual checked packages and historical receipts. Writes only in the supplied test folder.
"""
from collections import Counter
import argparse
import hashlib
import json
from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory

import collection_taxonomy as tx
import taxonomy_release as tr

FIELDS = """caseNumber scope taskTag scopeReview family workDate quarter cubeForm medium effort effortState
modelRaw modelLabel groupKey sourceUrl firstMediaSha256 attribution technologyEvidence markupHints
turnMode quantization motionType generationEvidenceClass eventDate eventStatus""".split()


def verify(test, label):
    if not test:
        raise ValueError(label)


def withdraw_seed(directory, store, spec, before, original, first):
    """Set up a clean registry that cannot look up a held-out ID, label or alias."""
    seed = directory/spec["seed"]
    seed.mkdir(parents=True)
    prior = {key:original[key] for key in tx.visible(before)}
    tx.validate_rows(prior,tx.visible(before))
    payload = tx.csv_bytes(list(prior.values()))
    tr.write(seed/"works.csv",payload)
    tr.write(seed/"families.csv",(store/spec["seed"]/"families.csv").read_bytes())
    tr.save(directory/"pipeline.json",dict(spec,worksSha256=tr.sha(payload)))
    tr.save(directory/"current.json",dict(schema=1,directory=spec["seed"],
            release=first["release"],contentSha256=tr.sha(tr.encode(before)),
            catalogSha256=first["files"][tr.CATALOG]["sha256"],tables={"works.csv":tr.sha(payload)}))


def simulate(home, directory, batch, previous, receipt, request, delta, data, package_sha):
    temp=home/"batches"/batch.name
    tr.write(home/"public-site/data/catalog.json",data)
    tr.save(temp/"catalog-before.json",previous)
    old=tr.current(directory)
    snapshot=tr.stage(home,temp,delta,package_sha)
    incoming=dict(request,taxonomySnapshot=snapshot["snapshot"])
    tr.preflight(home,temp,incoming)
    verify(old==tr.current(directory),"Staging advanced the active pointer")
    stale=dict(receipt,status="published-cache-refresh-required")
    tr.confirm(home,temp,incoming,stale)
    verify(old==tr.current(directory),"Stale cache advanced the active pointer")
    first=tr.confirm(home,temp,incoming,receipt)
    second=tr.confirm(home,temp,incoming,receipt)
    verify(first==second,"Re-verification was not idempotent")
    state=tr.current(directory)
    rows=tx.indexed(tx.read_rows(directory/state["directory"]/"works.csv"))
    catalog=json.loads(data)
    tx.validate_rows(rows,tx.visible(catalog))
    no_op,changes=tr.project(catalog,catalog,rows,delta["files"],*tr.rules(directory,tr.config(directory)),{})
    verify(no_op==rows and not changes,"Repeated classification changed the result")
    return snapshot,rows,state


def replay(root,archive_batch,output,earlier=()):
    live_store=tr.store(root)
    spec=tr.config(live_store)
    seed=live_store/spec["seed"]
    anchor=tx.indexed(tx.read_rows(seed/"works.csv"))
    real_state=tr.current(live_store)
    output.mkdir(parents=True,exist_ok=True)
    batches=[*earlier,archive_batch]
    runs=[]
    held=set()
    with TemporaryDirectory(dir=output) as tmp:
        home=Path(tmp)
        directory=tr.store(home)
        for batch in batches:
            previous=tr.read(batch/"catalog-before.json")
            receipt=tr.read(batch/"publication-audit.json")
            request=tr.read(batch/"deployment.json")
            package_sha=request["packages"]["pelicanmap-update.tar.gz"]["sha256"]
            package=batch/"pelicanmap-update.tar.gz"
            with package.open("rb") as stream:
                verify(hashlib.file_digest(stream,"sha256").hexdigest()==package_sha,"Payload checksum mismatch")
            with tarfile.open(package) as tar:
                delta=json.load(tar.extractfile("release-delta.json"))
                data=tar.extractfile(tr.CATALOG).read()
                catalog=json.loads(data)
                new_items=tx.visible(catalog)
                verify(tr.sha(data)==delta["files"][tr.CATALOG]["sha256"],"Catalog checksum mismatch")
                # Only local reviewed demo HTML is relevant. Never unpack a tar tree or execute a demo.
                entries=set(tar.getnames())
                for item in new_items.values():
                    asset=tr.demo_key(item)
                    if not asset or asset not in entries or not asset.endswith((".html",".htm")):
                        continue
                    meta=tar.getmember(asset)
                    if meta.isfile() and meta.size<=24*1024*1024:
                        tr.write(home/"public-demos"/asset.removeprefix("demos/"),tar.extractfile(meta).read())
            if not runs:
                withdraw_seed(directory,live_store,spec,previous,anchor,delta["baseline"])
            before_items=tx.visible(previous)
            added=new_items.keys()-before_items.keys()
            verify(not held.intersection(added),"Duplicate holdout ID")
            held.update(added)
            info,rows,state=simulate(home,directory,batch,previous,receipt,request,delta,data,package_sha)
            verify(info["changes"]["add"]==len(added),"New ID count mismatch")
            runs.append(dict(batch=batch.name,verifiedRelease=receipt["release"],before=len(before_items),after=len(rows),
                        changes=info["changes"],noOpChanges=0,repeatedVerify=True,staleCacheProtected=True,
                        snapshot=info["snapshot"],packageSha256=package_sha))
        verify(tr.sha(data)==spec["catalogSha256"] and receipt["release"]==spec["release"],"Not the audited release")
        verify(set(rows)==set(anchor),"Identity mismatch")
        errors={k:[f for f in FIELDS if rows[k][f]!=anchor[k][f]] for k in sorted(held)}
        differences=Counter(f for k in held for f in anchor[k] if rows[k][f]!=anchor[k][f])
        tr.write(output/"replayed.csv",tx.csv_bytes(sorted((rows[k] for k in held),key=lambda x:int(x["caseNumber"]))))
        tables=directory/state["directory"]
        derived={}
        for name in ("effort-groups.csv","cube-counts.csv","models.csv","tasks.csv","coverage.csv"):
            derived[name]=len(tx.read_rows(tables/name))
        groups=tx.read_rows(tables/"effort-groups.csv")
        cases=tx.read_rows(tables/"cube-counts.csv")
        verify(sum(int(c["count"]) for c in cases)==len(rows),"Wrong aggregate")
        by_group=lambda rows:{r["groupKey"]:set(r["caseNumbers"].split()) for r in rows}
        verify(by_group(groups)==by_group(tx.read_rows(seed/"effort-groups.csv")),"Eligible group mismatch")
        verify(tr.current(live_store)==real_state,"Live pointer changed during replay")
        report=dict(mode="offline-holdout",verifiedRelease=receipt["release"],before=runs[0]["before"],
            after=len(rows),changes={op:sum(r["changes"][op] for r in runs) for op in ("add","update","withdraw")},
            comparedFields=FIELDS,mismatches={k:v for k,v in errors.items() if v},otherColumnDiffs=dict(differences),
            noOpChanges=0,repeatedVerify=True,packageSha256=package_sha,batches=runs,derivedTables=derived,
            protectedLiveState=True)
        tr.save(output/"replay.json",report)
        return report


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=tr.ROOT)
    parser.add_argument("--batch",type=Path,required=True)
    parser.add_argument("--earlier",type=Path,action="append",default=[])
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    report=replay(args.root,args.batch,args.output,args.earlier)
    print(json.dumps(report,indent=2))
    raise SystemExit(bool(report["mismatches"]))
