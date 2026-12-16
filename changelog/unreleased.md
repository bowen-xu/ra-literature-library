# 待发布

## 新增
- 注册并导出 `source.catalog` v1 跨插件能力（`SourceCatalogCapability`），向其他插件开放文献列表、读取、保存、元数据更新、PDF 批量导入、导入任务查询与 PDF 附件挂载能力。

## 改进
- 对齐宿主 Rhea + Olive 语义色彩变量并完善深色模式适配（覆盖文献列表、详情面板、PDF 阅读侧栏、AI 阅读、知识与证据矩阵等样式）。
- PDF 选区操作条与词义解释快捷菜单迁移至共享 `@research-assistant/common-components/selection-toolbar`（`SelectionFloatingToolbar`、`SelectionToolbarAction`、`SelectionToolbarDivider`），统一悬浮选区工具栏外观、分组分隔与防选区折叠交互。
- 文献回收站默认自动清理周期对齐全局默认值 30 天（与笔记底层内容 GC 宽限期及研究工作区/知识地图/图稿保持一致），并在回收站视图接入共享 `GalleryTrashBanner` 支持独立调整保留期限。
