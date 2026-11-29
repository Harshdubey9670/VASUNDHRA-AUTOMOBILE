import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Alert';
import { uploadCustomerDocumentApi } from '../../services/api';
import type { CustomerDocumentType, CustomerDocumentSummary } from '@autodesk/shared-types';
import { UploadCloud, FileText, CheckCircle2 } from 'lucide-react';

interface DocumentUploadModalProps {
  isOpen: boolean;
  customerId: string;
  customerName: string;
  onClose: () => void;
  onSuccess: (newDoc: CustomerDocumentSummary) => void;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  isOpen,
  customerId,
  customerName,
  onClose,
  onSuccess,
}) => {
  const [documentType, setDocumentType] = useState<CustomerDocumentType>('AADHAAR');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
      if (!allowed.includes(selected.type)) {
        setError('Only PDF, JPEG, and PNG files are accepted.');
        return;
      }
      if (selected.size > 5 * 1024 * 1024) {
        setError('File size exceeds the 5 MB maximum limit.');
        return;
      }
      setFile(selected);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a file to upload.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await uploadCustomerDocumentApi(customerId, file, documentType);
      setFile(null);
      onSuccess(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upload document.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Upload Customer Identity Proof"
      description={`Upload identity or address documents for ${customerName} to private encrypted storage.`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <Alert variant="error" title="Upload Error">
            {error}
          </Alert>
        )}

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Document Category
          </label>
          <select
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value as CustomerDocumentType)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="AADHAAR">Aadhaar Card (UIDAI)</option>
            <option value="PAN">PAN Card (Income Tax Dept)</option>
            <option value="DRIVING_LICENSE">Driving License (Transport Dept)</option>
            <option value="PASSPORT_PHOTO">Customer Passport Photograph</option>
            <option value="ADDRESS_PROOF">Electricity Bill / Ration / Address Proof</option>
            <option value="OTHER">Other Official Document</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            File Selection (PDF, PNG, JPG - Max 5MB)
          </label>
          <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 text-center hover:border-brand-500 transition-colors">
            <input
              type="file"
              id="docFileInput"
              accept=".pdf,image/jpeg,image/png"
              onChange={handleFileChange}
              className="hidden"
            />
            <label htmlFor="docFileInput" className="cursor-pointer flex flex-col items-center">
              <UploadCloud className="w-10 h-10 text-slate-400 dark:text-slate-500 mb-2" />
              <span className="text-sm font-medium text-brand-600 dark:text-brand-400">
                Click to browse file
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Accepted: PDF, JPEG, PNG up to 5 MB
              </span>
            </label>

            {file && (
              <div className="mt-4 p-3 bg-brand-50 dark:bg-brand-950/40 rounded-lg flex items-center justify-between text-left">
                <div className="flex items-center gap-2 overflow-hidden">
                  <FileText className="w-5 h-5 text-brand-600 shrink-0" />
                  <div className="truncate">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {file.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {(file.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 ml-2" />
              </div>
            )}
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          🔒 Files are stored privately using S3 server-side encryption with SHA-256 integrity
          checksums. Direct public access is disabled; download URLs expire after 15 minutes.
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" type="button" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={loading} disabled={!file}>
            <UploadCloud className="w-4 h-4 mr-1.5" />
            Upload Document
          </Button>
        </div>
      </form>
    </Modal>
  );
};
