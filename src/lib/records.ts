import { useEffect, useState } from 'react';
import type { Category, TransactionPage } from '../../shared/types';
import { api, errorCode } from './api';
import { useResource } from './data';

/** A text for the search, a moment after the last key. */
export function useSearch() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  /** At once, without waiting for more keys */
  const pick = (next: string) => {
    setText(next);
    setSearch(next);
  };
  return { text, setText, search, pick };
}

/** Small letters with one apostrophe: a phone types "to'lov" for "to‘lov". */
export const oneMark = (text: string) => text.toLowerCase().replace(/['’‘ʻʼ`´]/g, '‘');

/** Looks in the notes and in the names of categories, which only the browser knows. */
export function addSearch(params: URLSearchParams, search: string, categories: Category[], nameOf: (category: Category) => string) {
  if (!search) return;
  params.set('q', search);
  params.set('matching', categories.filter((one) => oneMark(nameOf(one)).includes(oneMark(search))).map(({ id }) => id).join(','));
}

/** A list of records with its further pages. */
export function useRecords(path: string, version: number) {
  const first = useResource<TransactionPage>(path, version);
  const [more, setMore] = useState<{ key: object; items: TransactionPage['items']; cursor: string | null } | null>(null);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const page = first.data;
  // Extra pages belong to one particular first page and are dropped when it is reloaded.
  const extra = page && more?.key === page ? more : null;
  const cursor = extra ? extra.cursor : page?.nextCursor;

  async function loadMore() {
    if (!page || !cursor) return;
    setState({ busy: true, error: null });
    try {
      const next = await api<TransactionPage>(`${path}&cursor=${encodeURIComponent(cursor)}`);
      setMore({ key: page, items: [...(extra?.items ?? []), ...next.items], cursor: next.nextCursor });
      setState({ busy: false, error: null });
    } catch (reason) {
      setState({ busy: false, error: errorCode(reason) });
    }
  }
  return { ...first, page, items: page ? [...page.items, ...(extra?.items ?? [])] : [], cursor, more: { ...state, load: loadMore } };
}
