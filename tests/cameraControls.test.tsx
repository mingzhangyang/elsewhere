import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import SkyCompass from '../src/components/SkyCompass';
import { calculateSky } from '@orangely/sky-engine/internal/domain/astronomy';
import { createCameraViewStore } from '../src/lib/cameraViewStore';
import { createCameraControls } from '../src/renderer/cameraControls';
import { NEW_YORK } from './fixtures/locations';

it.each([
  [30, 0],
  [-30, 0],
  [0, 30],
  [0, -30],
])('moves a projected star with a pointer drag (%d, %d)', (dx, dy) => {
  const canvas = document.createElement('canvas');
  canvas.setPointerCapture = vi.fn();
  canvas.hasPointerCapture = () => false;
  const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 5000);
  const pick = vi.fn();
  const controls = createCameraControls(canvas, camera, vi.fn(), pick, undefined, {
    heading: 0,
    altitude: 0,
    fov: 66,
  });
  const star = new THREE.Vector3(0, 0, -1000);
  const project = () => {
    camera.updateMatrixWorld();
    const point = star.clone().project(camera);
    return { x: point.x, y: -point.y };
  };
  const before = project();
  const pointer = (type: string, x: number, y: number) =>
    canvas.dispatchEvent(
      Object.assign(new MouseEvent(type, { clientX: x, clientY: y, button: 0 }), { pointerId: 1 }),
    );
  pointer('pointerdown', 100, 100);
  pointer('pointermove', 100 + dx, 100 + dy);
  pointer('pointerup', 100 + dx, 100 + dy);
  const after = project();
  if (dx) expect((after.x - before.x) * dx).toBeGreaterThan(0);
  if (dy) expect((after.y - before.y) * dy).toBeGreaterThan(0);
  expect(pick).not.toHaveBeenCalled();
  controls.dispose();
});

const shortcuts = [
  { key: '=', ctrlKey: true },
  { key: '-', metaKey: true },
  { key: 'ArrowLeft', altKey: true },
  { key: 'ArrowLeft', metaKey: true },
];
it('leaves browser shortcuts alone while the sky has focus', () => {
  const canvas = document.createElement('canvas');
  const onChange = vi.fn();
  const controls = createCameraControls(
    canvas,
    new THREE.PerspectiveCamera(66, 1, 0.1, 5000),
    onChange,
    vi.fn(),
  );
  onChange.mockClear();
  const press = (init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { ...init, cancelable: true });
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  };
  for (const shortcut of shortcuts) expect(press(shortcut), JSON.stringify(shortcut)).toBe(false);
  expect(onChange).not.toHaveBeenCalled();
  expect(press({ key: '=' })).toBe(true);
  expect(press({ key: 'ArrowLeft', shiftKey: true })).toBe(true);
  expect(onChange).toHaveBeenCalled();
  controls.dispose();
});
it('leaves browser shortcuts alone while the minimap has focus', () => {
  const onNavigate = vi.fn();
  render(
    <SkyCompass
      view={createCameraViewStore({ heading: 0, altitude: 18, fov: 66 })}
      sky={calculateSky(NEW_YORK, new Date('2026-11-12T17:00Z'))}
      showStars
      onNavigate={onNavigate}
    />,
  );
  const map = screen.getByRole('button', { name: /All-sky map/ });
  const back = createEvent.keyDown(map, { key: 'ArrowLeft', altKey: true });
  fireEvent(map, back);
  expect(back.defaultPrevented).toBe(false);
  expect(onNavigate).not.toHaveBeenCalled();
  fireEvent.keyDown(map, { key: 'ArrowLeft' });
  expect(onNavigate).toHaveBeenCalledWith(18, 350);
});
