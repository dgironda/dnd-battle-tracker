/**
 * "Copy to campaign…": put a copy of a monster in another campaign's library,
 * the way you'd copy a file to another folder. Opened from the copy button on
 * a monster's row, or by right-clicking the row. Only shown when this browser
 * knows another campaign (see knownCampaigns).
 *
 * It hangs off <body>: the manager is centred with a transform, and inside a
 * transformed box `position: fixed` counts from the box, not the window, so
 * the menu opened far from the click and dragged the panel sideways.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Monster } from '../../types/index';
import { copyMonsterTo, otherCampaigns } from '../../utils/copyMonster';
import { notify } from '../../utils/notify';

export function CopyToCampaignMenu({
  monster,
  at,
  onClose,
}: {
  monster: Monster;
  /** Where to open it: the click's position, in window pixels. */
  at: { x: number; y: number };
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const campaigns = otherCampaigns();
  const [spot, setSpot] = useState(at);

  // Kept on screen: a menu opened near an edge moves back in from it.
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    setSpot({
      x: Math.max(8, Math.min(at.x, window.innerWidth - box.width - 8)),
      y: Math.max(8, Math.min(at.y, window.innerHeight - box.height - 8)),
    });
  }, [at.x, at.y]);

  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    // Taken before the manager hears it, or Esc would shut that as well.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      className="copyToCampaignMenu"
      role="menu"
      aria-label={`Copy ${monster.name} to a campaign`}
      style={{ left: spot.x, top: spot.y }}
    >
      <p className="copyToCampaignTitle">Copy {monster.name} to…</p>
      {campaigns.map((c) => (
        <button
          key={c.id}
          type="button"
          role="menuitem"
          onClick={() => {
            const name = copyMonsterTo(monster, c.id);
            onClose();
            notify(`${name} is in ${c.name}'s Monster Manager now.`, { title: 'Copied' });
          }}
        >
          {c.name}
        </button>
      ))}
    </div>,
    document.body,
  );
}
