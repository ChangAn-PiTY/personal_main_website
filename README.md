# 个人作品集与设计工作台

双击 [个人主页](index.html) 即可使用。浏览项目、查看完整海报、使用实验台和保存设计简报都可以在本地完成。也可以将目录原样交给静态服务器。所有站内链接均使用相对路径。

| 入口 | 用途 |
| --- | --- |
| [个人主页](index.html) | 切换壁纸插画与抽象符号，进入作品或设计能力库 |
| [项目目录](projects/index.html) | 查看物理实验工具和形象设计案例 |
| [设计能力工作台](studio/index.html) | 选择参考、组合能力、导出任务与验收简报 |
| [物理实验工作台](projects/physics-lab/index.html) | 记录读数、生成报告、管理原图、导出两种版式 |
| [壁纸海报](artwork.html) | 查看或下载 3:4 完整画面，使用同一能力创建新任务 |

## 作为个人仓库使用

在个人仓库根目录放置本目录内容，即可使用同一结构。首页文字、关于介绍与项目清单分别在 `index.html`、`about.html` 和 `projects/index.html`。样式与壁纸图层切换在 `site.css` 和 `site.js`。已附 `.nojekyll`，用于静态托管时保留能力库的隐藏目录。

只需要设计能力时，可单独复制整个 `studio/` 目录，在 Codex 中将该目录作为项目打开。只需要实验工具时，可直接复制 `projects/physics-lab/index.html`，这个文件自带运行依赖。实验数据、附图和设计任务保存在使用者的浏览器内。迁移浏览器或更换文件位置前先从各工作台导出备份。在移动设备上建议从静态网站或本地 HTTP 服务打开，使用支持下载和打印的浏览器。

## 视觉与来源

首页将简短自述与项目入口放在首屏，把项目细节、工具和个人介绍分到独立页面。信息层级参考了 Brittany Chiang 的作品集，导航与作品目录参考了 Rauno Freiberg 的个人站。[Brittany Chiang](https://brittanychiang.com/) · [Rauno Freiberg](https://rauno.me/)

首页背景来自用户的桌面插画。灰原哀的侧脸、短发和高领构成下半幅的双色人物剪影。完整海报由内置 ImageGen 根据壁纸制作，原始用户提示和此次生成指令分别存放在 [可复用海报能力](studio/.agents/skills/photo-symbol-poster/SKILL.md) 和 [个案生成指令](assets/海报生成提示词.txt)。原壁纸文件留在项目之外。若准备公开发布此衍生海报，请先核实原壁纸的再利用授权，或换成自有图片。

设计参考的来源、快照版本及上游许可证分别在 [来源清单](studio/sources.json) 和 `studio/references/` 内。Lieflat Charts 的公开快照采用 PolyForm Noncommercial 1.0.0。三方素材遵循各自的许可证。
