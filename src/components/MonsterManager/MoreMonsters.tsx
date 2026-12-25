/**
 * More Monsters: tick the books you have, and add your own file or link. What
 * comes in goes on this browser's shelf (src/monsters/shelf.ts) and turns up in
 * the Monster Manager's search, and in dmOS's Bestiary.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MONSTER_BOOKS, type MonsterBook } from '../../monsters/books';
import { comesWith } from '../../monsters/bestiary';
import { fileFrom, monstersIn, monstersOf } from '../../monsters/fromFile';
import { changeShelf, onShelfChange, shelfNotes, shelfVersion, type Edition, type ShelfNote } from '../../monsters/shelf';

const EDITIONS: Edition[] = ['2014', '2024'];
type Ticks = Record<Edition, ReadonlySet<string>>;

const counted = (n: number, thing: string) => `${n.toLocaleString()} ${thing}${n === 1 ? '' : 's'}`;
const isBook = (note: ShelfNote) => MONSTER_BOOKS[note.edition].some((b) => b.id === note.id);

/** The books on the shelf now, by edition. */
function ticked(): Ticks {
  const on = (edition: Edition) => new Set(shelfNotes().filter((n) => n.edition === edition && isBook(n)).map((n) => n.id));
  return { '2014': on('2014'), '2024': on('2024') };
}

/** What `want` has that `have` doesn't, as book ids. */
const beyond = (want: ReadonlySet<string>, have: ReadonlySet<string>) => new Set([...want].filter((id) => !have.has(id)));

const differs = (a: Ticks, b: Ticks) => EDITIONS.some((e) => beyond(a[e], b[e]).size > 0 || beyond(b[e], a[e]).size > 0);

/** Make the shelf's books the ticked ones: fetch what's new, take away what's gone. */
async function setBooks(want: Ticks): Promise<void> {
  const have = ticked();
  const added = await Promise.all(EDITIONS.map((e) => monstersOf(beyond(want[e], have[e]), e)));
  const gone = EDITIONS.flatMap((edition) => [...beyond(have[edition], want[edition])].map((id) => ({ edition, id })));
  await changeShelf(added.flat(), gone).catch(() => {
    throw new Error("This browser won't keep the monsters. A private window, or a full disk, can do that.");
  });
}

/** Runs one job at a time, and holds what to tell the DM about it. */
function useJob() {
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ words: string; wrong?: boolean } | null>(null);
  const run = async (doing: string, job: () => Promise<string>): Promise<boolean> => {
    setBusy(true);
    setTold({ words: doing });
    try {
      setTold({ words: await job() });
      return true;
    } catch (e) {
      setTold({ words: e instanceof Error ? e.message : String(e), wrong: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, told, run };
}
type Job = ReturnType<typeof useJob>;

function BookList({ edition, on, disabled, onTick }: { edition: Edition; on: ReadonlySet<string>; disabled: boolean; onTick: (on: ReadonlySet<string>) => void }) {
  const books = MONSTER_BOOKS[edition];
  const toggle = ({ id }: MonsterBook) => {
    const next = new Set(on);
    if (!next.delete(id)) next.add(id);
    onTick(next);
  };
  return (
    <fieldset className="moreBooks" disabled={disabled}>
      <legend>Books you have</legend>
      <p className="moreNote">
        From the add-ons MPMB&apos;s community keeps on GitHub. They hold only the creatures a player&apos;s sheet needs
        (wild shapes, familiars, mounts), so it&apos;s a few from each book, not the whole book.
      </p>
      <div className="moreAll">
        <button type="button" className="moreLink" onClick={() => onTick(new Set(books.map((b) => b.id)))}>
          Select all
        </button>
        <button type="button" className="moreLink" onClick={() => onTick(new Set())}>
          None
        </button>
      </div>
      <div className="moreBookRows">
        {books.map((book) => (
          <label key={book.id} className="moreBook">
            <input type="checkbox" checked={on.has(book.id)} onChange={() => toggle(book)} />
            <span>{book.name}</span>
            <small>{counted(book.count, 'monster')}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function OwnFiles({ edition, job }: { edition: Edition; job: Job }) {
  const picker = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState('');
  const files = shelfNotes().filter((n) => n.edition === edition && !isBook(n));

  const add = (file: () => Promise<File>) =>
    job.run('Reading it…', async () => {
      const { added, skipped } = await monstersIn(await file(), edition);
      await changeShelf([added], []);
      const passed = skipped ? ` ${counted(skipped, 'entry').replace('entrys', 'entries')} had no name or hit points, so ${skipped === 1 ? "it's" : "they're"} left out.` : '';
      return `${counted(added.monsters.length, 'monster')} from ${added.name}, ready to search for.${passed}`;
    });

  const fetchLink = async (e: FormEvent) => {
    e.preventDefault();
    if (link.trim() && (await add(() => fileFrom(link)))) setLink('');
  };

  return (
    <section className="moreOwn">
      <h4>Your own</h4>
      <p className="moreNote">
        Most of a book&apos;s monsters have to come from you: a spreadsheet saved as CSV (headings like Name, HP, AC, Str, Dex,
        CR), JSON, or an MPMB add-on script. They stay in this browser.
      </p>
      {files.length > 0 && (
        <ul className="moreFiles">
          {files.map((f) => (
            <li key={f.id}>
              <span>
                {f.name} <small>{counted(f.count, 'monster')}</small>
              </span>
              <button
                type="button"
                className="moreLink"
                disabled={job.busy}
                aria-label={`Remove ${f.name}`}
                onClick={() => void job.run('Taking it away…', async () => (await changeShelf([], [f]), `${f.name} is gone from the search. Monsters you already added from it stay.`))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="moreLinkRow" onSubmit={(e) => void fetchLink(e)}>
        <button type="button" className="drawnBtn" disabled={job.busy} onClick={() => picker.current?.click()}>
          Pick a file
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".csv,.tsv,.txt,.json,.js,text/csv,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void add(() => Promise.resolve(file));
          }}
        />
        <input type="text" inputMode="url" placeholder="or paste a GitHub link" aria-label="A link to a file on GitHub" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="submit" className="drawnBtn" disabled={job.busy || !link.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}

/** The window's frame: over everything, closed by Esc before the manager under it hears. */
function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus();
    return () => (before instanceof HTMLElement ? before.focus() : undefined);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [onClose]);
  return createPortal(
    <div className="editBattleOuter" role="presentation" onClick={onClose}>
      <div ref={ref} className="editBattleInner moreMonsters" role="dialog" aria-modal="true" aria-label="More Monsters" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export default function MoreMonsters({ edition: opensOn, onClose }: { edition: Edition; onClose: () => void }) {
  useSyncExternalStore(onShelfChange, shelfVersion);
  const job = useJob();
  const [edition, setEdition] = useState(opensOn);
  const [on, setOn] = useState<Ticks>(ticked);
  const [ours, setOurs] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    comesWith(edition).then((list) => live && setOurs(list.length), () => undefined);
    return () => {
      live = false;
    };
  }, [edition]);

  const changed = differs(on, ticked());
  const done = async () => {
    if (!changed || (await job.run('Fetching from GitHub…', async () => (await setBooks(on), 'Done.')))) onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <h3>More Monsters</h3>
      <div className="moreEditions" role="group" aria-label="Edition">
        {EDITIONS.map((e) => (
          <button key={e} type="button" aria-pressed={e === edition} onClick={() => setEdition(e)}>
            {e} rules
          </button>
        ))}
      </div>
      <p className="moreOurs">
        {ours === null ? 'Counting the monsters you have…' : `BattleTracker comes with the ${counted(ours, 'monster')} of the ${edition} SRD, the free rules. Add the rest here. Monsters already in your lists and battles stay.`}
      </p>
      <BookList edition={edition} on={on[edition]} disabled={job.busy} onTick={(ids) => setOn({ ...on, [edition]: ids })} />
      <OwnFiles edition={edition} job={job} />
      <p className={job.told?.wrong ? 'moreTold isWrong' : 'moreTold'} role="status">
        {job.told?.words}
      </p>
      <div className="editBattleActions">
        <button type="button" className="editBattleDone" disabled={job.busy} onClick={() => void done()}>
          {changed ? 'Use these books' : 'Done'}
        </button>
        {changed && (
          <button type="button" className="drawnBtn" onClick={onClose}>
            Cancel
          </button>
        )}
      </div>
      <p className="moreCredit">
        Third-party content, unofficial and not endorsed by Wizards of the Coast. Only add what you own or may use.
      </p>
    </Sheet>
  );
}
