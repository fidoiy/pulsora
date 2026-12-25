import { useMemo } from 'react';
import { CURRENCIES } from '../../shared/money';
import { useI18n } from '../i18n';
import { currencyName } from '../i18n/intl';
import { CurrencySign } from './CurrencySign';

const DRAWS_OPTIONS = CSS.supports('appearance', 'base-select');

/** A currency out of all, each with its sign and name */
export function CurrencySelect({ value, onChange }: { value: string; onChange: (currency: string) => void }) {
  const { t, locale } = useI18n();
  const names = useMemo(() => currencyName(locale), [locale]);
  return (
    <label className="field">
      <span className="field__label">{t('wallet.currency')}</span>
      <span className="select currency-select"><CurrencySign currency={value} /><select value={value} onChange={(event) => onChange(event.target.value)}>
        {Object.keys(CURRENCIES).map((code) => <option key={code} value={code}>{DRAWS_OPTIONS ? <><CurrencySign currency={code} /><span>{code} · {names(code)}</span></> : `${code} · ${names(code)}`}</option>)}
      </select></span>
    </label>
  );
}
