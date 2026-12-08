/**
 * Presenter-adjustable Speaker View layout, PowerPoint style:
 *
 * - a vertical splitter between the current slide and the sidebar, so the
 *   slide-versus-notes column ratio can be dragged;
 * - a horizontal splitter above the notes, so the notes can take more or less
 *   of the sidebar's height (the next-slide preview and the clocks share the rest);
 * - A− / A+ controls for the notes text size.
 *
 * Sizes are kept as fractions of their container, so they survive a window or
 * display change, and persisted in localStorage per browser/app. A splitter
 * drags with the pointer, nudges with the arrow keys (Shift for small steps)
 * and resets on double-click. The notes text also follows Ctrl/Cmd +, − and 0
 * while the notes box has focus.
 */

export const SPEAKER_LAYOUT_STORAGE_KEY = 'deckwerk.speakerLayout.v1';

export interface SpeakerLayoutState {
  /** Sidebar width as a fraction of the layout width, or null for the default. */
  sidebar: number | null;
  /** Notes height as a fraction of the sidebar height, or null for the default. */
  notes: number | null;
  /** Notes font size in CSS pixels, or null for the default responsive size. */
  font: number | null;
}

export const SIDEBAR_LIMITS = { min: 0.18, max: 0.7 };
export const NOTES_LIMITS = { min: 0.12, max: 0.75 };
export const FONT_LIMITS = { min: 12, max: 72, step: 2 };
const KEY_STEP = 0.02;
const FINE_STEP = 0.005;

export function clampFraction(value: number, limits: { min: number; max: number }): number {
  return Math.min(limits.max, Math.max(limits.min, value));
}

export function clampFont(value: number): number {
  return Math.min(FONT_LIMITS.max, Math.max(FONT_LIMITS.min, Math.round(value)));
}

export function readSpeakerLayout(storage: Pick<Storage, 'getItem'> | null = safeStorage()): SpeakerLayoutState {
  const empty: SpeakerLayoutState = { sidebar: null, notes: null, font: null };
  try {
    const parsed = JSON.parse(storage?.getItem(SPEAKER_LAYOUT_STORAGE_KEY) ?? '{}') as Partial<SpeakerLayoutState>;
    if (!parsed || typeof parsed !== 'object') return empty;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const sidebar = num(parsed.sidebar);
    const notes = num(parsed.notes);
    const font = num(parsed.font);
    return {
      sidebar: sidebar === null ? null : clampFraction(sidebar, SIDEBAR_LIMITS),
      notes: notes === null ? null : clampFraction(notes, NOTES_LIMITS),
      font: font === null ? null : clampFont(font),
    };
  } catch {
    return empty;
  }
}

function writeSpeakerLayout(state: SpeakerLayoutState): void {
  try {
    safeStorage()?.setItem(SPEAKER_LAYOUT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Still adjustable for this session when storage is unavailable.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export interface SpeakerLayoutElements {
  host: HTMLElement;
  layout: HTMLElement;
  sidebar: HTMLElement;
  columnSplit: HTMLElement;
  rowSplit: HTMLElement;
  notes: HTMLTextAreaElement;
  smaller: HTMLButtonElement;
  larger: HTMLButtonElement;
  sizeLabel: HTMLElement;
  /** Called (at most once per frame) after a size changed, to re-fit the previews. */
  onResize: () => void;
}

export interface SpeakerLayoutController {
  state(): SpeakerLayoutState;
  setSidebar(fraction: number | null): void;
  setNotes(fraction: number | null): void;
  setFont(px: number | null): void;
  destroy(): void;
}

export function bindSpeakerLayout(elements: SpeakerLayoutElements): SpeakerLayoutController {
  const { host, layout, sidebar, columnSplit, rowSplit, notes, smaller, larger, sizeLabel, onResize } = elements;
  const state = readSpeakerLayout();
  let frame = 0;
  const cleanups: Array<() => void> = [];

  const scheduleResize = () => {
    if (frame || typeof requestAnimationFrame === 'undefined') {
      if (!frame) onResize();
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      onResize();
    });
  };

  function apply(): void {
    const style = host.style;
    if (state.sidebar === null) style.removeProperty('--speaker-sidebar-width');
    else style.setProperty('--speaker-sidebar-width', `${(state.sidebar * 100).toFixed(2)}%`);
    if (state.notes === null) {
      style.removeProperty('--speaker-notes-row');
      style.removeProperty('--speaker-next-row');
      host.classList.remove('speaker-notes-sized');
    } else {
      style.setProperty('--speaker-notes-row', `${(state.notes * 100).toFixed(2)}%`);
      // With the notes at a set height the next-slide preview gives way; the clocks keep their size.
      style.setProperty('--speaker-next-row', 'minmax(0, 1fr)');
      host.classList.add('speaker-notes-sized');
    }
    if (state.font === null) style.removeProperty('--speaker-notes-font');
    else style.setProperty('--speaker-notes-font', `${state.font}px`);
    const shown = state.font ?? currentFont();
    sizeLabel.textContent = shown ? `${shown}px` : '';
    smaller.disabled = shown !== null && shown <= FONT_LIMITS.min;
    larger.disabled = shown !== null && shown >= FONT_LIMITS.max;
    columnSplit.setAttribute('aria-valuenow', String(Math.round((state.sidebar ?? measuredSidebar()) * 100)));
    rowSplit.setAttribute('aria-valuenow', String(Math.round((state.notes ?? measuredNotes()) * 100)));
  }

  function commit(): void {
    apply();
    writeSpeakerLayout(state);
    scheduleResize();
  }

  function currentFont(): number | null {
    if (typeof getComputedStyle === 'undefined') return null;
    const px = Number.parseFloat(getComputedStyle(notes).fontSize);
    return Number.isFinite(px) && px > 0 ? Math.round(px) : null;
  }

  function measuredSidebar(): number {
    const total = layout.getBoundingClientRect().width;
    return total > 0 ? sidebar.getBoundingClientRect().width / total : 0.3;
  }

  function measuredNotes(): number {
    const panel = notes.closest<HTMLElement>('.notes-panel');
    const total = sidebar.getBoundingClientRect().height;
    return total > 0 && panel ? panel.getBoundingClientRect().height / total : 0.4;
  }

  const controller: SpeakerLayoutController = {
    state: () => ({ ...state }),
    setSidebar(fraction) {
      state.sidebar = fraction === null ? null : clampFraction(fraction, SIDEBAR_LIMITS);
      commit();
    },
    setNotes(fraction) {
      state.notes = fraction === null ? null : clampFraction(fraction, NOTES_LIMITS);
      commit();
    },
    setFont(px) {
      state.font = px === null ? null : clampFont(px);
      commit();
    },
    destroy() {
      if (frame && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(frame);
      for (const cleanup of cleanups) cleanup();
    },
  };

  bindSplitter(columnSplit, 'x', {
    start: () => state.sidebar ?? measuredSidebar(),
    fromPointer: (event) => {
      const box = layout.getBoundingClientRect();
      return box.width > 0 ? (box.right - event.clientX) / box.width : null;
    },
    // Arrow keys move the splitter: right makes the slide wider, so the sidebar narrower.
    keyDelta: (key) => (key === 'ArrowLeft' ? 1 : key === 'ArrowRight' ? -1 : 0),
    set: (value) => controller.setSidebar(value),
    reset: () => controller.setSidebar(null),
  }, cleanups);

  bindSplitter(rowSplit, 'y', {
    start: () => state.notes ?? measuredNotes(),
    fromPointer: (event) => {
      const box = sidebar.getBoundingClientRect();
      return box.height > 0 ? (box.bottom - event.clientY) / box.height : null;
    },
    keyDelta: (key) => (key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0),
    set: (value) => controller.setNotes(value),
    reset: () => controller.setNotes(null),
  }, cleanups);

  const step = (direction: 1 | -1) => () => {
    const base = state.font ?? currentFont() ?? 20;
    controller.setFont(base + (direction * FONT_LIMITS.step));
  };
  const onSmaller = step(-1);
  const onLarger = step(1);
  smaller.addEventListener('click', onSmaller);
  larger.addEventListener('click', onLarger);
  const onSizeReset = () => controller.setFont(null);
  sizeLabel.addEventListener('dblclick', onSizeReset);
  const onNotesKey = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key === '+' || event.key === '=') onLarger();
    else if (event.key === '-' || event.key === '_') onSmaller();
    else if (event.key === '0') onSizeReset();
    else return;
    event.preventDefault();
  };
  notes.addEventListener('keydown', onNotesKey);
  cleanups.push(() => {
    smaller.removeEventListener('click', onSmaller);
    larger.removeEventListener('click', onLarger);
    sizeLabel.removeEventListener('dblclick', onSizeReset);
    notes.removeEventListener('keydown', onNotesKey);
  });

  apply();
  return controller;
}

interface SplitterBehaviour {
  start: () => number;
  fromPointer: (event: PointerEvent) => number | null;
  keyDelta: (key: string) => number;
  set: (value: number) => void;
  reset: () => void;
}

function bindSplitter(handle: HTMLElement, axis: 'x' | 'y', behaviour: SplitterBehaviour, cleanups: Array<() => void>): void {
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture?.(event.pointerId);
    handle.classList.add('dragging');
    document.body.classList.add(axis === 'x' ? 'speaker-resizing-x' : 'speaker-resizing-y');
    const move = (moveEvent: PointerEvent) => {
      const value = behaviour.fromPointer(moveEvent);
      if (value !== null) behaviour.set(value);
    };
    const finish = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);
      handle.classList.remove('dragging');
      document.body.classList.remove('speaker-resizing-x', 'speaker-resizing-y');
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = behaviour.keyDelta(event.key);
    if (event.key === 'Home' || event.key === 'Escape') {
      // Escape still belongs to the show; only Home resets here.
      if (event.key === 'Home') {
        event.preventDefault();
        event.stopPropagation();
        behaviour.reset();
      }
      return;
    }
    if (!direction) return;
    // Keep the arrows from also changing slides while the splitter has focus.
    event.preventDefault();
    event.stopPropagation();
    behaviour.set(behaviour.start() + direction * (event.shiftKey ? FINE_STEP : KEY_STEP));
  };
  const onDoubleClick = () => behaviour.reset();
  handle.addEventListener('pointerdown', onPointerDown);
  handle.addEventListener('keydown', onKeyDown);
  handle.addEventListener('dblclick', onDoubleClick);
  cleanups.push(() => {
    handle.removeEventListener('pointerdown', onPointerDown);
    handle.removeEventListener('keydown', onKeyDown);
    handle.removeEventListener('dblclick', onDoubleClick);
  });
}
