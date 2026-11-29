import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useHeaderMenu } from './useHeaderMenu';

// `mock`-prefixed so vitest allows referencing it inside the hoisted factory.
let mockPathname = '/en';
vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

describe('useHeaderMenu', () => {
  beforeEach(() => {
    mockPathname = '/en';
  });

  it('starts closed and toggles open/closed', () => {
    const { result } = renderHook(() => useHeaderMenu());
    expect(result.current.open).toBe(false);

    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);

    act(() => result.current.toggle());
    expect(result.current.open).toBe(false);
  });

  it('close() collapses an open menu', () => {
    const { result } = renderHook(() => useHeaderMenu());
    act(() => result.current.toggle());
    act(() => result.current.close());
    expect(result.current.open).toBe(false);
  });

  it('auto-closes when the route changes', () => {
    const { result, rerender } = renderHook(() => useHeaderMenu());
    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);

    mockPathname = '/en/analytics';
    rerender();
    expect(result.current.open).toBe(false);
  });

  it('closes on Escape while open', () => {
    const { result } = renderHook(() => useHeaderMenu());
    act(() => result.current.toggle());
    expect(result.current.open).toBe(true);

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.open).toBe(false);
  });

  it('returns focus to the trigger on Escape', () => {
    const { result } = renderHook(() => useHeaderMenu());
    const button = document.createElement('button');
    document.body.append(button);
    result.current.triggerRef.current = button;
    act(() => result.current.toggle());
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(button).toHaveFocus();
    button.remove();
  });

  it('exposes a non-empty, stable menuId', () => {
    const { result, rerender } = renderHook(() => useHeaderMenu());
    const first = result.current.menuId;
    expect(first).toBeTruthy();
    rerender();
    expect(result.current.menuId).toBe(first);
  });
});
