import type { VendorStatus } from "../../store/api/vendorsApi";

const STATUS_STYLE: Record<VendorStatus, string> = {
  pending: "bg-amber-900/40 text-amber-300",
  approved: "bg-green-900/40 text-green-300",
  suspended: "bg-red-900/40 text-red-300",
  rejected: "bg-[#3A3C41] text-gray-300",
};

export default function VendorStatusBadge({ status }: { status: VendorStatus }) {
  return (
    <span className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_STYLE[status] ?? STATUS_STYLE.rejected}`}>
      {status}
    </span>
  );
}
