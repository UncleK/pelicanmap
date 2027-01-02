# PelicanMap design and interaction

The archive uses one navigation system and two palettes. The interactive atlas occupies a full viewport on the home page. The illustrated introduction, the two-film player and the collection method live on About.

## Identity

The canonical CSS variables are in [site.css](../site/assets/site.css). The project page generator copies just the shared token block and fonts to Pages. Change the role in that block to update both sites.

| Role | Paper | Black and gold |
| --- | --- | --- |
| Page | `#f6f2e9` | `#040e0d` |
| Surface | `#fffcf5` | `#0e201e` |
| Primary text | `#282d25` | `#f1e5c7` |
| Secondary text | `#646957` | `#acb9ae` |
| Action | `#164b35` | `#e9bd76` |
| Ink on action | `#ffffff` | `#071512` |
| Focus or emphasis | `#a64f32` | `#f0a482` |

Paper is the first visit default. The palette button stores a manual choice in `pelican-theme`. Shared previews may set `?theme=paper` or `?theme=gold` without overwriting that choice. Each origin has its own local preferences. Viewer surfaces inherit the header palette. Keep original images and video colors intact. Particle mode uses dark marks on paper and luminous marks on black.

## Type and spacing

- Use `--serif` for visual titles and axis labels. The serif stack uses Source Serif 4, an OFL subset of Noto Serif SC at weight 600 under the name Pelican Display SC, then system fallbacks. Source Sans 3, PingFang and Microsoft YaHei UI support dense labels and prose. Font files and licenses are self-hosted.
- Use `--text` for body copy, `--control` for common controls and `--caption` for secondary labels. Large headings use `--display` or `--heading`. Equal-width figures help keep counters and coordinates still.
- Space components on a 4 px scale. Standard inline gaps are 8 or 12 px. Use 16 to 24 px within panels, 32 to 48 px between groups, and the responsive page gutter at both edges.
- Preserve the full source model name in the DOM and the tooltip. Long source labels use ellipsis instead of repeatedly shrinking the font. Keep primary controls visible and avoid covering the lower left corner of a card.

## Viewer

| Camera | Visible axes | Aggregation |
| --- | --- | --- |
| Free 3D | X, Y, Z | One thumbnail per work in the immersive view. The structure view shows cells. |
| Front | X, Z | Combine depth Y within each cell. |
| Side | Y, Z | Combine width X within each cell. |
| Top | X, Y | Combine time Z within each cell. |

In the default view each counted ID has one primary family, one display form and one recorded artwork date. A selected year exposes quarters. The timeline uses model chronology and remains independently accessible. The family picker offers the current collection and exact family selections. With ten or more named families, the overview separates the seven largest by work count and groups the rest. Custom selections always keep separate labels and show up to ten families per page. Unknown attribution is explicit. The counts describe archive coverage.

The compass follows the same camera basis as the scene. Its three rows select slices and its shortcuts switch cameras. Collapse it for more space on narrow screens. All three projection modes keep the details viewer, while the comparison slider holds a chosen work fixed. Empty time cells remain empty. Contours come from verified pixels. Display the traced and total counts together when a contour is missing.

The orbit, synchronized projection and per-cell slideshow each support pause, 0.5×, 1×, 2×, 4× and 8×. A 1× slide lasts 3.2 s. A 1× orbit advances by 0.16 radians per second. Browser scheduling affects actual timing. Viewer speed never changes the source video playback rate. Respect reduced motion and hidden tabs. Use the real linked poster if an interactive source cannot play.

## About and Sources

About keeps the two films, archive counts and field notes in view. Native disclosures group the collection rules, figures, data links and dated changes. The historical log scrolls inside its own focusable region. Preserve the full text in the document and in the Markdown export.

Sources pairs a scrollable repository directory with searchable articles. Stack the two lists on narrow screens. Keep the original experiment accessible beneath them. Cross-links stay in the current language. The scoped reading.css stylesheet uses the shared tokens and loads only on these two pages.

## Maintenance

The first 3D frame uses a small texture and a columnar navigation index. The viewer upgrades the same texture coordinates in place, preserving the camera and selections. The daily build generates one density preview per default projection using the same grouping and sampling functions as the browser. Each nonempty contour tile carries its work-number list and original reference edges. Never substitute a tile for a different slice or registration. The full point bank takes over when available. Failure of a higher tier must leave the last usable preview visible.

Viewer source is in [site/cube](../site/cube). Run `npm run build:atlas` followed by `npm run check:atlas` after a source change. The site generator produces the public index and preview sheets from the same release as the catalog. Only a projection that needs contours fetches the contour bank. All six browse tables use a common edition identifier. The full catalog remains available under the public export URLs.

For every UI change verify a mouse, keyboard and narrow touch layout in Chinese, English, Russian and Brazilian Portuguese. Check the About films, stable links, palette persistence, pause and resume, failed-media fallbacks, a long model label and a populated comparison cell. The public record text and original prompts keep their source language or existing archival translation.
