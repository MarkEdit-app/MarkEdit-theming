# MarkEdit-theming

> [!WARNING]
> **MarkEdit-theming is now a legacy option.** For **MarkEdit v1.38.0+**, we recommend [native CSS theming](https://github.com/MarkEdit-app/MarkEdit/wiki/Theming): create themes with semantic CSS variables, offer light and dark palettes, and let users select them alongside built-in themes in Settings. CSS themes install and switch without restarting, require no JavaScript framework, and are easy to customize through `editor.css`. Existing JavaScript themes remain supported, and this package stays available for older MarkEdit versions.

Easily create custom [MarkEdit](https://github.com/MarkEdit-app/MarkEdit) themes using existing CodeMirror theme extensions. See [MarkEdit-api](https://github.com/MarkEdit-app/MarkEdit-api) to learn more.

Please see [MarkEdit Themes](https://markedit-app.github.io/extensions/#themes) for a complete list of themes and an explanation of how they work.

## Usage

Add `markedit-theming` to your (TypeScript) project's dependencies:

```json
{
  "dependencies": {
    "markedit-theming": "0.18.0"
  }
}
```

In your script, use the `overrideThemes` function to override the app's built-in themes:

```ts
import { overrideThemes } from 'markedit-theming';

overrideThemes({
  light: { extension, colors },
  dark: { extension, colors },
});
```

This package is fully typed and documented, see [index.d.ts](/dist/index.d.ts) for details.

### Legacy theme compatibility

For new themes, prefer [MarkEdit's native CSS customization](https://github.com/MarkEdit-app/MarkEdit/wiki/Theming). Existing CodeMirror themes and color settings remain supported through `overrideThemes`.

The adapter supports semantic CSS overrides for completions, active gutters, folds, whitespace, active-line indicators, matching brackets, and selections. Define variables on `.cm-editor` or an ancestor:

```css
.cm-editor {
  --markedit-completion-background: #20242c;
  --markedit-completion-selected-color: #ffffff;
  --markedit-fold-color: #8899aa;
}
```

Unset variables preserve the legacy palette. These inputs need no `!important`, although some adapter rules still do. Heading, quote, marker, and third-party rules may still override other semantic controls.

Rebuild theme extensions with the updated package to adopt these changes; update every enabled theme for consistent customization. Stylesheet updates are limited to the adapter's own rules, except for legacy selection and heading workarounds.

## User Customization

Themes built with this package provide a way for user to customize colors, see the [wiki](https://github.com/MarkEdit-app/MarkEdit-theming/wiki#customization) for details.

## Community CodeMirror Themes

Here are some community-created CodeMirror theme extensions:

- [theme-one-dark](https://github.com/codemirror/theme-one-dark) by [@codemirror](https://github.com/codemirror)
- [cm6-themes](https://cm6-themes.netlify.app/) by [@craftzdog](https://github.com/craftzdog)
- [ThemeMirror](https://thememirror.net/) by [@vadimdemedes](https://github.com/vadimdemedes)
- [CodeMirror Themes](https://uiwjs.github.io/react-codemirror/#/theme/home) by [@uiwjs](https://github.com/uiwjs)

These extensions can be easily ported to MarkEdit using `markedit-theming`.

That said, not all implementations are of high quality and may require further refinement.
