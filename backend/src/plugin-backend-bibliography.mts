import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {rustTrim} from '@research-assistant/workbench-backend-sdk/rust-values';
import {
  planBibliographyCandidates,
  searchBibliography,
  type BibliographyCandidatesInput,
} from './catalog.mts';
import {cleanDoiValue, readCatalogItem} from './plugin-backend-catalog.mts';

/** Read-only views of the catalog that another plugin consumes through
 * `core.plugin-operations.invokeRead`. The names, payloads and results are this
 * package's published cross-plugin contract. */

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
/** The DOI rule of the catalog: a recognized DOI is extracted, anything else keeps its trimmed form. */
const normalizedDoi = (raw: string): string => (cleanDoiValue(raw) ?? rustTrim(raw)).toLowerCase();

const isRecord = (v: JsonValue | undefined): v is {readonly [key: string]: JsonValue} =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const reqObj = (v: JsonValue | undefined, msg: string): {readonly [key: string]: JsonValue} => {
  if (!isRecord(v)) throw new BackendFailure('invalid_input', msg);
  return v;
};
const reqStr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): string => {
  const v = r[k]; if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const reqBool = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): boolean => {
  const v = r[k]; if (typeof v !== 'boolean') throw new BackendFailure('invalid_input', msg); return v;
};
const rowText = (row: Row, i: number, g: string): string => {
  const v = row[i]; if (v?.kind !== 'text') throw new BackendFailure('storage_error', `题录数据行格式无效：${g}[${i}]`);
  return v.value;
};
const rowOptText = (row: Row, i: number, g: string): string | null => {
  const v = row[i]; if (v?.kind === 'null') return null;
  if (v?.kind !== 'text') throw new BackendFailure('storage_error', `题录数据行格式无效：${g}[${i}]`);
  return v.value;
};
const rowBool = (row: Row, i: number, g: string): boolean => {
  const v = row[i]; if (v?.kind !== 'integer') throw new BackendFailure('storage_error', `题录数据行格式无效：${g}[${i}]`);
  return v.value !== 0n;
};

export function createLiteratureBibliographyHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async read_runtime_bibliography_item(context) {
      const r = reqObj(context.payload, '书目文献读取请求无效');
      const id = reqStr(r, 'id', '文献标识无效');
      const item = await readCatalogItem(context, id, false);
      if (item === null) throw new BackendFailure('not_found', '找不到文献或附件');
      return item;
    },
    async search_runtime_bibliography_citations(context) {
      const r = reqObj(context.payload, '书目引用检索请求无效');
      const keys = reqStr(r, 'keys', '引用键集合无效');
      const projectOnly = reqBool(r, 'projectOnly', '检索范围无效');
      const project = reqStr(r, 'project', '研究项目标识无效');
      const query = reqStr(r, 'query', '检索词无效');
      const prepared = searchBibliography({phase: 'prepare', query});
      if (prepared.kind !== 'needle') throw new BackendFailure('storage_error', '书目引用检索准备失败。');
      const rows = await context.read('catalog-bibliography-citation-search', [
        textParam(keys), {kind: 'integer', value: projectOnly ? 1n : 0n}, textParam(project), textParam(prepared.needle),
      ]);
      const projected = searchBibliography({phase: 'project', rows: {rows}});
      if (projected.kind !== 'hits') throw new BackendFailure('storage_error', '书目引用检索结果无效。');
      return projected.hits.map(hit => ({...hit}));
    },
    /** The matching plan is this package's rule: the caller supplies a DOI and a
     * title, and the queries run here until the plan is settled. */
    async read_runtime_bibliography_candidates(context) {
      const r = reqObj(context.payload, '书目候选查询请求无效');
      let input: BibliographyCandidatesInput = {
        doi: normalizedDoi(reqStr(r, 'doi', '候选 DOI 无效')), title: reqStr(r, 'title', '候选标题无效'), primary: null, fallback: null,
      };
      for (;;) {
        const plan = planBibliographyCandidates(input);
        if (plan.kind === 'ready') return {ids: plan.ids, exactDoi: plan.exactDoi};
        const rows = await context.read(`catalog-bibliography-match-${plan.query === 'titleFallback' ? 'title-fallback' : plan.query}`, [textParam(plan.parameter)]);
        const selected = rows.map(row => rowText(row, 0, 'bibliography candidates'));
        input = plan.query === 'titleFallback' ? {...input, fallback: selected} : {...input, primary: selected};
      }
    },
    async read_runtime_bibliography_imported_key(context) {
      const r = reqObj(context.payload, '书目导入键读取请求无效');
      const rows = await context.read('catalog-bibliography-imported-key', [textParam(reqStr(r, 'id', '文献标识无效'))]);
      return rows.length === 0 ? null : rowOptText(rows[0]!, 0, 'bibliography imported key');
    },
    async read_runtime_bibliography_source_exists(context) {
      const r = reqObj(context.payload, '书目来源存在性请求无效');
      const rows = await context.read('catalog-bibliography-source-exists', [textParam(reqStr(r, 'id', '文献标识无效'))]);
      const row = rows[0];
      if (row === undefined || rows.length !== 1) throw new BackendFailure('storage_error', '书目来源存在性查询无结果。');
      return rowBool(row, 0, 'bibliography source exists');
    },
  };
}
