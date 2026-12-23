import { Check } from 'lucide-react';
import { useId, useRef } from 'react';
import { LOCALES } from '../../shared/locales';
import { LANGUAGES, useI18n } from '../i18n';
import { pickLanguage } from '../lib/language';
import { Popup, supported } from './DateField';
import { Segmented } from './ui';

const SIZE = { width: 176, height: 134 };

/** The language on the pages open without an account: a round button with its two letters, and the list under it. With an account it is in the settings. */
export function LanguagePicker() {
  const { t, locale } = useI18n();
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  if (!supported) return <Segmented label={t('settings.language')} value={locale} onChange={pickLanguage} options={LOCALES.map((value) => ({ value, label: value.toUpperCase() }))} />;
  return (
    <div className="picker languages">
      <button type="button" className="round-btn languages__open" popoverTarget={id}>
        <span className="sr-only">{t('settings.language')}: </span>
        <span key={locale} className="picker__name">{locale.toUpperCase()}</span>
      </button>
      <Popup id={id} popover={popover} size={SIZE} title={t('settings.language')}>
        <div className="lengths">
          {LOCALES.map((value) => (
            <button key={value} type="button" lang={value} aria-pressed={value === locale} onClick={() => { pickLanguage(value); popover.current?.hidePopover(); }}>
              {LANGUAGES[value].label}
              {value === locale && <Check size={18} strokeWidth={2} aria-hidden="true" />}
            </button>
          ))}
        </div>
      </Popup>
    </div>
  );
}
