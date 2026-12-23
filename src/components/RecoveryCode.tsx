import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../i18n';
import { Button, Sheet } from './ui';

/** Shows a new recovery code, the only time it can be seen. */
export function RecoveryCode({ code, onClose }: { code: string; onClose: () => void }) {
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
    <Sheet title={t('recovery.save')} onClose={onClose} dock>
      <div className="editor">
        <div className="editor__body recovery">
          <p>{t('recovery.saveText')}</p>
          <p className="recovery__code" data-testid="recovery-code">{code}</p>
          <Button variant="line" onClick={copy}>
            {copied ? <Check size={18} strokeWidth={2} aria-hidden="true" /> : <Copy size={18} strokeWidth={1.75} aria-hidden="true" />}
            <span aria-live="polite">{t(copied ? 'recovery.copied' : 'recovery.copy')}</span>
          </Button>
        </div>
        <footer className="editor__foot">
          <Button className="grow" onClick={onClose}>{t('recovery.done')}</Button>
        </footer>
      </div>
    </Sheet>
  );
}
