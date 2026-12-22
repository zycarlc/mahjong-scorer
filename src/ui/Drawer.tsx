import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren, Ref } from 'preact';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 標題列下方的額外內容，例如搜尋框 */
  head?: ComponentChildren;
  bodyRef?: Ref<HTMLDivElement>;
  children: ComponentChildren;
}

/** 由右邊滑出的抽屜：按遮罩、× 或 Esc 關閉，亦可向右掃關閉 */
export function Drawer({ open, onClose, title, head, bodyRef, children }: Props) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; active: boolean | null } | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const scrim = () => drawerRef.current!.querySelector<HTMLElement>('.drawer-scrim')!;

  // 向右掃關閉：跟手拖動，放手時過閾值便關閉
  const onTouchStart = (ev: TouchEvent) => {
    const t = ev.touches[0];
    drag.current = { x: t.clientX, y: t.clientY, dx: 0, active: null };
  };
  const onTouchMove = (ev: TouchEvent) => {
    const d = drag.current;
    if (!d) return;
    const t = ev.touches[0];
    const dx = t.clientX - d.x;
    const dy = t.clientY - d.y;
    if (d.active === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      // 在輸入框內拖動是揀字，不當作掃走
      const inField = (ev.target as HTMLElement).closest?.('input, textarea');
      d.active = !inField && dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2;
      if (d.active) drawerRef.current?.classList.add('dragging');
    }
    if (!d.active) return;
    d.dx = Math.max(0, dx);
    const w = panelRef.current!.offsetWidth;
    panelRef.current!.style.transform = `translateX(${d.dx}px)`;
    scrim().style.opacity = String(1 - Math.min(1, d.dx / w));
  };
  const onTouchEnd = () => {
    const d = drag.current;
    drag.current = undefined;
    if (!d?.active) return;
    const w = panelRef.current!.offsetWidth;
    drawerRef.current!.classList.remove('dragging');
    panelRef.current!.style.transform = '';
    scrim().style.opacity = '';
    if (d.dx > Math.min(120, w * 0.3)) onClose();
  };

  return (
    <div class={open ? 'drawer open' : 'drawer'} aria-hidden={!open} inert={!open} ref={drawerRef}>
      <div class="drawer-scrim" onClick={onClose} />
      <div
        class="drawer-panel"
        ref={panelRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header class="drawer-head">
          <div class="drawer-title">
            <h2>{title}</h2>
            <button class="drawer-close" onClick={onClose} aria-label="關閉">
              ×
            </button>
          </div>
          {head}
        </header>
        <div class="drawer-body" ref={bodyRef}>
          {children}
        </div>
      </div>
    </div>
  );
}
