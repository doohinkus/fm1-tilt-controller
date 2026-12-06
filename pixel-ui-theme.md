# Pixel-Console UI Theme — FM1 Strudel Controller

## Objective

Give the mobile page a distinctive **pocket sampler / pixel-console** identity. Preserve the existing functionality and workflow; focus this change on visual styling, responsive layout, and clear interaction states.

The page includes MIDI status, presets, pattern editing, sample-bank tools, tilt controls, and playback. Keep playback and pattern editing prominent; visually subordinate advanced tools. <citation src="1"></citation>

## Design direction

- Dark midnight-blue instrument panel
- Warm cream text for comfortable reading
- Acid-lime playback and active states
- Coral-orange primary setup and editing actions
- Square corners, chunky borders, small pixel indicators
- Pixel-art details as accents, not as the overall interface
- No scanlines, textures, or animations that reduce text legibility

## Design tokens

Define these CSS custom properties and use them consistently:

```css
:root {
  color-scheme: dark;

  --page: #10131c;
  --panel: #191e2b;
  --panel-raised: #222a39;
  --panel-inset: #0b0e15;

  --ink: #f0edda;
  --muted: #a5adba;
  --dim: #687283;

  --lime: #c6f36a;
  --orange: #ff9b62;
  --cyan: #78dce8;
  --red: #ff6b72;

  --border: #394356;
  --border-strong: #64718a;

  --pixel: 4px;
  --radius: 2px;
  --page-gutter: 16px;
  --section-gap: 12px;

  --font-ui: "Inter", "Segoe UI", sans-serif;
  --font-pixel: "Press Start 2P", ui-monospace, monospace;
  --font-code: "IBM Plex Mono", ui-monospace, monospace;
}
```

If the project does not already load these fonts, do not add a blocking external dependency solely for the theme. Use the listed fallback fonts.

## Typography

- Use `--font-ui` for body text, buttons, form labels, and help text.
- Use `--font-code` for Strudel code, MIDI data, and instrument readouts.
- Use `--font-pixel` only for the page title, compact section labels, and small decorative readouts.
- Keep pixel-font text between **10–12px** and reserve it for short labels.
- Body text should be **14–16px**; supporting text should not fall below **12px**.
- Do not use the pixel font for paragraphs, long button labels, or code.

## Layout and component styling

### Page background

- Use `--page` as the base color.
- Optionally add a subtle 4px grid or pixel-dither texture at very low contrast.
- Keep textures behind panels only; never apply them to code editors or text fields.
- Use a single-column layout on phones with consistent 16px side gutters.

### Panels

- Use `--panel` backgrounds, square 1px borders, and a 2px corner radius.
- Add a restrained 4px offset shadow in `--panel-inset` to suggest hardware.
- Use 12px panel padding on phones.
- Maintain at least 12px between adjacent panels.

### Section headings

- Use small uppercase pixel-font labels in lime.
- Add a small 8px square indicator before each heading.
- Keep labels short, such as `MIDI OUT`, `PATTERN`, `PRESETS`, or `BANK`.
- Do not use decorative letter spacing on body text.

### MIDI connection

- Place the MIDI connection panel near the top of the page.
- Display a text label and a status indicator together:
  - Connected: lime
  - Connecting: orange
  - Disconnected: muted gray
  - Error: red
- Never communicate connection state with color alone.
- When disconnected, show a prominent, full-width **Connect MIDI** action.
- Keep selected output and channel visible without requiring the user to open a diagnostics panel.

### Playback controls

- Make **PLAY** the strongest visual action, using a lime background and dark text.
- Keep playback controls in a sticky bottom bar on mobile.
- Give the bar a solid `--panel` background, top border, and bottom safe-area padding.
- Make the Play button larger than neighboring controls.
- Keep Prev, Next, and Stop large enough to tap comfortably.
- Show active playback with a lime status indicator and clear text or icon state.

### Presets

- Style the selected preset as an inset instrument display:
  - Dark `--panel-inset` background
  - Monospace preset name
  - Clear dropdown affordance
- Keep **Save copy**, **Import**, and **Delete** visually secondary.
- Make the selected preset and unsaved edits easy to distinguish.

### Pattern editor

- Use a dark inset background and monospace text.
- Show a cyan focus border when the editor is active.
- Use a line-number gutter if supported by the current editor.
- Keep **Apply** visually clear and separate from save actions.
- Do not use the pixel font for code.
- Preserve enough editor height for practical phone editing; avoid collapsing it to a single-line field.

### Quick-edit controls

- Use large square `−` and `+` buttons.
- Center tempo in a compact LCD-style readout.
- Use thick slider tracks and square lime thumbs.
- Provide visible values and labels for adjustable controls.
- Maintain a minimum touch target of **44 × 44 CSS pixels**.

### Advanced tools

- Put tilt controls, phone samples, FM-1 sample-bank tools, and the MIDI monitor in bordered collapsible panels.
- Keep them closed by default unless the user is actively using them.
- Use a lime indicator for expanded panels.
- Display destructive-action warnings close to the relevant action.
- Clearly distinguish backup, read, and write operations.
- Before writing to the FM-1 sample bank, make the overwrite consequence explicit and require confirmation.

### Form fields and focus

- Use `--panel-inset` for form-field backgrounds.
- Use `--ink` for entered text and `--muted` for placeholder text.
- Provide a visible keyboard focus indicator.
- Do not remove the browser focus outline without replacing it.

## Interaction states

Implement consistent states for all primary controls:

- Default
- Hover where applicable
- Keyboard focus
- Pressed
- Disabled
- Loading
- Success
- Error

For connection and playback, also show a readable status label. Avoid relying on color, motion, or icon changes alone.

## Accessibility and responsive behavior

- Minimum interactive target: **44 × 44 CSS pixels**.
- Keep text/background contrast strong enough to read in a dim environment.
- Support keyboard navigation and visible focus.
- Respect `prefers-reduced-motion`.
- Keep essential actions reachable on narrow screens.
- Add bottom padding for mobile safe areas when playback controls are sticky.
- Do not use animation for essential status communication.

## CSS foundation

Adapt the selectors to the existing project. Do not replace the page structure or remove existing functionality.

```css
body {
  margin: 0;
  color: var(--ink);
  background: var(--page);
  font: 15px/1.45 var(--font-ui);
}

.panel {
  padding: 12px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 4px 4px 0 var(--panel-inset);
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  color: var(--lime);
  font: 11px/1.4 var(--font-pixel);
  text-transform: uppercase;
}

.section-title::before {
  content: "";
  width: 8px;
  height: 8px;
  flex: none;
  background: currentColor;
  box-shadow: 4px 4px 0 rgb(198 243 106 / 35%);
}

button,
select,
input {
  min-height: 44px;
  color: var(--ink);
  font: inherit;
}

button {
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  background: var(--panel-raised);
  box-shadow: 3px 3px 0 var(--panel-inset);
}

button:active {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 var(--panel-inset);
}

button:focus-visible,
select:focus-visible,
input:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--cyan);
  outline-offset: 2px;
}

.play-button {
  color: #14190c;
  background: var(--lime);
  border: 2px solid #e2ffad;
  font-weight: 800;
  letter-spacing: 0.08em;
}

.code-editor {
  color: var(--ink);
  background: var(--panel-inset);
  border: 1px solid var(--border);
  font-family: var(--font-code);
}

.code-editor:focus-within {
  border-color: var(--cyan);
}

.playback-bar {
  position: sticky;
  bottom: 0;
  z-index: 10;
  padding: 10px var(--page-gutter)
    calc(10px + env(safe-area-inset-bottom));
  background: var(--panel);
  border-top: 1px solid var(--border-strong);
}

@media (prefers-reduced-motion: no-preference) {
  .is-playing .status-led {
    animation: led-pulse 900ms steps(2, end) infinite;
  }

  @keyframes led-pulse {
    50% {
      opacity: 0.35;
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
  }
}
```

## Acceptance criteria

- The page reads as a compact music instrument, not a generic dashboard or arcade game.
- Play is the most visually prominent action.
- MIDI connection state is immediately understandable.
- Pattern code remains comfortable to read and edit.
- Advanced tools are visually secondary and do not dominate the initial phone view.
- Buttons and controls meet the 44px minimum touch-target size.
- Focus, disabled, loading, success, and error states remain visible against the dark theme.
- Existing MIDI, pattern, sample, tilt, and playback functionality continues to work.
- The page remains usable at narrow phone widths and with reduced-motion settings.
