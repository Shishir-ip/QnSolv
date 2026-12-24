import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Overlay';
import { downloadCertificate, renderCertificate, type CertificateData } from '@/lib/certificate';
import { toast } from '@/stores/toastStore';

export interface CertificateModalProps {
  open: boolean;
  onClose: () => void;
  data: CertificateData | null;
}

/** Preview + download of a pass certificate. Rendered fully client-side. */
export function CertificateModal({ open, onClose, data }: CertificateModalProps) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !data) {
      setPreview(null);
      return;
    }
    try {
      setPreview(renderCertificate(data));
    } catch {
      setPreview(null);
    }
  }, [open, data]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your certificate"
      description="Congratulations on passing! Download and keep it, or print it from the image."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button
            disabled={!data || !preview}
            onClick={() => {
              if (!data) return;
              try {
                downloadCertificate(data);
                toast.success('Certificate downloaded', 'Saved as a PNG image — print it or share it.');
              } catch {
                toast.error('Could not create the certificate', 'Your browser blocked the download. Try again.');
              }
            }}
          >
            <Download aria-hidden /> Download PNG
          </Button>
        </div>
      }
    >
      {preview ? (
        <img src={preview} alt={`Certificate of achievement for ${data?.studentName ?? 'you'}`} className="w-full rounded-lg border border-line" />
      ) : (
        <p className="py-8 text-center text-sm text-muted">The certificate preview could not be rendered on this device.</p>
      )}
    </Modal>
  );
}