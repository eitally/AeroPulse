import {
  buildMeetDayPacketHtml,
  type PrintableMeetDayPacketParams,
} from '../physiology/meetDayOpsEngine';

/** Opens a printable Meet Day Packet window (falling back to HTML download if popups are blocked). */
export function openPrintableMeetDayPacketWindow(params: PrintableMeetDayPacketParams): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    downloadMeetPacketHtmlFallback(params);
    return false;
  }

  const html = buildMeetDayPacketHtml(params);
  win.document.open?.();
  win.document.write(html);
  win.document.close();
  try {
    win.opener = null;
  } catch {
    // ignore read-only opener implementations
  }
  try {
    win.focus?.();
    win.print?.();
  } catch {
    // ignore focus/print errors in headless contexts
  }
  return true;
}

/** Downloads a self-contained HTML copy of the Meet Day Packet when printing directly is unavailable. */
export function downloadMeetPacketHtmlFallback(params: PrintableMeetDayPacketParams): string {
  const html = buildMeetDayPacketHtml(params);
  if (
    typeof document !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const slug = (params.meetTitle || 'meet-packet')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'meetready-packet'}.html`;
    if (a.style) a.style.display = 'none';
    document.body?.appendChild?.(a);
    a.click();
    a.remove?.();
    URL.revokeObjectURL(url);
  }
  return html;
}
