// Code highlighting for HTML and the JavaScript of its <script>. The library's own API
// (data-morph-* attributes, its functions) is marked apart from the rest. Each page colors `.t-*`.

const API = 'moteflux|group|goTo|seek|on|configure|refresh|rebuild|destroy';
const JS_TOKENS = new RegExp([
  String.raw`(?<comment>\/\/.*$)`,
  String.raw`(?<string>'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|\`(?:[^\`\\]|\\.)*\`)`,
  String.raw`(?<keyword>\b(?:import|from|export|function|const|let|await|async|for|of|if|else|return|new|true|false|null)\b)`,
  String.raw`(?<api>\b(?:${API})\b(?=\())`,
  String.raw`(?<property>^ +\w+(?=:))`,
  String.raw`(?<number>(?<![\w.])\d*\.?\d+\b)`,
  String.raw`(?<punct>=>|[{}()[\];,.=+*/<>-])`,
].join('|'), 'gm');
const HTML_TOKENS = /(?<comment><!--[\s\S]*?-->)|(?<script>(?<=<script[^>]*>)[\s\S]+?(?=<\/script>))|(?<tag><\/?[\w-]+|\/?>)|(?<api>\sdata-morph-[\w-]+)|(?<attr>\s[\w-]+(?==))|(?<string>"[^"]*")/g;

/** Text and colored spans for some HTML; the text content stays the same. */
export function highlight(source, pattern = HTML_TOKENS) {
  const nodes = [];
  let end = 0;
  for (const { 0: text, index, groups } of source.matchAll(pattern)) {
    const kind = Object.keys(groups).find(name => groups[name] !== undefined);
    nodes.push(source.slice(end, index));
    if (kind === 'script') nodes.push(...highlight(text, JS_TOKENS));
    else nodes.push(Object.assign(document.createElement('span'), { className: `t-${kind}`, textContent: text }));
    end = index + text.length;
  }
  return [...nodes, source.slice(end)];
}
