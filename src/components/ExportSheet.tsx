import { FileSpreadsheet, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { errorCode } from '../lib/api';
import { useData } from '../lib/data';
import { saveFile } from '../lib/file';
import { FormError, Sheet } from './ui';

export type FileKind = 'pdf' | 'xlsx';

/** Asks which file to save. It is made on the device; nothing is sent anywhere. */
export function ExportSheet({ title, about, make, onClose }: { title: string; about: string; make: (kind: FileKind) => Promise<{ blob: Blob; name: string }>; onClose: () => void }) {
  const { t, error: errorText } = useI18n();
  const { notify } = useData();
  const [busy, setBusy] = useState<FileKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Fetched while the person is choosing: an iPhone lets a file out only right after a press.
  useEffect(() => { void import('../lib/report').catch(() => {}); }, []);

  async function save(kind: FileKind) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const { blob, name } = await make(kind);
      if (await saveFile(blob, `${name}.${kind}`)) {
        notify(t('export.saved'));
        onClose();
      } else setBusy(null);
    } catch (reason) {
      setError(errorCode(reason));
      setBusy(null);
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="export">
        <p>{about}</p>
        {([['pdf', FileText], ['xlsx', FileSpreadsheet]] as const).map(([kind, Icon]) => (
          <button key={kind} type="button" className="export__kind" disabled={busy !== null} aria-busy={busy === kind || undefined} onClick={() => save(kind)}>
            <Icon data-kind={kind} size={24} strokeWidth={1.75} aria-hidden="true" />
            <strong>{t(`export.${kind}`)}</strong>
            <span>{busy === kind ? `${t('common.loading')}…` : t(`export.${kind}Text`)}</span>
          </button>
        ))}
        <FormError>{error && errorText(error)}</FormError>
      </div>
    </Sheet>
  );
}
