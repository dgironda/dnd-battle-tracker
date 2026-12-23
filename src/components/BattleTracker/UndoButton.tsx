/**
 * Undo, by the round number: one step back for the last change to the
 * fight, and Ctrl+Z (Cmd+Z) does the same whenever no text field has focus.
 * The history itself lives in CombatContext (see utils/fightHistory.ts).
 */
import { useEffect } from 'react';
import { useCombat } from './CombatContext';
import { isUndoKey } from '../../utils/fightHistory';
import BackArrow from '../../assets/draftsvgs_v2/icon_reaction.svg';

export function UndoButton() {
  const { canUndo, undo } = useCombat();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isUndoKey(e)) return;
      e.preventDefault();
      undo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [undo]);

  return (
    <button
      type="button"
      id="buttonUndo"
      className="drawnBtn isCutout isBeige"
      title={canUndo ? 'Undo the last change to the fight (Ctrl+Z)' : 'Nothing to undo yet'}
      aria-keyshortcuts="Control+Z"
      disabled={!canUndo}
      onClick={undo}
    >
      <img src={BackArrow} alt="" aria-hidden="true" className="undoIcon" />
      Undo
    </button>
  );
}
