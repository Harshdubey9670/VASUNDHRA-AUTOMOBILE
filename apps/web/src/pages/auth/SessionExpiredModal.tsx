import React from 'react';
import { Clock } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';

interface SessionExpiredModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: () => void;
}

export const SessionExpiredModal: React.FC<SessionExpiredModalProps> = ({
  isOpen,
  onClose,
  onLogin,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Session Expired"
      description="Your secure authentication session has timed out"
      footer={
        <Button variant="primary" size="sm" onClick={onLogin}>
          Sign In Again
        </Button>
      }
    >
      <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200">
          <Clock className="w-5 h-5 text-amber-600 shrink-0" />
          <p>
            For dealership security, inactive browser sessions expire automatically. Please
            re-authenticate to resume working.
          </p>
        </div>
      </div>
    </Modal>
  );
};
