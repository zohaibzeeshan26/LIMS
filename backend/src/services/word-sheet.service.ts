import fs from 'fs';
import path from 'path';

const JSZip = require('jszip');

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

export interface WordEditableCell {
  cellId: string;
  tableIndex: number;
  rowIndex: number;
  colIndex: number;
  align?: string;
  fontSizePx?: number;
}

export interface ParsedWordDocument {
  headerHtml: string;
  bodyHtml: string;
  footerHtml: string;
  pageStyle: {
    widthPx: number;
    paddingTopPx: number;
    paddingRightPx: number;
    paddingBottomPx: number;
    paddingLeftPx: number;
  };
  editableCells: WordEditableCell[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(raw)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  const tokenRegex = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([a-zA-Z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(xml)) !== null) {
    const current = stack[stack.length - 1];
    if (match[1] !== undefined) {
      current.text += match[1];
    } else if (match[6] !== undefined) {
      current.text += decodeXmlEntities(match[6]);
    } else if (match[3]) {
      const isClosing = match[2] === '/';
      const tag = match[3];
      const attrRaw = match[4] || '';
      const isSelfClosing = match[5] === '/';

      if (isClosing) {
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tag === tag) {
            stack.length = i;
            break;
          }
        }
      } else {
        const node: XmlNode = {
          tag,
          attrs: parseAttributes(attrRaw),
          children: [],
          text: '',
        };
        current.children.push(node);
        if (!isSelfClosing) {
          stack.push(node);
        }
      }
    }
  }
  return root;
}

function findChild(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  if (!node) return undefined;
  return node.children.find((c) => c.tag === tag);
}

function findChildren(node: XmlNode | undefined, tag: string): XmlNode[] {
  if (!node) return [];
  return node.children.filter((c) => c.tag === tag);
}

function findDescendants(node: XmlNode | undefined, tag: string): XmlNode[] {
  if (!node) return [];
  const out: XmlNode[] = [];
  const walk = (n: XmlNode) => {
    for (const c of n.children) {
      if (c.tag === tag) out.push(c);
      walk(c);
    }
  };
  walk(node);
  return out;
}

function getAllText(node: XmlNode): string {
  let out = '';
  const walk = (n: XmlNode) => {
    if (n.tag === 'w:t' || n.tag === 'w:delText') {
      out += n.text;
    }
    for (const c of n.children) walk(c);
  };
  walk(node);
  return out;
}

function hasMediaContent(node: XmlNode): boolean {
  let found = false;
  const walk = (n: XmlNode) => {
    if (found) return;
    if (
      n.tag === 'w:drawing' ||
      n.tag === 'w:pict' ||
      n.tag === 'v:imagedata' ||
      n.tag === 'a:blip' ||
      n.tag === 'w:object'
    ) {
      found = true;
      return;
    }
    for (const c of n.children) walk(c);
  };
  walk(node);
  return found;
}

function twipsToPx(twips: string | undefined, fallback = 0): number {
  const num = twips ? parseFloat(twips) : NaN;
  if (isNaN(num)) return fallback;
  return Math.round((num / 15) * 10) / 10;
}

function halfPointsToPx(sz: string | undefined): number | undefined {
  const num = sz ? parseFloat(sz) : NaN;
  if (isNaN(num) || num <= 0) return undefined;
  return Math.round(((num / 2) * (96 / 72)) * 10) / 10;
}

function mapHighlightColor(val: string | undefined): string | undefined {
  if (!val || val === 'none') return undefined;
  const map: Record<string, string> = {
    yellow: '#fef08a',
    green: '#bbf7d0',
    cyan: '#a5f3fc',
    magenta: '#f5d0fe',
    blue: '#bfdbfe',
    red: '#fecaca',
    darkBlue: '#1e3a8a',
    darkCyan: '#155e75',
    darkGreen: '#166534',
    darkMagenta: '#701a75',
    darkRed: '#991b1b',
    darkYellow: '#854d0e',
    darkGray: '#475569',
    lightGray: '#e2e8f0',
    black: '#0f172a',
  };
  return map[val] || undefined;
}

interface BorderSpec {
  visible: boolean;
  css: string;
}

function parseBorderNode(node: XmlNode | undefined): BorderSpec | undefined {
  if (!node) return undefined;
  const val = (node.attrs['w:val'] || 'single').toLowerCase();
  if (val === 'none' || val === 'nil') {
    return { visible: false, css: 'none' };
  }
  const sz = parseFloat(node.attrs['w:sz'] || '4'); // in eighths of a point
  const px = Math.max(1, Math.round((sz / 8) * (96 / 72) * 10) / 10);
  const rawColor = node.attrs['w:color'];
  const color =
    !rawColor || rawColor.toLowerCase() === 'auto' ? '#334155' : `#${rawColor.replace(/^#/, '')}`;
  const style =
    val === 'dashed' || val === 'dashsmallgap'
      ? 'dashed'
      : val === 'dotted'
      ? 'dotted'
      : val === 'double'
      ? 'double'
      : 'solid';
  return {
    visible: true,
    css: `${px}px ${style} ${color}`,
  };
}

function getMimeTypeForMedia(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.bmp') return 'image/bmp';
  return 'application/octet-stream';
}

interface StyleDefaults {
  fontFamily: string;
  fontSizePx: number;
  stylesById: Record<string, { fontFamily?: string; fontSizePx?: number; bold?: boolean; align?: string }>;
}

function parseStylesXml(stylesXmlStr: string | null): StyleDefaults {
  const defaults: StyleDefaults = {
    fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
    fontSizePx: 14,
    stylesById: {},
  };
  if (!stylesXmlStr) return defaults;

  const root = parseXml(stylesXmlStr);
  const stylesNode = findChild(root, 'w:styles');
  if (!stylesNode) return defaults;

  const docDefaults = findChild(stylesNode, 'w:docDefaults');
  const rPrDef = findChild(findChild(docDefaults, 'w:rPrDefault'), 'w:rPr');
  const defFonts = findChild(rPrDef, 'w:rFonts');
  const defFont = defFonts?.attrs['w:ascii'] || defFonts?.attrs['w:hAnsi'];
  if (defFont) defaults.fontFamily = `"${defFont}", Calibri, Arial, sans-serif`;
  const defSz = halfPointsToPx(findChild(rPrDef, 'w:sz')?.attrs['w:val']);
  if (defSz) defaults.fontSizePx = defSz;

  for (const st of findChildren(stylesNode, 'w:style')) {
    const id = st.attrs['w:styleId'];
    if (!id) continue;
    const rPr = findChild(st, 'w:rPr');
    const pPr = findChild(st, 'w:pPr');
    const fonts = findChild(rPr, 'w:rFonts');
    const fontName = fonts?.attrs['w:ascii'] || fonts?.attrs['w:hAnsi'];
    const szPx = halfPointsToPx(findChild(rPr, 'w:sz')?.attrs['w:val']);
    const boldNode = findChild(rPr, 'w:b');
    const bold = boldNode ? boldNode.attrs['w:val'] !== '0' && boldNode.attrs['w:val'] !== 'false' : undefined;
    const jc = findChild(pPr, 'w:jc')?.attrs['w:val'];
    defaults.stylesById[id] = {
      fontFamily: fontName ? `"${fontName}", ${defaults.fontFamily}` : undefined,
      fontSizePx: szPx,
      bold,
      align: jc,
    };
  }
  return defaults;
}

export class WordSheetService {
  private async loadRelsMap(
    zip: any,
    relsPath: string,
    mediaDataUris: Record<string, string>
  ): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    const file = zip.file(relsPath);
    if (!file) return map;
    const xml = await file.async('string');
    const root = parseXml(xml);
    const rels = findChild(root, 'Relationships');
    for (const rel of findChildren(rels, 'Relationship')) {
      const id = rel.attrs['Id'];
      const target = rel.attrs['Target'] || '';
      if (!id || !target) continue;
      const normalized = target.replace(/^\/+/, '').startsWith('word/')
        ? target.replace(/^\/+/, '')
        : `word/${target.replace(/^\.\//, '').replace(/^\/+/, '')}`;
      if (mediaDataUris[normalized]) {
        map[id] = mediaDataUris[normalized];
      }
    }
    return map;
  }

  private renderRunHtml(
    runNode: XmlNode,
    relsMap: Record<string, string>,
    styleDefaults: StyleDefaults,
    inheritedStyle?: { fontFamily?: string; fontSizePx?: number; bold?: boolean }
  ): string {
    const rPr = findChild(runNode, 'w:rPr');
    const styles: string[] = [];

    const rFonts = findChild(rPr, 'w:rFonts');
    const fontName = rFonts?.attrs['w:ascii'] || rFonts?.attrs['w:hAnsi'];
    if (fontName) {
      styles.push(`font-family: "${escapeHtml(fontName)}", Calibri, Arial, sans-serif`);
    } else if (inheritedStyle?.fontFamily) {
      styles.push(`font-family: ${inheritedStyle.fontFamily}`);
    }

    const szPx = halfPointsToPx(findChild(rPr, 'w:sz')?.attrs['w:val']) || inheritedStyle?.fontSizePx;
    if (szPx) styles.push(`font-size: ${szPx}px`);

    const boldNode = findChild(rPr, 'w:b');
    const isBold = boldNode
      ? boldNode.attrs['w:val'] !== '0' && boldNode.attrs['w:val'] !== 'false'
      : Boolean(inheritedStyle?.bold);
    if (isBold) styles.push('font-weight: 700');

    const italicNode = findChild(rPr, 'w:i');
    if (italicNode && italicNode.attrs['w:val'] !== '0' && italicNode.attrs['w:val'] !== 'false') {
      styles.push('font-style: italic');
    }

    const uNode = findChild(rPr, 'w:u');
    const strikeNode = findChild(rPr, 'w:strike');
    const decs: string[] = [];
    if (uNode && uNode.attrs['w:val'] !== 'none') decs.push('underline');
    if (strikeNode && strikeNode.attrs['w:val'] !== '0') decs.push('line-through');
    if (decs.length > 0) styles.push(`text-decoration: ${decs.join(' ')}`);

    const color = findChild(rPr, 'w:color')?.attrs['w:val'];
    if (color && color.toLowerCase() !== 'auto') {
      styles.push(`color: #${escapeHtml(color.replace(/^#/, ''))}`);
    }

    const hi = mapHighlightColor(findChild(rPr, 'w:highlight')?.attrs['w:val']);
    if (hi) styles.push(`background-color: ${hi}`);

    const shd = findChild(rPr, 'w:shd')?.attrs['w:fill'];
    if (!hi && shd && shd.toLowerCase() !== 'auto') {
      styles.push(`background-color: #${escapeHtml(shd.replace(/^#/, ''))}`);
    }

    const vertAlign = findChild(rPr, 'w:vertAlign')?.attrs['w:val'];
    if (vertAlign === 'superscript') styles.push('vertical-align: super; font-size: 0.78em');
    if (vertAlign === 'subscript') styles.push('vertical-align: sub; font-size: 0.78em');

    let inner = '';
    for (const child of runNode.children) {
      if (child.tag === 'w:t' || child.tag === 'w:delText') {
        inner += escapeHtml(child.text).replace(/  +/g, (m) => '&nbsp;'.repeat(m.length));
      } else if (child.tag === 'w:br') {
        inner += '<br />';
      } else if (child.tag === 'w:tab') {
        inner += '<span style="display:inline-block;width:28px;"></span>';
      } else if (child.tag === 'w:drawing' || child.tag === 'w:pict') {
        const blips = findDescendants(child, 'a:blip');
        const vImages = findDescendants(child, 'v:imagedata');
        const extents = findDescendants(child, 'wp:extent');
        let widthAttr = '';
        let heightAttr = '';
        if (extents[0]) {
          const cx = parseFloat(extents[0].attrs['cx'] || '0');
          const cy = parseFloat(extents[0].attrs['cy'] || '0');
          if (cx > 0) widthAttr = `width:${Math.round(cx / 9525)}px;`;
          if (cy > 0) heightAttr = `height:${Math.round(cy / 9525)}px;`;
        }
        const rId = blips[0]?.attrs['r:embed'] || vImages[0]?.attrs['r:id'];
        if (rId && relsMap[rId]) {
          inner += `<img src="${relsMap[rId]}" alt="Embedded Graphic" style="display:inline-block;max-width:100%;object-fit:contain;${widthAttr}${heightAttr}" />`;
        }
      }
    }

    if (!inner) return '';
    if (styles.length === 0) return inner;
    return `<span style="${styles.join(';')}">${inner}</span>`;
  }

  private renderParagraphHtml(
    pNode: XmlNode,
    relsMap: Record<string, string>,
    styleDefaults: StyleDefaults,
    inTable = false
  ): string {
    const pPr = findChild(pNode, 'w:pPr');
    const styleId = findChild(pPr, 'w:pStyle')?.attrs['w:val'];
    const namedStyle = styleId ? styleDefaults.stylesById[styleId] : undefined;

    const styles: string[] = [];
    const jc = findChild(pPr, 'w:jc')?.attrs['w:val'] || namedStyle?.align;
    if (jc === 'center') styles.push('text-align: center');
    else if (jc === 'right') styles.push('text-align: right');
    else if (jc === 'both') styles.push('text-align: justify');
    else styles.push('text-align: left');

    const spacing = findChild(pPr, 'w:spacing');
    const beforePx = twipsToPx(spacing?.attrs['w:before'], inTable ? 1 : 2);
    const afterPx = twipsToPx(spacing?.attrs['w:after'], inTable ? 1 : 4);
    styles.push(`margin-top: ${beforePx}px`);
    styles.push(`margin-bottom: ${afterPx}px`);

    const ind = findChild(pPr, 'w:ind');
    if (ind?.attrs['w:left']) styles.push(`margin-left: ${twipsToPx(ind.attrs['w:left'])}px`);
    if (ind?.attrs['w:firstLine']) styles.push(`text-indent: ${twipsToPx(ind.attrs['w:firstLine'])}px`);

    const shd = findChild(pPr, 'w:shd')?.attrs['w:fill'];
    if (shd && shd.toLowerCase() !== 'auto') {
      styles.push(`background-color: #${escapeHtml(shd.replace(/^#/, ''))}`);
    }

    const pBdrBottom = parseBorderNode(findChild(findChild(pPr, 'w:pBdr'), 'w:bottom'));
    if (pBdrBottom?.visible) {
      styles.push(`border-bottom: ${pBdrBottom.css}; padding-bottom: 3px`);
    }

    const numPr = findChild(pPr, 'w:numPr');
    let prefix = '';
    if (numPr) {
      prefix = '<span style="margin-right:6px;">•</span>';
    }

    let content = '';
    for (const child of pNode.children) {
      if (child.tag === 'w:r') {
        content += this.renderRunHtml(child, relsMap, styleDefaults, namedStyle);
      } else if (child.tag === 'w:hyperlink') {
        for (const hr of findChildren(child, 'w:r')) {
          content += this.renderRunHtml(hr, relsMap, styleDefaults, namedStyle);
        }
      }
    }

    if (!content) {
      content = '&nbsp;';
    }

    return `<p style="${styles.join(';')};line-height:1.35;">${prefix}${content}</p>`;
  }

  private renderContainerNodes(
    nodes: XmlNode[],
    relsMap: Record<string, string>,
    styleDefaults: StyleDefaults,
    state: { tableIndex: number; editableCells: WordEditableCell[]; savedValues: Record<string, string> },
    detectEditableTables: boolean
  ): string {
    let html = '';
    for (const node of nodes) {
      if (node.tag === 'w:p') {
        html += this.renderParagraphHtml(node, relsMap, styleDefaults, false);
      } else if (node.tag === 'w:tbl') {
        html += this.renderTableHtml(node, relsMap, styleDefaults, state, detectEditableTables);
      } else if (node.tag === 'w:sdt') {
        const sdtContent = findChild(node, 'w:sdtContent');
        if (sdtContent) {
          html += this.renderContainerNodes(
            sdtContent.children,
            relsMap,
            styleDefaults,
            state,
            detectEditableTables
          );
        }
      }
    }
    return html;
  }

  private renderTableHtml(
    tblNode: XmlNode,
    relsMap: Record<string, string>,
    styleDefaults: StyleDefaults,
    state: { tableIndex: number; editableCells: WordEditableCell[]; savedValues: Record<string, string> },
    detectEditableTables: boolean
  ): string {
    const currentTableIdx = state.tableIndex++;
    const tblPr = findChild(tblNode, 'w:tblPr');
    const tblGrid = findChild(tblNode, 'w:tblGrid');
    const gridCols = findChildren(tblGrid, 'w:gridCol').map((c) => twipsToPx(c.attrs['w:w'], 0));
    const totalGridPx = gridCols.reduce((a, b) => a + b, 0);

    const tblBordersNode = findChild(tblPr, 'w:tblBorders');
    const tblBorders = {
      top: parseBorderNode(findChild(tblBordersNode, 'w:top')),
      bottom: parseBorderNode(findChild(tblBordersNode, 'w:bottom')),
      left: parseBorderNode(findChild(tblBordersNode, 'w:left')),
      right: parseBorderNode(findChild(tblBordersNode, 'w:right')),
      insideH: parseBorderNode(findChild(tblBordersNode, 'w:insideH')),
      insideV: parseBorderNode(findChild(tblBordersNode, 'w:insideV')),
    };

    const rows = findChildren(tblNode, 'w:tr');
    const rowCount = rows.length;

    // Pre-scan vMerge to calculate rowSpan & skip continuations
    const skipCell: boolean[][] = Array.from({ length: rowCount }, () => []);
    const rowSpanMap: number[][] = Array.from({ length: rowCount }, () => []);

    for (let r = 0; r < rowCount; r++) {
      const cells = findChildren(rows[r], 'w:tc');
      let colCursor = 0;
      for (let c = 0; c < cells.length; c++) {
        const tcPr = findChild(cells[c], 'w:tcPr');
        const gridSpan = Math.max(1, parseInt(findChild(tcPr, 'w:gridSpan')?.attrs['w:val'] || '1', 10) || 1);
        const vMerge = findChild(tcPr, 'w:vMerge');
        const isRestart = vMerge && vMerge.attrs['w:val'] === 'restart';
        const isContinue = vMerge && !isRestart;

        if (isContinue) {
          skipCell[r][c] = true;
        } else if (isRestart) {
          let span = 1;
          for (let nr = r + 1; nr < rowCount; nr++) {
            const nextCells = findChildren(rows[nr], 'w:tc');
            let nCursor = 0;
            let matchedCont = false;
            for (const nc of nextCells) {
              const nTcPr = findChild(nc, 'w:tcPr');
              const nSpan = Math.max(1, parseInt(findChild(nTcPr, 'w:gridSpan')?.attrs['w:val'] || '1', 10) || 1);
              if (nCursor === colCursor) {
                const nvm = findChild(nTcPr, 'w:vMerge');
                if (nvm && nvm.attrs['w:val'] !== 'restart') matchedCont = true;
                break;
              }
              nCursor += nSpan;
            }
            if (matchedCont) span++;
            else break;
          }
          rowSpanMap[r][c] = span;
        }
        colCursor += gridSpan;
      }
    }

    const colgroupHtml =
      gridCols.length > 0 && totalGridPx > 0
        ? `<colgroup>${gridCols
            .map((w) => `<col style="width:${((w / totalGridPx) * 100).toFixed(2)}%;" />`)
            .join('')}</colgroup>`
        : '';

    let rowsHtml = '';
    for (let r = 0; r < rowCount; r++) {
      const tr = rows[r];
      const trPr = findChild(tr, 'w:trPr');
      const trHeight = findChild(trPr, 'w:trHeight')?.attrs['w:val'];
      const minHeightPx = trHeight ? twipsToPx(trHeight, 22) : 22;
      const cells = findChildren(tr, 'w:tc');

      let cellsHtml = '';
      for (let c = 0; c < cells.length; c++) {
        if (skipCell[r][c]) continue;
        const tc = cells[c];
        const tcPr = findChild(tc, 'w:tcPr');
        const colSpan = Math.max(1, parseInt(findChild(tcPr, 'w:gridSpan')?.attrs['w:val'] || '1', 10) || 1);
        const rowSpan = rowSpanMap[r][c] || 1;

        const tcBordersNode = findChild(tcPr, 'w:tcBorders');
        const topB =
          parseBorderNode(findChild(tcBordersNode, 'w:top')) ??
          (r === 0 ? tblBorders.top : tblBorders.insideH || tblBorders.top);
        const bottomB =
          parseBorderNode(findChild(tcBordersNode, 'w:bottom')) ??
          (r + rowSpan >= rowCount ? tblBorders.bottom : tblBorders.insideH || tblBorders.bottom);
        const leftB =
          parseBorderNode(findChild(tcBordersNode, 'w:left')) ??
          (c === 0 ? tblBorders.left : tblBorders.insideV || tblBorders.left);
        const rightB =
          parseBorderNode(findChild(tcBordersNode, 'w:right')) ??
          (c === cells.length - 1 ? tblBorders.right : tblBorders.insideV || tblBorders.right);

        const hasVisibleBorder = Boolean(
          topB?.visible || bottomB?.visible || leftB?.visible || rightB?.visible
        );

        const cellStyles: string[] = [
          'vertical-align: middle',
          'padding: 5px 7px',
          `min-height: ${minHeightPx}px`,
        ];

        const vAlign = findChild(tcPr, 'w:vAlign')?.attrs['w:val'];
        if (vAlign === 'top') cellStyles[0] = 'vertical-align: top';
        else if (vAlign === 'bottom') cellStyles[0] = 'vertical-align: bottom';

        cellStyles.push(`border-top: ${topB?.visible ? topB.css : 'none'}`);
        cellStyles.push(`border-bottom: ${bottomB?.visible ? bottomB.css : 'none'}`);
        cellStyles.push(`border-left: ${leftB?.visible ? leftB.css : 'none'}`);
        cellStyles.push(`border-right: ${rightB?.visible ? rightB.css : 'none'}`);

        const shd = findChild(tcPr, 'w:shd')?.attrs['w:fill'];
        if (shd && shd.toLowerCase() !== 'auto') {
          cellStyles.push(`background-color: #${escapeHtml(shd.replace(/^#/, ''))}`);
        }

        const tcW = findChild(tcPr, 'w:tcW');
        if (tcW?.attrs['w:type'] === 'dxa' && tcW.attrs['w:w']) {
          const wPx = twipsToPx(tcW.attrs['w:w'], 0);
          if (wPx > 0) cellStyles.push(`width: ${wPx}px`);
        }

        // Check visible text + media to classify LOCKED vs EDITABLE
        const rawText = getAllText(tc).replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, '');
        const hasMedia = hasMediaContent(tc);
        const isGenuinelyEmpty = rawText.length === 0 && !hasMedia;

        const spanAttrs = `${colSpan > 1 ? ` colspan="${colSpan}"` : ''}${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ''}`;

        if (detectEditableTables && isGenuinelyEmpty && hasVisibleBorder) {
          const cellId = `t${currentTableIdx}_r${r}_c${c}`;
          const firstP = findChild(tc, 'w:p');
          const firstPPr = findChild(firstP, 'w:pPr');
          const align = findChild(firstPPr, 'w:jc')?.attrs['w:val'] || 'left';
          const fontSizePx =
            halfPointsToPx(findChild(findChild(firstPPr, 'w:rPr'), 'w:sz')?.attrs['w:val']) ||
            styleDefaults.fontSizePx;

          state.editableCells.push({
            cellId,
            tableIndex: currentTableIdx,
            rowIndex: r,
            colIndex: c,
            align,
            fontSizePx,
          });

          const savedVal = state.savedValues[cellId] || '';
          cellsHtml += `<td${spanAttrs} data-word-editable="true" data-cell-id="${cellId}" data-align="${escapeHtml(align)}" data-font-px="${fontSizePx}" style="${cellStyles.join(';')};padding:2px 3px;">${escapeHtml(savedVal)}</td>`;
        } else {
          let cellInner = '';
          for (const child of tc.children) {
            if (child.tag === 'w:p') {
              cellInner += this.renderParagraphHtml(child, relsMap, styleDefaults, true);
            } else if (child.tag === 'w:tbl') {
              cellInner += this.renderTableHtml(child, relsMap, styleDefaults, state, detectEditableTables);
            }
          }
          cellsHtml += `<td${spanAttrs} style="${cellStyles.join(';')}">${cellInner || '&nbsp;'}</td>`;
        }
      }

      rowsHtml += `<tr style="min-height:${minHeightPx}px;">${cellsHtml}</tr>`;
    }

    return `<table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:8px 0;">${colgroupHtml}<tbody>${rowsHtml}</tbody></table>`;
  }

  async parseDocx(
    filePath: string,
    savedValues: Record<string, string> = {}
  ): Promise<ParsedWordDocument> {
    const buf = fs.readFileSync(filePath);
    const zip = await JSZip.loadAsync(buf);

    // Load all media files into data URIs
    const mediaDataUris: Record<string, string> = {};
    const mediaEntries = Object.keys(zip.files).filter((k) => k.startsWith('word/media/') && !zip.files[k].dir);
    for (const entry of mediaEntries) {
      const b64 = await zip.file(entry).async('base64');
      const mime = getMimeTypeForMedia(entry);
      mediaDataUris[entry] = `data:${mime};base64,${b64}`;
    }

    const stylesFile = zip.file('word/styles.xml');
    const stylesXmlStr = stylesFile ? await stylesFile.async('string') : null;
    const styleDefaults = parseStylesXml(stylesXmlStr);

    const docRels = await this.loadRelsMap(zip, 'word/_rels/document.xml.rels', mediaDataUris);

    const state = {
      tableIndex: 0,
      editableCells: [] as WordEditableCell[],
      savedValues,
    };

    // Parse Header (header1/header2/header3)
    let headerHtml = '';
    const headerEntry = Object.keys(zip.files)
      .filter((k) => /^word\/header\d*\.xml$/i.test(k))
      .sort()[0];
    if (headerEntry) {
      const hXml = await zip.file(headerEntry).async('string');
      const hName = path.basename(headerEntry);
      const hRels = await this.loadRelsMap(zip, `word/_rels/${hName}.rels`, mediaDataUris);
      const mergedRels = { ...docRels, ...hRels };
      const hRoot = parseXml(hXml);
      const hdrNode = findChild(hRoot, 'w:hdr');
      if (hdrNode) {
        headerHtml = this.renderContainerNodes(hdrNode.children, mergedRels, styleDefaults, { ...state, tableIndex: 1000 }, false);
      }
    }

    // Parse Footer
    let footerHtml = '';
    const footerEntry = Object.keys(zip.files)
      .filter((k) => /^word\/footer\d*\.xml$/i.test(k))
      .sort()[0];
    if (footerEntry) {
      const fXml = await zip.file(footerEntry).async('string');
      const fName = path.basename(footerEntry);
      const fRels = await this.loadRelsMap(zip, `word/_rels/${fName}.rels`, mediaDataUris);
      const mergedRels = { ...docRels, ...fRels };
      const fRoot = parseXml(fXml);
      const ftrNode = findChild(fRoot, 'w:ftr');
      if (ftrNode) {
        footerHtml = this.renderContainerNodes(ftrNode.children, mergedRels, styleDefaults, { ...state, tableIndex: 2000 }, false);
      }
    }

    // Parse Main Document Body
    const docFile = zip.file('word/document.xml');
    if (!docFile) {
      throw new Error('Invalid .docx archive: missing word/document.xml');
    }
    const docXml = await docFile.async('string');
    const docRoot = parseXml(docXml);
    const bodyNode = findChild(findChild(docRoot, 'w:document'), 'w:body');

    const sectPr = findChild(bodyNode, 'w:sectPr');
    const pgSz = findChild(sectPr, 'w:pgSz');
    const pgMar = findChild(sectPr, 'w:pgMar');
    const pageStyle = {
      widthPx: Math.min(960, Math.max(680, twipsToPx(pgSz?.attrs['w:w'], 794))),
      paddingTopPx: Math.min(96, Math.max(24, twipsToPx(pgMar?.attrs['w:top'], 48))),
      paddingRightPx: Math.min(96, Math.max(24, twipsToPx(pgMar?.attrs['w:right'], 48))),
      paddingBottomPx: Math.min(96, Math.max(24, twipsToPx(pgMar?.attrs['w:bottom'], 48))),
      paddingLeftPx: Math.min(96, Math.max(24, twipsToPx(pgMar?.attrs['w:left'], 48))),
    };

    const bodyHtml = bodyNode
      ? this.renderContainerNodes(bodyNode.children, docRels, styleDefaults, state, true)
      : '';

    return {
      headerHtml,
      bodyHtml,
      footerHtml,
      pageStyle,
      editableCells: state.editableCells,
    };
  }

  /**
   * Non-destructively merges analyst's filled cell values into a copy of the original .docx buffer in memory.
   * Never modifies the master template file on disk.
   */
  async mergeValuesIntoDocxBuffer(
    filePath: string,
    values: Record<string, string>
  ): Promise<Buffer> {
    const rawBuf = fs.readFileSync(filePath);
    const entriesWithValues = Object.entries(values || {}).filter(
      ([, v]) => typeof v === 'string' && v.trim().length > 0
    );
    if (entriesWithValues.length === 0) {
      return rawBuf;
    }

    const zip = await JSZip.loadAsync(rawBuf);
    const docFile = zip.file('word/document.xml');
    if (!docFile) return rawBuf;

    let xml: string = await docFile.async('string');

    // Walk top-level <w:tbl> blocks accurately using tag depth
    let tableIndex = -1;
    let cursor = 0;
    let outXml = '';

    while (cursor < xml.length) {
      const tblStart = xml.indexOf('<w:tbl', cursor);
      if (tblStart === -1) {
        outXml += xml.slice(cursor);
        break;
      }
      // Verify it's <w:tbl> or <w:tbl ...> (not <w:tblPr> etc.)
      const nextChar = xml[tblStart + 6];
      if (nextChar !== '>' && nextChar !== ' ' && nextChar !== '\t' && nextChar !== '\n' && nextChar !== '\r') {
        outXml += xml.slice(cursor, tblStart + 6);
        cursor = tblStart + 6;
        continue;
      }

      outXml += xml.slice(cursor, tblStart);
      // Find matching </w:tbl> accounting for nested <w:tbl>
      let depth = 0;
      let pos = tblStart;
      let tblEnd = -1;
      const tblTagRegex = /<(\/?)w:tbl(?=[>\s])/g;
      tblTagRegex.lastIndex = tblStart;
      let m: RegExpExecArray | null;
      while ((m = tblTagRegex.exec(xml)) !== null) {
        if (m[1] === '/') {
          depth--;
          if (depth === 0) {
            tblEnd = xml.indexOf('>', m.index) + 1;
            break;
          }
        } else {
          depth++;
        }
        pos = m.index;
      }

      if (tblEnd === -1) {
        outXml += xml.slice(tblStart);
        break;
      }

      tableIndex++;
      const tblXml = xml.slice(tblStart, tblEnd);
      outXml += this.injectValuesIntoTableXml(tblXml, tableIndex, values);
      cursor = tblEnd;
    }

    zip.file('word/document.xml', outXml);
    const outBuf: Buffer = await zip.generateAsync({ type: 'nodebuffer' });
    return outBuf;
  }

  private injectValuesIntoTableXml(
    tblXml: string,
    tableIndex: number,
    values: Record<string, string>
  ): string {
    let rowIndex = -1;
    let cursor = 0;
    let out = '';

    while (cursor < tblXml.length) {
      const trStart = tblXml.indexOf('<w:tr', cursor);
      if (trStart === -1) {
        out += tblXml.slice(cursor);
        break;
      }
      const nextCh = tblXml[trStart + 5];
      if (nextCh !== '>' && nextCh !== ' ' && nextCh !== '\t' && nextCh !== '\n' && nextCh !== '\r') {
        out += tblXml.slice(cursor, trStart + 5);
        cursor = trStart + 5;
        continue;
      }

      const trEnd = tblXml.indexOf('</w:tr>', trStart);
      if (trEnd === -1) {
        out += tblXml.slice(cursor);
        break;
      }

      out += tblXml.slice(cursor, trStart);
      rowIndex++;
      const rowXml = tblXml.slice(trStart, trEnd + 7);
      out += this.injectValuesIntoRowXml(rowXml, tableIndex, rowIndex, values);
      cursor = trEnd + 7;
    }
    return out;
  }

  private injectValuesIntoRowXml(
    rowXml: string,
    tableIndex: number,
    rowIndex: number,
    values: Record<string, string>
  ): string {
    let colIndex = -1;
    let cursor = 0;
    let out = '';

    while (cursor < rowXml.length) {
      const tcStart = rowXml.indexOf('<w:tc', cursor);
      if (tcStart === -1) {
        out += rowXml.slice(cursor);
        break;
      }
      const nextCh = rowXml[tcStart + 5];
      if (nextCh !== '>' && nextCh !== ' ' && nextCh !== '\t' && nextCh !== '\n' && nextCh !== '\r') {
        out += rowXml.slice(cursor, tcStart + 5);
        cursor = tcStart + 5;
        continue;
      }

      const tcEnd = rowXml.indexOf('</w:tc>', tcStart);
      if (tcEnd === -1) {
        out += rowXml.slice(cursor);
        break;
      }

      out += rowXml.slice(cursor, tcStart);
      colIndex++;
      let cellXml = rowXml.slice(tcStart, tcEnd + 7);
      const cellId = `t${tableIndex}_r${rowIndex}_c${colIndex}`;
      const val = values[cellId];

      if (typeof val === 'string' && val.trim().length > 0) {
        const lines = val.split(/\r?\n/);
        const runsXml = lines
          .map((line, idx) =>
            idx === 0
              ? `<w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`
              : `<w:r><w:br/><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`
          )
          .join('');

        const pCloseIdx = cellXml.indexOf('</w:p>');
        if (pCloseIdx !== -1) {
          cellXml = cellXml.slice(0, pCloseIdx) + runsXml + cellXml.slice(pCloseIdx);
        } else {
          const selfPIdx = cellXml.search(/<w:p\b[^>]*\/>/);
          if (selfPIdx !== -1) {
            cellXml = cellXml.replace(/<w:p(\b[^>]*)?\/>/, `<w:p$1>${runsXml}</w:p>`);
          }
        }
      }

      out += cellXml;
      cursor = tcEnd + 7;
    }
    return out;
  }
}

export const wordSheetService = new WordSheetService();

