import { BadgeCheck } from 'lucide-react';

export default function VerifiedSupplierBadge() {
  return <BadgeCheck size={16} role="img" aria-label="Verified supplier" style={{ color: 'var(--scrub-dark)', verticalAlign: 'middle' }} />;
}
