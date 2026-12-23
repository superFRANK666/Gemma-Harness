import type { ReactNode } from 'react';
import { createLowlight } from 'lowlight';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const syntax = createLowlight({ bash, cpp, css, diff, go, javascript, json, python, rust, typescript, xml, yaml });
syntax.registerAlias({ typescript: 'tsx', javascript: 'jsx' });

// Emit text and spans only. Never treat a model's code sample as HTML.
type Tokens = ReturnType<typeof syntax.highlight>['children'];
function render(tokens: Tokens): ReactNode {
  return tokens.map((token, index) => {
    if (token.type === 'text') return token.value;
    if (token.type !== 'element') return null;
    const classes = token.properties.className;
    return (
      <span key={index} className={Array.isArray(classes) ? classes.join(' ') : undefined}>
        {render(token.children)}
      </span>
    );
  });
}

export default function Syntax({ language, code }: { language: string; code: string }) {
  if (!syntax.registered(language)) return code;
  try {
    return render(syntax.highlight(language, code).children);
  } catch {
    return code;
  }
}
