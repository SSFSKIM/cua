// What cua's own REPL host turns a kernel's execution into: the MCP tool result the vendor's Rust supervisor assembles
// (docs/doperpowers/specs/2026-10-14-own-repl-host-design.md, Design "Supervisor, execution order and lifecycle", and
// its revised output line), and the images the kernel's `emit_image` requests carry. Pure functions. The ordering and
// sentences below were observed on the pinned node_repl (M0's vendor control and the M1 probes of 2026-10-14):
//   success: one text item per write name, names in order of first appearance and concatenated within a name, then
//            the unnamed output (console lines and unnamed writes) when it is non-empty or nothing else was produced,
//            then the images in emission order, then the execution's content items;
//   error:   the error sentence, then the named outputs and the non-empty unnamed output; images are dropped.
// One declared difference from the vendor (#659, deferDocuments below): an error never carries cua's API documents
// (`cua.core`, `cua.browser.<id>`); DEFERRED_DOCUMENTS_SENTENCE stands after the error sentence in their place, and the
// kernel's next successful result carries them first. A successful result that carries documents names them in
// `_meta[DOCUMENTS_META]` (name -> documentDigest), for cua's proxy, which strips the key and withholds those documents
// from a later runtime of the connection (#666, ../cua-api/bootstrap-emitter.mjs).
// `_meta['codex/nodeReplExecutionDurationMs']` is the submitted code's duration when the kernel reported one; the
// response meta trusted code set (`nodeRepl.setResponseMeta`, already merged across calls by the worker) is the rest of
// `_meta`, on success and error alike, the host's own duration key taking precedence.
export const DURATION_META_KEY = 'codex/nodeReplExecutionDurationMs';
export const IMAGE_DETAIL_META = {'codex/imageDetail': 'original'};

import {documentDigest} from '../cua-api/bootstrap-emitter.mjs';

const text = value => ({type: 'text', text: value});
// A content item trusted code added (`nodeRepl.emitContentItem(text)`, NR:privileged-node-repl.js:574-584, a string)
// is a text item of its own.
const contentItem = item => (typeof item === 'string' ? text(item) : item);

export const DEFERRED_DOCUMENTS_SENTENCE = '(cua\'s API document comes with your next successful call\'s result.)';
export const DOCUMENTS_META = 'cua/documents';
const isDocument = name => name === 'cua.core' || (typeof name === 'string' && name.startsWith('cua.browser.'));

// The documents a kernel's result holds back (#659). A first cell's banner writes cua's API documents (about 15k
// characters) once per kernel, so an error after it (a failing first call) would bury its one-line sentence under them;
// they are held for that kernel instead and lead its next successful result. `named`: the result's named outputs as
// [name, text] pairs in order (a name not known is null); `pending`: the pairs this kernel still holds. -> {namedOutputs:
// the texts the result carries, pending: what the kernel holds afterwards, deferred: whether the result stands in for
// held documents, documents: on success, the documents it carries as name -> documentDigest, or null for none}. An error adds its documents to the held ones (by name, in order of first appearance, the latest text
// kept) and keeps them held however many errors follow; a success carries the held documents before its own named
// outputs, except one the success writes afresh itself (a rewrite), and holds nothing afterwards.
export function deferDocuments({ok, named, pending = []}) {
  if (ok) {
    const fresh = new Set(named.map(([name]) => name));
    const carried = [...pending.filter(([name]) => !fresh.has(name)), ...named];
    const documents = carried.filter(([name]) => isDocument(name)).map(([name, value]) => [name, documentDigest(value)]);
    return {namedOutputs: carried.map(([, value]) => value), pending: [], deferred: false, documents: documents.length ? Object.fromEntries(documents) : null};
  }
  const held = new Map(pending);
  for (const [name, value] of named) if (isDocument(name)) held.set(name, value);
  return {namedOutputs: named.filter(([name]) => !isDocument(name)).map(([, value]) => value), pending: [...held], deferred: held.size > 0, documents: null};
}

// `execution`: {ok, error, output, namedOutputs, images, contentItems, durationMs, responseMeta, documentsDeferred};
// `documentsDeferred` (an error's only) puts DEFERRED_DOCUMENTS_SENTENCE right after the error sentence.
export function assembleResult({ok, error, output = '', namedOutputs = [], images = [], contentItems = [], durationMs = null, responseMeta = null, documentsDeferred = false}) {
  const named = namedOutputs.map(text);
  let content;
  if (ok) {
    const others = named.length + images.length + contentItems.length;
    content = [...named, ...(output !== '' || others === 0 ? [text(output)] : []), ...images, ...contentItems.map(contentItem)];
  } else {
    content = [text(error), ...(documentsDeferred ? [text(DEFERRED_DOCUMENTS_SENTENCE)] : []), ...named, ...(output !== '' ? [text(output)] : [])];
  }
  const meta = {...(responseMeta ?? {}), ...(typeof durationMs === 'number' ? {[DURATION_META_KEY]: durationMs} : {})};
  return {content, isError: !ok, ...(Object.keys(meta).length ? {_meta: meta} : {})};
}

// A result that is only a sentence.
export const sentenceResult = (sentence, {isError = true} = {}) => ({content: [text(sentence)], isError});

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

// Percent-decoding of a non-base64 data URL body, byte by byte: an escape that is not two hex digits stays as it is.
function percentDecode(body) {
  const bytes = [];
  const raw = Buffer.from(body, 'utf8');
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === 0x25 && i + 2 < raw.length) {
      const hex = String.fromCharCode(raw[i + 1], raw[i + 2]);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) { bytes.push(parseInt(hex, 16)); i += 2; continue; }
    }
    bytes.push(raw[i]);
  }
  return Buffer.from(bytes);
}

// An `emit_image` request's `image_url` -> {image} (the MCP image item) or {error} (the sentence the cell's
// emitImage rejects with). The kernel has already turned files, bytes and {bytes, mimeType} into data URLs; this is
// the host's half: a data URL whose media type is image/* (any case; parameters dropped, the type kept as written),
// with strictly canonical standard base64 when it says ;base64, else percent-encoded bytes.
export function imageFromDataUrl(url) {
  if (typeof url !== 'string' || !/^data:/i.test(url)) return {error: 'nodeRepl.emitImage only accepts data URLs'};
  const comma = url.indexOf(',');
  if (comma === -1) return {error: 'nodeRepl.emitImage received a malformed data URL'};
  const [mimeType, ...params] = url.slice('data:'.length, comma).split(';');
  if (!/^image\//i.test(mimeType)) return {error: 'nodeRepl.emitImage only accepts image/* data URLs'};
  const body = url.slice(comma + 1);
  let bytes;
  if (params.some(p => p.toLowerCase() === 'base64')) {
    bytes = Buffer.from(body, 'base64');
    if (body.length % 4 !== 0 || !BASE64.test(body) || bytes.toString('base64') !== body) return {error: 'nodeRepl.emitImage received an invalid base64 data URL'};
  } else {
    bytes = percentDecode(body);
  }
  return {image: {type: 'image', data: bytes.toString('base64'), mimeType, _meta: {...IMAGE_DETAIL_META}}};
}
