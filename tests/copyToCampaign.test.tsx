/** @vitest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CopyToCampaignMenu } from '../src/components/MonsterManager/CopyToCampaign';
import { getCampaignMonsters } from '../src/utils/LocalStorage';
import type { Monster } from '../src/types/index';

/** The Monster Manager's "Copy to campaign" menu: where it opens, how it shuts, and that it copies. */

const OGRE = { id: 'm1', name: 'Ogre', type: 'monster', hp: 59, maxHp: 59, currHp: 20, conditions: [] } as unknown as Monster;

/** The menu, opened from inside a panel as the manager's is, at a click. */
function open(at = { x: 300, y: 200 }) {
  const onClose = vi.fn();
  render(
    <div data-testid="manager">
      <CopyToCampaignMenu monster={OGRE} at={at} onClose={onClose} />
    </div>,
  );
  return { onClose, menu: screen.getByRole('menu', { name: 'Copy Ogre to a campaign' }) };
}

describe('copying a monster to another campaign', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('campaign:strahd:monsters', '[]');
    // The menu is 200 by 100, on jsdom's 1024 by 768 window.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 200, height: 100 } as DOMRect);
  });
  afterEach(() => vi.restoreAllMocks());

  it('opens at the click, outside the manager, whose transform would move it', () => {
    const { menu } = open();
    expect(screen.getByTestId('manager')).not.toContainElement(menu);
    expect(menu).toHaveStyle({ left: '300px', top: '200px' });
  });

  it('stays on screen when opened by an edge', () => {
    expect(open({ x: 1020, y: 760 }).menu).toHaveStyle({ left: '816px', top: '660px' });
  });

  it('shuts on Esc or a click outside, not on one inside', () => {
    const { onClose, menu } = open();
    fireEvent.mouseDown(menu);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(document.body);
    // Esc is marked as used, so the manager under the menu stays open (isEscapeToClose).
    expect(fireEvent.keyDown(document, { key: 'Escape' })).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('copies the monster, healed, and shuts', () => {
    const { onClose, menu } = open();
    fireEvent.click(menu.querySelector('button')!);
    expect(getCampaignMonsters('strahd')).toMatchObject([{ name: 'Ogre', currHp: 59 }]);
    expect(onClose).toHaveBeenCalled();
  });
});
