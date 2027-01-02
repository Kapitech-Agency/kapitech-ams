/**
 * Layout viewport coordinates used by getBoundingClientRect().
 * A zoomed visual viewport can be narrower and shifted from the layout viewport.
 * Drawer-owned menus keep horizontal alignment inside their positioned parent;
 * vertical space still follows the visible part of the drawer.
 */
export type DropdownBounds = { left:number; top:number; right:number; bottom:number };
export function getDropdownBounds(
  viewport: { width:number; height:number; offsetLeft?:number; offsetTop?:number },
  padding:number,
  drawer?:DropdownBounds|null
):DropdownBounds {
  const left=(viewport.offsetLeft??0)+padding;
  const top=(viewport.offsetTop??0)+padding;
  const right=(viewport.offsetLeft??0)+viewport.width-padding;
  const bottom=(viewport.offsetTop??0)+viewport.height-padding;
  return drawer
    ? {left:Math.max(left,drawer.left+padding), right:Math.max(Math.max(left,drawer.left+padding),Math.min(right,drawer.right-padding)), top:Math.max(top,drawer.top), bottom:Math.min(bottom,drawer.bottom)}
    : {left,top,right,bottom};
}
export function clampDropdownLeft(anchorLeft:number, anchorRight:number, width:number, align:'left'|'right',bounds:DropdownBounds):number {
  const target=align==='right'?anchorRight-width:anchorLeft;
  return Math.max(bounds.left,Math.min(target,bounds.right-width));
}
