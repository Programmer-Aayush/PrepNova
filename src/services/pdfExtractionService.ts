import { inflateSync, unzlibSync } from 'fflate';

export interface PdfExtractionOutput {
  text: string;
  pageCount: number;
  isLikelyScanned: boolean;
  hasEmbeddedImages: boolean;
}

interface PdfObjectEntry {
  objNum: number;
  dictText: string;
  bodyText: string;
  streamBytes?: Uint8Array;
}

type ToUnicodeMap = Map<string, string>;

function bytesToLatin1(bytes: Uint8Array): string {
  // Chunked conversion avoids call-stack limits on large PDFs.
  const chunkSize = 16384;
  let result = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let chunk = '';
    for (let j = 0; j < slice.length; j += 1) {
      chunk += String.fromCharCode(slice[j]);
    }
    result += chunk;
  }
  return result;
}

function asciiToBytes(str: string): Uint8Array {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function decompressFlate(streamBytes: Uint8Array): Uint8Array | null {
  try {
    return unzlibSync(streamBytes);
  } catch {
    try {
      return inflateSync(streamBytes);
    } catch {
      return null;
    }
  }
}

function decodeHexToUtf16OrAscii(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length === 0) {
    return '';
  }

  if (clean.length >= 4 && clean.length % 4 === 0) {
    let out = '';
    for (let i = 0; i < clean.length; i += 4) {
      const code = parseInt(clean.slice(i, i + 4), 16);
      if (!Number.isNaN(code) && code > 0) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }

  let out = '';
  for (let i = 0; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (!Number.isNaN(code) && code > 0) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string): ToUnicodeMap {
  const map: ToUnicodeMap = new Map();

  // Parse beginbfchar ... endbfchar
  const bfcharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let match: RegExpExecArray | null;
  while ((match = bfcharRegex.exec(cmapText)) !== null) {
    const block = match[1];
    const pairRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let pair: RegExpExecArray | null;
    while ((pair = pairRegex.exec(block)) !== null) {
      map.set(pair[1].toUpperCase(), decodeHexToUtf16OrAscii(pair[2]));
    }
  }

  // Parse beginbfrange ... endbfrange
  const bfrangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((match = bfrangeRegex.exec(cmapText)) !== null) {
    const block = match[1];
    const lines = block.split(/\r?\n/);
    for (const line of lines) {
      const simple = line.match(
        /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/
      );
      if (simple) {
        const start = parseInt(simple[1], 16);
        const end = parseInt(simple[2], 16);
        const dstStart = parseInt(simple[3], 16);
        const hexLen = simple[1].length;
        const limit = Math.min(end, start + 512);
        for (let code = start; code <= limit; code += 1) {
          const srcHex = code.toString(16).toUpperCase().padStart(hexLen, '0');
          const mappedCode = dstStart + (code - start);
          map.set(srcHex, String.fromCharCode(mappedCode));
        }
        continue;
      }

      const arrMatch = line.match(
        /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/
      );
      if (arrMatch) {
        const start = parseInt(arrMatch[1], 16);
        const hexLen = arrMatch[1].length;
        const targets = arrMatch[3].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        targets.forEach((t, offset) => {
          const srcHex = (start + offset)
            .toString(16)
            .toUpperCase()
            .padStart(hexLen, '0');
          map.set(srcHex, decodeHexToUtf16OrAscii(t.slice(1, -1)));
        });
      }
    }
  }

  return map;
}

function extractDictionarySlice(body: string): string {
  const start = body.indexOf('<<');
  if (start === -1) {
    return '';
  }
  let depth = 0;
  for (let i = start; i < body.length - 1; i += 1) {
    if (body[i] === '<' && body[i + 1] === '<') {
      depth += 1;
      i += 1;
    } else if (body[i] === '>' && body[i + 1] === '>') {
      depth -= 1;
      i += 1;
      if (depth === 0) {
        return body.slice(start, i + 1);
      }
    }
  }
  return body.slice(start);
}

function parsePdfObjects(pdfBytes: Uint8Array): Map<number, PdfObjectEntry> {
  const objects = new Map<number, PdfObjectEntry>();
  const latin1 = bytesToLatin1(pdfBytes);

  const objHeaderRegex = /(?:^|[\r\n])\s*(\d+)\s+\d+\s+obj\b/g;
  let match: RegExpExecArray | null;

  while ((match = objHeaderRegex.exec(latin1)) !== null) {
    const objNum = Number(match[1]);
    const bodyStart = match.index + match[0].length;
    const endObjIndex = latin1.indexOf('endobj', bodyStart);
    if (endObjIndex === -1) {
      continue;
    }

    const rawBody = latin1.slice(bodyStart, endObjIndex);
    const dictText = extractDictionarySlice(rawBody);
    const streamKeywordIdx = rawBody.indexOf('stream');

    let streamBytes: Uint8Array | undefined;
    if (streamKeywordIdx !== -1) {
      let dataStart = streamKeywordIdx + 6;
      if (rawBody[dataStart] === '\r' && rawBody[dataStart + 1] === '\n') {
        dataStart += 2;
      } else if (rawBody[dataStart] === '\n' || rawBody[dataStart] === '\r') {
        dataStart += 1;
      }

      const endStreamIdx = rawBody.lastIndexOf('endstream');
      if (endStreamIdx > dataStart) {
        let dataEnd = endStreamIdx;
        if (rawBody[dataEnd - 1] === '\n') {
          dataEnd -= 1;
        }
        if (rawBody[dataEnd - 1] === '\r') {
          dataEnd -= 1;
        }
        const absStart = bodyStart + dataStart;
        const absEnd = bodyStart + dataEnd;
        streamBytes = pdfBytes.subarray(absStart, absEnd);
      }
    }

    objects.set(objNum, {
      objNum,
      dictText,
      bodyText: rawBody,
      streamBytes,
    });
  }

  // Expand PDF 1.5+ /ObjStm compressed object streams.
  for (const entry of Array.from(objects.values())) {
    if (!/\/Type\s*\/ObjStm\b/.test(entry.dictText) || !entry.streamBytes) {
      continue;
    }
    const rawStream = /\/Filter\s*(?:\[[^\]]*\/FlateDecode|\/FlateDecode)/.test(
      entry.dictText
    )
      ? decompressFlate(entry.streamBytes)
      : entry.streamBytes;
    if (!rawStream) {
      continue;
    }

    const firstMatch = entry.dictText.match(/\/First\s+(\d+)/);
    const nMatch = entry.dictText.match(/\/N\s+(\d+)/);
    if (!firstMatch || !nMatch) {
      continue;
    }

    const firstOffset = Number(firstMatch[1]);
    const count = Number(nMatch[1]);
    const text = bytesToLatin1(rawStream);
    const headerPart = text.slice(0, firstOffset).trim();
    const tokens = headerPart.split(/\s+/).map(Number);

    for (let i = 0; i < count; i += 1) {
      const innerObjNum = tokens[i * 2];
      const relOffset = tokens[i * 2 + 1];
      const nextRelOffset =
        i + 1 < count ? tokens[(i + 1) * 2 + 1] : text.length - firstOffset;
      if (
        Number.isNaN(innerObjNum) ||
        Number.isNaN(relOffset) ||
        Number.isNaN(nextRelOffset)
      ) {
        continue;
      }
      const innerBody = text.slice(
        firstOffset + relOffset,
        firstOffset + nextRelOffset
      );
      if (!objects.has(innerObjNum)) {
        objects.set(innerObjNum, {
          objNum: innerObjNum,
          dictText: extractDictionarySlice(innerBody),
          bodyText: innerBody,
        });
      }
    }
  }

  return objects;
}

function getStreamTextOrBytes(entry: PdfObjectEntry): Uint8Array | null {
  if (!entry.streamBytes) {
    return null;
  }
  if (/\/FlateDecode\b/.test(entry.dictText)) {
    return decompressFlate(entry.streamBytes);
  }
  return entry.streamBytes;
}

function decodePdfLiteralString(
  raw: string,
  cmap?: ToUnicodeMap
): string {
  let decoded = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      decoded += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) {
      break;
    }
    const esc = raw[i];
    if (esc === 'n') decoded += '\n';
    else if (esc === 'r') decoded += '\r';
    else if (esc === 't') decoded += '\t';
    else if (esc === 'b') decoded += '\b';
    else if (esc === 'f') decoded += '\f';
    else if (esc === '(' || esc === ')' || esc === '\\') decoded += esc;
    else if (esc === '\r' || esc === '\n') {
      if (esc === '\r' && raw[i + 1] === '\n') i += 1;
    } else if (/[0-7]/.test(esc)) {
      let oct = esc;
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) {
        oct += raw[i + 1];
        i += 1;
      }
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) {
        oct += raw[i + 1];
        i += 1;
      }
      decoded += String.fromCharCode(parseInt(oct, 8));
    } else {
      decoded += esc;
    }
  }

  if (cmap && cmap.size > 0) {
    let mapped = '';
    for (let i = 0; i < decoded.length; i += 1) {
      const hex2 = decoded
        .charCodeAt(i)
        .toString(16)
        .toUpperCase()
        .padStart(2, '0');
      mapped += cmap.get(hex2) ?? decoded[i];
    }
    return mapped;
  }

  return decoded;
}

function decodePdfHexString(hex: string, cmap?: ToUnicodeMap): string {
  const clean = hex.replace(/\s+/g, '').toUpperCase();
  if (!clean) {
    return '';
  }

  if (cmap && cmap.size > 0) {
    // Determine key hex length from map keys (2 or 4).
    const firstKey = cmap.keys().next().value as string | undefined;
    const step = firstKey && firstKey.length === 4 ? 4 : 2;
    let out = '';
    for (let i = 0; i < clean.length; i += step) {
      const chunk = clean.slice(i, i + step).padEnd(step, '0');
      if (cmap.has(chunk)) {
        out += cmap.get(chunk);
      } else {
        const code = parseInt(chunk, 16);
        if (code >= 32 && code < 65535) {
          out += String.fromCharCode(code);
        }
      }
    }
    return out;
  }

  // Fallback ASCII/UTF-16BE decoding
  if (clean.startsWith('FEFF') && clean.length % 4 === 0) {
    return decodeHexToUtf16OrAscii(clean.slice(4));
  }
  let out = '';
  for (let i = 0; i < clean.length; i += 2) {
    const code = parseInt(clean.slice(i, i + 2), 16);
    if (code >= 32 && code !== 127) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function extractTextFromContentStream(
  contentStr: string,
  fontCmaps: Map<string, ToUnicodeMap>
): string {
  const lines: string[] = [];
  let currentLine = '';
  let currentFont = '';
  let lastY: number | null = null;

  const flushLine = () => {
    const trimmed = currentLine.replace(/[ \t]+/g, ' ').trim();
    if (trimmed) {
      lines.push(trimmed);
    }
    currentLine = '';
  };

  const btBlocks = contentStr.match(/BT[\s\S]*?ET/g) ?? [contentStr];

  for (const block of btBlocks) {
    let i = 0;
    const tokens: { type: 'str' | 'hex' | 'arr' | 'op'; value: string }[] = [];

    while (i < block.length) {
      const ch = block[i];
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }

      // Literal string (...)
      if (ch === '(') {
        let depth = 1;
        let j = i + 1;
        while (j < block.length && depth > 0) {
          if (block[j] === '\\') {
            j += 2;
            continue;
          }
          if (block[j] === '(') depth += 1;
          else if (block[j] === ')') depth -= 1;
          j += 1;
        }
        tokens.push({ type: 'str', value: block.slice(i + 1, j - 1) });
        i = j;
        continue;
      }

      // Hex string <...> (not << >>)
      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end !== -1) {
          tokens.push({ type: 'hex', value: block.slice(i + 1, end) });
          i = end + 1;
          continue;
        }
      }

      // Array [...]
      if (ch === '[') {
        let depth = 1;
        let j = i + 1;
        while (j < block.length && depth > 0) {
          if (block[j] === '(') {
            j += 1;
            let sDepth = 1;
            while (j < block.length && sDepth > 0) {
              if (block[j] === '\\') j += 2;
              else {
                if (block[j] === '(') sDepth += 1;
                else if (block[j] === ')') sDepth -= 1;
                j += 1;
              }
            }
            continue;
          }
          if (block[j] === '[') depth += 1;
          else if (block[j] === ']') depth -= 1;
          j += 1;
        }
        tokens.push({ type: 'arr', value: block.slice(i + 1, j - 1) });
        i = j;
        continue;
      }

      // Read word/number operator token
      let j = i;
      while (
        j < block.length &&
        !/[\s()<>[\]]/.test(block[j])
      ) {
        j += 1;
      }
      if (j === i) {
        i += 1;
        continue;
      }
      tokens.push({ type: 'op', value: block.slice(i, j) });
      i = j;
    }

    for (let t = 0; t < tokens.length; t += 1) {
      const tok = tokens[t];
      if (tok.type !== 'op') {
        continue;
      }

      const op = tok.value;
      const cmap = fontCmaps.get(currentFont);

      if (op === 'Tf' && t >= 2) {
        const fontTok = tokens[t - 2];
        if (fontTok.value.startsWith('/')) {
          currentFont = fontTok.value.slice(1);
        }
      } else if ((op === 'Td' || op === 'TD') && t >= 2) {
        const dy = Number(tokens[t - 1].value);
        if (!Number.isNaN(dy) && Math.abs(dy) > 2) {
          flushLine();
        } else if (currentLine && !currentLine.endsWith(' ')) {
          currentLine += ' ';
        }
      } else if (op === 'Tm' && t >= 6) {
        const nextY = Number(tokens[t - 1].value);
        if (!Number.isNaN(nextY)) {
          if (lastY !== null && Math.abs(nextY - lastY) > 2) {
            flushLine();
          } else if (currentLine && !currentLine.endsWith(' ')) {
            currentLine += ' ';
          }
          lastY = nextY;
        }
      } else if (op === 'T*') {
        flushLine();
      } else if (op === 'Tj' && t >= 1) {
        const prev = tokens[t - 1];
        if (prev.type === 'str') {
          currentLine += decodePdfLiteralString(prev.value, cmap);
        } else if (prev.type === 'hex') {
          currentLine += decodePdfHexString(prev.value, cmap);
        }
      } else if ((op === "'" || op === '"') && t >= 1) {
        flushLine();
        const prev = tokens[t - 1];
        if (prev.type === 'str') {
          currentLine += decodePdfLiteralString(prev.value, cmap);
        } else if (prev.type === 'hex') {
          currentLine += decodePdfHexString(prev.value, cmap);
        }
      } else if (op === 'TJ' && t >= 1) {
        const prev = tokens[t - 1];
        if (prev.type === 'arr') {
          const inner = prev.value;
          let k = 0;
          while (k < inner.length) {
            if (inner[k] === '(') {
              let depth = 1;
              let end = k + 1;
              while (end < inner.length && depth > 0) {
                if (inner[end] === '\\') {
                  end += 2;
                  continue;
                }
                if (inner[end] === '(') depth += 1;
                else if (inner[end] === ')') depth -= 1;
                end += 1;
              }
              currentLine += decodePdfLiteralString(
                inner.slice(k + 1, end - 1),
                cmap
              );
              k = end;
            } else if (inner[k] === '<') {
              const end = inner.indexOf('>', k + 1);
              if (end !== -1) {
                currentLine += decodePdfHexString(
                  inner.slice(k + 1, end),
                  cmap
                );
                k = end + 1;
              } else {
                k += 1;
              }
            } else if (/[-0-9.]/.test(inner[k])) {
              let end = k;
              while (end < inner.length && /[-0-9.]/.test(inner[end])) {
                end += 1;
              }
              const kern = Number(inner.slice(k, end));
              if (!Number.isNaN(kern) && kern < -180 && !currentLine.endsWith(' ')) {
                currentLine += ' ';
              }
              k = end;
            } else {
              k += 1;
            }
          }
        }
      }
    }

    flushLine();
  }

  return lines.join('\n');
}

function collectOrderedPageObjects(
  objects: Map<number, PdfObjectEntry>
): PdfObjectEntry[] {
  const pagesEntries = Array.from(objects.values()).filter((obj) =>
    /\/Type\s*\/Pages\b/.test(obj.dictText)
  );
  const rootPages = pagesEntries.find(
    (obj) => !/\/Parent\b/.test(obj.dictText)
  ) ?? pagesEntries[0];

  const orderedPages: PdfObjectEntry[] = [];
  const visited = new Set<number>();

  const visit = (nodeId: number) => {
    if (visited.has(nodeId)) {
      return;
    }
    visited.add(nodeId);
    const node = objects.get(nodeId);
    if (!node) {
      return;
    }

    if (/\/Type\s*\/Page\b/.test(node.dictText) && !/\/Type\s*\/Pages\b/.test(node.dictText)) {
      orderedPages.push(node);
      return;
    }

    const kidsMatch = node.dictText.match(/\/Kids\s*\[([\s\S]*?)\]/);
    if (kidsMatch) {
      const refs = kidsMatch[1].matchAll(/(\d+)\s+\d+\s+R/g);
      for (const ref of refs) {
        visit(Number(ref[1]));
      }
    }
  };

  if (rootPages) {
    visit(rootPages.objNum);
  }

  if (orderedPages.length === 0) {
    for (const obj of objects.values()) {
      if (
        /\/Type\s*\/Page\b/.test(obj.dictText) &&
        !/\/Type\s*\/Pages\b/.test(obj.dictText)
      ) {
        orderedPages.push(obj);
      }
    }
  }

  return orderedPages;
}

function buildFontCmapsForPage(
  pageObj: PdfObjectEntry,
  objects: Map<number, PdfObjectEntry>
): Map<string, ToUnicodeMap> {
  const fontCmaps = new Map<string, ToUnicodeMap>();

  const findFontDictText = (dictText: string): string => {
    const inlineMatch = dictText.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (inlineMatch) {
      return inlineMatch[1];
    }
    const refMatch = dictText.match(/\/Font\s+(\d+)\s+\d+\s+R/);
    if (refMatch) {
      const fontDictObj = objects.get(Number(refMatch[1]));
      return fontDictObj?.dictText ?? '';
    }
    return '';
  };

  let fontSource = findFontDictText(pageObj.dictText);
  if (!fontSource) {
    const resRef = pageObj.dictText.match(/\/Resources\s+(\d+)\s+\d+\s+R/);
    if (resRef) {
      const resObj = objects.get(Number(resRef[1]));
      if (resObj) {
        fontSource = findFontDictText(resObj.dictText);
      }
    }
  }

  if (fontSource) {
    const fontRefs = fontSource.matchAll(/\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+\d+\s+R/g);
    for (const ref of fontRefs) {
      const fontName = ref[1];
      const fontObj = objects.get(Number(ref[2]));
      if (!fontObj) {
        continue;
      }
      const toUnicodeRef = fontObj.dictText.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
      if (toUnicodeRef) {
        const cmapObj = objects.get(Number(toUnicodeRef[1]));
        if (cmapObj) {
          const cmapBytes = getStreamTextOrBytes(cmapObj);
          if (cmapBytes) {
            fontCmaps.set(fontName, parseToUnicodeCMap(bytesToLatin1(cmapBytes)));
          }
        }
      }
    }
  }

  return fontCmaps;
}

export function extractTextFromPdfBytes(
  pdfBytes: Uint8Array
): PdfExtractionOutput {
  const objects = parsePdfObjects(pdfBytes);
  const orderedPages = collectOrderedPageObjects(objects);
  const hasEmbeddedImages = Array.from(objects.values()).some((obj) =>
    /\/Subtype\s*\/Image\b/.test(obj.dictText)
  );

  const pageTexts: string[] = [];

  for (const page of orderedPages) {
    const fontCmaps = buildFontCmapsForPage(page, objects);
    const contentIds: number[] = [];

    const arrayMatch = page.dictText.match(/\/Contents\s*\[([\s\S]*?)\]/);
    if (arrayMatch) {
      const refs = arrayMatch[1].matchAll(/(\d+)\s+\d+\s+R/g);
      for (const ref of refs) {
        contentIds.push(Number(ref[1]));
      }
    } else {
      const singleMatch = page.dictText.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
      if (singleMatch) {
        contentIds.push(Number(singleMatch[1]));
      }
    }

    let combinedPageStream = '';
    for (const contentId of contentIds) {
      const contentObj = objects.get(contentId);
      if (!contentObj) {
        continue;
      }
      const rawBytes = getStreamTextOrBytes(contentObj);
      if (rawBytes) {
        combinedPageStream += `\n${bytesToLatin1(rawBytes)}`;
      }
    }

    if (combinedPageStream.trim()) {
      const extracted = extractTextFromContentStream(
        combinedPageStream,
        fontCmaps
      );
      if (extracted.trim()) {
        pageTexts.push(extracted.trim());
      }
    }
  }

  // Fallback: if no /Page objects resolved cleanly, scan any decoded BT..ET streams.
  if (orderedPages.length === 0 && pageTexts.length === 0) {
    for (const obj of objects.values()) {
      const rawBytes = getStreamTextOrBytes(obj);
      if (!rawBytes) {
        continue;
      }
      const str = bytesToLatin1(rawBytes);
      if (/\bBT\b[\s\S]*?\bET\b/.test(str)) {
        const extracted = extractTextFromContentStream(str, new Map());
        if (extracted.trim()) {
          pageTexts.push(extracted.trim());
        }
      }
    }
  }

  const finalText = pageTexts
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const pageCount = Math.max(orderedPages.length, pageTexts.length > 0 ? 1 : 0);
  const charsPerPage = pageCount > 0 ? finalText.length / pageCount : finalText.length;
  const isLikelyScanned =
    finalText.length < 25 || (hasEmbeddedImages && charsPerPage < 20);

  return {
    text: finalText,
    pageCount,
    isLikelyScanned,
    hasEmbeddedImages,
  };
}

// Re-export helper for unit testing synthetic PDF buffers.
export { asciiToBytes };
