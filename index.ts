import { Compartment, type Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';
import { MarkEdit } from 'markedit-api';
import { buildBlendedTheme } from './src/builder';
import { selectors, cssText } from './src/const';
import { injectStyles, extractTheme, extractTaggedColor, findBackground, lighterColor, isEmptyObject } from './src/utils';
import { settingsForKey, enabledMode, isModeEnabled } from './src/settings';

import type { EditorView } from '@codemirror/view';
import type { TagStyle } from '@codemirror/language';
import type { Colors } from './colors';
import type { OriginalRules } from './src/types';

/**
 * @public
 *
 * Configuration for overriding themes.
 *
 * All properties are optional.
 */
export interface Config {
  /**
   * Theme for the light mode.
   */
  light?: CustomTheme;
  /**
   * Theme for the dark mode.
   */
  dark?: CustomTheme;
  /**
   * Additional options to control the behavior.
   */
  options?: {
    /**
     * The key of the extension settings in the [settings.json](https://github.com/MarkEdit-app/MarkEdit/wiki/Customization#advanced-settings) file.
     *
     * When specified, MarkEdit-theming automatically determines the available themes based on the value of `enabledMode`.
     */
    settingsKey?: string;
  };
}

/**
 * @public
 *
 * Override themes in MarkEdit.
 *
 * It is recommended to call this as soon as your script runs.
 */
export function overrideThemes(config: Config) {
  const key = config.options?.settingsKey;
  const mode = enabledMode(settingsForKey(key));

  if (config.light !== undefined && isModeEnabled(false, mode)) {
    $context().customThemes.light = config.light;
  }

  if (config.dark !== undefined && isModeEnabled(true, mode)) {
    $context().customThemes.dark = config.dark;
  }

  if (typeof MarkEdit.editorView === 'object') {
    updateTheme(MarkEdit.editorView);
  }
}

/**
 * @public
 *
 * User-defined theme to override the editor appearance.
 *
 * It usually contains a CodeMirror extension and colors to override, both are optional.
 */
export interface CustomTheme {
  /**
   * The CodeMirror extension to configure the theme.
   */
  extension?: Extension;
  /**
   * The colors for editor theme, syntax highlighting, etc.
   */
  colors?: Colors;
}

// MARK: - Private

/**
 * The object that is shared between multiple theme extensions.
 *
 * This is useful to reduce unnecessary hooks and updates.
 */
const $global = (window as unknown) as {
  config: { theme: string; };
  __markeditTheming__: { // The package namespace
    mainThemeName?: string;
    styleSheet: HTMLStyleElement;
    configurator: Compartment;
    customThemes: Parameters<typeof overrideThemes>[0];
    lightOriginalRules: OriginalRules;
    darkOriginalRules: OriginalRules;
    circularReferencePatched: boolean;
  }
};

const $context = () => $global.__markeditTheming__;
const $scheme = matchMedia('(prefers-color-scheme: dark)');

// Initialize the shared object (only once, works like a singleton)
if (typeof $context() !== 'object') {
  initContext();
}

function initContext() {
  // This is shared between all scripts that rely on markedit-theming
  $global.__markeditTheming__ = {
    styleSheet: injectStyles(cssText),
    configurator: new Compartment,
    customThemes: {},
    lightOriginalRules: {},
    darkOriginalRules: {},
    circularReferencePatched: true,
  };

  // Update when the editor is ready
  MarkEdit.addExtension($context().configurator.of([]));
  MarkEdit.onEditorReady(editor => updateTheme(editor));

  // Update when the color scheme changed
  const invokeUpdate = () => setTimeout(() => updateTheme(MarkEdit.editorView), 200);
  $scheme.addEventListener('change', invokeUpdate);

  // Update when the app main theme changed
  $context().mainThemeName = $global.config.theme;
  Object.defineProperty($global.config, 'theme', {
    get() {
      return $context().mainThemeName;
    },
    set(value) {
      $context().mainThemeName = value;
      invokeUpdate();
    },
  });
}

/**
 * Update the theme, including the extension and style sheets.
 */
function updateTheme(editor: EditorView) {
  const isDark = $scheme.matches;
  const theme = isDark ? $context().customThemes.dark : $context().customThemes.light;
  const { extensions, colors } = buildBlendedTheme(isDark, theme?.extension, theme?.colors);

  // Reconfigure the extension
  editor.dispatch({
    effects: $context().configurator.reconfigure(extensions),
  });

  // Get the css styles and tag styles from the used EditorView.theme
  const [cssStyles, tagStyles] = extractTheme(extensions);
  const isDisabled = extensions.length === 0 && isEmptyObject(colors);
  const shouldFallback = colors.allowsFallback ?? theme?.extension !== undefined;

  // Reconfigure the style sheets
  overrideStyles(
    editor,
    isDark,
    isDisabled,
    cssStyles,
    tagStyles,
    colors,
    shouldFallback,
  );

  $context().styleSheet.disabled = isDisabled;
}

/**
 * Update adapter rules, retaining the legacy selection and heading workarounds.
 */
function overrideStyles(
  editor: EditorView,
  isDark: boolean,
  isDisabled: boolean,
  cssStyles: Record<string, Record<string, string>>,
  tagStyles: TagStyle[],
  colors: Colors,
  shouldFallback: boolean,
) {
  const activeLine = findBackground(cssStyles, '.cm-activeLine', '.cm-activeLineGutter');
  const selectionBackground = findBackground(cssStyles, selectors.selectionBackground);
  const matchingBracket = findBackground(cssStyles, selectors.matchingBracket);
  const backgroundColor = getComputedStyle(editor.dom).backgroundColor;
  const primaryColor = getComputedStyle(editor.contentDOM).color;
  const secondaryColor = colors.editor?.visibleSpaceColor ?? lighterColor(primaryColor);
  const fallbackColor = shouldFallback ? primaryColor : undefined;

  const accentColor = extractTaggedColor(tagStyles, tags.heading, fallbackColor);
  const syntaxMarkerColor = extractTaggedColor(tagStyles, tags.processingInstruction, fallbackColor);
  const boldTextColor = extractTaggedColor(tagStyles, tags.strong, fallbackColor);
  const italicTextColor = extractTaggedColor(tagStyles, tags.emphasis, fallbackColor);
  const quoteTextColor = extractTaggedColor(tagStyles, tags.quote, fallbackColor);
  const dividerColor = extractTaggedColor(tagStyles, tags.contentSeparator, fallbackColor);

  const variable = (name: string, fallback: string | undefined): string | undefined =>
    fallback === undefined ? undefined : `var(--markedit-${name}, ${fallback})`;
  const textColor = variable('editor-color', primaryColor);
  const completionBorder = variable('completion-border-color', lighterColor(primaryColor, 0.3));

  const propertyUpdates: [string, string | undefined, 'background' | 'color' | 'border' | 'box-shadow'][] = [
    [selectors.activeIndicator, variable('line-active-background-color', activeLine), 'background'],
    [selectors.activeIndicator, activeLine === undefined ? undefined : variable('line-active-box-shadow', 'unset'), 'box-shadow'],
    [selectors.matchingBracket, variable('bracket-match-background-color', matchingBracket), 'background'],
    [selectors.matchingBracket, matchingBracket === undefined ? undefined : variable('bracket-match-box-shadow', 'unset'), 'box-shadow'],
    [selectors.primaryText, variable('theming-primary-color', textColor), 'color'],
    [selectors.secondaryText, variable('theming-secondary-color', secondaryColor), 'color'],
    [selectors.accentColor, variable('theming-accent-color', accentColor), 'color'],
    [selectors.syntaxMarker, syntaxMarkerColor, 'color'],
    [selectors.boldText, boldTextColor, 'color'],
    [selectors.italicText, italicTextColor, 'color'],
    [selectors.quoteText, quoteTextColor, 'color'],
    [selectors.dividerColor, dividerColor, 'color'],
    [selectors.autocomplete, variable('completion-background', lighterColor(backgroundColor)), 'background'],
    [selectors.autocomplete, completionBorder === undefined ? undefined : `1px solid ${completionBorder}`, 'border'],
    [selectors.autocompleteHighlight, variable('completion-selected-background', lighterColor(primaryColor, 0.1)), 'background'],
  ];

  // Rebuild even when another bundled version initialized the shared stylesheet
  const adapterStyle = $context().styleSheet;
  adapterStyle.textContent = cssText;

  // At equal specificity, normal declarations follow CodeMirror's rules
  document.head.appendChild(adapterStyle);
  for (const rule of adapterStyle.sheet?.cssRules ?? []) {
    if (!(rule instanceof CSSStyleRule)) {
      continue;
    }

    for (const [target, color, property] of propertyUpdates) {
      if (rule.selectorText === target && color !== undefined) {
        const priority = [
          selectors.boldText,
          selectors.italicText,
          selectors.dividerColor,
        ].includes(target) ? '' : 'important';
        rule.style.setProperty(property, color, priority);
      }
    }
  }

  const styles = Array.from(document.querySelectorAll('style'));
  const originalRules = isDark ? $context().darkOriginalRules : $context().lightOriginalRules;

  for (const style of styles) {
    const rules = style.sheet?.cssRules;
    if (rules === undefined) {
      continue;
    }

    for (let index = 0; index < rules.length; ++index) {
      const rule = rules[index] as CSSStyleRule;
      const selector = rule.selectorText ?? '';

      // Text selection
      if (selector.includes('.cm-focused') && selector.includes(selectors.selectionBackground)) {
        originalRules.selectionBackground ??= rule.cssText;
        if (isDisabled) {
          rule.cssText = originalRules.selectionBackground;
        } else if (selectionBackground !== undefined) {
          rule.style.setProperty('background', `var(--markedit-selection-background-color, ${selectionBackground})`, 'important');
        }
      }

      // Markdown headings
      if (accentColor !== undefined && (selector === '.cm-md-header' || selector === '.cm-md-header:not(.cm-md-quote)')) {
        originalRules.markdownHeader ??= rule.cssText;
        if (isDisabled) {
          rule.cssText = originalRules.markdownHeader;
        } else {
          rule.style.removeProperty('color');
        }
      }
    }
  }
}
