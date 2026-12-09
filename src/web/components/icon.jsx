const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bank: '<path d="m3 9 9-6 9 6H3Zm2 12h14M6 11v7m6-7v7m6-7v7"/>',
  pie: '<path d="M11 3a9 9 0 1 0 10 10H11V3Z"/><path d="M15 3v6h6a8 8 0 0 0-6-6Z"/>',
  shield: '<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4m-8-4v4M3 10h18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  trend: '<path d="m4 7 6 6 4-4 6 6m-6 0h6V9"/>',
  wallet: '<path d="M4 6h15v14H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13m2 7h-5a2 2 0 0 0 0 4h5m-4-2h.01"/>',
  receipt: '<path d="M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2V3Zm4 6h6m-6 4h6"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20m-16 5h4"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM10 20v-6h4v6"/>',
  basket: '<path d="m3 10 2 9h14l2-9H3Zm5 0 4-6 4 6m-7 3v3m6-3v3"/>',
  coffee: '<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm12 1h2a3 3 0 0 1 0 6h-2M7 3v2m6-2v2M3 22h17"/>',
  car: '<path d="m5 10 2-5h10l2 5M3 12l2-2h14l2 2v6H3zm3 6v2m12-2v2M7 14h.01m10 0h.01"/>',
  bag: '<path d="M5 7h14l1 14H4L5 7Zm4 2V6a3 3 0 1 1 6 0v3"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};

export function Icon({ name }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: icons[name] || icons.receipt }} />;
}
