/**
 * The HP window's damage type, for a monster whose stat block resists, is
 * immune to or is vulnerable to something. Default none, so nothing changes
 * unless the DM picks one; once picked, the window says what happened and why
 * ("halved: resistant to fire") under the amount. A hero's window has it
 * too, with nothing to halve: the type picked is kept on the hit for their sheet.
 */
import { useState } from 'react';
import type { Combatant } from '../../types/index';
import { useGlobalContext } from '../../hooks/optionsContext';
import {
  DAMAGE_TYPES,
  damageNote,
  hasDamageTraits,
  typedDamage,
  useCombatantStatBlock,
  type DamageType,
} from '../../utils/statBlocks';

export function useDamageType(combatant: Combatant, typedAmount: string) {
  const { settings } = useGlobalContext();
  const block = useCombatantStatBlock(combatant, settings.version);
  const [type, setType] = useState<DamageType | ''>('');
  // A hero's too: the type goes to a linked sheet with the hit (lastHit), for Absorb Elements.
  const shown = hasDamageTraits(block) || combatant.type === 'hero';
  const preview = typedDamage(Number(typedAmount) || 0, type, block);

  /** The damage that lands, from the damage typed. */
  const apply = (amount: number) => (shown ? typedDamage(amount, type, block).amount : amount);

  const picker = shown ? (
    <div className="damageTypeRow">
      <label htmlFor="hpDamageType">Damage type</label>
      <select id="hpDamageType" value={type} onChange={(e) => setType(e.target.value as DamageType | '')}>
        <option value="">None</option>
        {DAMAGE_TYPES.map((t) => {
          const note = damageNote(t, block);
          return (
            <option key={t} value={t}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
              {note ? ` (${note})` : ''}
            </option>
          );
        })}
      </select>
      {preview.why && (
        <p className="damageTypeWhy" role="status">
          {typedAmount.trim() ? `${preview.amount} damage, ` : ''}
          {preview.why}
        </p>
      )}
    </div>
  ) : null;

  return { picker, apply, type };
}
