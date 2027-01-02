"""Derive private PelicanMap labels from reviewed catalogue facts. No network or media IO."""
from collections import Counter, defaultdict
from datetime import date
from html.parser import HTMLParser
import csv
import html
import io
import json
import re
from urllib.parse import urlsplit

FORMS = {"svg": "static", "image": "static", "animation": "motion",
         "video": "motion", "3d": "3d-game", "game": "3d-game"}
EFFORT_FIELDS = (
    "reasoningEffort", "effort", "sourceThinkingLevel", "thinkingLevel", "thinkingEffort",
    "sourceEffortLabel", "effortSourceLabel", "sourceEffort", "sourceReasoningEffort",
    "sourceReasoningLabel", "reportedEffort", "sourceIndexedEffortLabel", "sourceThinking",
    "reasoningEnabled",
)
LEVELS = {"low", "medium", "high", "xhigh", "max", "minimal", "extra", "ultra",
          "extra high", "x-high", "max+", "reasoning extrahigh", "极高", "极高思考挡位",
          "中思考", "中", "高", "极高思考", "最大思考"}
EFFORT_STATES = {"source-level", "archived-level", "mode-only", "requested-only",
                 "budget-only", "interface-only", "default", "ambiguous", "unknown"}
REVIEWABLE = set("""displayCredit creditRole taskTag taskBasis scopeReview sourceArticle organization
family series modelLabel groupKey attribution sourceModelId modelInterface sizeLabel quantization
requestedEffort interfaceEffort requestedBudget reasoningMode effort effortState settingWarning
generationDateReported publicationDate dateWarning turnMode toolLabels workflowRaw technologyEvidence
sourceTokens sourceInputTokens sourceOutputTokens sourceCostUSD protocolText promptBasis promptRef
medium extraBasis note sourceLab""".split())
csv.field_size_limit(16 * 1024 * 1024)


def text(value):
    if value is None:
        return ""
    if isinstance(value, list):
        return " | ".join(text(v) for v in value if text(v))
    if isinstance(value, dict):
        return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return str(value)


def read_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def csv_bytes(rows, columns=None):
    buf = io.StringIO(newline="")
    writer = csv.DictWriter(buf, fieldnames=columns or list(rows[0]), quoting=csv.QUOTE_ALL)
    writer.writeheader()
    writer.writerows(rows)
    return buf.getvalue().encode("utf-8-sig")


def indexed(rows, key="id"):
    result = {}
    for item in rows:
        value = item[key]
        if not value or value in result:
            raise ValueError(f"Missing or duplicate {key}: {value!r}")
        result[value] = item
    return result


def visible(catalog):
    items = indexed(catalog["items"])
    rows = [r for r in items.values() if r.get("caseVisible") and not r.get("referenceOnly")]
    by_number = indexed(rows, "caseNumber")
    if any(type(k) is not int or k < 1 for k in by_number):
        raise ValueError("Counted items require positive numeric case numbers")
    for r in rows:
        if (not isinstance(r.get("timelineVisible"), bool)
                or r["timelineVisible"] == ("derivative" in (r.get("topicTags") or []))):
            raise ValueError(f"Inconsistent approved scope: {r['id']}")
    if len(rows) != catalog["counts"]["cases"] or sum(r["timelineVisible"] for r in rows) != catalog["counts"]["timeline"]:
        raise ValueError("Catalogue count mismatch")
    return indexed(rows)


def release_key(item):
    # Model chronology's "latest work" and inferred sort dates change for unrelated works.
    t = item.get("modelTimeline", {})
    return tuple(t.get(k) for k in ("key", "label", "status", "releaseDate", "sourceUrl"))


def first(mapping, *keys):
    return next((mapping[k] for k in keys if mapping.get(k) not in (None, "", [], {})), "")


def run_tags(item):
    g = item.get("generationConditions") or {}
    label = text(item.get("originalLevel")).strip()
    conditions = re.fullmatch(r"Thinking: (.+?)(?: Ran with: (.+?))? Mode: (.+)", text(g.get("sourceConditions")), re.I)
    found = [(k, html.unescape(text(g[k])).strip()) for k in EFFORT_FIELDS if g.get(k) not in (None, "", [])]
    if conditions:
        found.append(("sourceConditions", conditions[1]))
    # Generic setting may describe the client, context or payment tier.
    for k in ("sourceSetting", "setting"):
        if text(g.get(k)).strip().lower() in LEVELS:
            found.append((k, text(g[k]).strip()))
    distinct = {v.lower() for _, v in found if v.lower() in LEVELS}
    requested = first(g, "requestedReasoningEffort", "commandEffort", "requestedSetting")
    budget = first(g, "thinkingBudget", "reasoningBudget")
    if (match := re.fullmatch(r"thinking_budget[= ](\d+)", label, re.I)):
        budget = match[1]
    raw = " | ".join(dict.fromkeys(v for _, v in found))
    basis = " | ".join("generationConditions." + k for k, _ in found)
    warning = first(g, "settingMappingWarning", "settingCorrection", "effortPair")
    modes = {"on": "on", "enabled": "on", "true": "on", "thinking on": "on",
             "off": "off", "false": "off", "disabled": "off", "thinking off": "off",
             "none": "none", "non-thinking": "off"}
    recorded_modes = {modes[v.lower()] for _, v in found if v.lower() in modes}
    level = mode = ""
    if (warning or g.get("settingMappingUnverified") or len(distinct) > 1 or
            len(recorded_modes) > 1 or (distinct and recorded_modes.intersection({"off", "none"}))
            or "xhigh max" in raw.lower()):
        state, warning = "ambiguous", warning or "Conflicting or unverified setting"
    elif requested != "":
        state, basis = "requested-only", "generationConditions.request"
    elif g.get("interfaceEffort"):
        state, basis = "interface-only", "generationConditions.interfaceEffort"
    elif budget != "" and not distinct:
        state, basis = "budget-only", "thinking-budget"
    elif g.get("effortUnknown") or g.get("effortKnown") is False or g.get("reasoningEffortKnown") is False:
        state = "unknown"
    elif distinct:
        state, level = "source-level", next(iter(distinct))
    elif recorded_modes:
        state, mode = "mode-only", next(iter(recorded_modes))
    elif "default" in raw.lower() or re.match(r"^(?:source |model-)?default\b|^默认", label, re.I):
        state = "default"
    elif raw:
        state = "unknown"
    elif (match := re.search(r"(?:^| · )(low|medium|high|xhigh|max|minimal) effort$", label, re.I)):
        state, level, basis = "archived-level", match[1].lower(), "originalLevel.explicit-effort"
    elif (match := re.fullmatch(r"(minimal|low|medium|high|xhigh|max) · (?:baseline|GIH-DSH|run \d+)", label, re.I)):
        state, level, basis = "archived-level", match[1].lower(), "originalLevel.separate-run-label"
    elif label.lower() in LEVELS:
        state, level, basis = "archived-level", label.lower(), "originalLevel"
    elif label.lower() in modes:
        state, mode, basis = "mode-only", modes[label.lower()], "originalLevel"
    else:
        state = "unknown"
    turn = text(g.get("generationMode") or (conditions[3] if conditions else "")).lower()
    workflow = text(g.get("workflow"))
    if turn not in ("single-turn", "multi-turn"):
        turn = {"visual-agent-iteration": "multi-turn", "single-turn": "single-turn"}.get(workflow, "")
    tools = [text(g.get(k)) for k in ("tool", "sourceTool", "harness", "sourceHarness", "client", "ranWith")]
    if conditions and conditions[2]:
        tools.append(conditions[2])
    return dict(levelRaw=label, effortRaw=raw, requestedEffort=requested, effort=level, effortState=state,
                reasoningMode=mode, effortBasis=basis, settingWarning=warning,
                requestedBudget=budget, interfaceEffort=g.get("interfaceEffort"),
                workflowRaw=workflow, turnMode=turn, oneShotReported=g.get("oneShot"),
                humanEditReported=("yes" if g.get("humanEdited") is True or
                                   (conditions and conditions[3].lower() == "human-edited") else ""),
                toolLabels=" | ".join(dict.fromkeys(filter(None, tools))),
                sourceTokens=g.get("totalTokens"), sourceInputTokens=g.get("inputTokens"),
                sourceOutputTokens=g.get("outputTokens"), sourceCostUSD=g.get("reportedCostUSD"))


# Narrow aliases only. Never map bare numbers, teachers, vague short names or anonymous routes.
FAMILY_RULES = (
    (r"xbai[ -]?o4\b", "XBai"), (r"(?:openai[: /]+)?codex mini\b", "Codex"),
    (r"(?:腾讯混元\s*|(?:openrouter/)?tencent[: /]+)?(?:hunyuan|hy\s?[3-9])", "Hunyuan"),
    (r"(?:nvidia[: /]+)?nemotron\b", "Nemotron"), (r"(?:ibm[: /]+)?granite\b", "Granite"),
    (r"(?:thinkingmachines/)?inkling\b", "Inkling"), (r"(?:stepfun[: /]+)?step[ -]?\d", "Step"),
    (r"(?:xiaomi[: /]+)?mimo\b", "MiMo"), (r"(?:poolside[: /]+)?laguna\b", "Laguna"),
    (r"(?:inclusionai[: /]+)?ling(?:sante|[ -]|\d)", "Ling"),
    (r"(?:alibaba[: /]+|qwen[: /]+)?qwen(?:\b|\d)", "Qwen"),
    (r"(?:amazon[: /]+)?ergo\b", "Ergo"), (r"(?:meituan[: /]+)?longcat\b", "LongCat"),
    (r"^(?:deepseek[: /]+)?deepseek\b", "DeepSeek"),
)


def model_tags(item, families, aliases):
    g = item.get("generationConditions") or {}
    t = item.get("modelTimeline") or {}
    raw = item["model"].strip()
    source = item.get("modelFamilies") or []
    family = source[0] if len(source) == 1 and source[0] in families else "Other"
    key = t.get("key") or "label:" + raw
    label = t.get("label") or raw
    method = "catalog"
    for pattern, name in FAMILY_RULES:
        if re.match(pattern, raw, re.I) and name in families:
            family, method = name, "family-dictionary"
            break
    else:
        known = aliases.get(raw, set())
        if family == "Other" and len(known) == 1:
            family, method = next(iter(known)), "exact-family-alias"
        elif family == "Other" and not known and len(source) <= 1:
            # Only an unambiguous, leading full family token with a numeric version.
            # Do not promote a provider, a bare nickname or an incidental teacher name.
            matches = [name for name in families if name != "Other" and len(name) >= 3
                       and re.match(re.escape(name) + r"(?:[ -]?v?\d)(?![a-z]{2,})", raw, re.I)]
            if len(matches) == 1:
                family, method = matches[0], "family-dictionary"
    if re.search(r"匿名|anonymous|(?:\balpha\b|\brouter\b|路由未明)", raw, re.I) or g.get("anonymousOrRoutingLabelUnresolved"):
        attr, family = "alias-or-router", "Other"
    elif re.search(r"疑似|未披露|灰测|灰度|claimed|alleged|路由|unverified|unknown|\brouted\b", raw, re.I) or g.get("modelIdentityUnverified"):
        attr = "uncertain"
    elif re.search(r"distill|蒸馏", raw, re.I):
        attr = "distilled-label"
    elif re.fullmatch(r"(?:astra|luna|sol|terra|neon|carbon|opus|sonnet|haiku|fable)(?: \d[\d.]*)?", raw, re.I):
        attr = "short-label"
    else:
        attr = "source-label" if family != "Other" else "unresolved"
    org = families.get(family, {}).get("organization", "") if attr == "source-label" else ""
    series = re.search(r"\b(sonnet|opus|haiku|fable|astra|sol|terra|luna|codex|gpt-oss|flash|neon|argon|carbon|hydrogen|helium|ember|glimmer|spark|wonder)\b",
                       re.split(r"distill|蒸馏|\(", raw, maxsplit=1, flags=re.I)[0], re.I)
    size = re.search(r"(?<![a-z0-9.])(\d{1,4}(?:\.\d+)?B)(?![a-z0-9])", raw, re.I)
    return dict(modelRaw=item["model"], modelLabel=label, groupKey=key, timelineKey=t.get("key"),
                organization=org, family=family, familyBasis=method, catalogFamily=" | ".join(source),
                attribution=attr, series=series[1].lower() if series and attr == "source-label" else "",
                modelInterface=g.get("modelInterface"), sourceLabel=g.get("sourceModelLabel"),
                sourceModelId=first(g, "apiModel", "providerModelId", "sourceModelId"),
                sourceLab=g.get("sourceLab"), sizeLabel=g.get("modelSizeLabel") or (size[1] if size else ""),
                sizeBasis="source" if g.get("modelSizeLabel") else ("model-label" if size else ""),
                quantization=first(g, "quantization", "sourceQuantization"),
                sourceWeightFile=g.get("sourceReportedWeightFile"),
                modelClaimStatus=item.get("modelClaimStatus"), eventDate="", eventStatus="")

def date_tags(item, g):
    stamp = item["date"]
    precision = {4: "year", 7: "month", 10: "day"}.get(len(stamp))
    if not precision or precision != item.get("datePrecision", "day"):
        raise ValueError("Date precision mismatch for " + item["id"])
    normalized = date.fromisoformat(stamp + {"year": "-01-01", "month": "-01", "day": ""}[precision])
    if normalized.isoformat()[:len(stamp)] != stamp:
        raise ValueError("Invalid work date")
    basis = item["dateBasis"]
    run = text(first(g, "sourceReportedGenerationDate", "generationDate", "generatedOn", "sourceReportedRunAt",
                     "sourceReportedRunDate", "sourceRunDate", "sourceRunTimestamp"))
    generated = warning = ""
    if run:
        try:
            generated = date.fromisoformat(run[:10]).isoformat()
        except ValueError:
            warning = "imprecise-run-date"
        if generated and generated[:len(stamp)] > stamp:
            generated, warning = "", "reported-after-record"
    elif basis in {"author-reported-generation", "source-reported-generation", "source-described-generation",
                   "source-described-generation-date", "source-described-run", "source-described-run-day", "source-run"}:
        generated = stamp
    public = item.get("sourcePublicationDate")
    if not public and basis in {"source-publication", "earliest-source-publication",
                                "original-grid-publication", "original-source-publication", "source-reported-publication-date"}:
        public = stamp
    return dict(workDate=stamp, precision=precision, dateBasis=basis, year=stamp[:4],
                quarter=f"{stamp[:4]}Q{(normalized.month-1)//3+1}" if precision != "year" else "",
                month=stamp[:7] if precision != "year" else "", generationDateReported=generated,
                sourceRunRaw=run, dateWarning=warning, publicationDate=public,
                publishedTimestampRaw=g.get("sourcePublicationTimestamp"), recordedAt=g.get("sourceRecordedAt"))


TASK_NAMES = set("""adventure airplane-puzzle airplane-wing art-history beagle-boat beagle-onewheel
beagle-race carrying-bicycle character-swap combined-riders companion delivery dog-passenger
drawing-performance exhibition film flamingo-unicycle game-extension holiday interactive-control
material-study mechanical-study narrative opossum-escooter orbital racing-challenge recursion
role-reversal saturn-rings season-weather stunts style-study tower vehicle-change""".split())
CLASSIC_HTML = "create a self-contained html file with a 2d svg animation of a pelican riding a bicycle"


def derivative_task(item):
    """Use explicit task names or narrow positive evidence from reviewed fields, never visual inference."""
    g = item.get("generationConditions") or {}
    for tag in (g.get("sourcePromptVersion"), item.get("promptCategory"), text(item.get("task")).replace("_", "-")):
        if text(tag) in TASK_NAMES:
            return tag, "prompt-version", ""
    prompt = text(item.get("promptStatus")).strip()
    title, notes = text(item.get("title")), text(item.get("notes"))
    if re.search(r"自行车骑(?:着)?鹈鹕|bicycle riding a pelican\b", prompt, re.I):
        return "role-reversal", "promptStatus", ""
    if re.search(r"多画风切换|switch(?:ing)? between (?:different |multiple )?(?:art |visual )styles", prompt, re.I):
        return "style-study", "promptStatus", ""
    if re.search(r"海报|杂志封面|展览|poster\b|magazine cover\b", title, re.I):
        return "exhibition", "title", ""
    if item.get("format") == "game":
        return "game-extension", "format", ""
    if re.search(r"黑洞|银河系|行星轨道|\bblack hole\b|\bplanetary orbit\b", title+" "+notes, re.I):
        return "orbital", "title-or-notes", ""
    if re.search(r"追逐短片|动画电影|短篇电影|chase film\b", notes, re.I):
        return "film", "notes", ""
    if re.search(r"故事情节|剧情短片|叙事短片|骑行故事|穿过[^。]{1,32}(?:驶去|驶向|抵达)|"
                 r"(?:穿过|途经)[^。]{1,14}、[^。]{1,13}(?:和|又到)[^。]{1,12}(?:桥|港|岛|城|村|山|站)", notes):
        return "narrative", "notes", ""
    if prompt and prompt.splitlines()[0].strip().rstrip(".").casefold() == CLASSIC_HTML:
        return "pelican-bicycle", "promptStatus.first-line", "classic-prompt-in-derivatives"
    return "derivative-unspecified", "scope-only", "extension-not-established"


def task_tags(item):
    g = item.get("generationConditions") or {}
    cat = item.get("promptCategory")
    task, provenance, review = ("pelican-bicycle", "timeline", "") if item["timelineVisible"] else derivative_task(item)
    return dict(taskTag=task, taskBasis=provenance, taskRaw=item.get("task"),
                promptCategoryRaw=cat, promptRef=g.get("sourcePromptVersion"),
                promptBasis="source-version" if g.get("sourcePromptVersion") else "",
                protocolText="", scopeReview=review)


class MarkupSignals(HTMLParser):
    """Look at actual HTML tags only. Ignore examples in scripts and decorative SVG icons."""
    def __init__(self):
        super().__init__()
        self.stack, self.svg, self.canvas, self.drawing = [], False, False, False

    def handle_starttag(self, tag, attrs):
        if tag == "canvas":
            self.canvas = True
        if tag == "svg":
            self.svg = True
            props = dict(attrs)
            box = text(props.get("viewbox")).strip().replace(",", " ").split()
            sizes = box[-2:] if len(box) == 4 else [text(props.get(k)) for k in ("width", "height")]
            large = all(re.fullmatch(r"\d{1,5}(?:\.\d+)?(?:px)?", n) and float(n.removesuffix("px")) >= 128 for n in sizes)
            self.stack.append([large, 0])
        elif self.stack and tag in ("path", "line", "circle", "ellipse", "polygon", "polyline", "rect"):
            self.stack[-1][1] += 1

    def handle_endtag(self, tag):
        if tag == "svg" and self.stack:
            large, shapes = self.stack.pop()
            self.drawing |= large and shapes >= 8


def markup_signals(data):
    doc = data.decode("utf-8", "replace")
    parser = MarkupSignals()
    parser.feed(doc)
    parser.close()
    indicators = [(parser.svg, "svg-tag"), (parser.canvas, "canvas-tag"),
                  (re.search(r"three(?:\.js|@|\.(?:Scene|WebGLRenderer))",doc,re.I), "three-string"),
                  (re.search(r"\bwebgl2?\b|WebGLRenderer",doc,re.I), "webgl-string")]
    return {"markupHints": " ".join(label for match,label in indicators if match),
            "technologyEvidence": "html-svg" if parser.drawing and not parser.canvas else ""}


def medium_tags(item):
    g = item.get("generationConditions") or {}
    media = item["media"]
    motion = item.get("motionPreview") or {}
    rep = item.get("representativeMedia") or media[0]["src"]
    tech = "svg-file" if rep.lower().endswith(".svg") else ""
    if not tech and g.get("sourceReported"):
        notes = text(item.get("notes"))
        if re.search(r"(?:作者|原帖|来源)(?:明确)?(?:标注|说明|称|注明)[^。]{0,44}"
                     r"(?:Blender\s*(?:代码生成|制作|渲染)|使用\s*Blender)", notes, re.I):
            tech = "blender-reported"
    return dict(formatRaw=item["format"], originalForm=item.get("originalForm"), medium=item["format"],
                technologyEvidence=tech, markupHints="", motionType=motion.get("type"),
                motionSrc=motion.get("src"), interactive=item.get("interactive"),
                previewOnly=g.get("previewOnly"), thumbnail=item.get("thumbnail"),
                representativeMedia=rep, mediaCount=len(media))


def credit_tags(item):
    name = item.get("author") or ""
    role = "source-credit" if name else "unknown"
    if re.match("anonymous|匿名", name, re.I):
        role = "anonymous"
    elif "uncredited" in name.lower():
        role = "uncredited"
    elif name == "pelicans.wtf" or (not name and item["source"] == "wtf"):
        name, role = "pelicans.wtf", "publisher"
    return dict(displayCredit=name, authorRaw=item.get("author"), creditRole=role)


def file_info(src, inventory):
    if not src:
        return {}
    parsed = urlsplit(src)
    if parsed.netloc not in ("", "pelicanmap-demos.aveniqa.com"):
        return {}
    return inventory.get(("demos" if parsed.netloc else "site") + parsed.path, {})


def derive(item, prior, previous, families, aliases, inventory, changes=None, markup=None):
    """Refresh only the affected facts. Curated enrichments survive unrelated corrections."""
    g = item.get("generationConditions") or {}
    src = item["sourceUrl"]
    primary = item["media"][0]
    meta = file_info(primary["src"], inventory)
    expected = primary.get("sha256")
    digest = meta.get("sha256")
    if expected and digest and expected.lower() != digest.lower():
        raise ValueError("Media does not match the release inventory: " + item["id"])
    row = dict(previous or {})
    reset = not previous or not prior or src != prior.get("sourceUrl")
    before = (prior or {}).get("generationConditions") or {}

    def changed(keys, conditions=()):
        return reset or any(item.get(k) != prior.get(k) for k in keys) or any(
            g.get(k) != before.get(k) for k in conditions)

    if reset:
        row.update(legacyEvidenceLink="", additionalEvidence="", extraBasis="", note="", recordEvidence="catalog")
    if changed(["author", "source"]):
        row.update(credit_tags(item))
    if changed(["timelineVisible", "promptCategory", "task", "promptStatus"], ["sourcePromptVersion"]) or (
            not item["timelineVisible"] and row.get("taskBasis") not in ("curated-seed", "reviewed-override")
            and changed(["title", "notes", "format"])):
        row.update(task_tags(item))
    if changed(["date", "dateBasis", "datePrecision", "sourcePublicationDate"],
               [k for k in set(before) | set(g) if re.search("date|timestamp|At$|generatedOn", k, re.I)]):
        row.update(date_tags(item, g))
    if changed(["dateEvidenceUrl"]):
        row["sourceArticle"] = item.get("dateEvidenceUrl")
    timeline = item.get("modelTimeline") or {}
    model_changed = changed(["model", "modelFamilies", "modelClaimStatus"]) or (
        release_key(item)[:2] != release_key(prior or {})[:2])
    if model_changed:
        row.update(model_tags(item, families, aliases))
    elif g != before:
        derived = model_tags(item, families, aliases)
        for dest, keys in {"modelInterface": ["modelInterface"], "sourceLabel": ["sourceModelLabel"],
                           "sourceModelId": ["apiModel", "providerModelId", "sourceModelId"],
                           "sourceLab": ["sourceLab"], "sizeLabel": ["modelSizeLabel"], "sizeBasis": ["modelSizeLabel"],
                           "quantization": ["quantization", "sourceQuantization"],
                           "sourceWeightFile": ["sourceReportedWeightFile"]}.items():
            if changed([], keys):
                row[dest] = derived[dest]
        if changed([], ["anonymousOrRoutingLabelUnresolved", "modelIdentityUnverified"]):
            row.update({k: derived[k] for k in ("attribution", "organization")})
    if model_changed or release_key(item) != release_key(prior or {}):
        linked = timeline.get("status") == "verified-release" and row["groupKey"] == timeline.get("key")
        row.update(releaseDate=timeline.get("releaseDate") if linked else "",
                   releaseSource=timeline.get("sourceUrl") if linked else "")
    if model_changed or changed(["originalLevel", "generationConditions"]):
        run = run_tags(item)
        if not model_changed:
            # A change to just token usage must not remove a previously reviewed effort.
            prev = run_tags(prior)
            groups = ("levelRaw effortRaw requestedEffort effort effortState reasoningMode effortBasis settingWarning requestedBudget interfaceEffort",
                      "turnMode toolLabels workflowRaw oneShotReported humanEditReported",
                      "sourceTokens sourceInputTokens sourceOutputTokens sourceCostUSD")
            for fields in groups:
                if all(run[k] == prev[k] for k in fields.split()):
                    for k in fields.split():
                        run.pop(k)
        row.update(run)
    if changed(["format", "originalForm", "media", "representativeMedia", "motionPreview",
                "thumbnail", "interactive"], ["previewOnly"]):
        old_tech = {k: row.get(k, "") for k in ("medium", "technologyEvidence", "markupHints")}
        row.update(medium_tags(item))
        if not changed(["format", "originalForm", "representativeMedia"]):
            row.update(old_tech)
    if markup is not None:
        row["markupHints"] = markup["markupHints"]
        if not row.get("technologyEvidence") or row.get("technologyEvidence") == "html-svg":
            row["technologyEvidence"] = markup["technologyEvidence"]
    elif changed(["motionPreview", "demoUrl"]) and prior and not reset:
        row["markupHints"] = ""
        if row.get("technologyEvidence") == "html-svg":
            row["technologyEvidence"] = ""
    thumb = file_info(row["thumbnail"], inventory)
    if thumb:
        row["thumbBytes"] = thumb["bytes"]
    elif changed(["thumbnail"]):
        row["thumbBytes"] = ""
    if digest or changed(["media"]):
        row.update(firstMediaSha256=digest or expected or "",
                   firstMediaCheck="matched" if digest and expected else "local-baseline" if digest else "not-in-inventory")
    if changed(["generationMethod", "codeGenerationEvidence"]):
        row["generationEvidenceClass"] = ("catalog-code-evidence" if item.get("generationMethod") == "code-generated"
                                          and item.get("codeGenerationEvidence") else "legacy-unassessed")
    row.update(id=item["id"], caseNumber=item["caseNumber"], source=item["source"], sourceUrl=src,
               scope="standard" if item["timelineVisible"] else "derivative",
               rights=item.get("rights"), licenseUrl=item.get("licenseUrl"), sourceCodeUrl=item.get("sourceCodeUrl"),
               codeEvidenceUrls=item.get("codeGenerationEvidence"), generationMethod=item.get("generationMethod"),
               sourceVerifiedAs=(item.get("ingestion") or {}).get("sourceVerification"),
               runGroup=item.get("modelRunGroup"), authorDefault=item.get("authorDefault"))
    if changes:
        row.update(changes)
        if "effort" in changes or "effortState" in changes:
            row["effortBasis"] = "reviewed-override"
        if "groupKey" in changes and changes["groupKey"] != timeline.get("key"):
            row.update(releaseDate="", releaseSource="")
        if "family" in changes:
            row.update(familyBasis="reviewed-override", organization=changes.get("organization", ""))
        if "taskTag" in changes:
            row.update(taskBasis="reviewed-override")
    row["cubeForm"] = FORMS.get(row["medium"], "unknown")
    return {k: text(v) for k, v in row.items()}


def overrides(path, batch_name, works):
    """Optional reviewed values. Do not accept untrusted labels as manual decisions."""
    if not path.exists():
        return {}
    result = {}
    for rec in read_rows(path):
        key = rec["id"]
        if (key in result or key not in works or rec.get("schemaVersion") != "1"
                or rec.get("batch") != batch_name or rec.get("sourceUrl") != works[key]["sourceUrl"]
                or not all(rec.get(k, "").strip() for k in ("reviewer", "reviewedAt", "evidenceLocator", "reviewNote"))):
            raise ValueError(f"Missing, mismatched or duplicate label review: {key}")
        keys = set(re.split(r"[,|\s]+", rec["changedFields"].strip()))
        if not keys or keys - REVIEWABLE or any(rec.get(k) is None for k in keys):
            raise ValueError(f"Invalid reviewed fields for {key}: {keys - REVIEWABLE}")
        result[key] = {k: rec[k] for k in keys}
        result[key].update(additionalEvidence=rec["evidenceLocator"], extraBasis="reviewed:" + batch_name)
    return result


def validate_rows(rows, items):
    if set(rows) != set(items):
        raise ValueError("Incomplete tag coverage")
    for key, r in rows.items():
        item = items[key]
        if (r["caseNumber"] != str(item["caseNumber"]) or r["modelRaw"] != item["model"]
                or r["workDate"] != item["date"] or r["sourceUrl"] != item["sourceUrl"]
                or r["scope"] != ("standard" if item["timelineVisible"] else "derivative")
                or not r["family"] or not r["groupKey"] or not r["modelLabel"]
                or not r["taskTag"] or not r["medium"] or r["cubeForm"] != FORMS.get(r["medium"], "unknown")):
            raise ValueError("Inconsistent label identity or scope: " + key)
        if (r["effortState"] not in EFFORT_STATES
                or bool(r["effort"]) != (r["effortState"] in {"source-level", "archived-level"})
                or (r["effort"] and (r["settingWarning"] or r["requestedEffort"] or r["interfaceEffort"]
                                     or re.fullmatch("L[0-4]", r["effort"], re.I)))):
            raise ValueError("Unresolved effort must not become a concrete level: " + key)


def summarize(rows):
    """Derived tables for the private, active snapshot. No cross-model performance scoring."""
    families, models, issues, coverage = defaultdict(list), defaultdict(list), [], []
    for row in rows.values():
        families[row["family"]].append(row)
        models[row["groupKey"]].append(row)
        flags = [row["dateWarning"], row["scopeReview"]]
        if row["attribution"] not in ("source-label", "distilled-label"):
            flags.append(row["attribution"])
        if row["family"] == "Other":
            flags.append("family-unresolved")
        if row["taskTag"] == "derivative-unspecified":
            flags.append("subtask-unspecified")
        if row["effortState"] == "ambiguous":
            flags.append("effort-ambiguous")
        if row["sourceVerifiedAs"] == "unverified":
            flags.append("source-unverified")
        if row["markupHints"] == "markup-unresolved":
            flags.append("markup-unresolved")
        if row["cubeForm"] == "unknown":
            flags.append("unclassified-medium")
        if any(flags):
            issues.append(dict(id=row["id"], caseNumber=row["caseNumber"], reason=" | ".join(filter(None, flags)),
                               sourceUrl=row["sourceUrl"]))
    distribution, dictionary = [], []
    for name, group in sorted(families.items()):
        forms = Counter(row["cubeForm"] for row in group)
        effort = Counter(row["effortState"] for row in group)
        n = sum(row["scope"] == "standard" for row in group)
        distribution.append(dict(family=name, works=len(group), standard=n, derivative=len(group)-n,
                                 models=len({r["groupKey"] for r in group}), sourceLevel=effort["source-level"],
                                 archivedLevel=effort["archived-level"], static=forms["static"], motion=forms["motion"],
                                 threeOrGame=forms["3d-game"], unknownEffort=effort["unknown"]))
    for name, group in sorted(models.items()):
        labels = Counter(r["modelLabel"] for r in group)
        dictionary.append(dict(groupKey=name, label=labels.most_common(1)[0][0],
                               family=" | ".join(sorted({r["family"] for r in group})),
                               organization=" | ".join(sorted({r["organization"] for r in group if r["organization"]})),
                               aliases=" | ".join(sorted({r["modelRaw"] for r in group})),
                               count=len(group), earliestWork=min(r["workDate"] for r in group),
                               caseNumbers=" ".join(r["caseNumber"] for r in group)))
    for k in next(iter(rows.values())):
        present = [r for r in rows.values() if r[k].strip()]
        standard = sum(r["scope"] == "standard" for r in present)
        coverage.append(dict(field=k, populated=len(present), blank=len(rows)-len(present), standard=standard,
                             derivative=len(present)-standard, distinctPopulated=len({r[k] for r in present})))
    tasks, cells, candidates = defaultdict(list), defaultdict(list), defaultdict(list)
    for r in rows.values():
        tasks[r["taskTag"]].append(r)
        cells[(r["scope"], r["family"], r["cubeForm"], r["quarter"] or "unknown")].append(r)
        if (r["scope"] == "standard" and r["effortState"] == "source-level"
                and r["attribution"] == "source-label" and r["sourceVerifiedAs"] != "unverified"
                and not r["settingWarning"]):
            candidates[(r["taskTag"],r["groupKey"],r["family"])].append(r)
    efforts = []
    for (task, key, family), group in sorted(candidates.items()):
        frequency = Counter(r["effort"] for r in group)
        if len(frequency) >= 2:
            efforts.append(dict(groupKey=key,family=family,works=len(group),
                                labels=" | ".join(f"{k}={n}" for k,n in sorted(frequency.items())),
                                caseNumbers=" ".join(r["caseNumber"] for r in group),taskTag=task))
    cube = [dict(scope=k[0],xFamily=k[1],yForm=k[2],zQuarter=k[3],count=len(group),
                 caseNumbers=" ".join(r["caseNumber"] for r in group)) for k,group in sorted(cells.items())]
    topics = [dict(taskTag=key,count=len(group),standard=sum(r["scope"]=="standard" for r in group),
                   derivative=sum(r["scope"]=="derivative" for r in group),
                   examples=" ".join(r["caseNumber"] for r in group[:3])) for key,group in sorted(tasks.items())]
    return {"distribution.csv": csv_bytes(distribution), "models.csv": csv_bytes(dictionary),
            "tasks.csv": csv_bytes(topics), "cube-counts.csv": csv_bytes(cube),
            "effort-groups.csv": csv_bytes(efforts,["groupKey","family","works","labels","caseNumbers","taskTag"]),
            "coverage.csv": csv_bytes(coverage), "exceptions.csv": csv_bytes(issues, ["id", "caseNumber", "reason", "sourceUrl"])}
