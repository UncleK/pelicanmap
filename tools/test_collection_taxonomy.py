import copy
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import Mock, patch

import collection_taxonomy as tags
import taxonomy_release as release
import publish_incremental as publisher


def item(key="a", number=1):
    return dict(id=key, caseNumber=number, caseVisible=True, timelineVisible=True, topicTags=[],
                title="A", author="Source submitter", model="Claude Opus 5.5", modelFamilies=["Claude"],
                modelTimeline={"key": "opus-v5-5", "label": "Claude Opus 5.5"},
                source="community", sourceUrl="https://example.org/" + key,
                date="2026-07-11", datePrecision="day", dateBasis="source-publication",
                promptCategory="classic", task="pelican_bicycle", format="svg", originalForm="svg",
                thumbnail="/media/" + key + ".svg", media=[{"src": "/media/" + key + ".svg"}],
                generationConditions={"sourceThinkingLevel": "High", "tool": "CLI"},
                generationMethod="code-generated", codeGenerationEvidence=["https://example.org/" + key])


def catalog(*items):
    return dict(items=list(items), counts={"cases": len(items), "timeline": sum(r["timelineVisible"] for r in items)})


class ClassifierTests(unittest.TestCase):
    def test_reviewed_derivative_task_preserves_scope(self):
        i = dict(item(), timelineVisible=False, topicTags=["derivative"], promptCategory="derivative")
        classic = dict(i, promptStatus=tags.CLASSIC_HTML)
        kept = tags.derive(classic, None, {}, {}, {}, {})
        self.assertEqual((kept["taskTag"], kept["scope"], kept["scopeReview"]),
                         ("pelican-bicycle", "derivative", "classic-prompt-in-derivatives"))
        for fields, name in [({"promptStatus": "两个自行车骑鹈鹕"}, "role-reversal"),
                             ({"format": "game"}, "game-extension"),
                             ({"notes": "模型版本未证"}, "derivative-unspecified"),
                             ({"title": "海报设计"}, "exhibition")]:
            self.assertEqual(tags.task_tags(dict(i, **fields))["taskTag"], name)
        self.assertEqual(tags.task_tags(dict(item(),title="海报"))["taskTag"],"pelican-bicycle")
        self.assertEqual(tags.run_tags({"originalLevel":"Max · Baseline"})["effortState"],"archived-level")

    def test_html_markup_is_evidence_only_for_substantive_vector_work(self):
        title = b'<svg viewBox="0 0 18 18">'+(b'<path/>'*18)+b'</svg>'
        icons = tags.markup_signals(title+b'<script>var example="<svg><path/></svg>"</script>')
        self.assertEqual(icons,{"technologyEvidence":"","markupHints":"svg-tag"})
        art = title.replace(b"18 18", b"800 600")
        self.assertEqual(tags.markup_signals(art)["technologyEvidence"], "html-svg")
        self.assertEqual(tags.markup_signals(art+b"<canvas></canvas>")["technologyEvidence"], "")
        for src in ["file:///demos/a/","https://other.org/demos/x/",
                    "https://pelicanmap-demos.aveniqa.com/demos/../x.html"]:
            self.assertIsNone(release.demo_key({"demoUrl":src}))

    def test_model_comparisons_require_distinct_evidenced_labels(self):
        a=tags.derive(item(),None,{}, {"Claude":{}},{}, {})
        b=tags.derive(item("b",2),None,{}, {"Claude":{}},{}, {})
        with tempfile.TemporaryDirectory() as folder:
            file=Path(folder)/"groups.csv"
            for label, expected in [("high",0),("low",1)]:
                b["effort"]=label
                file.write_bytes(tags.summarize({"a":a,"b":b})["effort-groups.csv"])
                self.assertEqual(len(tags.read_rows(file)),expected)
            b["sourceVerifiedAs"]="unverified"
            file.write_bytes(tags.summarize({"a":a,"b":b})["effort-groups.csv"])
            self.assertEqual(tags.read_rows(file),[])

    def test_ambiguous_and_unreported(self):
        for g, label, state in [
            ({}, "L1", "unknown"), ({}, "Pro-fast", "unknown"), ({}, "Max", "archived-level"),
            ({}, "Beta · Max effort", "archived-level"),
            ({"effort": "Default"}, "high", "default"),
            ({"requestedReasoningEffort": "low"}, "low", "requested-only"),
            ({"sourceThinkingLevel": "Max", "effort": "low"}, "", "ambiguous"),
            ({"sourceSetting": "low", "settingMappingUnverified": True}, "low", "ambiguous"),
            ({"reasoningEnabled": False}, "", "mode-only"), ({"thinkingBudget": 0}, "", "budget-only"),
            ({"reasoningEffort": "Not sure"}, "Max", "unknown"),
            ({"sourceConditions": "Thinking: XHigh Ran with: LM Studio Mode: Single-turn"}, "", "source-level"),
        ]:
            with self.subTest(g=g, label=label):
                r = tags.run_tags({"generationConditions": g, "originalLevel": label})
                self.assertEqual(r["effortState"], state)
                self.assertEqual(bool(r["effort"]), state.endswith("-level"))

    def test_family_and_time(self):
        families = {n: {} for n in ["Qwen", "Claude", "GPT", "XBai", "Hunyuan", "Ornith"]}
        for label, old, new in [("Qwen 3.6 (Claude Opus distilled)", "Claude", "Qwen"),
                                ("XBai o4", "GPT", "XBai"), ("Hy4 Flash", "Other", "Hunyuan"),
                                ("Ornith-1.5", "Other", "Ornith"), ("Ornithology 1.5", "Other", "Other"),
                                ("model trained by Ornith-1.5", "Other", "Other"),
                                ("Kibitz (anonymous label)", "Other", "Other")]:
            r = tags.model_tags(dict(model=label, modelFamilies=[old]), families, {})
            self.assertEqual(r["family"], new)
        annual = tags.date_tags(dict(date="2025", datePrecision="year", dateBasis="source-described-year"), {})
        self.assertEqual(annual["quarter"], "")
        monthly = tags.date_tags(dict(date="2026-04", datePrecision="month", dateBasis="source-described-month"), {})
        self.assertEqual(monthly["quarter"], "2026Q2")
        self.assertFalse(monthly["generationDateReported"])
        self.assertTrue(tags.date_tags(item(), {"sourceReportedGenerationDate": "2026-07-12"})["dateWarning"])

    def test_regeneration_preserves_review_and_single_id(self):
        i = item()
        curated = tags.derive(i, None, {}, {}, {}, {}, {"effort": "max", "effortState": "source-level",
                                                       "technologyEvidence": "svg-file"})
        updated = copy.deepcopy(i)
        updated["generationConditions"]["totalTokens"] = 542
        updated["thumbnail"] = "/media/repaired.png"
        fresh = tags.derive(updated, i, curated, {}, {}, {"site/media/repaired.png": dict(bytes=42)})
        self.assertEqual((fresh["effort"], fresh["sourceTokens"], fresh["thumbBytes"]), ("max", "542", "42"))
        updated["generationConditions"]["sourceThinkingLevel"] = "xhigh"
        fresh = tags.derive(updated, i, curated, {}, {}, {})
        self.assertEqual(fresh["effort"], "xhigh")
        dup = catalog(i, item("different", 1))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            tags.visible(dup)
        with self.assertRaises(ValueError):
            tags.derive(dict(i, media=[{"src": "/a", "sha256": "abc"}]), None, {}, {}, {}, {"site/a": {"sha256": "def"}})


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.batch = self.root / "next"
        self.batch.mkdir()
        self.store = release.store(self.root)
        self.seed = self.store / "2027-01-02"
        self.seed.mkdir(parents=True)
        self.before = catalog(item())
        self.after = catalog(item(), dict(item("b", 2), timelineVisible=False, topicTags=["derivative"],
                                         promptCategory="beagle-boat"))
        self.path = self.root / "public-site/data/catalog.json"
        self.path.parent.mkdir(parents=True)
        self.path.write_bytes(release.encode(self.before))
        self.before_hash = release.sha(self.path.read_bytes())
        release.save(self.batch / "catalog-before.json", self.before)
        labels = tags.derive(item(), None, {}, {"Claude": {"organization": "Anthropic"}}, {}, {})
        (self.seed / "works.csv").write_bytes(tags.csv_bytes([labels]))
        (self.seed / "families.csv").write_bytes(tags.csv_bytes([{"family": "Claude", "organization": "Anthropic"}]))
        release.save(self.store / "pipeline.json", dict(schema=1, seed=self.seed.name, release="r1",
                     catalogSha256=self.before_hash, worksSha256=release.sha((self.seed / "works.csv").read_bytes())))
        release.save(self.root / "publication-audit.json", dict(status="published-and-verified", release="r1", counts=self.before["counts"]))
        release.save(self.root / "activation-report.json", dict(release="/srv/r1", status="published"))
        release.initialize(self.root, self.root)
        self.path.write_bytes(release.encode(self.after))
        self.delta = dict(baseline=dict(release="r1", files={release.CATALOG: {"sha256": self.before_hash}}),
                          files={release.CATALOG: {"sha256": release.sha(self.path.read_bytes())}})
        self.request = dict(packages={"pelicanmap-update.tar.gz": {"sha256": "payload"}}, counts=self.after["counts"],
                            baselineRelease="r1", publisherChanges={})
        self.result = dict(status="published-and-verified", release="r2", counts=self.after["counts"],
                           live=dict(counts=self.after["counts"], affectedRecords=["b"]), canonicalCache=dict(status="passed", stale=[]),
                           activation=dict(status="published", counts=self.after["counts"], release="/srv/r2", baseRelease="r1"))

    def stage(self):
        info = release.stage(self.root, self.batch, self.delta, "payload")
        self.request["taxonomySnapshot"] = info["snapshot"]
        return info

    def test_staging_does_not_publish_or_replace_original(self):
        one = self.stage()
        self.assertEqual(self.stage(), one)
        self.assertEqual(one["changes"], {"add": 1, "update": 0, "withdraw": 0})
        stale = dict(self.result, status="published-cache-refresh-required")
        release.confirm(self.root, self.batch, self.request, stale)
        self.assertEqual(release.current(self.store)["release"], "r1")
        result = release.confirm(self.root, self.batch, self.request, self.result)
        self.assertEqual(result, release.confirm(self.root, self.batch, self.request, self.result))
        pointer = release.current(self.store)
        self.assertEqual(pointer["release"], "r2")
        self.assertEqual(tags.read_rows(self.store / pointer["directory"] / "works.csv")[1]["taskTag"], "beagle-boat")
        with self.assertRaises(ValueError):
            self.stage()

    def test_daily_build_and_next_release_use_identical_labels(self):
        import os
        from PIL import Image, ImageDraw
        import public_atlas
        from release_delta import metadata
        output=self.root/'public-site'
        (output/'media').mkdir()
        self.after['updated']='2027-01-02'
        for record in self.after['items']:
            ident=record['id']
            record.update(thumbnail='/media/'+ident+'.png',format='image')
            record['media']=[{'src':record['thumbnail']}]
            picture=Image.new('RGB',(180,140),'white')
            ImageDraw.Draw(picture).line((10,10,160,120),fill='black',width=4)
            file=output/record['thumbnail'].lstrip('/')
            picture.save(file)
            self.delta['files']['site'+record['thumbnail']]=metadata(file)
        self.path.write_bytes(release.encode(self.after))
        self.delta['files'][release.CATALOG]=metadata(self.path)
        release.save(self.batch/'baseline.json',self.delta['baseline'])
        with patch.object(public_atlas,'ROOT',self.root),patch.dict(os.environ,{'PELICAN_ATLAS_BATCH':str(self.batch)}):
            built=public_atlas.overview(output,self.after)
        self.assertEqual(built['works'],2)
        self.assertEqual(built['byScope'],{'standard':1,'derivative':1})
        coords=output/'data/atlas/coordinates.json'
        self.delta['files']['site/data/atlas/coordinates.json']=metadata(coords)
        self.assertEqual(release.read(coords)['coordinates'][1][1],'Claude')
        info=self.stage()
        self.assertEqual(info['changes']['add'],1)
        self.assertEqual(release.current(self.store)['release'],'r1')
        self.assertEqual(release.confirm(self.root,self.batch,self.request,self.result)['status'],'verified')
        self.assertEqual(release.current(self.store)['release'],'r2')

    def test_hashed_html_drift_is_rejected_before_publication(self):
        root=self.root
        source="https://pelicanmap-demos.aveniqa.com/demos/checked/"
        self.after["items"][1]["motionPreview"]={"type":"iframe","src":source}
        key="demos/demos/checked/index.html"
        blob=b'<svg viewBox="0 0 720 480">'+b"<path/>"*12+b"</svg>"
        self.delta["files"][key]={"bytes":len(blob),"sha256":release.sha(blob)}
        location=root/"public-demos/demos/checked/index.html"
        release.write(location,blob)
        data=release.demo_signals(self.after,self.before,self.delta,root)
        self.assertEqual(data["b"]["technologyEvidence"], "html-svg")
        location.write_bytes(b"z"*len(blob))
        with self.assertRaisesRegex(ValueError,"Demo changed"):
            release.demo_signals(self.after,self.before,self.delta,root)

    def test_wrong_target_and_checksum_are_rejected(self):
        self.stage()
        with self.assertRaises(ValueError):
            release.confirm(self.root, self.batch, self.request, dict(self.result, release="another"))
        staged = self.store / "snapshots" / self.request["taxonomySnapshot"]
        (staged / "works.csv").write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError, "changed"):
            release.preflight(self.root, self.batch, self.request)
        self.assertEqual(release.current(self.store)["release"], "r1")

    def test_manual_review_is_bound_to_specific_output(self):
        data = dict(schemaVersion="1", batch="next", id="b", sourceUrl="https://example.org/b",
                    reviewedAt="2027-01-02", reviewer="editor", evidenceLocator="https://example.org/b#tool",
                    changedFields="technologyEvidence", technologyEvidence="canvas", reviewNote="explicit source")
        path = self.batch / release.DECISIONS
        path.write_bytes(tags.csv_bytes([data]))
        info = self.stage()
        after = tags.read_rows(self.store / "snapshots" / info["snapshot"] / "works.csv")
        self.assertEqual(after[1]["technologyEvidence"], "canvas")
        path.write_bytes(tags.csv_bytes([dict(data, changedFields="scope")]))
        with self.assertRaises(ValueError):
            release.preflight(self.root, self.batch, self.request)
        with self.assertRaises(ValueError):
            self.stage()

    def test_group_event_is_not_an_implied_release(self):
        labels=tags.indexed(tags.read_rows(self.seed/"works.csv"))
        labels["a"].update(eventDate="2026-08-01",eventStatus="documented-event")
        result,_=release.project(self.after,self.before,labels,{},{"Claude":{}},{},{})
        self.assertEqual(result["b"]["eventStatus"],"work-predates-event")
        self.assertEqual(result["b"]["releaseDate"],"")
        self.after["items"][1]["modelTimeline"]={"key":"other","label":"Claude Opus 5.5"}
        result,_=release.project(self.after,self.before,labels,{},{"Claude":{}},{},{})
        self.assertEqual(result["b"]["eventDate"],"")

    def test_withdraw_keep_context_and_exclude_benchmark(self):
        retired = dict(item(), caseVisible=False, timelineVisible=False)
        second = item("b", 2)
        ref = dict(item("ref", 3), caseVisible=False, timelineVisible=False, referenceOnly=True)
        after = catalog(retired, second, ref)
        after["counts"]["cases"] = 1
        old = tags.indexed(tags.read_rows(self.seed / "works.csv"))
        rows, delta = release.project(after, self.before, old, {}, {}, {}, {})
        self.assertEqual(list(rows), ["b"])
        self.assertEqual(sorted(x["action"] for x in delta), ["add", "withdraw"])

    def test_publisher_verify_retries_cache_and_commits_once(self):
        self.stage()
        for name, value in [("delta-package", {}), ("activation-report", self.result["activation"]),
                            ("deployment", self.request), ("prepare", {"stage": "/scratch"})]:
            release.save(self.batch / (name + ".json"), value)
        (self.batch / "publisher-update.tar.gz").write_bytes(b"")
        stale = {"status": "cache-refresh-required", "stale": [{"url": "https://example.org/"}]}
        with patch.object(publisher, "ROOT", self.root), patch.object(publisher, "check", return_value=self.result["live"]), \
                patch.object(publisher, "check_cache", side_effect=[stale, self.result["canonicalCache"]]):
            self.assertEqual(publisher.verify(self.batch)["taxonomy"]["status"], "awaiting-cache-verification")
            self.assertEqual(release.current(self.store)["release"], "r1")
            self.assertEqual(publisher.verify(self.batch)["taxonomy"]["status"], "verified")
            self.assertEqual(release.current(self.store)["release"], "r2")

    def test_daily_build_then_upload_preflight(self):
        def package(_root, _baseline, filename, **_):
            data = release.encode(dict(self.delta, affectedRecords=["b"], changed={release.CATALOG: {}}))
            with tarfile.open(filename, mode="w:gz") as tar:
                obj = tarfile.TarInfo("release-delta.json")
                obj.size = len(data)
                tar.addfile(obj, io.BytesIO(data))
            return {}

        release.save(self.root / "site/additions.json", [])
        prepared = dict(assetVersion="1234567890ab", assetSemanticHashes={}, publisherSources={},
                        additionsMeta={"sha256": "old"}, apiUnitMeta={"sha256": "old"})
        for name, payload in [("prepare", prepared), ("baseline", self.delta["baseline"]),
                              ("reviewed-manifest", {"reviewed": True, "cases": [{"id": "b"}]}),
                              ("review", {}), ("gates", [{"exitCode": 0}])]:
            release.save(self.batch / (name + ".json"), payload)
        with patch.object(publisher, "ROOT", self.root), patch.object(publisher, "package", package), \
                patch.object(publisher, "publisher_files", return_value=[]), \
                patch.object(publisher, "check", return_value=self.result["live"]), \
                patch.object(publisher, "reuse_published_bytes"), patch.object(publisher.media_transport, "prepare"), \
                patch.object(publisher.subprocess, "run", return_value=Mock(returncode=0, stdout="", stderr="")):
            result = publisher.build(self.batch)
            self.assertEqual(result["taxonomy"]["changes"]["add"], 1)
            request = release.read(self.batch / "deployment.json")
            release.preflight(self.root, self.batch, request)
            self.assertNotIn("works.csv", request["packages"])
            (self.batch / release.DECISIONS).write_text("changed after approval")
            connection = Mock()
            with self.assertRaises(ValueError):
                publisher.publish(self.batch, connection)
            self.assertFalse(connection.mock_calls)


if __name__ == "__main__":
    unittest.main()
