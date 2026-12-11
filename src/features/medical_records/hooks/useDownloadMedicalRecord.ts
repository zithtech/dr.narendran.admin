import { App } from 'antd';
import { useCallback, useRef, useState } from 'react';

import { describeDocumentError } from '../services/documentError';
import { medicalRecordsApi } from '../services/medicalRecordsApi';
import type { MedicalRecord } from '../types/medicalRecords';

type DownloadableRecord = Pick<MedicalRecord, 'id' | 'fileName'>;

/**
 * Saves a record's document from the current page. The file is fetched with the
 * user's login and handed to the browser as a download, so no tab is opened, the
 * token is not put in a URL, and a failure is shown as a message.
 */
export function useDownloadMedicalRecord() {
  const { message } = App.useApp();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const busy = useRef(false);

  const downloadRecord = useCallback(
    async (record: DownloadableRecord) => {
      if (busy.current) return;
      busy.current = true;
      setDownloadingId(record.id);
      try {
        const url = URL.createObjectURL(await medicalRecordsApi.getDocumentBlob(record.id));
        const link = document.createElement('a');
        link.href = url;
        link.download = record.fileName || 'medical-record.pdf';
        document.body.appendChild(link);
        link.click();
        link.remove();
        // Some browsers read the blob after click() returns.
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } catch (err: unknown) {
        void message.error(await describeDocumentError(err));
      } finally {
        busy.current = false;
        setDownloadingId(null);
      }
    },
    [message]
  );

  return { downloadRecord, downloadingId };
}
