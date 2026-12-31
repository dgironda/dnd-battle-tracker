/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonsterManager from '../src/components/MonsterManager/MonsterManager';
import { CombatProvider } from '../src/components/BattleTracker/CombatContext';
import { GlobalProvider } from '../src/hooks/optionsContext';
import { RosterProvider } from '../src/hooks/rosterContext';
import { eventFor, handleRequest } from '../src/bridge';
import { bestiary } from '../src/monsters/bestiary';
import { changeShelf, onShelfChange, SHELF_KEY, shelfNotes, type Added, type MonsterRow } from '../src/monsters/shelf';
import { getStatBlock } from '../src/utils/statBlocks';
import { lookupLink } from '../src/utils/links';

/**
 * More Monsters: the shelf what's added is kept on, who hears when it changes,
 * and the window itself over the Monster Manager.
 */

/** Just enough IndexedDB for one store: requests answer when their transaction ends, as the real one's can. */
function fakeDb() {
  const kept = new Map<string, unknown>();
  const open = () => {
    const request: Record<string, unknown> = {};
    const db = {
      close: () => {},
      createObjectStore: () => {},
      transaction: () => {
        const tx: Record<string, unknown> & { oncomplete?: () => void } = {
          objectStore: () => ({
            get: (key: string) => ({ result: structuredClone(kept.get(key)) }),
            put: (value: unknown, key: string) => (kept.set(key, structuredClone(value)), {}),
            delete: (key: string) => (kept.delete(key), {}),
          }),
        };
        setTimeout(() => tx.oncomplete?.());
        return tx;
      },
    };
    setTimeout(() => {
      request.result = db;
      (request.onsuccess as () => void)();
    });
    return request;
  };
  return { open };
}

const row = (name: string, hp: number): MonsterRow => ({
  name, hp, ac: 12, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, pp: 10, init: 0, link: lookupLink(name, '2014'),
});
const BLOCK = { size: 'Small', type: 'fey', alignment: 'neutral', ac: '12', hp: '99', speed: '30 ft.', senses: '', languages: '', cr: 1 };
const added = (id: string, ...monsters: [string, number][]): Added => ({
  id, edition: '2014', name: id, monsters: monsters.map(([name, hp]) => ({ row: row(name, hp), block: { ...BLOCK, from: id } })),
});
const hpOf = async (name: string) => (await bestiary('2014')).filter((m) => m.name.toLowerCase() === name.toLowerCase()).map((m) => m.hp);
const on2014 = (id: string) => ({ edition: '2014' as const, id });
const forgetAll = () => act(() => void window.dispatchEvent(new StorageEvent('storage', { key: null })));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('indexedDB', fakeDb());
  forgetAll();
});
afterEach(() => vi.unstubAllGlobals());

describe('the shelf', () => {
  it("lets the newest book win a name and a file win over every book, and gives the SRD's back", async () => {
    await changeShelf([added('file:mine.csv', ['goblin', 99])], []);
    await changeShelf([added('v', ['Goblin', 8], ['Cow', 15])], []);
    await changeShelf([added('m', ['Goblin', 9], ['Cow', 16])], []);
    expect(shelfNotes().map((n) => n.id)).toEqual(['m', 'v', 'file:mine.csv']);
    expect([await hpOf('Goblin'), await hpOf('Cow'), await hpOf('Wolf')]).toEqual([[99], [15], [11]]);
    expect((await getStatBlock('2014', 'goblin'))?.from).toBe('file:mine.csv');

    await changeShelf([], [on2014('file:mine.csv'), on2014('v')]);
    expect([await hpOf('Goblin'), await hpOf('Cow')]).toEqual([[9], [16]]);
    await changeShelf([], [on2014('m')]);
    expect([await hpOf('Goblin'), await hpOf('Cow')]).toEqual([[7], []]);
    expect((await getStatBlock('2014', 'goblin'))?.from).toBeUndefined();
  });

  it('replaces a file added again, and keeps the editions apart', async () => {
    await changeShelf([added('file:a.csv', ['Bogle', 1], ['Imp Lord', 2])], []);
    await changeShelf([added('file:a.csv', ['Bogle', 5])], []);
    expect(shelfNotes()).toEqual([{ id: 'file:a.csv', edition: '2014', name: 'file:a.csv', count: 1 }]);
    expect([await hpOf('Bogle'), await hpOf('Imp Lord')]).toEqual([[5], []]);
    expect((await bestiary('2024')).some((m) => m.name === 'Bogle')).toBe(false);
  });

  it("is read again when another tab changes it, and dmOS hears", async () => {
    const heard = vi.fn();
    const stop = onShelfChange(heard);
    expect(await hpOf('Bogle')).toEqual([]);
    // As another tab leaves it: the monsters down, then the list, then word of it.
    await changeShelf([added('file:a.csv', ['Bogle', 5])], []);
    const list = localStorage.getItem(SHELF_KEY)!;
    localStorage.setItem(SHELF_KEY, '[]');
    forgetAll();
    expect(await hpOf('Bogle')).toEqual([]);
    localStorage.setItem(SHELF_KEY, list);
    window.dispatchEvent(new StorageEvent('storage', { key: SHELF_KEY }));
    expect(await hpOf('Bogle')).toEqual([5]);
    expect(heard).toHaveBeenCalledTimes(3);
    stop();

    expect(eventFor(SHELF_KEY)).toEqual({ event: 'bestiaryChanged' });
    const answer = handleRequest('getBestiary', { edition: '2014' }) as { result: Promise<{ monsters: MonsterRow[] }> };
    expect((await answer.result).monsters.find((m) => m.name === 'Bogle')?.hp).toBe(5);
    const blocks = handleRequest('getStatBlocks', { monsters: [{ name: 'Bogle 3', link: '' }] }) as { result: Promise<{ from?: string }[]> };
    expect((await blocks.result)[0].from).toBe('file:a.csv');
  });

  it("leaves the SRD's monsters working in a browser that keeps nothing, or with a spoiled list", async () => {
    vi.stubGlobal('indexedDB', { open: () => { throw new DOMException('denied'); } });
    await expect(changeShelf([added('m', ['Cow', 1])], [])).rejects.toThrow("This browser won't keep the monsters");
    expect(shelfNotes()).toEqual([]);
    localStorage.setItem(SHELF_KEY, JSON.stringify([{ id: 'm', edition: '2014', name: 'm', count: 1 }, { id: 4 }, null]));
    forgetAll();
    expect(shelfNotes()).toHaveLength(1);
    expect(await hpOf('Goblin')).toEqual([7]);
    localStorage.setItem(SHELF_KEY, '{oops');
    expect(shelfNotes()).toEqual([]);
  });
});

describe('the window', { timeout: 20_000 }, () => {
  const onClose = vi.fn();
  const show = () =>
    render(
      <GlobalProvider>
        <RosterProvider>
          <CombatProvider>
            <MonsterManager onClose={onClose} />
          </CombatProvider>
        </RosterProvider>
      </GlobalProvider>,
    );
  const more = async () => {
    const dialog = await screen.findByRole('dialog', { name: 'More Monsters' });
    // On the page a moment before it listens for Esc, on a busy PC.
    await act(async () => {});
    return dialog;
  };
  const gone = () => expect(screen.queryByRole('dialog', { name: 'More Monsters' })).toBeNull();
  const pick = (name: string, text: string) =>
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File([text], name)] } });

  it('opens by itself the first time only, and Esc closes it and not the manager', async () => {
    onClose.mockClear();
    const first = show();
    await more();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    gone();
    expect(onClose).not.toHaveBeenCalled();
    first.unmount();

    show();
    fireEvent.click(await screen.findByRole('button', { name: 'More monsters…' }));
    await more();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    gone();
  });

  it('opens when dmOS asks, and the ask is used up', async () => {
    localStorage.setItem(SHELF_KEY, '[]');
    handleRequest('showMoreMonsters', {});
    show();
    await more();
    expect(localStorage.getItem('openMoreMonsters')).toBeNull();
  });

  it('adds a file, says what it left out, and takes it away again', async () => {
    show();
    const dialog = await more();
    pick('bogles.csv', 'Name,HP\nBogle,9\n,4');
    await within(dialog).findByText("1 monster from bogles.csv, ready to search for. 1 entry had no name or hit points, so it's left out.");
    expect(await hpOf('Bogle')).toEqual([9]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove bogles.csv' }));
    await within(dialog).findByText(/bogles\.csv is gone from the search/);
    expect(await hpOf('Bogle')).toEqual([]);
  });

  it("keeps the ticks and says why when GitHub or this browser refuses", async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    // Off the network, so it says so at once instead of trying again.
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    const dialog = await more();
    const mm = within(dialog).getByRole('checkbox', { name: /^Monster Manual/ });
    fireEvent.click(mm);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use these books' }));
    await within(dialog).findByText(/GitHub couldn't be reached/);
    offline.mockRestore();
    expect(mm).toBeChecked();

    vi.stubGlobal('indexedDB', undefined);
    pick('bogles.csv', 'Name,HP\nBogle,9');
    await within(dialog).findByText(/This browser won't keep the monsters/);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Use these books' })).toBeEnabled());
    expect(shelfNotes()).toEqual([]);
  });
});
