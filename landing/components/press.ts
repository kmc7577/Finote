import type { PointerEvent } from "react";
// 터치에서 :active가 손을 뗀 뒤 재생되는 경우가 있다. 선택은 click에만 맡긴다.
function showPress({ currentTarget, type, isPrimary, button }: PointerEvent<HTMLButtonElement>) {
  if (isPrimary) currentTarget.toggleAttribute("data-held", type === "pointerdown" && button === 0);
}
export const press = {
  onPointerDown: showPress,
  onPointerUp: showPress,
  onPointerCancel: showPress,
  onPointerLeave: showPress,
};
