import { Fragment, useId, useState, type FormEvent } from 'react';
import { CATEGORY_COLORS, CATEGORY_ICONS, type Need } from '../../shared/categories';
import type { Category, TransactionType } from '../../shared/types';
import { checkCategory, LIMITS } from '../../shared/validation';
import { CategoryIcon, ICONS } from './icons';
import { NeedPicker } from './NeedPicker';
import { Button, Field, FormError, Sheet, Swatch } from './ui';
import { useI18n } from '../i18n';
import { api, ApiError, errorCode } from '../lib/api';
import { useData } from '../lib/data';

/** Makes a new category or changes one. Opens from the list of categories and from the record form. */
export function CategoryEditor({ type, category, onClose, onAdded, onDeleted }: {
  type: TransactionType; category?: Category; onClose: () => void; onAdded?: (category: Category) => void; onDeleted?: () => void;
}) {
  const { t, plural, error: errorText, categoryName } = useI18n();
  const { changed, notify } = useData();
  const original = category ? categoryName(category) : '';
  const [name, setName] = useState(original);
  const [icon, setIcon] = useState<string>(category?.icon ?? 'dots');
  const [color, setColor] = useState<string>(category?.color ?? 'blue');
  const isExpense = type === 'expense';
  const [need, setNeed] = useState<Need>(category?.need ?? 'need');
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const group = useId();

  async function run(action: () => Promise<{ category?: Category } | null | undefined | void>, message: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      changed();
      if (!category && result?.category) onAdded?.(result.category);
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
    const checked = checkCategory({ name, icon, color, need: isExpense ? need : null });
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
          {isExpense && (
            <NeedPicker value={need} onChange={setNeed} />
          )}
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
                onClick={() => run(async () => {
                  await api(`/categories/${category.id}`, { method: 'DELETE' });
                  onDeleted?.();
                }, t('categoryPage.deleted'))}>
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
