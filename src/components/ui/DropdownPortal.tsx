import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getDropdownBounds, clampDropdownLeft } from '../../lib/dropdownGeometry';

interface DropdownPortalProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  align?: 'left' | 'right';
  offset?: number;
  allowNestedPopovers?: boolean;
  matchAnchorWidth?: boolean;
  stableGeometry?: boolean;
  maxMenuHeight?: number;
  withinDrawer?: boolean;
}

const AMS_PORTAL_TOKENS = [
  '--bg',
  '--panel',
  '--panel-hover',
  '--line',
  '--text',
  '--muted',
  '--accent',
  '--accent-text',
  '--success',
  '--warning',
  '--danger',
  '--info',
  '--badge-success-text',
  '--badge-warning-text',
  '--badge-danger-text',
  '--badge-info-text',
  '--radius-card',
  '--radius-control',
  '--radius-badge'
] as const;

const getPortalRoot = () => {
  const shell = document.querySelector<HTMLElement>('.ams-shell');
  if (!shell) return document.body;

  let root = document.getElementById('ams-portal-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'ams-portal-root';
    root.className = 'ams-portal-root';
    document.body.appendChild(root);
  }

  const shellStyles = window.getComputedStyle(shell);
  AMS_PORTAL_TOKENS.forEach((token) => {
    const value = shellStyles.getPropertyValue(token).trim();
    if (value) root!.style.setProperty(token, value);
  });

  return root;
};

export const DropdownPortal: React.FC<DropdownPortalProps> = ({
  open, anchorRef, onClose, children, className = '', align = 'left', offset = 6, allowNestedPopovers = false, matchAnchorWidth = false, stableGeometry = false, maxMenuHeight, withinDrawer = false
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: 'hidden', ...(stableGeometry ? { position: 'fixed' } : {}) });

  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!open) return;

    setStyle({ visibility: 'hidden', ...(stableGeometry ? { position: 'fixed' } : {}) });

    let frame = 0;
    const updatePosition = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const anchor = anchorRef.current;
        const menu = menuRef.current;
        if (!anchor || !menu) return;

        const rect = anchor.getBoundingClientRect();
        const viewportPadding = 8;
        const drawer = anchor.closest('.ams-drawer, .ams-modal') as HTMLElement | null;
        const drawerRect = drawer?.getBoundingClientRect();
        const viewport = window.visualViewport;
        const bounds = getDropdownBounds({
          width: viewport?.width ?? window.innerWidth,
          height: viewport?.height ?? window.innerHeight,
          offsetLeft: viewport?.offsetLeft ?? 0,
          offsetTop: viewport?.offsetTop ?? 0
        }, viewportPadding, drawerRect);
        const availableWidth = Math.max(0, bounds.right - bounds.left);
        menu.style.maxWidth = availableWidth + 'px';
        // Match the control before measuring scroll height. Drawer-owned menus
        // use the drawer's full horizontal geometry, not a zoomed viewport width.
        if (stableGeometry && matchAnchorWidth) {
          menu.style.width = Math.min(rect.width, availableWidth) + 'px';
          menu.style.minWidth = '0';
          menu.style.boxSizing = 'border-box';
        }
        const menuRect = menu.getBoundingClientRect();
        const naturalHeight = stableGeometry ? Math.min(maxMenuHeight ?? Infinity, menu.scrollHeight + (menu.offsetHeight - menu.clientHeight)) : menuRect.height;
        const availableBelow = Math.max(0, bounds.bottom - rect.bottom - offset);
        const availableAbove = Math.max(0, rect.top - bounds.top - offset);
        const canOpenUp = availableBelow < naturalHeight && availableAbove > availableBelow;
        const availableHeight = Math.max(0, canOpenUp ? availableAbove : availableBelow);
        const maxHeight = stableGeometry ? Math.min(maxMenuHeight ?? Infinity, availableHeight) : availableHeight;
        const constrainedHeight = Math.min(naturalHeight, maxHeight);
        const top = canOpenUp
          ? Math.max(bounds.top, rect.top - constrainedHeight - offset)
          : Math.min(Math.max(bounds.top, bounds.bottom - constrainedHeight), rect.bottom + offset);
        const menuWidth = matchAnchorWidth ? Math.min(rect.width, availableWidth) : menuRect.width;
        const left = clampDropdownLeft(rect.left, rect.right, menuWidth, align === 'right' ? 'right' : 'left', bounds);

        // Keep internal portals inside the actual drawer and its focus boundary.
        const nextStyle: React.CSSProperties = {
          position: drawer ? 'absolute' : 'fixed',
          top: drawer && drawerRect ? top - drawerRect.top - drawer.clientTop : top,
          left: drawer && drawerRect ? left - drawerRect.left - drawer.clientLeft : left,
          ...(matchAnchorWidth ? { width: menuWidth, minWidth: 0, boxSizing: 'border-box' as const } : {}),
          maxWidth: availableWidth,
          maxHeight,
          zIndex: 1000,
          visibility: 'visible'
        };
        setStyle(previous => stableGeometry && Object.entries(nextStyle).every(([key, value]) => previous[key as keyof React.CSSProperties] === value) ? previous : nextStyle);
      });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (allowNestedPopovers && target instanceof Element && target.closest('.ams-popover-surface')) return;
      if (!anchorRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        onCloseRef.current();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (stableGeometry && Array.from(document.querySelectorAll('[data-ams-stable-popover]')).at(-1) !== menuRef.current) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        onCloseRef.current();
        if (stableGeometry) anchorRef.current?.focus({ preventScroll: true });
      }
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updatePosition)
      : null;

    const observeLayout = () => {
      updatePosition();
      if (resizeObserver) {
        if (anchorRef.current) resizeObserver.observe(anchorRef.current);
        if (menuRef.current) resizeObserver.observe(menuRef.current);
      }
    };

    const viewport = window.visualViewport;
    observeLayout();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    viewport?.addEventListener('resize', updatePosition);
    viewport?.addEventListener('scroll', updatePosition);
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      viewport?.removeEventListener('resize', updatePosition);
      viewport?.removeEventListener('scroll', updatePosition);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, anchorRef, align, offset, allowNestedPopovers, matchAnchorWidth, stableGeometry, maxMenuHeight, withinDrawer]);

  if (!open) return null;

  // Popups inside a drawer or modal stay inside the nearest focus boundary.
  const portalRoot = (anchorRef.current?.closest('.ams-drawer, .ams-modal') as HTMLElement | null) || getPortalRoot();
  return createPortal(
    <div ref={menuRef} style={style} className={className} data-ams-popover-ready={style.visibility === 'visible' ? true : undefined} data-ams-stable-popover={stableGeometry ? true : undefined}>
      {children}
    </div>,
    portalRoot
  );
};

export default DropdownPortal;
