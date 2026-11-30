import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Script } from 'node:vm';
import test from 'node:test';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const result = await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    lib: { entry: new URL('../index.ts', import.meta.url).pathname, formats: ['cjs'] },
    write: false,
    minify: false,
    rollupOptions: { external: /^(markedit-api|@codemirror\/|@lezer\/)/ },
  },
});

const bundle = result[0].output.find(output => output.type === 'chunk').code;

class CSSStyleRule {
  constructor(selector, declarations) {
    this.selectorText = selector.trim();
    const values = new Map();
    this.style = {
      setProperty: (name, value, priority = '') => values.set(name, { value, priority }),
      removeProperty: name => values.delete(name),
      getPropertyValue: name => values.get(name)?.value ?? '',
      getPropertyPriority: name => values.get(name)?.priority ?? '',
      get background() { return this.getPropertyValue('background'); },
      get backgroundColor() { return this.getPropertyValue('background-color'); },
    };

    for (const declaration of declarations.split(';')) {
      const colon = declaration.indexOf(':');
      if (colon !== -1) {
        const value = declaration.slice(colon + 1).trim();
        this.style.setProperty(declaration.slice(0, colon).trim(), value.replace(/\s*!important$/, ''), value.endsWith('!important') ? 'important' : '');
      }
    }
  }
}

class CSSStyleSheet {
  replaceSync(css) {
    this.cssRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, declarations]) =>
      new CSSStyleRule(selector, declarations));
  }
}

function load() {
  const styles = [];
  const document = {
    createElement: () => ({
      sheet: new CSSStyleSheet(),
      set textContent(css) { this.sheet.replaceSync(css); },
    }),
    head: {
      appendChild(style) {
        const index = styles.indexOf(style);
        if (index !== -1) {
          styles.splice(index, 1);
        }

        styles.push(style);
      },
    },
    querySelectorAll: () => styles,
  };

  const foreign = document.createElement('style');
  foreign.textContent = '.cm-tooltip-autocomplete { background: pink; } .cm-md-bold:not(.tok-meta) { color: red; }';
  document.head.appendChild(foreign);

  const window = { config: { theme: 'github-light' } };
  const MarkEdit = {
    addExtension() {},
    onEditorReady() {},
    editorView: {
      dom: { backgroundColor: 'rgb(240, 240, 240)' },
      contentDOM: { color: 'rgb(20, 30, 40)' },
      dispatch() {},
    },
  };

  const exports = {};
  new Script(bundle).runInNewContext({
    exports, window, document, CSSStyleRule, CSSStyleSheet, setTimeout,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: element => element,
    require: name => name === 'markedit-api' ? { MarkEdit } : require(name),
  });

  const sheet = window.__markeditTheming__.styleSheet;
  return {
    override: exports.overrideThemes, sheet, foreign, styles,
    rule: selector => sheet.sheet.cssRules.find(rule => rule.selectorText === selector).style,
  };
}

test('prefers semantic UI inputs without rewriting matching user rules', () => {
  const { override, rule, foreign } = load();
  override({ light: { colors: { highlight: { bold: '#123456', quote: '#654321' } } } });

  const completion = rule('.cm-tooltip-autocomplete');
  assert.equal(completion.background, 'var(--markedit-completion-background, rgba(240, 240, 240, 0.6))');
  assert.equal(completion.getPropertyValue('border'), '1px solid var(--markedit-completion-border-color, rgba(20, 30, 40, 0.3))');
  assert.equal(rule('.cm-md-bold:not(.tok-meta)').getPropertyPriority('color'), '');
  assert.equal(rule('.cm-md-quote:not(.cm-md-quoteMark)').getPropertyPriority('color'), 'important');
  assert.equal(foreign.sheet.cssRules[0].style.background, 'pink');
  assert.equal(foreign.sheet.cssRules[1].style.getPropertyValue('color'), 'red');
});

test('reuses the shared sheet and clears removed colors on theme changes', () => {
  const { override, rule, sheet, styles } = load();
  sheet.textContent = '.cm-tooltip-autocomplete {}';
  override({ light: { colors: { highlight: { bold: '#123456' } } } });
  assert.equal(rule('.cm-md-bold:not(.tok-meta)').getPropertyValue('color'), '#123456');

  override({ light: { colors: { allowsFallback: false } } });
  assert.equal(rule('.cm-md-bold:not(.tok-meta)').getPropertyValue('color'), '');
  assert.equal(sheet.disabled, false);

  override({ light: {} });
  assert.equal(sheet.disabled, true);

  override({ light: { colors: { highlight: { bold: '#654321' } } } });
  assert.equal(sheet.disabled, false);
  assert.equal(rule('.cm-md-bold:not(.tok-meta)').getPropertyValue('color'), '#654321');
  assert.equal(styles.length, 2);
});
