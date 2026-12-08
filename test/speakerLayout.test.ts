// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { PresentationCommand } from '../src/shared/ipc.js';
import { bindSpeakerKeys, createSpeakerView } from '../src/renderer/presenter/speakerView.js';
import {
  FONT_LIMITS,
  readSpeakerLayout,
  SPEAKER_LAYOUT_STORAGE_KEY,
} from '../src/renderer/presenter/speakerLayout.js';

/** Presenter-adjustable Speaker View: column splitter, notes splitter, notes text size. */

describe('speaker view layout controls', () => {
  let host: HTMLElement;
  let commands: PresentationCommand[];

  const open = () => createSpeakerView({ host, resolveSrc: (src) => src, onCommand: (c) => commands.push(c) });
  const box = (el: Element, rect: Partial<DOMRect>) => {
    (el as HTMLElement).getBoundingClientRect = () => ({
      x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}), ...rect,
    }) as DOMRect;
  };
  const pointer = (type: string, init: { clientX?: number; clientY?: number }) =>
    Object.assign(new MouseEvent(type, { bubbles: true, button: 0, ...init }), { pointerId: 1 });

  beforeEach(() => {
    window.localStorage.clear();
    document.body.replaceChildren();
    host = document.createElement('div');
    document.body.appendChild(host);
    commands = [];
  });

  it('renders two splitters and notes size controls', () => {
    open();
    expect(host.querySelector('.speaker-split-columns')?.getAttribute('role')).toBe('separator');
    expect(host.querySelector('.speaker-split-rows')?.getAttribute('aria-orientation')).toBe('horizontal');
    expect(host.querySelector('.speaker-notes-smaller')).not.toBeNull();
    expect(host.querySelector('.speaker-notes-larger')).not.toBeNull();
  });

  it('changes and remembers the notes text size within limits', () => {
    const view = open();
    const larger = host.querySelector<HTMLButtonElement>('.speaker-notes-larger')!;
    const smaller = host.querySelector<HTMLButtonElement>('.speaker-notes-smaller')!;
    larger.click();
    const first = readSpeakerLayout(window.localStorage).font!;
    expect(first).toBeGreaterThanOrEqual(FONT_LIMITS.min);
    larger.click();
    expect(readSpeakerLayout(window.localStorage).font).toBe(first + FONT_LIMITS.step);
    expect(host.style.getPropertyValue('--speaker-notes-font')).toBe(`${first + FONT_LIMITS.step}px`);
    for (let i = 0; i < 60; i += 1) smaller.click();
    expect(readSpeakerLayout(window.localStorage).font).toBe(FONT_LIMITS.min);
    expect(smaller.disabled).toBe(true);
    view.destroy();

    // A new Speaker View starts from the stored size.
    open();
    expect(host.style.getPropertyValue('--speaker-notes-font')).toBe(`${FONT_LIMITS.min}px`);
  });

  it('follows Ctrl/Cmd +, − and 0 in the notes box', () => {
    open();
    const notes = host.querySelector<HTMLTextAreaElement>('.speaker-notes')!;
    notes.dispatchEvent(new KeyboardEvent('keydown', { key: '=', ctrlKey: true, bubbles: true }));
    expect(readSpeakerLayout(window.localStorage).font).not.toBeNull();
    notes.dispatchEvent(new KeyboardEvent('keydown', { key: '0', metaKey: true, bubbles: true }));
    expect(readSpeakerLayout(window.localStorage).font).toBeNull();
    expect(host.style.getPropertyValue('--speaker-notes-font')).toBe('');
  });

  it('drags the column splitter to set the sidebar share, clamped', () => {
    open();
    const layout = host.querySelector('.speaker-layout')!;
    const split = host.querySelector<HTMLElement>('.speaker-split-columns')!;
    box(layout, { left: 0, right: 1000, width: 1000 });
    split.dispatchEvent(pointer('pointerdown', { clientX: 700 }));
    split.dispatchEvent(pointer('pointermove', { clientX: 600 }));
    expect(host.style.getPropertyValue('--speaker-sidebar-width')).toBe('40.00%');
    split.dispatchEvent(pointer('pointermove', { clientX: 10 }));
    split.dispatchEvent(pointer('pointerup', { clientX: 10 }));
    expect(readSpeakerLayout(window.localStorage).sidebar).toBe(0.7);
    split.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(host.style.getPropertyValue('--speaker-sidebar-width')).toBe('');
    expect(readSpeakerLayout(window.localStorage).sidebar).toBeNull();
  });

  it('drags the notes splitter to set the notes height, and lets the next-slide preview give way', () => {
    open();
    const sidebar = host.querySelector('.speaker-sidebar')!;
    const split = host.querySelector<HTMLElement>('.speaker-split-rows')!;
    box(sidebar, { top: 0, bottom: 1000, height: 1000 });
    split.dispatchEvent(pointer('pointerdown', { clientY: 600 }));
    split.dispatchEvent(pointer('pointermove', { clientY: 400 }));
    split.dispatchEvent(pointer('pointerup', { clientY: 400 }));
    expect(host.style.getPropertyValue('--speaker-notes-row')).toBe('60.00%');
    expect(host.style.getPropertyValue('--speaker-next-row')).toBe('minmax(0, 1fr)');
    expect(host.classList.contains('speaker-notes-sized')).toBe(true);
  });

  it('nudges a focused splitter with the arrows without changing slides', () => {
    open();
    bindSpeakerKeys(window, (c) => commands.push(c));
    const split = host.querySelector<HTMLElement>('.speaker-split-columns')!;
    split.focus();
    split.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(commands).toEqual([]);
    expect(readSpeakerLayout(window.localStorage).sidebar).not.toBeNull();
  });

  it('ignores a corrupt stored layout', () => {
    window.localStorage.setItem(SPEAKER_LAYOUT_STORAGE_KEY, '{"sidebar":"wide","notes":5,"font":1000}');
    expect(readSpeakerLayout(window.localStorage)).toEqual({ sidebar: null, notes: 0.75, font: FONT_LIMITS.max });
  });
});
