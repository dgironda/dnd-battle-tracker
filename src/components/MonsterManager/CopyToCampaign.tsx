/**
 * "Copy to campaign…": put a copy of a monster in another campaign's library,
 * the way you'd copy a file to another folder. Opened from the copy button on
 * a monster's row, or by right-clicking the row. Only shown when this browser
 * knows another campaign (see knownCampaigns).
 */
import { useEffect, useRef } from 'react';
import type { Monster } from '../../types/index';
import { copyMonsterTo, otherCampaigns } from '../../utils/copyMonster';
import { notify } from '../../utils/notify';

export function CopyToCampaignMenu({
  monster,
  at,
  onClose,
}: {
  monster: Monster;
  /** Where to open it: the click's position, in page pixels. */
  at: { x: number; y: number };
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const campaigns = otherCampaigns();

  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="copyToCampaignMenu"
      role="menu"
      aria-label={`Copy ${monster.name} to a campaign`}
      style={{ left: at.x, top: at.y }}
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
    </div>
  );
}
