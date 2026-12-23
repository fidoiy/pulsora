import { Pencil, Plus } from 'lucide-react';
import { Fragment, useId, useState, type FormEvent } from 'react';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../../shared/categories';
import type { Category, TransactionType } from '../../shared/types';
import { checkCategory, LIMITS } from '../../shared/validation';
import { CategoryIcon, ICONS } from '../components/icons';
import { Button, Field, FormError, LoadError, Segmented, Sheet, Skeleton, Swatch } from '../components/ui';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';

function CategoryEditor({ type, category, onClose }: { type: TransactionType; category?: Category; onClose: () => void }) {
  const { t, plural, error: errorText, categoryName } = useI18n();
  const { changed, notify } = useData();
  const original = category ? categoryName(category) : '';
  const [name, setName] = useState(original);
  const [icon, setIcon] = useState<string>(category?.icon ?? 'dots');
  const [color, setColor] = useState<string>(category?.color ?? 'blue');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const group = useId();

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      changed();
      notify(message);
      onClose();
    } catch (reason) {
      setError({ code: errorCode(reason), field: reason instanceof ApiError ? reason.field : undefined });
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const checked = checkCategory({ name, icon, color });
    if (!checked.ok) return setError({ code: checked.error, field: checked.field });
    void run(
      () => category
        ? api(`/categories/${category.id}`, { method: 'PUT', body: { ...checked.value, keepName: checked.value.name === original } })
        : api('/categories', { method: 'POST', body: { ...checked.value, type } }),
      t(category ? 'categoryPage.updated' : 'categoryPage.added'),
    );
  }

  return (
    <Sheet title={t(category ? 'categoryPage.editTitle' : 'categoryPage.new')} onClose={onClose}>
      <form className="editor" onSubmit={save} noValidate>
        <div className="editor__body">
          <div className="name-row">
            <CategoryIcon category={{ icon, color }} />
            <Field label={t('categoryPage.name')} name="name" value={name} maxLength={LIMITS.category} autoComplete="off" autoFocus={!category}
              error={error?.field === 'name' ? errorText(error.code) : null} onChange={(event) => setName(event.target.value)} />
          </div>
          <fieldset className="choices">
            <legend>{t('categoryPage.color')}</legend>
            <div className="swatches">
              {CATEGORY_COLORS.map((value) => (
                <Swatch key={value} name={`${group}-color`} color={value} label={t(`colors.${value}`)} checked={value === color} onChange={() => setColor(value)} />
              ))}
            </div>
          </fieldset>
          <fieldset className="choices">
            <legend>{t('categoryPage.icon')}</legend>
            <div className="icon-grid">
              {CATEGORY_ICONS.map((value) => {
                const Icon = ICONS[value];
                return (
                  <label key={value} className="icon-choice">
                    <input type="radio" name={`${group}-icon`} aria-label={t('categoryPage.iconOption', { name: value })} checked={value === icon} onChange={() => setIcon(value)} />
                    <span><Icon size={20} strokeWidth={1.75} aria-hidden="true" /></span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <FormError>{error && error.field !== 'name' ? errorText(error.code) : null}</FormError>
        </div>
        <footer className="editor__foot">
          {/* The keys keep Cancel from turning into the submit button in the middle of its own click. */}
          {confirming && category ? (
            <Fragment key="confirm">
              <p className="editor__confirm">{category.count ? plural('categoryPage.confirmDelete', category.count) : t('categoryPage.confirmDelete')}</p>
              <Button variant="line" autoFocus onClick={() => setConfirming(false)}>{t('common.cancel')}</Button>
              <Button variant="danger" busy={busy} busyLabel={t('common.deleting')}
                onClick={() => run(() => api(`/categories/${category.id}`, { method: 'DELETE' }), t('categoryPage.deleted'))}>
                {t('common.delete')}
              </Button>
            </Fragment>
          ) : (
            <Fragment key="actions">
              {category && <Button variant="line" disabled={busy} onClick={() => setConfirming(true)}>{t('common.delete')}</Button>}
              <Button type="submit" className="grow" busy={busy} busyLabel={t('common.saving')}>{t('common.save')}</Button>
            </Fragment>
          )}
        </footer>
      </form>
    </Sheet>
  );
}

export function Categories() {
  const { t, plural, categoryName } = useI18n();
  const { categories } = useData();
  const [type, setType] = useState<TransactionType>('expense');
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
          options={[{ value: 'expense', label: t('common.expenses') }, { value: 'income', label: t('common.income') }]} />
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
                    <span className="row__sub">{plural('history.records', category.count)}</span>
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
