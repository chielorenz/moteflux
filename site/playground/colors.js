// Code coloring for the export dialog, with the grammars of VS Code in the colors of the page.
// Loaded when the dialog first opens.
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

const rule = (foreground, scope, fontStyle) => ({ scope, settings: { foreground: `var(--${foreground})`, fontStyle } });

/** Variables of the page as colors: the code follows the theme by itself. Later rules win. */
const theme = {
  name: 'moteflux',
  type: 'light',
  colors: { 'editor.foreground': 'var(--ink)', 'editor.background': 'var(--paper)' },
  settings: [
    { settings: { foreground: 'var(--ink)' } },
    rule('muted', ['punctuation', 'meta.brace', 'keyword.operator', 'storage.type.function.arrow']),
    rule('muted', ['comment', 'punctuation.definition.comment'], 'italic'),
    rule('accent', ['keyword.control', 'storage', 'keyword.operator.new', 'keyword.operator.expression', 'keyword.other.unit']),
    rule('blue', ['string', 'punctuation.definition.string']),
    rule('gold-text', ['constant.numeric', 'constant.language', 'constant.other.color', 'support.constant', 'variable.language']),
    rule('blue', ['entity.name.type', 'entity.name.class', 'support.type.primitive', 'support.class']),
    rule('ink', ['entity.name.function', 'support.function'], 'bold'),
    rule('accent', ['entity.name.tag', 'support.class.component']),
    rule('gold-text', ['entity.other.attribute-name']),
  ],
};

const highlighter = await createHighlighterCore({
  themes: [theme],
  langs: [
    import('shiki/langs/typescript.mjs'), import('shiki/langs/tsx.mjs'), import('shiki/langs/html.mjs'), import('shiki/langs/vue.mjs'),
    import('shiki/langs/svelte.mjs'), import('shiki/langs/json.mjs'),
  ],
  engine: createJavaScriptRegexEngine(),
});
const LANGUAGES = { ts: 'typescript', js: 'javascript' };

/** Text and colored spans for a file; the text content stays the same. */
export function colored(path, source) {
  const extension = path.split('.').pop();
  const language = LANGUAGES[extension] ?? extension;
  const lang = highlighter.getLoadedLanguages().includes(language) ? language : 'text';
  const { tokens } = highlighter.codeToTokens(source, { lang, theme: 'moteflux' });
  return tokens.flatMap((line, index) => [
    ...(index ? ['\n'] : []),
    ...line.map(({ content, color, fontStyle }) => {
      const span = Object.assign(document.createElement('span'), { textContent: content });
      if (color) span.style.color = color;
      // Bits of the grammar's own: 1 italic, 2 bold.
      if (fontStyle & 1) span.style.fontStyle = 'italic';
      if (fontStyle & 2) span.style.fontWeight = '700';
      return span;
    }),
  ]);
}
