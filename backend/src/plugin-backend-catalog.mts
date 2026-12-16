import {randomUUID} from 'node:crypto';
import {
  BackendFailure,
  type DataValue,
  type JsonValue,
  type OperationContext,
  type OperationHandler,
} from '@research-assistant/workbench-backend-sdk/plugin-backend';
import {rustTrim} from '@research-assistant/workbench-backend-sdk/rust-values';
import {planCatalogQuery} from './catalog.mts';
import {
  prepareCatalogSave,
  type CatalogCreator,
  type CatalogDraft,
  type CatalogSavePlan,
  type PreparedDoi,
} from './catalog-save.mts';
import {finishImportState} from './import-jobs.mts';
import {prepareLifecycle, type LifecycleRequest} from './literature-lifecycle.mts';

type Row = readonly DataValue[];

const textParam = (value: string): DataValue => ({kind: 'text', value});
const optTextParam = (value: string | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'text', value};
const intParam = (value: bigint): DataValue => ({kind: 'integer', value});
const optIntParam = (value: number | null): DataValue =>
  value === null ? {kind: 'null', value: null} : {kind: 'integer', value: BigInt(value)};
const realParam = (value: number): DataValue => ({kind: 'real', value});

const isRecord = (v: JsonValue | undefined): v is {readonly [key: string]: JsonValue} =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const reqObj = (v: JsonValue | undefined, msg: string): {readonly [key: string]: JsonValue} => {
  if (!isRecord(v)) throw new BackendFailure('invalid_input', msg);
  return v;
};
const reqStr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): string => {
  const v = r[k]; if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const optStr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): string | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new BackendFailure('invalid_input', msg); return v;
};
const optI32 = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): number | null => {
  const v = r[k]; if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < -2147483648 || v > 2147483647) {
    throw new BackendFailure('invalid_input', msg);
  }
  return v;
};
const reqStrArr = (r: {readonly [key: string]: JsonValue}, k: string, msg: string): readonly string[] => {
  const v = r[k]; if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new BackendFailure('invalid_input', msg);
  return v as readonly string[];
};
const shapeErr = (detail: string): BackendFailure => new BackendFailure('storage_error', `题录数据行格式无效：${detail}`);
const rowText = (row: Row, i: number, g: string): string => {const v = row[i]; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowOptText = (row: Row, i: number, g: string): string | null => {const v = row[i]; if (v?.kind === 'null') return null; if (v?.kind !== 'text') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowInt = (row: Row, i: number, g: string): bigint => {const v = row[i]; if (v?.kind !== 'integer') throw shapeErr(`${g}[${i}]`); return v.value;};
const rowOptInt = (row: Row, i: number, g: string): number | null => {
  const v = row[i]; if (v?.kind === 'null') return null;
  if (v?.kind !== 'integer') throw shapeErr(`${g}[${i}]`);
  return safeNum(v.value, g);
};
const safeNum = (v: bigint, g: string): number => {
  if (v < BigInt(Number.MIN_SAFE_INTEGER) || v > BigInt(Number.MAX_SAFE_INTEGER)) throw shapeErr(`${g} range`);
  return Number(v);
};

// --- DOI normalization (matches original core/doi.rs) ---

const DOI_RE = /10(?:\.[0-9]{4,})?\/[^\p{White_Space}]*[^\p{White_Space}.,]/u;
const DOI_PREFIXES = ['https://dx.doi.org/', 'http://dx.doi.org/', 'https://doi.org/', 'http://doi.org/', 'dx.doi.org/', 'doi.org/', 'info:doi/', 'info:doi:', 'doi:'] as const;

function urlPrefix(value: string, byteLength: number): string {
  const bytes = Buffer.from(value);
  try {return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes.subarray(0, byteLength));}
  catch {return '';}
}

export function cleanDoiValue(raw: string): string | null {
  let value = rustTrim(raw);
  if (urlPrefix(value, 8).toLowerCase().startsWith('http:') || urlPrefix(value, 9).toLowerCase().startsWith('https:')) {
    // Decode valid escapes even when another percent sign is malformed.
    // Invalid UTF-8 still leaves the complete original input untouched.
    try {value = decodeURIComponent(value.replace(/%(?![0-9a-f]{2})/giu, '%25'));} catch { /* keep raw */ }
  } else {
    const openIdx = Math.min(...['%3C', '%3c'].map(m => {const i = value.indexOf(m); return i < 0 ? Infinity : i;}));
    const closeIdx = Math.min(...['%3E', '%3e'].map(m => {const i = value.indexOf(m); return i < 0 ? Infinity : i;}));
    if (Number.isFinite(openIdx) && Number.isFinite(closeIdx) && openIdx < closeIdx) {
      value = value.replaceAll('%3C', '<').replaceAll('%3c', '<').replaceAll('%3E', '>').replaceAll('%3e', '>');
    }
  }
  let candidate = rustTrim(value);
  for (const prefix of DOI_PREFIXES) {
    if (candidate.slice(0, prefix.length).toLowerCase() === prefix) {
      candidate = rustTrim(candidate.slice(prefix.length));
      break;
    }
  }
  let open = 0;
  while (open < candidate.length && '([{<'.includes(candidate[open]!)) open += 1;
  const prepared = candidate.slice(open).startsWith('10') && /\p{White_Space}/u.test(candidate)
    ? candidate.replace(/\p{White_Space}/gu, '')
    : value;
  const matched = DOI_RE.exec(prepared);
  if (matched === null) return null;
  let result = matched[0];
  const trailing = result.at(-1);
  const opening = trailing === ']' ? '[' : trailing === ')' ? '(' : trailing === '}' ? '{' : null;
  if (opening !== null) {
    const before = prepared.slice(0, matched.index);
    const lastOpen = before.lastIndexOf(opening);
    const lastClose = before.lastIndexOf(trailing!);
    if (lastOpen >= 0 && (lastClose < 0 || lastOpen > lastClose)) result = result.slice(0, -1);
  }
  return result;
}

export function prepareDoiField(raw: string): PreparedDoi {
  const display = cleanDoiValue(raw) ?? rustTrim(raw);
  return {display, normalized: (cleanDoiValue(display) ?? rustTrim(display)).toLowerCase()};
}

// --- Catalog Read ---

export async function readCatalogItem(context: OperationContext, id: string, includeHidden = false): Promise<JsonValue | null> {
  const mainRows = await context.read('catalog-item-main', [textParam(id), intParam(includeHidden ? 1n : 0n)]);
  const main = mainRows[0];
  if (main === undefined) return null;
  const arg = [textParam(id)];
  const [creatorRows, tagRows, attachRows, projectRows, sourceRows] = await Promise.all([
    context.read('catalog-item-creators', arg),
    context.read('catalog-item-tags', arg),
    context.read('catalog-item-attachments', arg),
    context.read('catalog-item-project-ids', arg),
    context.read('catalog-item-metadata-sources', arg),
  ]);
  return {
    id: rowText(main, 0, 'catalog-item-main'),
    itemType: rowText(main, 1, 'catalog-item-main'),
    title: rowText(main, 2, 'catalog-item-main'),
    abstractText: rowText(main, 3, 'catalog-item-main'),
    issuedYear: rowOptInt(main, 4, 'catalog-item-main'),
    containerTitle: rowText(main, 5, 'catalog-item-main'),
    conferenceName: rowText(main, 6, 'catalog-item-main'),
    proceedingsTitle: rowText(main, 7, 'catalog-item-main'),
    place: rowText(main, 8, 'catalog-item-main'),
    volume: rowText(main, 9, 'catalog-item-main'),
    issue: rowText(main, 10, 'catalog-item-main'),
    pages: rowText(main, 11, 'catalog-item-main'),
    doi: rowText(main, 12, 'catalog-item-main'),
    url: rowText(main, 13, 'catalog-item-main'),
    language: rowText(main, 14, 'catalog-item-main'),
    bibtexKey: rowText(main, 15, 'catalog-item-main'),
    rawBibtex: rowOptText(main, 16, 'catalog-item-main'),
    readingStatus: rowText(main, 17, 'catalog-item-main'),
    createdAt: rowText(main, 18, 'catalog-item-main'),
    updatedAt: rowText(main, 19, 'catalog-item-main'),
    trashedAt: rowOptText(main, 20, 'catalog-item-main'),
    creators: creatorRows.map(row => ({
      familyName: rowText(row, 0, 'catalog-item-creators'),
      givenName: rowText(row, 1, 'catalog-item-creators'),
      literalName: rowText(row, 2, 'catalog-item-creators'),
      role: rowText(row, 3, 'catalog-item-creators'),
    })),
    tags: tagRows.map(row => rowText(row, 0, 'catalog-item-tags')),
    attachments: attachRows.map(row => ({
      id: rowText(row, 0, 'catalog-item-attachments'),
      displayName: rowText(row, 1, 'catalog-item-attachments'),
      mimeType: rowText(row, 2, 'catalog-item-attachments'),
      byteSize: safeNum(rowInt(row, 3, 'catalog-item-attachments'), 'catalog-item-attachments'),
      contentSha256: rowText(row, 4, 'catalog-item-attachments'),
    })),
    projectIds: projectRows.map(row => rowText(row, 0, 'catalog-item-project-ids')),
    metadataSources: sourceRows.map(row => ({
      fieldName: rowText(row, 0, 'catalog-item-metadata-sources'),
      sourceKind: rowText(row, 1, 'catalog-item-metadata-sources'),
      confirmedByUser: rowInt(row, 2, 'catalog-item-metadata-sources') !== 0n,
    })),
  };
}

// --- Catalog Save ---

export function decodeCatalogDraft(value: JsonValue | undefined): CatalogDraft {
  const r = reqObj(value, '题录草稿无效');
  const rawCreators = r.creators;
  if (!Array.isArray(rawCreators)) throw new BackendFailure('invalid_input', '作者列表无效');
  const creators: CatalogCreator[] = rawCreators.map(entry => {
    const o = reqObj(entry, '作者条目无效');
    return {
      familyName: reqStr(o, 'familyName', '姓氏无效'),
      givenName: reqStr(o, 'givenName', '名字无效'),
      literalName: reqStr(o, 'literalName', '机构或完整署名无效'),
      role: reqStr(o, 'role', '作者角色无效'),
    };
  });
  return {
    id: optStr(r, 'id', '题录标识无效'),
    itemType: reqStr(r, 'itemType', '文献类型无效'),
    title: reqStr(r, 'title', '标题无效'),
    abstractText: reqStr(r, 'abstractText', '摘要无效'),
    issuedYear: optI32(r, 'issuedYear', '年份无效'),
    containerTitle: reqStr(r, 'containerTitle', '期刊或文集无效'),
    conferenceName: optStr(r, 'conferenceName', '会议名称无效') ?? '',
    proceedingsTitle: optStr(r, 'proceedingsTitle', '论文集名称无效') ?? '',
    place: optStr(r, 'place', '地点无效') ?? '',
    volume: reqStr(r, 'volume', '卷号无效'),
    issue: reqStr(r, 'issue', '期号无效'),
    pages: reqStr(r, 'pages', '页码无效'),
    doi: reqStr(r, 'doi', 'DOI 无效'),
    url: reqStr(r, 'url', 'URL 无效'),
    language: reqStr(r, 'language', '语言无效'),
    bibtexKey: reqStr(r, 'bibtexKey', 'BibTeX 键无效'),
    rawBibtex: optStr(r, 'rawBibtex', '原始 BibTeX 无效'),
    creators,
    tags: reqStrArr(r, 'tags', '标签列表无效'),
    sourceKind: optStr(r, 'sourceKind', '来源类型无效'),
  };
}

export async function persistCatalogPlan(context: OperationContext, plan: CatalogSavePlan): Promise<string> {
  const item = plan.item;
  const itemId = item.id ?? randomUUID();
  await context.write('catalog-save-item-upsert', [
    textParam(itemId), textParam(item.itemType), textParam(item.title), textParam(item.abstractText),
    optIntParam(item.issuedYear), textParam(item.containerTitle), textParam(item.conferenceName),
    textParam(item.proceedingsTitle), textParam(item.place), textParam(item.volume), textParam(item.issue),
    textParam(item.pages), textParam(item.url), textParam(item.language), textParam(item.bibtexKey),
    optTextParam(item.rawBibtex),
  ]);
  await context.write('catalog-save-creators-delete', [textParam(itemId)]);
  for (const [position, creator] of plan.creators.entries()) {
    const creatorId = randomUUID();
    await context.write('catalog-save-creator-insert', [
      textParam(creatorId), textParam(creator.familyName), textParam(creator.givenName), textParam(creator.literalName),
    ]);
    await context.write('catalog-save-item-creator-insert', [
      textParam(itemId), textParam(creatorId), textParam(creator.role), intParam(BigInt(position)),
    ]);
  }
  await context.write('catalog-save-doi-delete', [textParam(itemId)]);
  if (plan.doi !== null) {
    await context.write('catalog-save-doi-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(plan.doi.normalized), textParam(plan.doi.display),
    ]);
  }
  await context.write('catalog-save-tags-delete', [textParam(itemId)]);
  if (plan.tags.length > 0) {
    await context.callParticipant('core.tags', 'ensure', {names: [...plan.tags]});
    for (const tag of plan.tags) {
      await context.write('catalog-save-item-tag-insert', [textParam(itemId), textParam(tag)]);
    }
  }
  for (const field of plan.provenance.fields) {
    await context.write('catalog-save-provenance-upsert', [
      textParam(itemId), textParam(field), textParam(plan.provenance.sourceKind),
      intParam(plan.provenance.confirmedByUser ? 1n : 0n),
    ]);
  }
  await context.write('catalog-save-search-delete', [textParam(itemId)]);
  await context.write('catalog-save-search-insert', [textParam(itemId)]);
  const doiCandidates = await context.read('catalog-save-duplicate-doi-ids', [textParam(itemId)]);
  for (const row of doiCandidates) {
    await context.write('catalog-save-duplicate-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(rowText(row, 0, 'duplicate-doi')),
      textParam(plan.duplicates.doiReason), realParam(plan.duplicates.doiConfidence),
    ]);
  }
  const titleCandidates = await context.read('catalog-save-duplicate-title-ids', [
    textParam(itemId), textParam(plan.duplicates.normalizedTitle), optIntParam(plan.item.issuedYear),
  ]);
  for (const row of titleCandidates) {
    await context.write('catalog-save-duplicate-insert', [
      textParam(randomUUID()), textParam(itemId), textParam(rowText(row, 0, 'duplicate-title')),
      textParam(plan.duplicates.titleReason), realParam(plan.duplicates.titleConfidence),
    ]);
  }
  return itemId;
}

// --- Import Jobs Read ---

export async function readImportJob(context: OperationContext, jobId: string): Promise<JsonValue> {
  const headerRows = await context.read('import-jobs-header', [textParam(jobId)]);
  const row = headerRows[0];
  if (row === undefined) throw new BackendFailure('not_found', '找不到文献或附件');
  const resultRows = await context.read('import-jobs-results', [textParam(jobId)]);
  return {
    id: rowText(row, 0, 'import-jobs-header'),
    state: rowText(row, 1, 'import-jobs-header'),
    sourceKind: rowText(row, 2, 'import-jobs-header'),
    totalCount: safeNum(rowInt(row, 3, 'import-jobs-header'), 'import-jobs-header'),
    completedCount: safeNum(rowInt(row, 4, 'import-jobs-header'), 'import-jobs-header'),
    cancellationRequested: rowInt(row, 5, 'import-jobs-header') !== 0n,
    results: resultRows.map(entry => ({
      inputLabel: rowText(entry, 0, 'import-jobs-results'),
      rawInput: rowText(entry, 1, 'import-jobs-results'),
      state: rowText(entry, 2, 'import-jobs-results'),
      itemId: rowOptText(entry, 3, 'import-jobs-results'),
      errorMessage: rowOptText(entry, 4, 'import-jobs-results'),
    })),
    createdAt: rowText(row, 6, 'import-jobs-header'),
    updatedAt: rowText(row, 7, 'import-jobs-header'),
  };
}

export function createLiteratureCatalogHandlers(): Readonly<Record<string, OperationHandler>> {
  return {
    async list_runtime_literature(context) {
      const r = reqObj(context.payload, '文献列表请求无效');
      const query = optStr(r, 'query', '搜索词无效');
      const plan = planCatalogQuery({kind: 'list', query});
      let ids: string[];
      if (plan.kind === 'all') {
        const rows = await context.read('catalog-list-active-ids');
        ids = rows.map(row => rowText(row, 0, 'catalog-list-active-ids'));
      } else if (plan.kind === 'search') {
        const primaryRows = await context.read('catalog-search-fts-ids', [textParam(plan.ftsQuery)]);
        ids = primaryRows.map(row => rowText(row, 0, 'catalog-search-fts-ids'));
        if (plan.year !== null) {
          const yearRows = await context.read('catalog-search-year-ids', [intParam(BigInt(plan.year))]);
          for (const row of yearRows) {
            const id = rowText(row, 0, 'catalog-search-year-ids');
            if (!ids.includes(id)) ids.push(id);
          }
        }
      } else {
        ids = [plan.id];
      }
      const items: JsonValue[] = [];
      for (const id of ids) {
        const item = await readCatalogItem(context, id, false);
        if (item !== null) items.push(item);
      }
      return items;
    },

    async get_runtime_literature_item(context) {
      const r = reqObj(context.payload, '文献详情请求无效');
      const id = reqStr(r, 'id', '文献标识无效');
      const item = await readCatalogItem(context, id, false);
      if (item === null) throw new BackendFailure('not_found', '找不到文献或附件');
      return item;
    },

    async save_runtime_literature_item(context) {
      const r = reqObj(context.payload, '文献保存请求无效');
      const draft = decodeCatalogDraft(r.draft);
      const outcome = prepareCatalogSave({draft, doi: prepareDoiField(draft.doi)});
      if (outcome.kind === 'rejected') {
        throw new BackendFailure(
          'invalid_input',
          outcome.reason.kind === 'emptyTitle' ? '标题不能为空' : `不支持的文献类型：${outcome.reason.itemType}`,
        );
      }
      const itemId = await persistCatalogPlan(context, outcome.plan);
      const item = await readCatalogItem(context, itemId, false);
      if (item === null) throw new BackendFailure('not_found', '找不到文献或附件');
      return item;
    },

    async apply_runtime_literature_lifecycle(context) {
      const r = reqObj(context.payload, '文献生命周期请求无效');
      const req = reqObj(r.request, '文献生命周期参数无效');
      const kind = reqStr(req, 'kind', '文献生命周期类型无效');
      let parsed: LifecycleRequest;
      switch (kind) {
        case 'archive':
        case 'restore':
        case 'trash':
        case 'restoreTrash':
          parsed = {kind, itemId: reqStr(req, 'itemId', '文献标识无效')};
          break;
        case 'trashMany':
          parsed = {kind, itemIds: reqStrArr(req, 'itemIds', '文献标识列表无效')};
          break;
        case 'setProjects':
          parsed = {kind, itemId: reqStr(req, 'itemId', '文献标识无效'), projectIds: reqStrArr(req, 'projectIds', '项目标识列表无效')};
          break;
        default:
          throw new BackendFailure('invalid_input', `不支持的生命周期操作：${kind}`);
      }
      const prep = prepareLifecycle(parsed);
      if (prep.status === 'rejected') throw new BackendFailure(prep.error.code, prep.error.message);
      if (parsed.kind === 'setProjects') {
        await context.callParticipant('core.project-members', 'detachItem', {itemId: parsed.itemId});
        for (const projectId of parsed.projectIds) {
          await context.callParticipant('core.project-members', 'attach', {projectId, itemId: parsed.itemId});
        }
        return null;
      }
      if (parsed.kind === 'trashMany') {
        for (const id of prep.trashItemIds) {
          const affected = await context.write('lifecycle-trash', [textParam(id)]);
          if (affected === 0n) throw new BackendFailure('not_found', '部分文献已归档、删除或不存在，请刷新后重试');
        }
        return null;
      }
      const stmt = parsed.kind === 'archive' ? 'lifecycle-archive'
        : parsed.kind === 'restore' ? 'lifecycle-restore'
          : parsed.kind === 'trash' ? 'lifecycle-trash'
            : 'lifecycle-restore-trash';
      const affected = await context.write(stmt, [textParam(parsed.itemId)]);
      if (affected === 0n) throw new BackendFailure('not_found', '找不到文献或附件');
      return null;
    },

    async apply_runtime_literature_import_jobs(context) {
      const r = reqObj(context.payload, '导入任务请求无效');
      const req = reqObj(r.request, '导入任务参数无效');
      const kind = reqStr(req, 'kind', '导入任务类型无效');
      if (kind === 'list') {
        const idRows = await context.read('import-jobs-list-ids');
        const jobs: JsonValue[] = [];
        for (const row of idRows) jobs.push(await readImportJob(context, rowText(row, 0, 'import-jobs-list-ids')));
        return {kind: 'jobs', jobs};
      }
      if (kind === 'get') {
        return {kind: 'job', job: await readImportJob(context, reqStr(req, 'id', '导入任务标识无效'))};
      }
      if (kind === 'cancel') {
        const affected = await context.write('import-jobs-cancel', [textParam(reqStr(req, 'id', '导入任务标识无效'))]);
        if (affected === 0n) throw new BackendFailure('not_found', '找不到文献或附件');
        return {kind: 'done'};
      }
      if (kind === 'bibtex') {
        const rawDrafts = req.drafts;
        if (!Array.isArray(rawDrafts) || rawDrafts.length === 0) {
          throw new BackendFailure('invalid_input', '标题不能为空');
        }
        const jobId = randomUUID();
        await context.write('import-jobs-create-header', [textParam(jobId), textParam('bibtex'), intParam(BigInt(rawDrafts.length))]);
        const entries = rawDrafts.map(raw => {
          const draft = {...decodeCatalogDraft(raw), sourceKind: 'bibtex'};
          const label = draft.bibtexKey.trim().length === 0 ? draft.title : draft.bibtexKey;
          const resultId = randomUUID();
          return {resultId, label, rawInput: JSON.stringify(draft), save: prepareCatalogSave({draft, doi: prepareDoiField(draft.doi)})};
        });
        for (const entry of entries) {
          await context.write('import-jobs-insert-pending', [
            textParam(entry.resultId), textParam(jobId), textParam(entry.label), textParam(entry.rawInput),
          ]);
        }
        for (const entry of entries) {
          if (entry.save.kind === 'rejected') {
            const msg = entry.save.reason.kind === 'emptyTitle' ? '标题不能为空' : `不支持的文献类型：${entry.save.reason.itemType}`;
            await context.write('import-jobs-result', [textParam(entry.resultId), textParam('failed'), optTextParam(null), textParam(msg)]);
          } else {
            const itemId = await persistCatalogPlan(context, entry.save.plan);
            await context.write('import-jobs-result', [textParam(entry.resultId), textParam('imported'), textParam(itemId), optTextParam(null)]);
          }
        }
        const counts = (await context.read('import-jobs-counts', [textParam(jobId)]))[0];
        if (counts === undefined) throw shapeErr('import-jobs-counts');
        const state = finishImportState(safeNum(rowInt(counts, 0, 'counts'), 'counts'), safeNum(rowInt(counts, 1, 'counts'), 'counts'));
        await context.write('import-jobs-finish', [textParam(jobId), textParam(state)]);
        return {kind: 'job', job: await readImportJob(context, jobId)};
      }
      throw new BackendFailure('invalid_input', `不支持的导入任务类型：${kind}`);
    },
  };
}
