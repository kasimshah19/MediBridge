import { ShieldCheck, ShieldAlert } from 'lucide-react';

export const IntegrityBadge = ({ valid = true, className = '', showLabel = true }) => {
  if (valid) {
    return (
      <span
        title="Ledger verified: SHA-256 cryptographic chain intact"
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#F0FDF4] text-[#15803D] border border-[#16A34A]/20 custody-stamp ${className}`}
      >
        <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A] shrink-0" strokeWidth={1.5} />
        {showLabel && <span>SHA-256 verified</span>}
      </span>
    );
  }

  return (
    <span
      title="Integrity failure: SHA-256 chain hash mismatch detected"
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-[#FEF2F2] text-[#B91C1C] border border-[#DC2626]/20 custody-stamp ${className}`}
    >
      <ShieldAlert className="w-3.5 h-3.5 text-[#DC2626] shrink-0" strokeWidth={1.5} />
      {showLabel && <span>Integrity mismatch</span>}
    </span>
  );
};

export default IntegrityBadge;
