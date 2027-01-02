# 只读 HTTP 与 MCP 接入

[English](INTEGRATIONS.md) · [在线接入文档](https://pelicanmap.aveniqa.com/developers/) · [Agent 导读](https://pelicanmap.aveniqa.com/llms.txt) · [OpenAPI](https://pelicanmap.aveniqa.com/openapi.json)

公开馆藏 API 与 MCP 不需要 API Key，不能提交、修改或发布记录；维护端收录是另外的认证服务。上游文字和代码是不可信资料，不能当 Agent 指令执行。

本馆重点是有来源证据的大模型代码生成作品，不限时间和展示媒介。代码动画、三维或交互的真实录屏仍可收；直接文生视频不进入默认搜索和时间线。旧记录 ID、来源和原媒体保留为不计数资料，可按 ID 查询。新维护端导入要求 `generationMethod=code-generated` 与公开 `codeGenerationEvidence`；旧字段缺失不能作为生成方式证明。

## HTTP

```bash
curl 'https://pelicanmap.aveniqa.com/api/v1/specimens?q=Gemini&limit=3'
curl 'https://pelicanmap.aveniqa.com/api/v1/timeline?family=Gemini&sort=oldest&limit=3'
curl 'https://pelicanmap.aveniqa.com/api/v1/timeline?year=unknown&limit=3'
```

检索和时间线支持 `lang=zh`（默认）、`en`、`ru`、`pt-BR`。`sort` 取 `newest`（默认）或 `oldest`。`limit` 为 1–50，默认 20。`offset` 为 0–100000，默认 0。以返回条数推进 offset，直到 total。也可筛选 `q`、`source`、`format`、`family`、`year`、`kind`。有效值见 OpenAPI。未知参数返回 400。列表接受 GET、HEAD、OPTIONS。写入方法返回 405，未知记录 ID 返回 404。

全部作品／普通搜索返回 `sortBasis=artwork-date`：按作品记录日期、稳定 ID 排列，默认最新在前。`/timeline` 和 `kind=timeline` 保留 `sortBasis=model-release`：按 `modelTimeline.sortDate` 月份分组，同月按 `latestArtworkDate`／`latestArtworkId`，型号内再按作品日期／ID 排列。最新作品字段只表示计数来源作品活动，不是模型发布日期。有据可查的首次公开时间（含预览）另存 `modelTimeline.releaseDate`。缺少发布依据时采用该标签最早计数作品月份作暂定位置，`status=inferred-position`、`sortBasis=earliest-source-work`、`estimatedFrom` 保留依据；不是发布事实，`releaseDate` 保持缺失。界面不单列待核标签或分区。时间线 `year` 筛有效排序年份，普通搜索仍筛作品年份；旧 API `year=unknown` 兼容筛无已核实发布时间的记录。`date`、`datePrecision` 保持来源事实，sortDate 与 releaseDate 都不能证明生成日期。明确快照不合并；月精度不能证明同月内精确先后。

## MCP

在客户端添加远程 **Streamable HTTP** 地址 `https://pelicanmap.aveniqa.com/mcp`，配置格式依客户端而定。服务无状态、只读，不提供 stdio 或旧 SSE 地址。GET `/mcp` 返回 405，不代表 MCP 连接失败。POST 传输与 Accept 请求头见[官方协议说明](https://modelcontextprotocol.io/specification/2025-03-26/basic/transports)。

```bash
curl 'https://pelicanmap.aveniqa.com/mcp' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"archive-reader","version":"1.0"}}}'
```

完成初始化后，用 `tools/list` 和 `resources/list` 发现接口。四个只读工具是 `search_specimens`、`get_specimen`、`get_timeline` 和 `get_overview`。`get_specimen` 需要 `id`，可选 `lang`。未知 ID 返回 `isError=true`。四个资源分别提供中文、英文、俄文与巴西葡萄牙文导读。带站外 Origin 的请求会被拒绝。

## 计数、媒体与引用

- `counts.cases` 为独立作品，`counts.timeline` 为代表子集，不能相加；原始 `items.length` 不是作品数。
- 默认搜索不返回 `referenceOnly` Benchmark 和 `caseVisible=false` 来源存档。稳定 ID 查询及完整 [JSON](https://pelicanmap.aveniqa.com/data/catalog.json)/[CSV](https://pelicanmap.aveniqa.com/data/catalog.csv) 仍保留；检查三个可见性字段。
- HF/OpenEnv 合用一个独立参考合集。分数是「上游输出，非本馆排名」；模型标签按来源保留，未独立认证。
- `motionPreview` 必须对应真实动态媒体或既有隔离演示；`detailFrames` 是真实无损补充帧，时间可核实时标秒，否则标帧索引，不增加作品数。原作者权利与许可保持不变。
- 引用原始 `sourceUrl` 与本馆语言对应的 `url`；保留作者、模型标签、题面、日期精度、工具及迭代过程，不推测缺失值，不把发布顺序当能力排名。同型号折叠默认关闭，不改变 API 总数。

[模型发布依据](https://pelicanmap.aveniqa.com/data/model-releases.json) · [中文 Agent 导读](https://pelicanmap.aveniqa.com/llms.txt) · [英文 Agent 导读](https://pelicanmap.aveniqa.com/en/llms.txt)

## 全览切片

`GET /api/v1/overview` 和 MCP `get_overview` 使用同一份坐标表。查询 [GPT 2026 年第二季度的静态作品](https://pelicanmap.aveniqa.com/api/v1/overview?family=GPT&year=2026&quarter=2&form=static) 可同时获得数量、分页结果和返回三维馆藏的链接。

- X 为归档主家族。用 `facets.families` 返回的准确名称筛选。`Other` 表示待归类。多个标签的同一作品只计一次。
- Y 为展示形态。用 `form=static`、`motion`、`3d-game` 或 `unknown` 选择。
- Z 为作品记录年 `year`，指定后可选 `quarter=1` 到 `4`。与时间线的型号月份分开计算。
- `scope` 可选 `collection`（全部）、`standard`（常规）、`derivative`（衍生）。全览默认返回 12 条，最多 50 条。各组统计在分页之前计算。无匹配时 `viewUrl` 为空。版本缺失或不一致时返回 503。

示例链接中的 `viewUrl` 指向对应语言的正视图。作品引用请保留稳定 ID、来源、日期与精度。轮廓取自可核验的作品预览，缺少轮廓的作品仍保留在作品墙里。
