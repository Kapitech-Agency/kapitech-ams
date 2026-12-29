import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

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
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
        const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
        // Measure the final width before the first visible frame. The unconstrained
        // scroll height stays constant when the menu is clipped by the viewport.
        if (stableGeometry && matchAnchorWidth) {
          menu.style.width = Math.min(rect.width, Math.max(0, viewportWidth - viewportPadding * 2)) + 'px';
          menu.style.minWidth = '0';
          menu.style.boxSizing = 'border-box';
        }
        const menuRect = menu.getBoundingClientRect();
        const naturalHeight = stableGeometry ? Math.min(maxMenuHeight ?? Infinity, menu.scrollHeight + (menu.offsetHeight - menu.clientHeight)) : menuRect.height;
        const availableBelow = Math.max(0, viewportHeight - rect.bottom - viewportPadding - offset);
        const availableAbove = Math.max(0, rect.top - viewportPadding - offset);
        const canOpenUp = availableBelow < naturalHeight && availableAbove > availableBelow;
        const availableHeight = Math.max(0, canOpenUp ? availableAbove : availableBelow);
        const maxHeight = stableGeometry ? Math.min(maxMenuHeight ?? Infinity, availableHeight) : Math.max(120, availableHeight);
        const constrainedHeight = Math.min(naturalHeight, maxHeight);
        const top = canOpenUp
          ? Math.max(viewportPadding, rect.top - constrainedHeight - offset)
          : Math.min(
              Math.max(viewportPadding, viewportHeight - constrainedHeight - viewportPadding),
              rect.bottom + offset
            );
        const menuWidth = matchAnchorWidth ? Math.min(rect.width, Math.max(0, viewportWidth - viewportPadding * 2)) : menuRect.width;
        const rawLeft = align === 'right' ? rect.right - menuWidth : rect.left;
        const left = Math.max(
          viewportPadding,
          Math.min(rawLeft, viewportWidth - menuWidth - viewportPadding)
        );

        // A drawer is a positioned CSS container. An internal portal must use
        // drawer-relative coordinates rather than viewport-fixed coordinates.
        const drawer = withinDrawer ? anchor.closest('.ams-drawer') as HTMLElement | null : null;
        const drawerRect = drawer?.getBoundingClientRect();
        const nextStyle: React.CSSProperties = {
          position: drawer ? 'absolute' : 'fixed',
          top: drawer && drawerRect ? top - drawerRect.top - drawer.clientTop : top,
          left: drawer && drawerRect ? left - drawerRect.left - drawer.clientLeft : left,
          ...(matchAnchorWidth ? { width: menuWidth, minWidth: 0, boxSizing: 'border-box' as const } : {}),
          maxWidth: Math.max(0, viewportWidth - viewportPadding * 2),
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

  // Opt-in for keyboard-interactive popovers inside a drawer focus boundary.
  const portalRoot = (withinDrawer ? anchorRef.current?.closest('.ams-drawer') as HTMLElement | null : null) || getPortalRoot();
  return createPortal(
    <div ref={menuRef} style={style} className={className} data-ams-stable-popover={stableGeometry ? true : undefined}>
      {children}
    </div>,
    portalRoot
  );
};

export default DropdownPortal;
