import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false });
const readingTags = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'em', 'strong']);

async function readScript(file) {
  const extension = /\.(md|txt)$/i.exec(file.name)?.[1].toLowerCase();
  if (!extension) return { error: 'Elige un archivo con extensión .txt o .md.' };

  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    return { error: 'No se pudo leer el archivo. Vuelve a seleccionarlo.' };
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text, format: extension === 'md' ? 'markdown' : 'text' };
  } catch {
    return { error: 'El archivo no tiene una codificación UTF-8 válida.' };
  }
}

export function createScriptImporter() {
  let latest = 0;

  async function importScript(file) {
    const selection = ++latest;
    const result = await readScript(file);
    if (selection === latest) return result;
  }

  importScript.invalidate = () => {
    latest += 1;
  };
  return importScript;
}

function isLineBreak(token) {
  return token.type === 'softbreak' || token.type === 'hardbreak';
}

function alternateText(tokens) {
  return tokens.map((token) => {
    if (isLineBreak(token)) return '\n';
    return token.children ? alternateText(token.children) : token.content;
  }).join('');
}

function appendTokens(document, root, tokens) {
  const parents = [root];

  for (const token of tokens) {
    if (token.hidden) continue;
    const parent = parents.at(-1);

    if (readingTags.has(token.tag)) {
      if (token.nesting === -1) {
        parents.pop();
      } else {
        const element = document.createElement(token.tag);
        if (token.tag === 'ol') {
          const start = token.attrGet('start');
          if (Number.isSafeInteger(start) && start >= 0) {
            element.setAttribute('start', String(start));
          }
        }
        parent.append(element);
        parents.push(element);
      }
    } else if (token.type === 'image') {
      parent.append(document.createTextNode(alternateText(token.children)));
    } else if (isLineBreak(token)) {
      parent.append(document.createElement('br'));
    } else if (token.children) {
      appendTokens(document, parent, token.children);
    } else if (token.content) {
      parent.append(document.createTextNode(token.content));
    }
  }
}

export function renderScript(document, text, format) {
  const fragment = document.createDocumentFragment();
  if (format === 'markdown') {
    appendTokens(document, fragment, markdown.parse(text, {}));
  } else {
    fragment.append(document.createTextNode(text));
  }
  return fragment;
}
