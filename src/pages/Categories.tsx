import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import type { Category, TransactionType } from '../../shared/types';
import { CategoryEditor } from '../components/CategoryEditor';
import { CategoryIcon } from '../components/icons';
import { Button, LoadError, Segmented, Skeleton } from '../components/ui';
import { useI18n } from '../i18n';
import { useData } from '../lib/data';

export function Categories() {
  const { t, plural, categoryName } = useI18n();
  const { categories } = useData();
  const [type, setType] = useState<TransactionType>('income');
  const [editing, setEditing] = useState<{ category?: Category } | null>(null);
  const list = categories.data?.categories.filter((c) => c.type === type);
  return (
    <>
      <header className="page-head">
        <h1>{t('categoryPage.title')}</h1>
        <p>{t('categoryPage.lead')}</p>
      </header>
      <div className="toolbar">
        <Segmented label={t('editor.type')} value={type} onChange={setType}
          options={[{ value: 'income', label: t('common.income') }, { value: 'expense', label: t('common.expenses') }]} />
        <Button variant="line" onClick={() => setEditing({})}><Plus size={18} strokeWidth={2} aria-hidden="true" />{t('categoryPage.new')}</Button>
      </div>
      {list ? (
        list.length ? (
          <ul className="category-list">
            {list.map((category) => (
              <li key={category.id}>
                <button type="button" className="row" onClick={() => setEditing({ category })}>
                  <CategoryIcon category={category} />
                  <span className="row__text">
                    <span className="row__title">{categoryName(category)}</span>
                    <span className="row__sub">{plural('history.records', category.count)}{category.need && ` · ${t(`needs.${category.need}`)}`}</span>
                  </span>
                  <Pencil size={16} strokeWidth={1.75} aria-hidden="true" className="row__edit" />
                  <span className="sr-only">{t('common.edit')}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="empty-line">{t('categoryPage.empty')}</p>
      ) : categories.error ? <LoadError code={categories.error} onRetry={categories.reload} /> : <Skeleton rows={6} />}
      {editing && <CategoryEditor type={type} category={editing.category} onClose={() => setEditing(null)} />}
    </>
  );
}
