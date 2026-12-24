import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Button, Sheet } from './ui';

/** Shows the admin a code for one person, the only time it can be seen. */
export function RecoveryCode({ name, code, onClose }: { name: string; code: string; onClose: () => void }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // Not allowed here: the code can still be selected by hand.
    }
  }
  return (
    <Sheet title={t('recovery.code')} onClose={onClose} dock>
      <div className="editor">
        <div className="editor__body recovery">
          <p><strong>{name}</strong><br />{t('recovery.sendText')}</p>
          <p className="recovery__code" data-testid="recovery-code">{code}</p>
          <Button variant="line" onClick={copy}>
            {copied ? <Check size={20} aria-hidden="true" /> : <Copy size={20} aria-hidden="true" />}
            <span aria-live="polite">{t(copied ? 'recovery.copied' : 'recovery.copy')}</span>
          </Button>
        </div>
        <footer className="editor__foot">
          <Button className="grow" onClick={onClose}>{t('common.close')}</Button>
        </footer>
      </div>
    </Sheet>
  );
}
