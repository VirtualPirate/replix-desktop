// Horizontal rule with an optional centred label ("or").
export function Divider({ label }: { label?: string }) {
  if (!label) return <hr className="border-border" />;
  return (
    <div className="flex items-center gap-md" role="separator" aria-label={label}>
      <span className="h-px flex-1 bg-border" />
      <span className="text-subheadline text-subtle">{label}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
