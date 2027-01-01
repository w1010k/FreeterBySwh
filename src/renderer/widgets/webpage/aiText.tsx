/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Fragment, ReactNode } from 'react';

type Block =
  | { type: 'paragraph' | 'heading' | 'code'; text: string }
  | { type: 'list'; isOrdered: boolean; items: string[] }
  | { type: 'table'; head: string[]; rows: string[][] };

const listItem = /^\s*(?:([-*•])|\d+[.)])\s+(.*)$/;
const tableRow = /^\s*\|.*\|\s*$/;
const tableRule = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());

/** The parts of Markdown that Claude writes in a chat. Everything else stays text. */
export function parseAiText(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let isNewParagraph = true;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const last = blocks.at(-1);
    const item = listItem.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (/^\s*```/.test(line)) {
      const end = lines.findIndex((other, j) => j > i && /^\s*```/.test(other));
      const stop = end === -1 ? lines.length : end;
      blocks.push({ type: 'code', text: lines.slice(i + 1, stop).join('\n') });
      i = stop;
      isNewParagraph = true;
    } else if (tableRow.test(line) && tableRule.test(lines[i + 1] ?? '')) {
      const rows: string[][] = [];
      for (i += 2; i < lines.length && tableRow.test(lines[i]); i++) {
        rows.push(cellsOf(lines[i]));
      }
      i--;
      blocks.push({ type: 'table', head: cellsOf(lines[i - rows.length - 1]), rows });
      isNewParagraph = true;
    } else if (item) {
      const isOrdered = item[1] === undefined;
      if (last?.type === 'list' && last.isOrdered === isOrdered) {
        last.items.push(item[2]);
      } else {
        blocks.push({ type: 'list', isOrdered, items: [item[2]] });
      }
      isNewParagraph = true;
    } else if (heading) {
      blocks.push({ type: 'heading', text: heading[1] });
      isNewParagraph = true;
    } else if (line.trim() === '') {
      isNewParagraph = true;
    } else if (last?.type === 'paragraph' && !isNewParagraph) {
      last.text += `\n${line}`;
    } else {
      blocks.push({ type: 'paragraph', text: line });
      isNewParagraph = false;
    }
  }
  return blocks;
}

function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).map((part, i) => {
    if (part.startsWith('**') && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return part.startsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code> : <Fragment key={i}>{part}</Fragment>;
  });
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'list': {
      const items = block.items.map((item, i) => <li key={i}>{inline(item)}</li>);
      return block.isOrdered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case 'table':
      return <table>
        <thead><tr>{block.head.map((cell, i) => <th key={i}>{inline(cell)}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{inline(cell)}</td>)}</tr>)}</tbody>
      </table>;
    case 'code':
      return <pre>{block.text}</pre>;
    case 'heading':
      return <p><strong>{inline(block.text)}</strong></p>;
    default:
      return <p>{inline(block.text)}</p>;
  }
}

/**
 * What the AI says. It never becomes HTML: a page may have told the AI what to write. Links and pictures stay text too:
 * the address of a picture can carry something out.
 */
export function AiText({ text }: { text: string }) {
  return parseAiText(text).map((block, i) => <BlockView key={i} block={block}/>);
}
