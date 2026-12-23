export default function DeveloperCredit({ className = '' }: { className?: string }) {
  return (
    <footer className={`flex shrink-0 flex-col items-center gap-1 bg-primary px-2 py-3 text-center print:hidden ${className}`}>
      <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-sand">Developed by</span>
      <img src="/manithas.png" alt="" width={600} height={115} className="h-auto w-32" />
      {/* <span className="text-xs leading-4 text-white">Manithas Technology Pvt Ltd</span> */}
    </footer>
  );
}
