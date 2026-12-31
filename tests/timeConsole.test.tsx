import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { PRESETS } from '../src/lib/locations';

vi.mock('../src/components/SkyScene', async () => ({
  default: (await import('react')).forwardRef(() => <div role="img" aria-label="Sky preview" />),
}));

const reykjavik = PRESETS.find((place) => place.id === 'reykjavik')!;
const date = () => screen.getByLabelText<HTMLInputElement>('Date');
const time = () => screen.getByLabelText<HTMLInputElement>('Local time');
const shown = () => document.getElementById('selected-time')!.textContent;
const enter = (field: HTMLInputElement, value: string) => fireEvent.change(field, { target: { value } });

function openEditor(initialTime: string, initialLocation = PRESETS[0]) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
  render(<App initialLocation={initialLocation} initialTime={new Date(initialTime)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Change date and time' }));
}

describe('typing in the time editor', () => {
  it('keeps a year being typed and applies it once it is complete', () => {
    openEditor('2026-11-12T17:00Z');
    enter(date(), '2026-01-15');
    const before = shown();
    // What a browser reports for the keys 1, 9, 8 in the year segment.
    for (const partial of ['0001-01-15', '0019-01-15', '0198-01-15']) {
      enter(date(), partial);
      expect(date()).toHaveValue(partial);
      expect(shown()).toBe(before);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    }
    enter(date(), '1987-01-15');
    expect(date()).toHaveValue('1987-01-15');
    expect(shown()).toContain('1987');
    expect(time()).toHaveValue('12:00');
  });

  it('explains an unfinished or unsupported date without moving the sky', () => {
    openEditor('2026-11-12T17:00Z');
    const before = shown();
    enter(date(), '0087-11-12');
    fireEvent.blur(date());
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a valid date from 1900 through 2100.');
    expect(date()).toHaveValue('0087-11-12');
    enter(date(), '1850-11-12');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a valid date from 1900 through 2100.');
    expect(shown()).toBe(before);
    // Any other way of choosing a moment replaces what was typed.
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(date()).toHaveValue('2026-11-11');
  });

  it('keeps an hour that needs a choice while its minutes are typed', () => {
    openEditor('2026-11-01T17:00Z');
    enter(time(), '01:00');
    expect(time()).toHaveValue('01:00');
    enter(time(), '01:30');
    expect(screen.getByRole('alert')).toHaveTextContent('occurs twice');
    fireEvent.click(screen.getByRole('button', { name: /UTC-05:00/ }));
    expect(time()).toHaveValue('01:30');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('corrects a skipped time on the date that was typed', () => {
    openEditor('2026-03-07T07:30Z');
    enter(date(), '2026-03-08');
    expect(screen.getByRole('alert')).toHaveTextContent('This time does not exist');
    enter(time(), '03:30');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(date()).toHaveValue('2026-03-08');
    expect(time()).toHaveValue('03:30');
  });
});

describe('Tonight', () => {
  it('goes forward to the coming evening when dusk falls after midnight', () => {
    // In Reykjavik on this date, civil dusk comes minutes after midnight, before the day's sunset.
    openEditor('2026-05-14T20:00Z', reykjavik);
    fireEvent.click(screen.getByRole('button', { name: 'Tonight' }));
    expect(date()).toHaveValue('2026-05-15');
    expect(time().value).toMatch(/^01:/);
  });

  it('stays on the same date where dusk falls before midnight', () => {
    openEditor('2026-11-12T17:00Z');
    fireEvent.click(screen.getByRole('button', { name: 'Tonight' }));
    expect(date()).toHaveValue('2026-11-12');
    expect(time().value).toMatch(/^18:/);
  });

  it('is unavailable where the Sun does not reach dusk', () => {
    openEditor('2026-06-21T12:00Z', reykjavik);
    expect(screen.getByRole('button', { name: 'Tonight' })).toBeDisabled();
  });
});
